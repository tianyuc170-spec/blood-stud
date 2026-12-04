export type Suit = 'S' | 'H' | 'C' | 'D';
export type Rank = 8 | 9 | 10 | 11 | 12 | 13 | 14; // 11=J, 12=Q, 13=K, 14=A

export interface Card {
  rank: Rank;
  suit: Suit;
  faceUp: boolean;
}

export interface VisibleCard {
  hidden?: boolean;
  rank?: Rank;
  suit?: Suit;
  faceUp: boolean;
}

export enum HandCategory {
  HIGH_CARD = 0,
  ONE_PAIR = 1,
  TWO_PAIR = 2,
  THREE_OF_A_KIND = 3,
  STRAIGHT = 4,
  FLUSH = 5,
  FULL_HOUSE = 6,
  FOUR_OF_A_KIND = 7,
  STRAIGHT_FLUSH = 8,
}

export interface EvaluatedHand {
  category: HandCategory;
  categoryName: string;
  /** Lexicographically comparable vector: [category, ...keyRanksAndSuits] */
  scoreVector: number[];
}

export type GamePhase =
  | 'LOBBY'
  | 'SURVIVAL_CHECK'
  | 'BETTING'
  | 'AUTO_DEAL'
  | 'ROUND_END'
  | 'OVER';

export type SoundCue =
  | 'deal'
  | 'chip'
  | 'raise'
  | 'blood_pact'
  | 'execution'
  | 'fold'
  | 'win';

export interface PlayerState {
  id: string;
  peerId: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  chips: number;
  bloodDebt: number; // 0 or 1000
  folded: boolean;
  allIn: boolean;
  eliminated: boolean;
  waiting: boolean; // mid-game joiner waiting for next match / lobby
  survivalPending: boolean;
  cards: Card[];
  roundBet: number;
  totalBet: number;
  hasActedThisRound: boolean;
  lastActionText?: string;
}

export interface PublicPlayerView {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  chips: number;
  bloodDebt: number;
  folded: boolean;
  allIn: boolean;
  eliminated: boolean;
  waiting: boolean;
  survivalPending: boolean;
  cards: VisibleCard[];
  roundBet: number;
  totalBet: number;
  lastActionText?: string;
  visibleHandLabel?: string;
  finalHandLabel?: string;
}

export interface PotSliceView {
  name: string;
  amount: number;
  winnerId: string;
  winnerName: string;
  winningHandLabel?: string;
}

export interface BloodLiquidationResult {
  playerId: string;
  playerName: string;
  survived: boolean;
  debtPaid: number;
  reclaimedRemainder: number;
  remainingChips: number;
}

export interface RoundSummary {
  earlyWin: boolean;
  pots: PotSliceView[];
  uncalledRefund?: {
    playerId: string;
    playerName: string;
    amount: number;
  };
  liquidations: BloodLiquidationResult[];
  executedPlayerIds: string[];
}

export interface LogEntry {
  id: number;
  text: string;
  tone: 'normal' | 'blood' | 'gold' | 'danger';
}

export interface RoomView {
  roomCode: string;
  phase: GamePhase;
  handNumber: number;
  ante: number;
  bettingRound: number; // 1..4
  pot: number;
  currentMaxRoundBet: number;
  minRaise: number;
  activePlayerId: string | null;
  hasBloodPactInHand: boolean;
  players: PublicPlayerView[];
  myId: string;
  logs: LogEntry[];
  roundSummary: RoundSummary | null;
  championId: string | null;
  soundCue?: { id: number; cue: SoundCue };
}

export type ClientAction =
  | { type: 'START_GAME' }
  | { type: 'SURVIVAL_CHOICE'; choice: 'blood' | 'quit' }
  | { type: 'BET_ACTION'; action: 'check' | 'call' | 'raise' | 'allin' | 'blood_allin' | 'fold'; raiseTo?: number }
  | { type: 'FORCE_OFFLINE_FOLD'; targetId: string }
  | { type: 'NEXT_HAND' }
  | { type: 'PLAY_AGAIN' }
  | { type: 'RETURN_TO_LOBBY' }
  | { type: 'KICK_PLAYER'; targetId: string }
  | { type: 'LEAVE_ROOM' };

export type PeerProtocolMessage =
  | { type: 'HELLO'; uid: string; name: string }
  | { type: 'ACTION'; uid: string; action: ClientAction }
  | { type: 'STATE'; view: RoomView }
  | { type: 'ERROR'; message: string }
  | { type: 'KICKED'; reason: string };
