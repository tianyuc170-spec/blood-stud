import { Card, EvaluatedHand, HandCategory, Rank, Suit } from './types';

export const SUITS: readonly Suit[] = ['S', 'H', 'C', 'D'];
export const RANKS: readonly Rank[] = [8, 9, 10, 11, 12, 13, 14];

export const SUIT_WEIGHT: Record<Suit, number> = {
  D: 1,
  C: 2,
  H: 3,
  S: 4,
};

export const SUIT_SYMBOL: Record<Suit, string> = {
  S: '♠',
  H: '♥',
  C: '♣',
  D: '♦',
};

export const RANK_LABEL: Record<Rank, string> = {
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

export const CATEGORY_NAMES: Record<HandCategory, string> = {
  [HandCategory.HIGH_CARD]: '散牌',
  [HandCategory.ONE_PAIR]: '一对',
  [HandCategory.TWO_PAIR]: '两对',
  [HandCategory.THREE_OF_A_KIND]: '三条',
  [HandCategory.STRAIGHT]: '顺子',
  [HandCategory.FLUSH]: '同花',
  [HandCategory.FULL_HOUSE]: '葫芦',
  [HandCategory.FOUR_OF_A_KIND]: '铁支',
  [HandCategory.STRAIGHT_FLUSH]: '同花顺',
};

export function createDeck28(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit, faceUp: false });
    }
  }
  return deck;
}

export function shuffleDeck(deck: Card[], rng: () => number = Math.random): Card[] {
  const copy = deck.map((c) => ({ ...c }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function formatCard(card: Pick<Card, 'rank' | 'suit'>): string {
  return `${SUIT_SYMBOL[card.suit]}${RANK_LABEL[card.rank]}`;
}

export function cardKey(card: Pick<Card, 'rank' | 'suit'>): string {
  return `${card.suit}-${card.rank}`;
}

function sortCardsDesc(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (b.rank !== a.rank) return b.rank - a.rank;
    return SUIT_WEIGHT[b.suit] - SUIT_WEIGHT[a.suit];
  });
}

interface RankGroup {
  rank: Rank;
  cards: Card[];
}

function groupByRank(sortedDesc: Card[]): RankGroup[] {
  const map = new Map<Rank, Card[]>();
  for (const c of sortedDesc) {
    const list = map.get(c.rank);
    if (list) {
      list.push(c);
    } else {
      map.set(c.rank, [c]);
    }
  }
  return [...map.entries()]
    .map(([rank, cards]) => ({ rank, cards }))
    .sort((a, b) => {
      if (b.cards.length !== a.cards.length) return b.cards.length - a.cards.length;
      return b.rank - a.rank;
    });
}

/**
 * Evaluates 1 to 5 cards in 28-card Hong Kong Five-Card Stud.
 * - Straight / Flush / Full House / Straight Flush require 5 cards.
 * - 1..4 cards (used for visible-card turn order) support High Card, One Pair,
 *   Two Pair (4 cards), Three of a Kind (3-4 cards), Four of a Kind (4 cards).
 * - Guarantees zero ties via strict suit tie-breaking (♠ > ♥ > ♣ > ♦).
 */
export function evaluateHand(cards: Card[]): EvaluatedHand {
  if (cards.length === 0 || cards.length > 5) {
    throw new Error(`evaluateHand expects 1..5 cards, got ${cards.length}`);
  }

  const sorted = sortCardsDesc(cards);
  const groups = groupByRank(sorted);

  const isFive = sorted.length === 5;
  const isFlush = isFive && sorted.every((c) => c.suit === sorted[0]!.suit);
  // Only 8-9-10-J-Q, 9-10-J-Q-K, 10-J-Q-K-A are valid straights (no A-8-9-10-J).
  const isStraight =
    isFive &&
    groups.length === 5 &&
    sorted[0]!.rank - sorted[4]!.rank === 4;

  // 1. Straight Flush
  if (isStraight && isFlush) {
    return {
      category: HandCategory.STRAIGHT_FLUSH,
      categoryName: CATEGORY_NAMES[HandCategory.STRAIGHT_FLUSH],
      scoreVector: [
        HandCategory.STRAIGHT_FLUSH,
        sorted[0]!.rank,
        SUIT_WEIGHT[sorted[0]!.suit],
      ],
    };
  }

  // 2. Four of a Kind
  if (groups[0]!.cards.length === 4) {
    const quad = groups[0]!;
    const kicker = groups[1]?.cards[0];
    return {
      category: HandCategory.FOUR_OF_A_KIND,
      categoryName: CATEGORY_NAMES[HandCategory.FOUR_OF_A_KIND],
      scoreVector: [
        HandCategory.FOUR_OF_A_KIND,
        quad.rank,
        kicker ? kicker.rank : 0,
        SUIT_WEIGHT[quad.cards[0]!.suit],
        kicker ? SUIT_WEIGHT[kicker.suit] : 0,
      ],
    };
  }

  // 3. Full House (3 + 2)
  if (isFive && groups[0]!.cards.length === 3 && groups[1]?.cards.length === 2) {
    const trips = groups[0]!;
    const pair = groups[1]!;
    return {
      category: HandCategory.FULL_HOUSE,
      categoryName: CATEGORY_NAMES[HandCategory.FULL_HOUSE],
      scoreVector: [
        HandCategory.FULL_HOUSE,
        trips.rank,
        pair.rank,
        SUIT_WEIGHT[trips.cards[0]!.suit],
        SUIT_WEIGHT[pair.cards[0]!.suit],
      ],
    };
  }

  // 4. Flush
  if (isFlush) {
    return {
      category: HandCategory.FLUSH,
      categoryName: CATEGORY_NAMES[HandCategory.FLUSH],
      scoreVector: [
        HandCategory.FLUSH,
        ...sorted.map((c) => c.rank),
        SUIT_WEIGHT[sorted[0]!.suit],
      ],
    };
  }

  // 5. Straight
  if (isStraight) {
    return {
      category: HandCategory.STRAIGHT,
      categoryName: CATEGORY_NAMES[HandCategory.STRAIGHT],
      scoreVector: [
        HandCategory.STRAIGHT,
        sorted[0]!.rank,
        ...sorted.map((c) => SUIT_WEIGHT[c.suit]),
      ],
    };
  }

  // 6. Three of a Kind
  if (groups[0]!.cards.length === 3) {
    const trips = groups[0]!;
    const kickers = groups.slice(1).flatMap((g) => g.cards);
    const kRanks = [kickers[0]?.rank ?? 0, kickers[1]?.rank ?? 0];
    const kSuits = [
      kickers[0] ? SUIT_WEIGHT[kickers[0].suit] : 0,
      kickers[1] ? SUIT_WEIGHT[kickers[1].suit] : 0,
    ];
    return {
      category: HandCategory.THREE_OF_A_KIND,
      categoryName: CATEGORY_NAMES[HandCategory.THREE_OF_A_KIND],
      scoreVector: [
        HandCategory.THREE_OF_A_KIND,
        trips.rank,
        ...kRanks,
        SUIT_WEIGHT[trips.cards[0]!.suit],
        ...kSuits,
      ],
    };
  }

  // 7. Two Pair
  if (groups[0]!.cards.length === 2 && groups[1]?.cards.length === 2) {
    const highPair = groups[0]!;
    const lowPair = groups[1]!;
    const kicker = groups[2]?.cards[0];
    return {
      category: HandCategory.TWO_PAIR,
      categoryName: CATEGORY_NAMES[HandCategory.TWO_PAIR],
      scoreVector: [
        HandCategory.TWO_PAIR,
        highPair.rank,
        lowPair.rank,
        kicker ? kicker.rank : 0,
        SUIT_WEIGHT[highPair.cards[0]!.suit],
        SUIT_WEIGHT[highPair.cards[1]!.suit],
        SUIT_WEIGHT[lowPair.cards[0]!.suit],
        SUIT_WEIGHT[lowPair.cards[1]!.suit],
        kicker ? SUIT_WEIGHT[kicker.suit] : 0,
      ],
    };
  }

  // 8. One Pair
  if (groups[0]!.cards.length === 2) {
    const pair = groups[0]!;
    const kickers = groups.slice(1).flatMap((g) => g.cards);
    const kRanks = [
      kickers[0]?.rank ?? 0,
      kickers[1]?.rank ?? 0,
      kickers[2]?.rank ?? 0,
    ];
    const kSuits = [
      kickers[0] ? SUIT_WEIGHT[kickers[0].suit] : 0,
      kickers[1] ? SUIT_WEIGHT[kickers[1].suit] : 0,
      kickers[2] ? SUIT_WEIGHT[kickers[2].suit] : 0,
    ];
    return {
      category: HandCategory.ONE_PAIR,
      categoryName: CATEGORY_NAMES[HandCategory.ONE_PAIR],
      scoreVector: [
        HandCategory.ONE_PAIR,
        pair.rank,
        ...kRanks,
        SUIT_WEIGHT[pair.cards[0]!.suit],
        SUIT_WEIGHT[pair.cards[1]!.suit],
        ...kSuits,
      ],
    };
  }

  // 9. High Card
  const ranksPadded = [0, 1, 2, 3, 4].map((i) => sorted[i]?.rank ?? 0);
  const suitsPadded = [0, 1, 2, 3, 4].map((i) =>
    sorted[i] ? SUIT_WEIGHT[sorted[i]!.suit] : 0,
  );
  return {
    category: HandCategory.HIGH_CARD,
    categoryName: CATEGORY_NAMES[HandCategory.HIGH_CARD],
    scoreVector: [HandCategory.HIGH_CARD, ...ranksPadded, ...suitsPadded],
  };
}

export function compareEvaluatedHands(a: EvaluatedHand, b: EvaluatedHand): number {
  const len = Math.max(a.scoreVector.length, b.scoreVector.length);
  for (let i = 0; i < len; i++) {
    const va = a.scoreVector[i] ?? 0;
    const vb = b.scoreVector[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export function compareHands(cardsA: Card[], cardsB: Card[]): number {
  return compareEvaluatedHands(evaluateHand(cardsA), evaluateHand(cardsB));
}
