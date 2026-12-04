import { describe, expect, it, vi } from 'vitest';
import { SPECIAL_PLAYER_NAME } from '../constants';
import { BloodStudEngine } from '../engine';
import {
  cardKey,
  compareHands,
  createDeck28,
  evaluateHand,
} from '../poker';
import { settleHand } from '../settlement';
import { Card, HandCategory, Rank, Suit } from '../types';

const c = (rank: Rank, suit: Suit, faceUp = true): Card => ({ rank, suit, faceUp });

describe('28-card Hong Kong Stud poker evaluator', () => {
  it('creates exactly 28 unique cards (8..A across 4 suits)', () => {
    const deck = createDeck28();
    expect(deck).toHaveLength(28);
    const keys = new Set(deck.map(cardKey));
    expect(keys.size).toBe(28);
  });

  it('orders all 9 hand categories strictly from Straight Flush down to High Card', () => {
    const straightFlush = [c(10, 'S'), c(11, 'S'), c(12, 'S'), c(13, 'S'), c(14, 'S')];
    const fourOfAKind = [c(14, 'S'), c(14, 'H'), c(14, 'C'), c(14, 'D'), c(8, 'S')];
    const fullHouse = [c(13, 'S'), c(13, 'H'), c(13, 'C'), c(10, 'S'), c(10, 'D')];
    const flush = [c(14, 'H'), c(12, 'H'), c(11, 'H'), c(9, 'H'), c(8, 'H')];
    const straight = [c(8, 'S'), c(9, 'H'), c(10, 'C'), c(11, 'D'), c(12, 'S')];
    const threeOfAKind = [c(12, 'S'), c(12, 'H'), c(12, 'C'), c(14, 'D'), c(9, 'S')];
    const twoPair = [c(13, 'S'), c(13, 'D'), c(10, 'H'), c(10, 'C'), c(14, 'S')];
    const onePair = [c(14, 'S'), c(14, 'C'), c(13, 'H'), c(11, 'D'), c(8, 'S')];
    const highCard = [c(14, 'S'), c(13, 'H'), c(11, 'C'), c(9, 'D'), c(8, 'S')];

    const hands = [
      { name: 'SF', cards: straightFlush, cat: HandCategory.STRAIGHT_FLUSH },
      { name: '4K', cards: fourOfAKind, cat: HandCategory.FOUR_OF_A_KIND },
      { name: 'FH', cards: fullHouse, cat: HandCategory.FULL_HOUSE },
      { name: 'FL', cards: flush, cat: HandCategory.FLUSH },
      { name: 'ST', cards: straight, cat: HandCategory.STRAIGHT },
      { name: '3K', cards: threeOfAKind, cat: HandCategory.THREE_OF_A_KIND },
      { name: '2P', cards: twoPair, cat: HandCategory.TWO_PAIR },
      { name: '1P', cards: onePair, cat: HandCategory.ONE_PAIR },
      { name: 'HC', cards: highCard, cat: HandCategory.HIGH_CARD },
    ];

    for (let i = 0; i < hands.length; i++) {
      expect(evaluateHand(hands[i]!.cards).category).toBe(hands[i]!.cat);
      for (let j = i + 1; j < hands.length; j++) {
        expect(compareHands(hands[i]!.cards, hands[j]!.cards)).toBe(1);
        expect(compareHands(hands[j]!.cards, hands[i]!.cards)).toBe(-1);
      }
    }
  });

  it('rejects A-8-9-10-J as a Straight (recognizes only 8-Q, 9-K, 10-A)', () => {
    const fakeWrap = [c(14, 'S'), c(8, 'H'), c(9, 'C'), c(10, 'D'), c(11, 'S')];
    const fakeWrapSuited = [c(14, 'S'), c(8, 'S'), c(9, 'S'), c(10, 'S'), c(11, 'S')];
    const validLowStraight = [c(8, 'D'), c(9, 'D'), c(10, 'H'), c(11, 'C'), c(12, 'D')];

    expect(evaluateHand(fakeWrap).category).toBe(HandCategory.HIGH_CARD);
    expect(evaluateHand(fakeWrapSuited).category).toBe(HandCategory.FLUSH);
    expect(evaluateHand(validLowStraight).category).toBe(HandCategory.STRAIGHT);
    expect(compareHands(validLowStraight, fakeWrap)).toBe(1);
  });

  it('guarantees zero ties via suit tie-breaking (♠ > ♥ > ♣ > ♦)', () => {
    const stSpadeA = [c(14, 'S'), c(13, 'D'), c(12, 'C'), c(11, 'H'), c(10, 'D')];
    const stHeartA = [c(14, 'H'), c(13, 'S'), c(12, 'H'), c(11, 'C'), c(10, 'S')];
    expect(compareHands(stSpadeA, stHeartA)).toBe(1);

    const tpSpade = [c(14, 'S'), c(14, 'D'), c(10, 'H'), c(10, 'C'), c(9, 'C')];
    const tpHeart = [c(14, 'H'), c(14, 'C'), c(10, 'S'), c(10, 'D'), c(9, 'S')];
    expect(compareHands(tpSpade, tpHeart)).toBe(1);

    const opSpade = [c(13, 'S'), c(13, 'D'), c(14, 'D'), c(10, 'C'), c(8, 'H')];
    const opHeart = [c(13, 'H'), c(13, 'C'), c(14, 'C'), c(10, 'S'), c(8, 'S')];
    expect(compareHands(opSpade, opHeart)).toBe(1);

    const flSpade = [c(14, 'S'), c(12, 'S'), c(11, 'S'), c(9, 'S'), c(8, 'S')];
    const flClub = [c(14, 'C'), c(12, 'C'), c(11, 'C'), c(9, 'C'), c(8, 'C')];
    expect(compareHands(flSpade, flClub)).toBe(1);

    expect(compareHands([c(14, 'S')], [c(14, 'H')])).toBe(1);
    expect(compareHands([c(10, 'C'), c(10, 'D')], [c(14, 'S'), c(13, 'S')])).toBe(1);
  });
});

describe('Traditional Five-Card Stud side-pot & zero-chip elimination settlement', () => {
  it('splits main pot, side pot, and uncalled bet across 3 different all-in stacks', () => {
    const res = settleHand([
      {
        id: 'p1',
        name: 'Short',
        chips: 0,
        totalBet: 200,
        folded: false,
        eliminated: false,
        waiting: false,
        cards: [c(10, 'S'), c(11, 'S'), c(12, 'S'), c(13, 'S'), c(14, 'S')],
      },
      {
        id: 'p2',
        name: 'Medium',
        chips: 0,
        totalBet: 500,
        folded: false,
        eliminated: false,
        waiting: false,
        cards: [c(13, 'H'), c(13, 'C'), c(13, 'D'), c(9, 'S'), c(9, 'H')],
      },
      {
        id: 'p3',
        name: 'Big',
        chips: 200,
        totalBet: 800,
        folded: false,
        eliminated: false,
        waiting: false,
        cards: [c(14, 'D'), c(12, 'C'), c(10, 'D'), c(9, 'C'), c(8, 'H')],
      },
    ]);

    expect(res.summary.uncalledRefund).toEqual({
      playerId: 'p3',
      playerName: 'Big',
      amount: 300,
    });
    expect(res.summary.pots).toHaveLength(2);
    expect(res.summary.pots[0]).toMatchObject({ name: '主池', amount: 600, winnerId: 'p1' });
    expect(res.summary.pots[1]).toMatchObject({ name: '边池 1', amount: 600, winnerId: 'p2' });

    const p1 = res.players.find((p) => p.id === 'p1')!;
    const p2 = res.players.find((p) => p.id === 'p2')!;
    const p3 = res.players.find((p) => p.id === 'p3')!;
    expect(p1.chips).toBe(600);
    expect(p2.chips).toBe(600);
    expect(p3.chips).toBe(500);
    expect(res.summary.newlyEliminatedIds).toEqual([]);
    expect(res.championId).toBeNull();
    expect(p1.chips + p2.chips + p3.chips).toBe(1700);
  });

  it('records newlyEliminatedIds accurately for single & multi-player bustouts without repeating old spectators', () => {
    // Hand 1: p1 and p2 both go all-in for 1000 and lose to p3 -> both newly eliminated
    const hand1 = settleHand([
      {
        id: 'p1',
        name: 'BustA',
        chips: 0,
        totalBet: 1000,
        folded: false,
        eliminated: false,
        waiting: false,
        cards: [c(8, 'S'), c(9, 'H'), c(10, 'C'), c(11, 'D'), c(13, 'S')],
      },
      {
        id: 'p2',
        name: 'BustB',
        chips: 0,
        totalBet: 1000,
        folded: false,
        eliminated: false,
        waiting: false,
        cards: [c(9, 'S'), c(9, 'C'), c(11, 'H'), c(12, 'D'), c(14, 'C')],
      },
      {
        id: 'p3',
        name: 'Victor',
        chips: 500,
        totalBet: 1000,
        folded: false,
        eliminated: false,
        waiting: false,
        cards: [c(10, 'S'), c(11, 'S'), c(12, 'S'), c(13, 'S'), c(14, 'S')],
      },
      {
        id: 'p4',
        name: 'SideSurvivor',
        chips: 1000,
        totalBet: 0,
        folded: true,
        eliminated: false,
        waiting: false,
        cards: [],
      },
    ]);

    expect(hand1.summary.newlyEliminatedIds).toEqual(['p1', 'p2']);
    expect(hand1.players.find((p) => p.id === 'p1')!.eliminated).toBe(true);
    expect(hand1.players.find((p) => p.id === 'p2')!.eliminated).toBe(true);
    expect(hand1.championId).toBeNull();

    // Hand 2: p1 & p2 are already eliminated spectators; now p4 busts out -> ONLY p4 in newlyEliminatedIds, p3 becomes champion
    const hand2 = settleHand([
      {
        id: 'p1',
        name: 'BustA',
        chips: 0,
        totalBet: 0,
        folded: true,
        eliminated: true,
        waiting: false,
        cards: [],
      },
      {
        id: 'p2',
        name: 'BustB',
        chips: 0,
        totalBet: 0,
        folded: true,
        eliminated: true,
        waiting: false,
        cards: [],
      },
      {
        id: 'p3',
        name: 'Victor',
        chips: 2500,
        totalBet: 1000,
        folded: false,
        eliminated: false,
        waiting: false,
        cards: [c(14, 'S'), c(14, 'H'), c(14, 'C'), c(14, 'D'), c(13, 'S')],
      },
      {
        id: 'p4',
        name: 'SideSurvivor',
        chips: 0,
        totalBet: 1000,
        folded: false,
        eliminated: false,
        waiting: false,
        cards: [c(13, 'H'), c(13, 'C'), c(13, 'D'), c(12, 'S'), c(12, 'H')],
      },
    ]);

    expect(hand2.summary.newlyEliminatedIds).toEqual(['p4']);
    expect(hand2.championId).toBe('p3');
  });
});

describe('Five-Card Stud engine lifecycle, elimination to OVER & secret backdoor', () => {
  it('transitions to OVER champion when eliminating down to 1 survivor and revives on PLAY_AGAIN / RETURN_TO_LOBBY', () => {
    vi.useFakeTimers();
    const engine = new BloodStudEngine('4321', 'uid-host', 'peer-host', '高进', {
      onBroadcastState: vi.fn(),
      onKickPeer: vi.fn(),
    });
    engine.handleHello('uid-g1', 'peer-g1', '陈小刀');
    engine.handleAction('uid-host', { type: 'START_GAME' });

    const startView = engine.buildRoomViewForPlayer('uid-host');
    const first = startView.activePlayerId!;
    const second = first === 'uid-host' ? 'uid-g1' : 'uid-host';

    // Both push all-in -> auto-deal -> showdown -> loser has 0 chips and is executed
    engine.handleAction(first, { type: 'BET_ACTION', action: 'allin' });
    engine.handleAction(second, { type: 'BET_ACTION', action: 'call' });

    vi.advanceTimersByTime(4000);
    const roundEndView = engine.buildRoomViewForPlayer('uid-host');
    expect(roundEndView.phase).toBe('ROUND_END');
    expect(roundEndView.newlyEliminatedIds).toHaveLength(1);
    expect(roundEndView.championId).toBeTruthy();

    const loserId = roundEndView.newlyEliminatedIds[0]!;
    expect(roundEndView.players.find((p) => p.id === loserId)!.eliminated).toBe(true);
    expect(roundEndView.players.find((p) => p.id === loserId)!.chips).toBe(0);

    // After execution drama hold (~4.5s), transitions to OVER
    vi.advanceTimersByTime(4600);
    const overView = engine.buildRoomViewForPlayer('uid-host');
    expect(overView.phase).toBe('OVER');
    expect(overView.championId).toBeTruthy();

    // PLAY_AGAIN revives executed player with 1000 chips (minus 20 ante = 980)
    engine.handleAction('uid-host', { type: 'PLAY_AGAIN' });
    const rematchView = engine.buildRoomViewForPlayer('uid-host');
    expect(rematchView.phase).toBe('BETTING');
    expect(rematchView.newlyEliminatedIds).toEqual([]);
    expect(rematchView.players.find((p) => p.id === loserId)!.eliminated).toBe(false);
    expect(rematchView.players.find((p) => p.id === loserId)!.chips).toBe(980);

    engine.destroy();
    vi.useRealTimers();
  });

  it('keeps 28 unique cards with zero duplicates after host "x" swaps hole card, with zero network leak', () => {
    vi.useFakeTimers();
    const broadcastMock = vi.fn();
    const engine = new BloodStudEngine('8888', 'uid-host', 'peer-host', SPECIAL_PLAYER_NAME, {
      onBroadcastState: broadcastMock,
      onKickPeer: vi.fn(),
    });

    engine.handleHello('uid-g1', 'peer-g1', '高进');
    engine.handleHello('uid-g2', 'peer-g2', '刀仔');
    engine.handleAction('uid-host', { type: 'START_GAME' });

    const beforeBroadcastCount = broadcastMock.mock.calls.length;
    const secretBefore = engine.getSecretBackdoorData('uid-host');
    expect(secretBefore).not.toBeNull();
    expect(secretBefore!.remainingDeck).toHaveLength(22);

    const targetSwapCard = secretBefore!.remainingDeck[0]!;
    const swapped = engine.secretSwapHoleCard('uid-host', targetSwapCard);
    expect(swapped).toBe(true);
    expect(broadcastMock.mock.calls.length).toBe(beforeBroadcastCount);

    const hostView = engine.buildRoomViewForPlayer('uid-host');
    const hostCards = hostView.players.find((p) => p.id === 'uid-host')!.cards;
    expect(hostCards[0]!.rank).toBe(targetSwapCard.rank);
    expect(hostCards[0]!.suit).toBe(targetSwapCard.suit);

    const guestView = engine.buildRoomViewForPlayer('uid-g1');
    const hostAsSeenByGuest = guestView.players.find((p) => p.id === 'uid-host')!;
    expect(hostAsSeenByGuest.cards[0]).toEqual({ hidden: true, faceUp: false });

    const secretAfter = engine.getSecretBackdoorData('uid-host')!;
    expect(secretAfter.remainingDeck).toHaveLength(22);

    const allCardsKeys = new Set<string>();
    for (const p of hostView.players) {
      for (const vc of p.cards) {
        if (!vc.hidden && vc.rank && vc.suit) {
          allCardsKeys.add(cardKey({ rank: vc.rank, suit: vc.suit }));
        }
      }
    }
    for (const rc of secretAfter.remainingDeck) {
      allCardsKeys.add(cardKey(rc));
    }
    expect(allCardsKeys.size).toBe(26);

    const normalEngine = new BloodStudEngine('7777', 'uid-h2', 'peer-h2', 'X', {
      onBroadcastState: vi.fn(),
      onKickPeer: vi.fn(),
    });
    normalEngine.handleHello('uid-g3', 'peer-g3', '陈小刀');
    normalEngine.handleAction('uid-h2', { type: 'START_GAME' });
    expect(normalEngine.getSecretBackdoorData('uid-h2')).toBeNull();
    expect(normalEngine.secretSwapHoleCard('uid-h2', c(14, 'S'))).toBe(false);

    engine.destroy();
    normalEngine.destroy();
    vi.useRealTimers();
  });

  it('clears ROUND_END execution timers and resets waiting spectators to 1000 chips on RETURN_TO_LOBBY', () => {
    vi.useFakeTimers();
    const engine = new BloodStudEngine('1234', 'uid-host', 'peer-host', '高进', {
      onBroadcastState: vi.fn(),
      onKickPeer: vi.fn(),
    });
    engine.handleHello('uid-g1', 'peer-g1', '龙五');
    engine.handleAction('uid-host', { type: 'START_GAME' });

    // Mid-game joiner becomes waiting spectator
    engine.handleHello('uid-spec', 'peer-spec', '阿星');
    let view = engine.buildRoomViewForPlayer('uid-spec');
    const spec = view.players.find((p) => p.id === 'uid-spec')!;
    expect(spec.waiting).toBe(true);
    expect(spec.chips).toBe(0);

    // Push all-in to reach ROUND_END with execution timer armed
    const first = view.activePlayerId!;
    const second = first === 'uid-host' ? 'uid-g1' : 'uid-host';
    engine.handleAction(first, { type: 'BET_ACTION', action: 'allin' });
    engine.handleAction(second, { type: 'BET_ACTION', action: 'call' });
    vi.advanceTimersByTime(4000);
    expect(engine.buildRoomViewForPlayer('uid-host').phase).toBe('ROUND_END');

    // Return to lobby cancels pending OVER/next-hand timers & revives all to 1000 chips
    engine.handleAction('uid-host', { type: 'RETURN_TO_LOBBY' });
    vi.advanceTimersByTime(10000);

    view = engine.buildRoomViewForPlayer('uid-spec');
    expect(view.roomCode).toBe('1234');
    expect(view.phase).toBe('LOBBY');
    expect(view.players.find((p) => p.id === 'uid-spec')!).toMatchObject({
      waiting: false,
      chips: 1000,
    });

    engine.destroy();
    vi.useRealTimers();
  });

  it('auto-deals remaining open cards to showdown when fewer than 2 actionable players remain', () => {
    vi.useFakeTimers();
    const engine = new BloodStudEngine('5678', 'uid-host', 'peer-host', '高进', {
      onBroadcastState: vi.fn(),
      onKickPeer: vi.fn(),
    });
    engine.handleHello('uid-g1', 'peer-g1', '陈小刀');
    engine.handleAction('uid-host', { type: 'START_GAME' });

    const initialView = engine.buildRoomViewForPlayer('uid-host');
    const firstActor = initialView.activePlayerId!;
    const secondActor = firstActor === 'uid-host' ? 'uid-g1' : 'uid-host';

    engine.handleAction(firstActor, { type: 'BET_ACTION', action: 'allin' });
    engine.handleAction(secondActor, { type: 'BET_ACTION', action: 'call' });

    const autoView = engine.buildRoomViewForPlayer('uid-host');
    expect(autoView.phase).toBe('AUTO_DEAL');

    vi.advanceTimersByTime(5000);
    const endView = engine.buildRoomViewForPlayer('uid-host');
    expect(endView.phase).toBe('ROUND_END');
    expect(endView.roundSummary).not.toBeNull();
    expect(endView.players.every((p) => p.cards.length === 5)).toBe(true);

    engine.destroy();
    vi.useRealTimers();
  });

  it('allows host to force-fold an offline player whose turn is blocking the table', () => {
    vi.useFakeTimers();
    const engine = new BloodStudEngine('9999', 'uid-host', 'peer-host', '高进', {
      onBroadcastState: vi.fn(),
      onKickPeer: vi.fn(),
    });
    engine.handleHello('uid-g1', 'peer-g1', '龙五');
    engine.handleHello('uid-g2', 'peer-g2', '阿星');
    engine.handleAction('uid-host', { type: 'START_GAME' });

    let view = engine.buildRoomViewForPlayer('uid-host');
    let activeId = view.activePlayerId!;
    if (activeId === 'uid-host') {
      engine.handleAction('uid-host', { type: 'BET_ACTION', action: 'check' });
      view = engine.buildRoomViewForPlayer('uid-host');
      activeId = view.activePlayerId!;
    }

    const activePeerId = activeId === 'uid-g1' ? 'peer-g1' : 'peer-g2';
    engine.handleDisconnect(activePeerId);
    engine.handleAction('uid-host', { type: 'FORCE_OFFLINE_FOLD', targetId: activeId });

    const afterView = engine.buildRoomViewForPlayer('uid-host');
    expect(afterView.players.find((p) => p.id === activeId)!.folded).toBe(true);
    expect(afterView.activePlayerId).not.toBe(activeId);

    engine.destroy();
    vi.useRealTimers();
  });
});
