import { evaluateHand, compareEvaluatedHands } from './poker';
import {
  BloodLiquidationResult,
  Card,
  PotSliceView,
  RoundSummary,
} from './types';

export interface SettlePlayerInput {
  id: string;
  name: string;
  chips: number;
  totalBet: number;
  folded: boolean;
  eliminated: boolean;
  waiting: boolean;
  bloodDebt: number;
  cards: Card[];
}

export interface SettlePlayerOutput extends SettlePlayerInput {
  finalHandLabel?: string;
}

export interface SettlementOutput {
  players: SettlePlayerOutput[];
  summary: RoundSummary;
  championId: string | null;
}

/**
 * Pure settlement function for a single hand of Blood Stud:
 * 1. Refunds any uncalled bet above the second-highest contributor.
 * 2. Splits remaining contributions into main pot & side pots; awards each pot
 *    to the unique highest-ranked eligible player (zero ties, no extra bounty).
 * 3. Liquidates bloodDebt: if chips >= bloodDebt, deducts debt and survives;
 *    otherwise zeroes chips (system reclaims remainder) and eliminates player.
 * 4. Checks if only 1 surviving player remains (champion).
 */
export function settleHand(inputs: SettlePlayerInput[]): SettlementOutput {
  const players: SettlePlayerOutput[] = inputs.map((p) => ({
    ...p,
    cards: p.cards.map((c) => ({ ...c })),
  }));

  const activeNonFolded = players.filter(
    (p) => !p.folded && !p.eliminated && !p.waiting,
  );
  const earlyWin = activeNonFolded.length === 1;

  // Step 1: Refund uncalled bet (strictly highest totalBet minus second-highest)
  let uncalledRefund: RoundSummary['uncalledRefund'];
  const contributors = players.filter((p) => p.totalBet > 0);
  if (contributors.length >= 2) {
    const sortedByBet = [...contributors].sort((a, b) => b.totalBet - a.totalBet);
    const top = sortedByBet[0]!;
    const second = sortedByBet[1]!;
    if (top.totalBet > second.totalBet) {
      const refundAmount = top.totalBet - second.totalBet;
      top.totalBet -= refundAmount;
      top.chips += refundAmount;
      uncalledRefund = {
        playerId: top.id,
        playerName: top.name,
        amount: refundAmount,
      };
    }
  } else if (contributors.length === 1) {
    // Only 1 contributor (e.g. everyone else had 0 chips/folded)
    const sole = contributors[0]!;
    const refundAmount = sole.totalBet;
    sole.totalBet = 0;
    sole.chips += refundAmount;
    uncalledRefund = {
      playerId: sole.id,
      playerName: sole.name,
      amount: refundAmount,
    };
  }

  // Evaluate 5-card hands for showdown if > 1 active non-folded player
  const evaluatedMap = new Map<string, ReturnType<typeof evaluateHand>>();
  if (!earlyWin) {
    for (const p of activeNonFolded) {
      if (p.cards.length > 0) {
        const evalResult = evaluateHand(p.cards);
        evaluatedMap.set(p.id, evalResult);
        p.finalHandLabel = evalResult.categoryName;
      }
    }
  }

  // Step 2: Split main pot & side pots
  const levels = Array.from(
    new Set(
      activeNonFolded
        .map((p) => p.totalBet)
        .filter((bet) => bet > 0),
    ),
  ).sort((a, b) => a - b);

  interface RawSlice {
    amount: number;
    eligibleIds: string[];
  }

  const rawSlices: RawSlice[] = [];
  let prevLevel = 0;

  for (const level of levels) {
    let sliceAmount = 0;
    for (const p of players) {
      if (p.totalBet > prevLevel) {
        sliceAmount += Math.min(p.totalBet, level) - prevLevel;
      }
    }
    const eligibleIds = activeNonFolded
      .filter((p) => p.totalBet >= level)
      .map((p) => p.id);

    if (sliceAmount > 0 && eligibleIds.length > 0) {
      const prevSlice = rawSlices[rawSlices.length - 1];
      if (
        prevSlice &&
        prevSlice.eligibleIds.length === eligibleIds.length &&
        prevSlice.eligibleIds.every((id, idx) => id === eligibleIds[idx])
      ) {
        prevSlice.amount += sliceAmount;
      } else {
        rawSlices.push({ amount: sliceAmount, eligibleIds });
      }
    }
    prevLevel = level;
  }

  // Defensive capture of any dead money above max active non-folded level
  if (rawSlices.length > 0) {
    let leftover = 0;
    for (const p of players) {
      if (p.totalBet > prevLevel) {
        leftover += p.totalBet - prevLevel;
      }
    }
    if (leftover > 0) {
      rawSlices[rawSlices.length - 1]!.amount += leftover;
    }
  }

  const pots: PotSliceView[] = [];
  rawSlices.forEach((slice, idx) => {
    const potName = idx === 0 ? '主池' : `边池 ${idx}`;
    let winner = players.find((p) => p.id === slice.eligibleIds[0])!;

    if (!earlyWin && slice.eligibleIds.length > 1) {
      for (let i = 1; i < slice.eligibleIds.length; i++) {
        const candidate = players.find((p) => p.id === slice.eligibleIds[i])!;
        const candEval = evaluatedMap.get(candidate.id);
        const winEval = evaluatedMap.get(winner.id);
        if (candEval && winEval && compareEvaluatedHands(candEval, winEval) > 0) {
          winner = candidate;
        }
      }
    }

    winner.chips += slice.amount;
    pots.push({
      name: potName,
      amount: slice.amount,
      winnerId: winner.id,
      winnerName: winner.name,
      winningHandLabel: earlyWin ? undefined : evaluatedMap.get(winner.id)?.categoryName,
    });
  });

  // Reset totalBet for next hand clarity (already moved into chips/pots)
  for (const p of players) {
    p.totalBet = 0;
  }

  // Step 3: Blood Debt Liquidation (strictly after pots are awarded)
  const liquidations: BloodLiquidationResult[] = [];
  const executedPlayerIds: string[] = [];

  for (const p of players) {
    if (p.bloodDebt > 0) {
      if (p.chips >= p.bloodDebt) {
        const debtPaid = p.bloodDebt;
        p.chips -= debtPaid;
        p.bloodDebt = 0;
        liquidations.push({
          playerId: p.id,
          playerName: p.name,
          survived: true,
          debtPaid,
          reclaimedRemainder: 0,
          remainingChips: p.chips,
        });
      } else {
        const reclaimedRemainder = p.chips;
        p.chips = 0;
        p.bloodDebt = 0;
        p.eliminated = true;
        executedPlayerIds.push(p.id);
        liquidations.push({
          playerId: p.id,
          playerName: p.name,
          survived: false,
          debtPaid: reclaimedRemainder,
          reclaimedRemainder,
          remainingChips: 0,
        });
      }
    }
  }

  // Step 4: Champion check
  const survivors = players.filter((p) => !p.eliminated && !p.waiting);
  const championId = survivors.length === 1 ? survivors[0]!.id : null;

  return {
    players,
    summary: {
      earlyWin,
      pots,
      uncalledRefund,
      liquidations,
      executedPlayerIds,
    },
    championId,
  };
}
