import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Coins,
  Copy,
  Crown,
  Flame,
  LogOut,
  RotateCcw,
  Skull,
  Trophy,
  UserMinus,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { SPECIAL_PLAYER_NAME } from '../game/constants';
import { RANK_LABEL, SUIT_SYMBOL } from '../game/poker';
import { Card, ClientAction, PublicPlayerView, RoomView } from '../game/types';
import { buildInviteUrl } from '../net/p2p';
import { PlayingCard } from './PlayingCard';

interface GameTableProps {
  view: RoomView;
  isHost: boolean;
  isLanOnly: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onSendAction: (action: ClientAction) => void;
  onExitLocal: () => void;
  getSecretBackdoorData: () => {
    holeCardsByPlayerId: Record<string, string>;
    remainingDeck: Card[];
  } | null;
  onSecretSwapHoleCard: (card: Pick<Card, 'rank' | 'suit'>) => boolean;
}

export const GameTable: React.FC<GameTableProps> = ({
  view,
  isHost,
  isLanOnly,
  muted,
  onToggleMute,
  onOpenRules,
  onSendAction,
  onExitLocal,
  getSecretBackdoorData,
  onSecretSwapHoleCard,
}) => {
  const [copied, setCopied] = useState(false);
  const [confirmReturnLobby, setConfirmReturnLobby] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmBloodPact, setConfirmBloodPact] = useState(false);
  const [customRaiseTo, setCustomRaiseTo] = useState<number | null>(null);

  // Host 'x' local-only secret backdoor states (never synced over network)
  const [secretDotOpen, setSecretDotOpen] = useState(false);
  const [swapPickerOpen, setSwapPickerOpen] = useState(false);

  const me = useMemo(
    () => view.players.find((p) => p.id === view.myId) ?? view.players[0]!,
    [view.players, view.myId],
  );
  const opponents = useMemo(
    () => view.players.filter((p) => p.id !== me.id && !p.waiting),
    [view.players, me.id],
  );
  const waitingSpectators = useMemo(
    () => view.players.filter((p) => p.waiting),
    [view.players],
  );

  const isSpecialHost = isHost && me.isHost && me.name === SPECIAL_PLAYER_NAME;
  const secretData =
    isSpecialHost && secretDotOpen ? getSecretBackdoorData() : null;

  const isMyTurn =
    view.phase === 'BETTING' && view.activePlayerId === me.id && !me.waiting;

  const canSecretSwap =
    isSpecialHost &&
    secretDotOpen &&
    (view.phase === 'BETTING' || view.phase === 'AUTO_DEAL') &&
    !me.folded &&
    !me.eliminated &&
    !me.waiting &&
    me.cards.length > 0;

  // Reset confirmations when turn or phase changes
  useEffect(() => {
    setConfirmBloodPact(false);
    setCustomRaiseTo(null);
  }, [view.activePlayerId, view.phase, view.bettingRound, view.handNumber]);

  useEffect(() => {
    if (!canSecretSwap) {
      setSwapPickerOpen(false);
    }
  }, [canSecretSwap]);

  const toCall = Math.max(0, view.currentMaxRoundBet - me.roundBet);
  const maxRoundBetPossible = me.roundBet + me.chips;
  const minRaiseTarget = Math.min(
    maxRoundBetPossible,
    view.currentMaxRoundBet + view.minRaise,
  );
  const canRaise = me.chips > toCall;

  // Quick raise targets (in roundBet coordinates)
  const halfPotRaiseTo = Math.min(
    maxRoundBetPossible,
    Math.max(minRaiseTarget, view.currentMaxRoundBet + Math.max(view.minRaise, Math.floor((view.pot + toCall) / 2))),
  );
  const fullPotRaiseTo = Math.min(
    maxRoundBetPossible,
    Math.max(minRaiseTarget, view.currentMaxRoundBet + Math.max(view.minRaise, view.pot + toCall)),
  );

  const effectiveSliderRaiseTo =
    customRaiseTo !== null
      ? Math.max(minRaiseTarget, Math.min(maxRoundBetPossible, customRaiseTo))
      : minRaiseTarget;

  const handleCopyInvite = async () => {
    const url = buildInviteUrl(view.roomCode, isLanOnly);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('复制下方邀请链接发送给好友：', url);
    }
  };

  const renderStatusPill = (p: PublicPlayerView) => {
    if (p.eliminated) {
      return (
        <span className="px-1.5 py-0.5 rounded bg-red-950/90 border border-red-800/60 text-[10px] text-red-400 font-bold">
          已出局
        </span>
      );
    }
    if (p.folded) {
      return (
        <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] text-stone-400">
          已弃牌
        </span>
      );
    }
    if (p.allIn) {
      return (
        <span className="px-1.5 py-0.5 rounded bg-amber-900/70 border border-amber-500/50 text-[10px] text-amber-300 font-bold">
          ALL-IN
        </span>
      );
    }
    if (p.lastActionText) {
      return (
        <span className="px-1.5 py-0.5 rounded bg-stone-800/90 text-[10px] text-amber-200">
          {p.lastActionText}
        </span>
      );
    }
    return null;
  };

  const activeOfflinePlayer = useMemo(() => {
    if (!isHost) return null;
    if (view.phase === 'BETTING' && view.activePlayerId) {
      const target = view.players.find((p) => p.id === view.activePlayerId);
      if (target && !target.isHost && !target.connected) return target;
    }
    if (view.phase === 'SURVIVAL_CHECK') {
      const target = view.players.find(
        (p) => p.survivalPending && !p.isHost && !p.connected,
      );
      if (target) return target;
    }
    return null;
  }, [isHost, view.phase, view.activePlayerId, view.players]);

  const champion = useMemo(
    () => (view.championId ? view.players.find((p) => p.id === view.championId) : null),
    [view.championId, view.players],
  );

  const executedPlayers = useMemo(() => {
    if (!view.roundSummary?.executedPlayerIds.length) return [];
    return view.roundSummary.executedPlayerIds
      .map((id) => view.players.find((p) => p.id === id))
      .filter((p): p is PublicPlayerView => Boolean(p));
  }, [view.roundSummary, view.players]);

  return (
    <div className="min-h-dvh w-full bg-[#040806] text-stone-100 flex flex-col">
      {/* Main Container: mobile-first vertical shell */}
      <div
        className={`relative flex-1 flex flex-col max-w-lg w-full mx-auto bg-[radial-gradient(circle_at_50%_40%,#0e291e_0%,#07140f_65%,#040806_100%)] border-x transition-all duration-500 ${
          view.hasBloodPactInHand
            ? 'border-red-600/80 animate-blood-border'
            : 'border-amber-900/35'
        }`}
      >
        {/* Top Bar */}
        <header className="flex items-center justify-between px-3 py-2 bg-black/55 border-b border-amber-900/35 backdrop-blur-xs z-20">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-amber-700/40 text-xs font-mono text-amber-300 hover:bg-stone-800 shrink-0"
              title="点击复制邀请链接"
            >
              <span>房 {view.roomCode}</span>
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            {view.phase !== 'LOBBY' && (
              <span className="text-[11px] text-stone-400 truncate">
                第{view.handNumber}局 · 底注{view.ante}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenRules}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-amber-800/40 text-[11px] text-amber-200 hover:bg-stone-800"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">规则</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="p-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-300 hover:text-white"
              aria-label="静音开关"
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 text-red-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-amber-300" />
              )}
            </button>

            {/* Host 'x' inconspicuous dot toggle */}
            {isSpecialHost && (
              <button
                type="button"
                onClick={() => {
                  setSecretDotOpen((prev) => {
                    const next = !prev;
                    if (!next) setSwapPickerOpen(false);
                    return next;
                  });
                }}
                aria-label="status-dot"
                className={`w-2.5 h-2.5 rounded-full transition-colors mx-0.5 ${
                  secretDotOpen
                    ? 'bg-amber-400/70 ring-1 ring-amber-300/40'
                    : 'bg-stone-700/60 hover:bg-stone-600/80'
                }`}
              />
            )}

            {/* Host Return to Lobby (available during any active phase) */}
            {isHost && view.phase !== 'LOBBY' && (
              confirmReturnLobby ? (
                <div className="flex items-center gap-1 bg-red-950/90 border border-red-600/60 rounded-lg px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReturnLobby(false);
                      onSendAction({ type: 'RETURN_TO_LOBBY' });
                    }}
                    className="text-[11px] font-bold text-red-200 px-1"
                  >
                    确认回大厅
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReturnLobby(false)}
                    className="text-[11px] text-stone-400 px-1"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReturnLobby(true)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-stone-700 text-[11px] text-stone-300 hover:text-amber-200"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>返回大厅</span>
                </button>
              )
            )}

            {/* Non-host Leave Room */}
            {!isHost && (
              confirmLeave ? (
                <div className="flex items-center gap-1 bg-red-950/90 border border-red-600/60 rounded-lg px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmLeave(false);
                      onSendAction({ type: 'LEAVE_ROOM' });
                      onExitLocal();
                    }}
                    className="text-[11px] font-bold text-red-200 px-1"
                  >
                    确认退房
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(false)}
                    className="text-[11px] text-stone-400 px-1"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmLeave(true)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-stone-700 text-[11px] text-stone-300 hover:text-red-300"
                >
                  <LogOut className="w-3 h-3" />
                  <span>退房</span>
                </button>
              )
            )}
          </div>
        </header>

        {/* Mid-game Spectator Banner */}
        {waitingSpectators.length > 0 && (
          <div className="px-3 py-1 bg-amber-950/50 border-b border-amber-800/30 text-[11px] text-amber-200 flex items-center gap-1.5">
            <span>👀 候场: {waitingSpectators.map((w) => w.name).join('、')}</span>
          </div>
        )}

        {/* ==================== LOBBY VIEW ==================== */}
        {view.phase === 'LOBBY' && (
          <div className="flex-1 flex flex-col justify-between p-4 gap-4">
            <div className="space-y-3">
              <div className="text-center py-2">
                <div className="text-xs uppercase tracking-[0.25em] text-amber-400/80">
                  组队大厅 · 房号 {view.roomCode}
                </div>
                <h2 className="text-xl font-black text-stone-100 mt-1">
                  等待赌客入座（{view.players.length}/4）
                </h2>
              </div>

              <div className="space-y-2">
                {view.players.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                      p.id === me.id
                        ? 'bg-emerald-950/50 border-amber-500/50'
                        : 'bg-black/40 border-stone-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-700 to-stone-900 border border-amber-500/50 flex items-center justify-center font-bold text-xs text-amber-100 shrink-0">
                        {p.name.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-bold truncate">
                          <span>{p.name}</span>
                          {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          {p.id === me.id && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300">
                              我
                            </span>
                          )}
                          {!p.connected && (
                            <span className="text-[10px] text-red-400 flex items-center gap-0.5">
                              <WifiOff className="w-3 h-3" /> 离线
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-stone-400">
                          初始筹码：{p.chips}
                        </div>
                      </div>
                    </div>

                    {isHost && !p.isHost && (
                      <button
                        type="button"
                        onClick={() => onSendAction({ type: 'KICK_PLAYER', targetId: p.id })}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-950/60 hover:bg-red-900 border border-red-800/60 text-xs text-red-200"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>移出</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="w-full py-2.5 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-700/40 text-xs font-semibold text-amber-200 flex items-center justify-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>
                  {copied
                    ? '已复制邀请链接！'
                    : `复制邀请链接（?room=${view.roomCode}${isLanOnly ? '&lan=1' : ''}）`}
                </span>
              </button>

              {isHost ? (
                <button
                  type="button"
                  disabled={view.players.length < 2}
                  onClick={() => onSendAction({ type: 'START_GAME' })}
                  className="w-full py-3.5 rounded-xl font-black text-base tracking-wider bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 text-stone-950 shadow-lg hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  {view.players.length < 2 ? '至少需要 2 名玩家开局' : '发牌开局'}
                </button>
              ) : (
                <div className="text-center py-3 rounded-xl bg-black/40 border border-stone-800 text-xs text-stone-400">
                  等待房主开始对局...
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== ACTIVE TABLE VIEW ==================== */}
        {view.phase !== 'LOBBY' && (
          <div className="flex-1 flex flex-col justify-between p-2.5 sm:p-3 gap-2">
            {/* Opponents Section */}
            <div
              className={`grid gap-2 ${
                opponents.length <= 1
                  ? 'grid-cols-1'
                  : opponents.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-3'
              }`}
            >
              {opponents.map((opp) => {
                const isTurn = view.activePlayerId === opp.id && view.phase === 'BETTING';
                const oppSecretHole = secretData?.holeCardsByPlayerId[opp.id];
                return (
                  <div
                    key={opp.id}
                    className={`rounded-xl p-2 border transition-all ${
                      isTurn
                        ? 'bg-amber-950/35 border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.35)]'
                        : opp.bloodDebt > 0
                          ? 'bg-red-950/30 border-red-700/60'
                          : 'bg-black/45 border-stone-800/90'
                    } ${opp.folded || opp.eliminated ? 'opacity-55' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-xs font-bold truncate text-stone-100">
                          {opp.name}
                        </span>
                        {/* Secret hole card peek ONLY for host 'x' when dot is enabled */}
                        {oppSecretHole && (
                          <span className="text-[10px] font-mono text-amber-300/75 shrink-0">
                            {oppSecretHole}
                          </span>
                        )}
                        {!opp.connected && (
                          <WifiOff className="w-3 h-3 text-red-400 shrink-0" />
                        )}
                      </div>
                      <span className="text-xs font-mono font-bold text-amber-300 shrink-0">
                        {opp.chips}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1 mt-1 min-h-[18px]">
                      <div className="flex items-center gap-1 flex-wrap">
                        {opp.bloodDebt > 0 && (
                          <span className="px-1 py-0.2 rounded bg-red-900/80 border border-red-500/60 text-[9px] text-red-200 font-bold">
                            🩸 血债{opp.bloodDebt}
                          </span>
                        )}
                        {renderStatusPill(opp)}
                      </div>
                      {opp.roundBet > 0 && (
                        <span className="text-[10px] text-amber-200/80 font-mono">
                          注 {opp.roundBet}
                        </span>
                      )}
                    </div>

                    {/* Opponent Cards */}
                    <div className="flex items-center gap-1 mt-1.5 overflow-x-auto pb-0.5">
                      {opp.cards.map((c, idx) => (
                        <PlayingCard
                          key={idx}
                          card={c}
                          size="sm"
                          isHole={idx === 0 && !c.hidden}
                        />
                      ))}
                    </div>

                    {(opp.finalHandLabel || opp.visibleHandLabel) && (
                      <div className="mt-1 text-[10px] text-emerald-300/90 font-medium truncate">
                        {opp.finalHandLabel
                          ? `摊牌：${opp.finalHandLabel}`
                          : `明牌：${opp.visibleHandLabel}`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Host Offline Rescue Button */}
            {activeOfflinePlayer && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-red-950/70 border border-red-600/60 text-xs">
                <span className="text-red-200">
                  ⚠️ 玩家 <strong className="text-white">{activeOfflinePlayer.name}</strong> 当前离线，卡住对局
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onSendAction({
                      type: 'FORCE_OFFLINE_FOLD',
                      targetId: activeOfflinePlayer.id,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-red-700 hover:bg-red-600 text-white font-bold shrink-0"
                >
                  代离线者弃牌
                </button>
              </div>
            )}

            {/* Center Felt Pot & Status */}
            <div className="flex-1 flex flex-col justify-center items-center gap-2.5 py-1">
              {/* Execution Drama Banner */}
              {view.phase === 'ROUND_END' && executedPlayers.length > 0 && (
                <div className="animate-execution w-full rounded-xl bg-gradient-to-r from-red-950 via-red-900/90 to-red-950 border-2 border-red-500 p-3 text-center shadow-[0_0_30px_rgba(220,38,38,0.6)]">
                  <div className="flex items-center justify-center gap-2 text-red-200 font-black text-base">
                    <Skull className="w-5 h-5 text-red-400" />
                    <span>左轮响起 · 血债枪决！</span>
                  </div>
                  <div className="text-xs text-red-100 mt-1">
                    {executedPlayers.map((p) => p.name).join('、')} 赎命失败，筹码清零出局！
                  </div>
                </div>
              )}

              {/* Pot Chip Display */}
              <div className="flex flex-col items-center">
                <div className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-black/65 border border-amber-500/50 shadow-[0_0_24px_rgba(245,158,11,0.18)]">
                  <Coins className="w-5 h-5 text-amber-400" />
                  <span className="text-xs text-stone-400">总底池</span>
                  <span className="text-2xl font-black font-mono text-amber-300">
                    {view.pot}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-3 text-[11px] text-stone-300">
                  <span>第 {view.bettingRound}/4 轮下注</span>
                  {view.currentMaxRoundBet > 0 && (
                    <span className="text-amber-300 font-mono">
                      本轮最高注 {view.currentMaxRoundBet}
                    </span>
                  )}
                  {view.hasBloodPactInHand && (
                    <span className="text-red-400 font-bold flex items-center gap-0.5">
                      <Flame className="w-3 h-3" /> 血契已立
                    </span>
                  )}
                </div>
              </div>

              {/* Round Summary (when ROUND_END) */}
              {view.phase === 'ROUND_END' && view.roundSummary && (
                <div className="w-full rounded-xl bg-black/75 border border-amber-600/50 p-3 space-y-1.5 text-xs">
                  {view.roundSummary.pots.map((ps, i) => (
                    <div key={i} className="flex items-center justify-between text-amber-200">
                      <span>
                        🏆 <strong>{ps.winnerName}</strong> 赢得{ps.name}
                        {ps.winningHandLabel ? `（${ps.winningHandLabel}）` : ''}
                      </span>
                      <span className="font-mono font-bold text-amber-300">+{ps.amount}</span>
                    </div>
                  ))}
                  {view.roundSummary.liquidations.map((liq) => (
                    <div
                      key={liq.playerId}
                      className={`text-[11px] ${
                        liq.survived ? 'text-emerald-300' : 'text-red-400 font-bold'
                      }`}
                    >
                      {liq.survived
                        ? `🩸 ${liq.playerName} 偿还 ${liq.debtPaid} 血债赎命成功（余 ${liq.remainingChips}）`
                        : `🔫 ${liq.playerName} 仅余 ${liq.reclaimedRemainder} 不足 1000，已被系统回收并处决`}
                    </div>
                  ))}
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => onSendAction({ type: 'NEXT_HAND' })}
                      className="w-full mt-1 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold text-xs"
                    >
                      {view.championId ? '查看冠军结算' : '立即下一局'}
                    </button>
                  )}
                </div>
              )}

              {/* Game Over Champion Card */}
              {view.phase === 'OVER' && (
                <div className="w-full rounded-2xl bg-gradient-to-b from-amber-950/70 to-black/90 border border-amber-500/70 p-4 text-center space-y-3 shadow-2xl">
                  <div className="inline-flex p-2.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300">
                    <Trophy className="w-7 h-7" />
                  </div>
                  <div>
                    <div className="text-xs text-amber-300/80 uppercase tracking-widest">
                      最终吃鸡总冠军
                    </div>
                    <div className="text-2xl font-black text-amber-200 mt-0.5">
                      {champion ? champion.name : '本桌终结'}
                    </div>
                    {champion && (
                      <div className="text-xs font-mono text-amber-400 mt-1">
                        最终筹码：{champion.chips}
                      </div>
                    )}
                  </div>

                  {isHost ? (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onSendAction({ type: 'PLAY_AGAIN' })}
                        className="py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-amber-600 to-amber-500 text-stone-950 hover:brightness-110"
                      >
                        再来一局
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendAction({ type: 'RETURN_TO_LOBBY' })}
                        className="py-2.5 rounded-xl font-bold text-sm bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-200"
                      >
                        返回大厅
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-stone-400">
                      等待房主决定「再来一局」或「返回大厅」...
                    </div>
                  )}
                </div>
              )}

              {/* Compact Log Ticker */}
              <div className="w-full rounded-xl bg-black/45 border border-stone-800/80 px-2.5 py-1.5 space-y-0.5 max-h-20 overflow-y-auto">
                {view.logs.slice(-3).map((entry) => (
                  <div
                    key={entry.id}
                    className={`text-[11px] leading-snug ${
                      entry.tone === 'blood'
                        ? 'text-red-400 font-semibold'
                        : entry.tone === 'gold'
                          ? 'text-amber-300 font-medium'
                          : entry.tone === 'danger'
                            ? 'text-rose-400'
                            : 'text-stone-400'
                    }`}
                  >
                    {entry.text}
                  </div>
                ))}
              </div>
            </div>

            {/* ==================== MY SEAT & ACTION DOCK ==================== */}
            <div
              className={`rounded-2xl p-3 border transition-all ${
                isMyTurn
                  ? 'bg-emerald-950/50 border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.25)]'
                  : 'bg-black/60 border-stone-800'
              }`}
            >
              {/* Secret Swap Floating Strip (Host 'x' only, zero network) */}
              {canSecretSwap && swapPickerOpen && secretData && (
                <div className="mb-2.5 p-2 rounded-xl bg-stone-950/95 border border-amber-500/50">
                  <div className="flex items-center justify-between text-[10px] text-amber-300/80 mb-1.5">
                    <span>牌库余牌（点击即换底牌）</span>
                    <button
                      type="button"
                      onClick={() => setSwapPickerOpen(false)}
                      className="text-stone-400 hover:text-white"
                    >
                      收起
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                    {secretData.remainingDeck.map((c) => {
                      const isRed = c.suit === 'H' || c.suit === 'D';
                      return (
                        <button
                          key={`${c.suit}-${c.rank}`}
                          type="button"
                          onClick={() => {
                            onSecretSwapHoleCard(c);
                            setSwapPickerOpen(false);
                          }}
                          className={`px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 hover:border-amber-400 text-[11px] font-mono font-bold ${
                            isRed ? 'text-red-400' : 'text-stone-200'
                          }`}
                        >
                          {SUIT_SYMBOL[c.suit]}
                          {RANK_LABEL[c.rank]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* My Info Header */}
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-sm text-white truncate">{me.name}</span>
                  {me.waiting && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-900/70 text-[10px] text-amber-200">
                      👀 候场观战中
                    </span>
                  )}
                  {me.bloodDebt > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-red-900/90 border border-red-500/70 text-[10px] text-red-200 font-bold">
                      🩸 血债 {me.bloodDebt}
                    </span>
                  )}
                  {renderStatusPill(me)}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {me.roundBet > 0 && (
                    <span className="text-[11px] font-mono text-stone-400">
                      本轮 {me.roundBet}
                    </span>
                  )}
                  <div className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-950/70 border border-amber-600/50">
                    <Coins className="w-3.5 h-3.5 text-amber-400" />
                    <span className="font-mono font-black text-sm text-amber-300">
                      {me.chips}
                    </span>
                  </div>
                </div>
              </div>

              {/* My Cards */}
              {!me.waiting && me.cards.length > 0 && (
                <div className="flex items-center justify-center gap-1.5 sm:gap-2 py-1">
                  {me.cards.map((c, idx) => (
                    <PlayingCard
                      key={idx}
                      card={c}
                      size="lg"
                      isHole={idx === 0}
                      selectable={idx === 0 && canSecretSwap}
                      selected={idx === 0 && swapPickerOpen}
                      onClick={
                        idx === 0 && canSecretSwap
                          ? () => setSwapPickerOpen((v) => !v)
                          : undefined
                      }
                    />
                  ))}
                </div>
              )}

              {/* Survival Check Action Dock */}
              {view.phase === 'SURVIVAL_CHECK' && (
                <div className="mt-3">
                  {me.survivalPending ? (
                    <div className="space-y-2">
                      <div className="text-center text-xs text-red-300 font-bold">
                        你的真筹码已归零！是否典当性命借入 1000 血筹码继续参战？
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onSendAction({ type: 'SURVIVAL_CHOICE', choice: 'blood' })
                          }
                          className="py-2.5 rounded-xl bg-gradient-to-r from-red-800 to-red-700 hover:brightness-110 border border-red-400/60 text-white font-black text-xs sm:text-sm"
                        >
                          🩸 押命续命（+1000）
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSendAction({ type: 'SURVIVAL_CHOICE', choice: 'quit' })
                          }
                          className="py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-300 font-bold text-xs sm:text-sm"
                        >
                          认输观战（出局）
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-2 text-xs text-amber-200/80">
                      等待筹码归零的玩家选择是否押命续命...
                    </div>
                  )}
                </div>
              )}

              {/* Betting Action Controls */}
              {isMyTurn && (
                <div className="mt-3 space-y-2">
                  {/* Primary Row: Check/Call & Fold */}
                  <div className="grid grid-cols-2 gap-2">
                    {toCall === 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          onSendAction({ type: 'BET_ACTION', action: 'check' })
                        }
                        className="py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 border border-emerald-500/50 text-white font-bold text-sm"
                      >
                        过牌（Check）
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onSendAction({ type: 'BET_ACTION', action: 'call' })
                        }
                        className="py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 border border-emerald-400/50 text-white font-bold text-sm"
                      >
                        {me.chips <= toCall
                          ? `全押跟注 (${me.chips})`
                          : `跟注 ${toCall}`}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onSendAction({ type: 'BET_ACTION', action: 'fold' })
                      }
                      className="py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-200 font-bold text-sm"
                    >
                      弃牌（Fold）
                    </button>
                  </div>

                  {/* Quick Raise Buttons */}
                  {canRaise && (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-4 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onSendAction({
                              type: 'BET_ACTION',
                              action: 'raise',
                              raiseTo: minRaiseTarget,
                            })
                          }
                          className="py-2 px-1 rounded-lg bg-amber-900/60 hover:bg-amber-800/80 border border-amber-600/50 text-amber-200 text-[11px] font-bold"
                        >
                          最小加注
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSendAction({
                              type: 'BET_ACTION',
                              action: 'raise',
                              raiseTo: halfPotRaiseTo,
                            })
                          }
                          className="py-2 px-1 rounded-lg bg-amber-900/60 hover:bg-amber-800/80 border border-amber-600/50 text-amber-200 text-[11px] font-bold"
                        >
                          半池
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSendAction({
                              type: 'BET_ACTION',
                              action: 'raise',
                              raiseTo: fullPotRaiseTo,
                            })
                          }
                          className="py-2 px-1 rounded-lg bg-amber-900/60 hover:bg-amber-800/80 border border-amber-600/50 text-amber-200 text-[11px] font-bold"
                        >
                          满池
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSendAction({ type: 'BET_ACTION', action: 'allin' })
                          }
                          className="py-2 px-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 text-[11px] font-black"
                        >
                          梭哈 {me.chips}
                        </button>
                      </div>

                      {maxRoundBetPossible > minRaiseTarget && (
                        <div className="flex items-center gap-2 bg-stone-900/80 rounded-xl px-2.5 py-1.5 border border-stone-800">
                          <input
                            type="range"
                            min={minRaiseTarget}
                            max={maxRoundBetPossible}
                            step={10}
                            value={effectiveSliderRaiseTo}
                            onChange={(e) => setCustomRaiseTo(Number(e.target.value))}
                            className="flex-1 accent-amber-500"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onSendAction({
                                type: 'BET_ACTION',
                                action: 'raise',
                                raiseTo: effectiveSliderRaiseTo,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-amber-500 text-stone-950 font-bold text-xs shrink-0"
                          >
                            加注到 {effectiveSliderRaiseTo}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Blood Pact All-in (only if bloodDebt === 0) */}
                  {me.bloodDebt === 0 && (
                    confirmBloodPact ? (
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmBloodPact(false);
                            onSendAction({ type: 'BET_ACTION', action: 'blood_allin' });
                          }}
                          className="col-span-2 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 border border-red-300 text-white font-black text-xs sm:text-sm animate-pulse"
                        >
                          ⚠️ 再次点击确认押命（+1000 血筹码 All-in）
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmBloodPact(false)}
                          className="py-2.5 rounded-xl bg-stone-800 border border-stone-600 text-stone-300 text-xs font-bold"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmBloodPact(true)}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-950 via-red-800 to-red-950 hover:brightness-110 border border-red-500/80 text-red-100 font-black text-xs sm:text-sm shadow-[0_0_20px_rgba(220,38,38,0.35)]"
                      >
                        🩸 推光筹码并押命（+1000 血筹码 All-in）
                      </button>
                    )
                  )}
                </div>
              )}

              {!isMyTurn && view.phase === 'BETTING' && !me.waiting && (
                <div className="mt-2 text-center text-xs text-stone-400">
                  等待{' '}
                  <strong className="text-amber-300">
                    {view.players.find((p) => p.id === view.activePlayerId)?.name ?? '...'}
                  </strong>{' '}
                  行动...
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
