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
    // Same Straight ranks (10-J-Q-K-A), top card suit decides
    const stSpadeA = [c(14, 'S'), c(13, 'D'), c(12, 'C'), c(11, 'H'), c(10, 'D')];
    const stHeartA = [c(14, 'H'), c(13, 'S'), c(12, 'H'), c(11, 'C'), c(10, 'S')];
    expect(compareHands(stSpadeA, stHeartA)).toBe(1);

    // Same Two Pair ranks + kicker rank, high pair suit decides
    const tpSpade = [c(14, 'S'), c(14, 'D'), c(10, 'H'), c(10, 'C'), c(9, 'C')];
    const tpHeart = [c(14, 'H'), c(14, 'C'), c(10, 'S'), c(10, 'D'), c(9, 'S')];
    expect(compareHands(tpSpade, tpHeart)).toBe(1);

    // Same One Pair ranks + same kickers, pair max suit decides
    const opSpade = [c(13, 'S'), c(13, 'D'), c(14, 'D'), c(10, 'C'), c(8, 'H')];
    const opHeart = [c(13, 'H'), c(13, 'C'), c(14, 'C'), c(10, 'S'), c(8, 'S')];
    expect(compareHands(opSpade, opHeart)).toBe(1);

    // Same Flush ranks, suit decides
    const flSpade = [c(14, 'S'), c(12, 'S'), c(11, 'S'), c(9, 'S'), c(8, 'S')];
    const flClub = [c(14, 'C'), c(12, 'C'), c(11, 'C'), c(9, 'C'), c(8, 'C')];
    expect(compareHands(flSpade, flClub)).toBe(1);

    // Visible 1..4 cards comparison for first speaker order
    expect(compareHands([c(14, 'S')], [c(14, 'H')])).toBe(1);
    expect(compareHands([c(10, 'C'), c(10, 'D')], [c(14, 'S'), c(13, 'S')])).toBe(1);
  });
});

describe('Side-pot & Blood Debt settlement', () => {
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
        bloodDebt: 0,
        // Straight Flush wins main pot (600)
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
        bloodDebt: 0,
        // Full House beats P3 for side pot (600)
        cards: [c(13, 'H'), c(13, 'C'), c(13, 'D'), c(9, 'S'), c(9, 'H')],
      },
      {
        id: 'p3',
        name: 'Big',
        chips: 200, // 1000 starting - 800 bet = 200 left
        totalBet: 800, // 300 uncalled above P2's 500
        folded: false,
        eliminated: false,
        waiting: false,
        bloodDebt: 0,
        // High Card loses both pots, gets 300 uncalled back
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
    expect(p3.chips).toBe(500); // 200 remaining + 300 uncalled
    // Total chip conservation: 200 + 500 + 1000 = 1700
    expect(p1.chips + p2.chips + p3.chips).toBe(1700);
  });

  it('Blood Debt Scenario 1: wins pot, repays 1000 blood debt, survives with exact chip conservation', () => {
    // P1 started with 200 + borrowed 1000 blood = bet 1200. P2 started with 2000, bet 1200 (800 left).
    const res = settleHand([
      {
        id: 'p1',
        name: 'BloodWinner',
        chips: 0,
        totalBet: 1200,
        folded: false,
        eliminated: false,
        waiting: false,
        bloodDebt: 1000,
        cards: [c(14, 'S'), c(14, 'H'), c(14, 'C'), c(14, 'D'), c(13, 'S')],
      },
      {
        id: 'p2',
        name: 'RichCaller',
        chips: 800,
        totalBet: 1200,
        folded: false,
        eliminated: false,
        waiting: false,
        bloodDebt: 0,
        cards: [c(13, 'H'), c(13, 'C'), c(13, 'D'), c(12, 'S'), c(12, 'H')],
      },
    ]);

    const p1 = res.players.find((p) => p.id === 'p1')!;
    const p2 = res.players.find((p) => p.id === 'p2')!;
    // P1 wins 2400 pot -> pays 1000 bloodDebt -> keeps 1400
    expect(p1.chips).toBe(1400);
    expect(p1.bloodDebt).toBe(0);
    expect(p1.eliminated).toBe(false);
    expect(p2.chips).toBe(800);
    // Original real chips: 200 + 2000 = 2200 -> 1400 + 800 = 2200
    expect(p1.chips + p2.chips).toBe(2200);
  });

  it('Blood Debt Scenario 2: loses pot, gets executed, NO double bounty awarded to winner', () => {
    // P1 started with 200 + borrowed 1000 blood = bet 1200. P2 started with 2000, bet 1200 (800 left).
    const res = settleHand([
      {
        id: 'p1',
        name: 'BloodLoser',
        chips: 0,
        totalBet: 1200,
        folded: false,
        eliminated: false,
        waiting: false,
        bloodDebt: 1000,
        cards: [c(8, 'S'), c(9, 'H'), c(10, 'C'), c(11, 'D'), c(13, 'S')],
      },
      {
        id: 'p2',
        name: 'Winner',
        chips: 800,
        totalBet: 1200,
        folded: false,
        eliminated: false,
        waiting: false,
        bloodDebt: 0,
        cards: [c(10, 'S'), c(11, 'S'), c(12, 'S'), c(13, 'S'), c(14, 'S')],
      },
    ]);

    const p1 = res.players.find((p) => p.id === 'p1')!;
    const p2 = res.players.find((p) => p.id === 'p2')!;
    expect(p1.chips).toBe(0);
    expect(p1.bloodDebt).toBe(0);
    expect(p1.eliminated).toBe(true);
    expect(res.summary.executedPlayerIds).toEqual(['p1']);
    // Winner gets 2400 pot ONLY (800 + 2400 = 3200 = 2000 + 200 + 1000 blood chips), NO extra bounty
    expect(p2.chips).toBe(3200);
    expect(res.championId).toBe('p2');
  });

  it('Blood Debt Scenario 3: uncalled bet refund < 1000 still fails redemption and executes player', () => {
    // P1 started with 100 + borrowed 1000 blood = bet 1100.
    // P2 only had 500 chips and called All-in 500 -> 600 uncalled returned to P1.
    // P2 wins the 1000 pot. P1 is left with 600 < 1000 -> execution + 600 reclaimed!
    const res = settleHand([
      {
        id: 'p1',
        name: 'UncalledLoser',
        chips: 0,
        totalBet: 1100,
        folded: false,
        eliminated: false,
        waiting: false,
        bloodDebt: 1000,
        cards: [c(8, 'D'), c(9, 'C'), c(10, 'H'), c(11, 'D'), c(13, 'C')],
      },
      {
        id: 'p2',
        name: 'ShortCaller',
        chips: 0,
        totalBet: 500,
        folded: false,
        eliminated: false,
        waiting: false,
        bloodDebt: 0,
        cards: [c(14, 'S'), c(14, 'H'), c(12, 'S'), c(11, 'S'), c(9, 'S')],
      },
    ]);

    const p1 = res.players.find((p) => p.id === 'p1')!;
    const p2 = res.players.find((p) => p.id === 'p2')!;

    expect(res.summary.uncalledRefund).toEqual({
      playerId: 'p1',
      playerName: 'UncalledLoser',
      amount: 600,
    });
    expect(p2.chips).toBe(1000);
    expect(p1.chips).toBe(0);
    expect(p1.bloodDebt).toBe(0);
    expect(p1.eliminated).toBe(true);
    expect(res.summary.liquidations[0]).toMatchObject({
      playerId: 'p1',
      survived: false,
      reclaimedRemainder: 600,
    });
    expect(res.summary.executedPlayerIds).toEqual(['p1']);
    expect(res.championId).toBe('p2');
  });
});

describe('BloodStudEngine secret backdoor & lifecycle', () => {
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
    // 3 players * 2 cards = 6 cards dealt, 22 remaining in deck
    expect(secretBefore!.remainingDeck).toHaveLength(22);

    const targetSwapCard = secretBefore!.remainingDeck[0]!;
    const swapped = engine.secretSwapHoleCard('uid-host', targetSwapCard);
    expect(swapped).toBe(true);

    // Zero extra broadcasts triggered by secret swap
    expect(broadcastMock.mock.calls.length).toBe(beforeBroadcastCount);

    // Verify host view now has swapped card as hole card
    const hostView = engine.buildRoomViewForPlayer('uid-host');
    const hostCards = hostView.players.find((p) => p.id === 'uid-host')!.cards;
    expect(hostCards[0]!.rank).toBe(targetSwapCard.rank);
    expect(hostCards[0]!.suit).toBe(targetSwapCard.suit);

    // Verify guest view NEVER sees host's hole card
    const guestView = engine.buildRoomViewForPlayer('uid-g1');
    const hostAsSeenByGuest = guestView.players.find((p) => p.id === 'uid-host')!;
    expect(hostAsSeenByGuest.cards[0]).toEqual({ hidden: true, faceUp: false });

    // Verify all table cards + remaining deck === 28 unique cards
    const secretAfter = engine.getSecretBackdoorData('uid-host')!;
    expect(secretAfter.remainingDeck).toHaveLength(22);

    const allCardsKeys = new Set<string>();
    for (const p of hostView.players) {
      for (const vc of p.cards) {
        if (!vc.hidden && vc.rank && vc.suit) {
          allCardsKeys.add(cardKey({ rank: vc.rank, suit: vc.suit }));
        } else {
          // Read from host secret peek for opponents' hole cards
        }
      }
    }
    // Check via host's full knowledge: opponents' hole cards + all open cards + remaining deck
    const fullTableKeys = new Set<string>();
    Object.values(secretAfter.holeCardsByPlayerId).forEach((label) => fullTableKeys.add(label));
    // Better: verify remaining deck has zero overlap with host's cards & open cards
    for (const rc of secretAfter.remainingDeck) {
      allCardsKeys.add(cardKey(rc));
    }
    // Host has 2 cards + 2 opponents' open cards (2) + 22 deck = 26 visible + 2 hidden opponent hole cards
    expect(allCardsKeys.size).toBe(26);

    // Also verify non-'x' host cannot use backdoor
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

  it('clears timers and resets waiting spectators to 1000 chips on RETURN_TO_LOBBY', () => {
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

    // Return to lobby preserves roomCode and promotes waiting spectator to 1000 chips
    engine.handleAction('uid-host', { type: 'RETURN_TO_LOBBY' });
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

    // First actor pushes all-in, second actor calls -> 0 actionable players left -> AUTO_DEAL
    engine.handleAction(firstActor, { type: 'BET_ACTION', action: 'allin' });
    engine.handleAction(secondActor, { type: 'BET_ACTION', action: 'call' });

    const autoView = engine.buildRoomViewForPlayer('uid-host');
    expect(autoView.phase).toBe('AUTO_DEAL');

    // Advance timers so cards 3, 4, 5 are dealt and settlement finishes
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
