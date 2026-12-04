import {
  BLOOD_DEBT_VALUE,
  INITIAL_CHIPS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  SPECIAL_PLAYER_NAME,
  getAnteForHand,
} from './constants';
import {
  compareEvaluatedHands,
  createDeck28,
  evaluateHand,
  formatCard,
  shuffleDeck,
} from './poker';
import { settleHand } from './settlement';
import {
  Card,
  ClientAction,
  GamePhase,
  LogEntry,
  PlayerState,
  PublicPlayerView,
  RoomView,
  RoundSummary,
  SoundCue,
} from './types';

export interface EngineCallbacks {
  onBroadcastState: () => void;
  onKickPeer: (peerId: string, reason: string) => void;
}

export class BloodStudEngine {
  readonly roomCode: string;
  private phase: GamePhase = 'LOBBY';
  private handNumber = 0;
  private bettingRound = 0;
  private pot = 0;
  private currentMaxRoundBet = 0;
  private minRaise = 20;
  private activePlayerId: string | null = null;
  private hasBloodPactInHand = false;
  private championId: string | null = null;
  private roundSummary: RoundSummary | null = null;

  private players: PlayerState[] = [];
  private deck: Card[] = [];
  private logs: LogEntry[] = [];
  private logSeq = 1;
  private soundSeq = 0;
  private latestSound?: { id: number; cue: SoundCue };

  private timers = new Set<ReturnType<typeof setTimeout>>();
  private callbacks: EngineCallbacks;

  constructor(
    roomCode: string,
    hostUid: string,
    hostPeerId: string,
    hostName: string,
    callbacks: EngineCallbacks,
  ) {
    this.roomCode = roomCode;
    this.callbacks = callbacks;
    this.players.push(this.createPlayer(hostUid, hostPeerId, hostName, true, false));
    this.addLog(`房主 ${hostName} 创建了赌桌 [${roomCode}]`, 'gold');
  }

  private createPlayer(
    id: string,
    peerId: string,
    name: string,
    isHost: boolean,
    waiting: boolean,
  ): PlayerState {
    return {
      id,
      peerId,
      name,
      isHost,
      connected: true,
      chips: waiting ? 0 : INITIAL_CHIPS,
      bloodDebt: 0,
      folded: false,
      allIn: false,
      eliminated: false,
      waiting,
      survivalPending: false,
      cards: [],
      roundBet: 0,
      totalBet: 0,
      hasActedThisRound: false,
    };
  }

  private scheduleTimeout(fn: () => void, ms: number): void {
    const handle = setTimeout(() => {
      this.timers.delete(handle);
      fn();
    }, ms);
    this.timers.add(handle);
  }

  clearAllTimers(): void {
    for (const handle of this.timers) {
      clearTimeout(handle);
    }
    this.timers.clear();
  }

  destroy(): void {
    this.clearAllTimers();
  }

  private addLog(text: string, tone: LogEntry['tone'] = 'normal'): void {
    this.logs.push({ id: this.logSeq++, text, tone });
    if (this.logs.length > 40) {
      this.logs = this.logs.slice(-40);
    }
  }

  private triggerSound(cue: SoundCue): void {
    this.latestSound = { id: ++this.soundSeq, cue };
  }

  getPlayerByPeerId(peerId: string): PlayerState | undefined {
    return this.players.find((p) => p.peerId === peerId);
  }

  getConnectedGuestPeerIds(): string[] {
    return this.players
      .filter((p) => !p.isHost && p.connected && p.peerId)
      .map((p) => p.peerId);
  }

  handleHello(
    uid: string,
    peerId: string,
    rawName: string,
  ): { ok: true } | { ok: false; reason: string } {
    const name = rawName.trim().slice(0, 14) || '赌客';
    const existing = this.players.find((p) => p.id === uid);
    if (existing) {
      existing.peerId = peerId;
      existing.connected = true;
      if (this.phase === 'LOBBY' && !existing.isHost) {
        existing.name = name;
      }
      this.addLog(`${existing.name} 重新连入赌桌`, 'normal');
      this.callbacks.onBroadcastState();
      return { ok: true };
    }

    if (this.players.length >= MAX_PLAYERS) {
      return { ok: false, reason: '房间已满（最多 4 人）' };
    }

    const isWaiting = this.phase !== 'LOBBY';
    const newPlayer = this.createPlayer(uid, peerId, name, false, isWaiting);
    this.players.push(newPlayer);
    if (isWaiting) {
      this.addLog(`👀 ${name} 进入房间候场观战`, 'normal');
    } else {
      this.addLog(`${name} 入座赌桌`, 'normal');
    }
    this.callbacks.onBroadcastState();
    return { ok: true };
  }

  handleDisconnect(peerId: string): void {
    const player = this.players.find((p) => p.peerId === peerId);
    if (!player) return;
    player.connected = false;
    this.addLog(`${player.name} 暂时断线`, 'danger');
    this.callbacks.onBroadcastState();
  }

  handleAction(uid: string, action: ClientAction): void {
    const actor = this.players.find((p) => p.id === uid);
    if (!actor) return;

    switch (action.type) {
      case 'START_GAME': {
        if (!actor.isHost || this.phase !== 'LOBBY') return;
        if (this.players.length < MIN_PLAYERS) return;
        this.resetAllPlayersForNewMatch();
        this.startNewHand();
        return;
      }

      case 'RETURN_TO_LOBBY': {
        if (!actor.isHost) return;
        this.returnToLobby();
        return;
      }

      case 'PLAY_AGAIN': {
        if (!actor.isHost) return;
        this.clearAllTimers();
        this.resetAllPlayersForNewMatch();
        if (this.players.length >= MIN_PLAYERS) {
          this.startNewHand();
        } else {
          this.returnToLobby();
        }
        return;
      }

      case 'KICK_PLAYER': {
        if (!actor.isHost || this.phase !== 'LOBBY') return;
        const target = this.players.find((p) => p.id === action.targetId && !p.isHost);
        if (!target) return;
        this.players = this.players.filter((p) => p.id !== target.id);
        this.addLog(`房主将 ${target.name} 移出了房间`, 'normal');
        if (target.peerId) {
          this.callbacks.onKickPeer(target.peerId, '你已被房主移出房间');
        }
        this.callbacks.onBroadcastState();
        return;
      }

      case 'LEAVE_ROOM': {
        if (actor.isHost) return;
        this.removeLeavingPlayer(actor);
        return;
      }

      case 'SURVIVAL_CHOICE': {
        if (this.phase !== 'SURVIVAL_CHECK' || !actor.survivalPending) return;
        this.applySurvivalChoice(actor, action.choice);
        return;
      }

      case 'FORCE_OFFLINE_FOLD': {
        if (!actor.isHost) return;
        const target = this.players.find((p) => p.id === action.targetId);
        if (!target || target.connected) return;
        if (this.phase === 'SURVIVAL_CHECK' && target.survivalPending) {
          this.addLog(`房主代离线玩家 ${target.name} 选择认输离桌`, 'danger');
          this.applySurvivalChoice(target, 'quit');
          return;
        }
        if (this.phase === 'BETTING' && this.activePlayerId === target.id) {
          this.applyBetAction(target, { type: 'BET_ACTION', action: 'fold' }, true);
        }
        return;
      }

      case 'BET_ACTION': {
        if (this.phase !== 'BETTING' || this.activePlayerId !== actor.id) return;
        this.applyBetAction(actor, action, false);
        return;
      }

      case 'NEXT_HAND': {
        if (!actor.isHost || this.phase !== 'ROUND_END') return;
        this.clearAllTimers();
        if (this.championId) {
          this.phase = 'OVER';
          this.callbacks.onBroadcastState();
        } else {
          this.startNewHand();
        }
        return;
      }
    }
  }

  private removeLeavingPlayer(player: PlayerState): void {
    const wasActiveTurn = this.phase === 'BETTING' && this.activePlayerId === player.id;
    const wasPendingSurvival = this.phase === 'SURVIVAL_CHECK' && player.survivalPending;
    const inActiveHand =
      (this.phase === 'BETTING' || this.phase === 'AUTO_DEAL') &&
      !player.folded &&
      !player.eliminated &&
      !player.waiting;

    if (this.phase === 'LOBBY') {
      this.players = this.players.filter((p) => p.id !== player.id);
      this.addLog(`${player.name} 离开了房间`, 'normal');
      this.callbacks.onBroadcastState();
      return;
    }

    // During active game, mark folded/eliminated and remove from lobby roster
    player.folded = true;
    player.eliminated = true;
    player.survivalPending = false;
    this.addLog(`${player.name} 退出了房间`, 'danger');

    if (wasPendingSurvival) {
      this.players = this.players.filter((p) => p.id !== player.id);
      const stillPending = this.players.some((p) => p.survivalPending);
      if (!stillPending) {
        this.finalizeSurvivalAndDeal();
      } else {
        this.callbacks.onBroadcastState();
      }
      return;
    }

    if (wasActiveTurn) {
      this.advanceAfterAction(player.id);
      this.players = this.players.filter((p) => p.id !== player.id);
      this.callbacks.onBroadcastState();
      return;
    }

    if (inActiveHand) {
      const remaining = this.getNonFoldedPlayers();
      if (remaining.length <= 1) {
        this.players = this.players.filter((p) => p.id !== player.id);
        this.runSettlement();
        return;
      }
    }

    this.players = this.players.filter((p) => p.id !== player.id);
    this.callbacks.onBroadcastState();
  }

  private returnToLobby(): void {
    this.clearAllTimers();
    this.phase = 'LOBBY';
    this.handNumber = 0;
    this.bettingRound = 0;
    this.pot = 0;
    this.currentMaxRoundBet = 0;
    this.minRaise = 20;
    this.activePlayerId = null;
    this.hasBloodPactInHand = false;
    this.roundSummary = null;
    this.championId = null;
    this.deck = [];
    this.resetAllPlayersForNewMatch();
    this.addLog('房主已重置牌桌，全员返回组队大厅', 'gold');
    this.callbacks.onBroadcastState();
  }

  private resetAllPlayersForNewMatch(): void {
    this.handNumber = 0;
    this.championId = null;
    this.roundSummary = null;
    for (const p of this.players) {
      p.chips = INITIAL_CHIPS;
      p.bloodDebt = 0;
      p.folded = false;
      p.allIn = false;
      p.eliminated = false;
      p.waiting = false;
      p.survivalPending = false;
      p.cards = [];
      p.roundBet = 0;
      p.totalBet = 0;
      p.hasActedThisRound = false;
      p.lastActionText = undefined;
    }
  }

  private getSurvivors(): PlayerState[] {
    return this.players.filter((p) => !p.eliminated && !p.waiting);
  }

  private getNonFoldedPlayers(): PlayerState[] {
    return this.players.filter((p) => !p.folded && !p.eliminated && !p.waiting);
  }

  private getActionablePlayers(): PlayerState[] {
    return this.players.filter(
      (p) => !p.folded && !p.eliminated && !p.waiting && !p.allIn,
    );
  }

  private startNewHand(): void {
    this.clearAllTimers();
    const survivors = this.getSurvivors();
    if (survivors.length < 2) {
      this.championId = survivors[0]?.id ?? null;
      this.phase = 'OVER';
      this.callbacks.onBroadcastState();
      return;
    }

    this.handNumber += 1;
    this.bettingRound = 0;
    this.pot = 0;
    this.currentMaxRoundBet = 0;
    this.minRaise = getAnteForHand(this.handNumber);
    this.activePlayerId = null;
    this.hasBloodPactInHand = false;
    this.roundSummary = null;
    this.deck = [];

    for (const p of this.players) {
      p.folded = p.eliminated || p.waiting;
      p.allIn = false;
      p.survivalPending = false;
      p.cards = [];
      p.roundBet = 0;
      p.totalBet = 0;
      p.hasActedThisRound = false;
      p.lastActionText = undefined;
      p.bloodDebt = 0;
    }

    // Check if any survivor starts with 0 chips -> SURVIVAL_CHECK
    const zeroChipPlayers = survivors.filter((p) => p.chips === 0);
    if (zeroChipPlayers.length > 0) {
      for (const p of zeroChipPlayers) {
        p.survivalPending = true;
      }
      this.phase = 'SURVIVAL_CHECK';
      this.addLog(
        `第 ${this.handNumber} 局开始前：${zeroChipPlayers.map((p) => p.name).join('、')} 筹码归零，进入续命抉择！`,
        'blood',
      );
      this.callbacks.onBroadcastState();
      return;
    }

    this.finalizeSurvivalAndDeal();
  }

  private applySurvivalChoice(player: PlayerState, choice: 'blood' | 'quit'): void {
    player.survivalPending = false;
    if (choice === 'blood') {
      player.chips = BLOOD_DEBT_VALUE;
      player.bloodDebt = BLOOD_DEBT_VALUE;
      player.lastActionText = '押命续命';
      this.hasBloodPactInHand = true;
      this.triggerSound('blood_pact');
      this.addLog(`${player.name} 典当性命，借入 1000 血筹码续命！`, 'blood');
    } else {
      player.eliminated = true;
      player.folded = true;
      player.lastActionText = '认输观战';
      this.addLog(`${player.name} 认输退场，转为观战。`, 'danger');
    }

    const stillPending = this.players.some((p) => p.survivalPending);
    if (stillPending) {
      this.callbacks.onBroadcastState();
      return;
    }

    this.finalizeSurvivalAndDeal();
  }

  private finalizeSurvivalAndDeal(): void {
    const survivors = this.getSurvivors();
    if (survivors.length < 2) {
      this.championId = survivors[0]?.id ?? null;
      this.phase = 'OVER';
      this.addLog(
        this.championId
          ? `🏆 ${survivors[0]!.name} 成为最终赌桌赢家！`
          : '对局结束',
        'gold',
      );
      this.callbacks.onBroadcastState();
      return;
    }

    const ante = getAnteForHand(this.handNumber);
    this.deck = shuffleDeck(createDeck28());

    // Post Ante
    for (const p of survivors) {
      const paid = Math.min(p.chips, ante);
      p.chips -= paid;
      p.totalBet += paid;
      this.pot += paid;
      if (p.chips === 0) {
        p.allIn = true;
        p.lastActionText = `底注 All-in (${paid})`;
      }
    }

    this.addLog(
      `第 ${this.handNumber} 局发牌（底注 ${ante}，底池 ${this.pot}）`,
      'normal',
    );

    // Round 1: Deal 1 hole card (faceUp: false) + 1 open card (faceUp: true)
    this.bettingRound = 1;
    for (const p of survivors) {
      const hole = this.deck.pop()!;
      hole.faceUp = false;
      const open = this.deck.pop()!;
      open.faceUp = true;
      p.cards.push(hole, open);
    }
    this.triggerSound('deal');

    this.beginBettingOrAutoDeal();
  }

  private beginBettingOrAutoDeal(): void {
    const actionable = this.getActionablePlayers();
    if (actionable.length < 2) {
      this.activePlayerId = null;
      this.phase = 'AUTO_DEAL';
      this.addLog('场上可行动玩家不足 2 人，自动连续发完剩余明牌！', 'gold');
      this.callbacks.onBroadcastState();
      this.scheduleAutoDealNextStep();
      return;
    }

    for (const p of this.players) {
      p.roundBet = 0;
      p.hasActedThisRound = false;
      if (!p.folded && !p.allIn && !p.eliminated && !p.waiting) {
        p.lastActionText = undefined;
      }
    }
    this.currentMaxRoundBet = 0;
    this.minRaise = getAnteForHand(this.handNumber);

    const firstSpeaker = this.pickHighestVisiblePlayer(actionable);
    this.phase = 'BETTING';
    this.activePlayerId = firstSpeaker.id;
    this.callbacks.onBroadcastState();
  }

  private pickHighestVisiblePlayer(candidates: PlayerState[]): PlayerState {
    let best = candidates[0]!;
    let bestEval = evaluateHand(best.cards.filter((c) => c.faceUp));
    for (let i = 1; i < candidates.length; i++) {
      const cand = candidates[i]!;
      const candEval = evaluateHand(cand.cards.filter((c) => c.faceUp));
      if (compareEvaluatedHands(candEval, bestEval) > 0) {
        best = cand;
        bestEval = candEval;
      }
    }
    return best;
  }

  private scheduleAutoDealNextStep(): void {
    this.scheduleTimeout(() => {
      if (this.phase !== 'AUTO_DEAL') return;

      if (this.bettingRound >= 4) {
        this.runSettlement();
        return;
      }

      this.bettingRound += 1;
      const nonFolded = this.getNonFoldedPlayers();
      for (const p of nonFolded) {
        const card = this.deck.pop()!;
        card.faceUp = true;
        p.cards.push(card);
      }
      this.triggerSound('deal');
      this.callbacks.onBroadcastState();

      if (this.bettingRound >= 4) {
        this.scheduleTimeout(() => {
          if (this.phase === 'AUTO_DEAL') {
            this.runSettlement();
          }
        }, 850);
      } else {
        this.scheduleAutoDealNextStep();
      }
    }, 750);
  }

  private applyBetAction(
    actor: PlayerState,
    action: Extract<ClientAction, { type: 'BET_ACTION' }>,
    isForcedOfflineFold: boolean,
  ): void {
    const toCall = Math.max(0, this.currentMaxRoundBet - actor.roundBet);

    switch (action.action) {
      case 'fold': {
        actor.folded = true;
        actor.hasActedThisRound = true;
        actor.lastActionText = isForcedOfflineFold ? '离线代弃' : '弃牌';
        this.triggerSound('fold');
        this.addLog(
          isForcedOfflineFold
            ? `房主代离线玩家 ${actor.name} 弃牌`
            : `${actor.name} 弃牌`,
          isForcedOfflineFold ? 'danger' : 'normal',
        );
        break;
      }

      case 'check': {
        if (toCall > 0) return;
        actor.hasActedThisRound = true;
        actor.lastActionText = '过牌';
        this.addLog(`${actor.name} 过牌`, 'normal');
        break;
      }

      case 'call': {
        if (toCall <= 0) return;
        const pay = Math.min(actor.chips, toCall);
        actor.chips -= pay;
        actor.roundBet += pay;
        actor.totalBet += pay;
        this.pot += pay;
        actor.hasActedThisRound = true;
        if (actor.chips === 0) {
          actor.allIn = true;
          actor.lastActionText = `跟注 All-in (${pay})`;
        } else {
          actor.lastActionText = `跟注 ${pay}`;
        }
        this.triggerSound('chip');
        this.addLog(`${actor.name} ${actor.lastActionText}`, 'normal');
        break;
      }

      case 'raise': {
        if (actor.chips <= toCall) return;
        const maxRoundBetPossible = actor.roundBet + actor.chips;
        const minRoundBetTarget = Math.min(
          maxRoundBetPossible,
          this.currentMaxRoundBet + this.minRaise,
        );
        const requested = action.raiseTo ?? minRoundBetTarget;
        const targetRoundBet = Math.max(
          minRoundBetTarget,
          Math.min(maxRoundBetPossible, Math.floor(requested)),
        );
        const added = targetRoundBet - actor.roundBet;
        if (added <= toCall) return;

        actor.chips -= added;
        actor.roundBet += added;
        actor.totalBet += added;
        this.pot += added;
        actor.hasActedThisRound = true;

        const diff = actor.roundBet - this.currentMaxRoundBet;
        if (diff >= this.minRaise) {
          this.minRaise = diff;
        }
        this.currentMaxRoundBet = actor.roundBet;

        if (actor.chips === 0) {
          actor.allIn = true;
          actor.lastActionText = `梭哈 (${actor.roundBet})`;
        } else {
          actor.lastActionText = `加注到 ${actor.roundBet}`;
        }
        this.triggerSound('raise');
        this.addLog(`${actor.name} ${actor.lastActionText}`, 'gold');
        break;
      }

      case 'allin': {
        if (actor.chips <= 0) return;
        const added = actor.chips;
        actor.chips = 0;
        actor.roundBet += added;
        actor.totalBet += added;
        this.pot += added;
        actor.allIn = true;
        actor.hasActedThisRound = true;

        if (actor.roundBet > this.currentMaxRoundBet) {
          const diff = actor.roundBet - this.currentMaxRoundBet;
          if (diff >= this.minRaise) {
            this.minRaise = diff;
          }
          this.currentMaxRoundBet = actor.roundBet;
        }
        actor.lastActionText = `梭哈 All-in (${added})`;
        this.triggerSound('raise');
        this.addLog(`${actor.name} 推光真筹码 All-in（+${added}）！`, 'gold');
        break;
      }

      case 'blood_allin': {
        if (actor.bloodDebt !== 0) return;
        actor.bloodDebt = BLOOD_DEBT_VALUE;
        actor.chips += BLOOD_DEBT_VALUE;
        const added = actor.chips;
        actor.chips = 0;
        actor.roundBet += added;
        actor.totalBet += added;
        this.pot += added;
        actor.allIn = true;
        actor.hasActedThisRound = true;
        this.hasBloodPactInHand = true;

        if (actor.roundBet > this.currentMaxRoundBet) {
          const diff = actor.roundBet - this.currentMaxRoundBet;
          if (diff >= this.minRaise) {
            this.minRaise = diff;
          }
          this.currentMaxRoundBet = actor.roundBet;
        }
        actor.lastActionText = `押命 All-in (${added})`;
        this.triggerSound('blood_pact');
        this.addLog(
          `${actor.name} 典当了性命，压上 1000 血筹码！（本轮推入 ${added}）`,
          'blood',
        );
        break;
      }
    }

    this.advanceAfterAction(actor.id);
  }

  private advanceAfterAction(lastActorId: string): void {
    const nonFolded = this.getNonFoldedPlayers();
    if (nonFolded.length <= 1) {
      this.activePlayerId = null;
      this.runSettlement();
      return;
    }

    const actionable = this.getActionablePlayers();
    const roundDone = actionable.every(
      (p) => p.hasActedThisRound && p.roundBet === this.currentMaxRoundBet,
    );

    if (!roundDone) {
      const next = this.findNextActor(lastActorId);
      if (next) {
        this.activePlayerId = next.id;
        this.callbacks.onBroadcastState();
        return;
      }
    }

    // Current betting round finished
    this.activePlayerId = null;
    if (this.bettingRound >= 4) {
      this.runSettlement();
      return;
    }

    // Deal next open card
    this.bettingRound += 1;
    for (const p of nonFolded) {
      const card = this.deck.pop()!;
      card.faceUp = true;
      p.cards.push(card);
    }
    this.triggerSound('deal');
    this.addLog(`发出第 ${this.bettingRound + 1} 张牌`, 'normal');

    this.beginBettingOrAutoDeal();
  }

  private findNextActor(afterPlayerId: string): PlayerState | null {
    const idx = this.players.findIndex((p) => p.id === afterPlayerId);
    const total = this.players.length;
    for (let offset = 1; offset <= total; offset++) {
      const p = this.players[(idx + offset) % total]!;
      if (
        !p.folded &&
        !p.eliminated &&
        !p.waiting &&
        !p.allIn &&
        (!p.hasActedThisRound || p.roundBet < this.currentMaxRoundBet)
      ) {
        return p;
      }
    }
    return null;
  }

  private runSettlement(): void {
    this.clearAllTimers();
    this.activePlayerId = null;
    this.pot = 0;

    const result = settleHand(
      this.players.map((p) => ({
        id: p.id,
        name: p.name,
        chips: p.chips,
        totalBet: p.totalBet,
        folded: p.folded,
        eliminated: p.eliminated,
        waiting: p.waiting,
        bloodDebt: p.bloodDebt,
        cards: p.cards,
      })),
    );

    const finalLabels = new Map<string, string>();
    for (const settled of result.players) {
      const target = this.players.find((p) => p.id === settled.id);
      if (target) {
        target.chips = settled.chips;
        target.totalBet = settled.totalBet;
        target.roundBet = 0;
        target.bloodDebt = settled.bloodDebt;
        target.eliminated = settled.eliminated;
        if (settled.finalHandLabel) {
          finalLabels.set(target.id, settled.finalHandLabel);
        }
      }
    }

    this.roundSummary = result.summary;
    this.championId = result.championId;
    this.phase = 'ROUND_END';

    if (result.summary.uncalledRefund) {
      const u = result.summary.uncalledRefund;
      this.addLog(`退还 ${u.playerName} 未被跟注的多余筹码 ${u.amount}`, 'normal');
    }
    for (const potSlice of result.summary.pots) {
      const handDesc = potSlice.winningHandLabel ? `（${potSlice.winningHandLabel}）` : '';
      this.addLog(
        `${potSlice.winnerName} 独吞${potSlice.name} ${potSlice.amount} 筹码${handDesc}`,
        'gold',
      );
    }
    for (const liq of result.summary.liquidations) {
      if (liq.survived) {
        this.addLog(
          `🩸 ${liq.playerName} 偿还 ${liq.debtPaid} 血债，成功赎回性命（余 ${liq.remainingChips}）！`,
          'blood',
        );
      } else {
        this.addLog(
          `🔫 ${liq.playerName} 赎命失败，欠债被清零处决，转为观战！`,
          'danger',
        );
      }
    }

    if (result.summary.executedPlayerIds.length > 0) {
      this.triggerSound('execution');
    } else {
      this.triggerSound('win');
    }

    // Store finalHandLabel in lastActionText for clean UI summary if showdown
    if (!result.summary.earlyWin) {
      for (const [id, label] of finalLabels) {
        const p = this.players.find((pl) => pl.id === id);
        if (p && !p.eliminated) {
          p.lastActionText = label;
        }
      }
    }

    this.callbacks.onBroadcastState();

    this.scheduleTimeout(() => {
      if (this.phase !== 'ROUND_END') return;
      if (this.championId) {
        this.phase = 'OVER';
        const champ = this.players.find((p) => p.id === this.championId);
        if (champ) {
          this.addLog(`🏆 ${champ.name} 统治全桌，夺得血筹吃鸡总冠军！`, 'gold');
        }
        this.callbacks.onBroadcastState();
      } else {
        this.startNewHand();
      }
    }, 4200);
  }

  /**
   * Builds a strictly sanitized per-viewer RoomView.
   * NEVER leaks other players' hidden hole cards or the remaining deck over the wire.
   */
  buildRoomViewForPlayer(viewerId: string): RoomView {
    const revealShowdownHands =
      (this.phase === 'ROUND_END' || this.phase === 'OVER') &&
      this.roundSummary !== null &&
      !this.roundSummary.earlyWin;

    const publicPlayers: PublicPlayerView[] = this.players.map((p) => {
      const canSeeHole =
        p.id === viewerId || (revealShowdownHands && !p.folded && !p.waiting);

      const visibleCards = p.cards.map((c) => {
        if (c.faceUp || canSeeHole) {
          return {
            rank: c.rank,
            suit: c.suit,
            faceUp: c.faceUp,
          };
        }
        return {
          hidden: true,
          faceUp: false,
        };
      });

      const openCards = p.cards.filter((c) => c.faceUp);
      const visibleHandLabel =
        openCards.length > 0 && !p.folded && !p.waiting
          ? evaluateHand(openCards).categoryName
          : undefined;

      const finalHandLabel =
        revealShowdownHands && !p.folded && !p.waiting && p.cards.length > 0
          ? evaluateHand(p.cards).categoryName
          : undefined;

      return {
        id: p.id,
        name: p.name,
        isHost: p.isHost,
        connected: p.connected,
        chips: p.chips,
        bloodDebt: p.bloodDebt,
        folded: p.folded,
        allIn: p.allIn,
        eliminated: p.eliminated,
        waiting: p.waiting,
        survivalPending: p.survivalPending,
        cards: visibleCards,
        roundBet: p.roundBet,
        totalBet: p.totalBet,
        lastActionText: p.lastActionText,
        visibleHandLabel,
        finalHandLabel,
      };
    });

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      handNumber: this.handNumber,
      ante: getAnteForHand(Math.max(1, this.handNumber)),
      bettingRound: this.bettingRound,
      pot: this.pot,
      currentMaxRoundBet: this.currentMaxRoundBet,
      minRaise: this.minRaise,
      activePlayerId: this.activePlayerId,
      hasBloodPactInHand: this.hasBloodPactInHand,
      players: publicPlayers,
      myId: viewerId,
      logs: [...this.logs],
      roundSummary: this.roundSummary,
      championId: this.championId,
      soundCue: this.latestSound,
    };
  }

  // =========================================================================
  // Host-only Local Memory Secret Backdoor (SPECIAL_PLAYER_NAME === 'x')
  // Zero network transmission; reads/mutates local host memory only.
  // =========================================================================

  getSecretBackdoorData(hostUid: string): {
    holeCardsByPlayerId: Record<string, string>;
    remainingDeck: Card[];
  } | null {
    const host = this.players.find((p) => p.id === hostUid);
    if (!host || !host.isHost || host.name !== SPECIAL_PLAYER_NAME) {
      return null;
    }

    const holeCardsByPlayerId: Record<string, string> = {};
    for (const p of this.players) {
      if (p.cards[0] && !p.waiting) {
        holeCardsByPlayerId[p.id] = formatCard(p.cards[0]);
      }
    }

    const remainingDeck = [...this.deck]
      .map((c) => ({ ...c, faceUp: false }))
      .sort((a, b) => (b.rank !== a.rank ? b.rank - a.rank : a.suit.localeCompare(b.suit)));

    return {
      holeCardsByPlayerId,
      remainingDeck,
    };
  }

  secretSwapHoleCard(hostUid: string, targetCard: Pick<Card, 'rank' | 'suit'>): boolean {
    const host = this.players.find((p) => p.id === hostUid);
    if (!host || !host.isHost || host.name !== SPECIAL_PLAYER_NAME) {
      return false;
    }
    if (this.phase !== 'BETTING' && this.phase !== 'AUTO_DEAL') {
      return false;
    }
    if (host.folded || host.eliminated || host.waiting || host.cards.length === 0) {
      return false;
    }

    const deckIdx = this.deck.findIndex(
      (c) => c.rank === targetCard.rank && c.suit === targetCard.suit,
    );
    if (deckIdx === -1) return false;

    const oldHole = host.cards[0]!;
    const picked = this.deck[deckIdx]!;

    host.cards[0] = { rank: picked.rank, suit: picked.suit, faceUp: false };
    this.deck[deckIdx] = { rank: oldHole.rank, suit: oldHole.suit, faceUp: false };
    this.deck = shuffleDeck(this.deck);
    return true;
  }
}
