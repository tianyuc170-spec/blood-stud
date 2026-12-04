export const SPECIAL_PLAYER_NAME = 'x';

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const INITIAL_CHIPS = 1000;
export const BLOOD_DEBT_VALUE = 1000;

export function getAnteForHand(handNumber: number): number {
  if (handNumber <= 3) return 20;
  if (handNumber <= 6) return 40;
  if (handNumber <= 9) return 80;
  return 160;
}
