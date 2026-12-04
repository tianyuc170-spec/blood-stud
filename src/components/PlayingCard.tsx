import React from 'react';
import { RANK_LABEL, SUIT_SYMBOL } from '../game/poker';
import { VisibleCard } from '../game/types';

interface PlayingCardProps {
  card: VisibleCard;
  size?: 'sm' | 'lg';
  isHole?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onClick?: () => void;
}

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  size = 'lg',
  isHole = false,
  selectable = false,
  selected = false,
  onClick,
}) => {
  const dims =
    size === 'sm'
      ? 'w-10 h-14 md:w-12 md:h-[68px] mobile-landscape:w-8 mobile-landscape:h-11 rounded-md text-xs shrink-0'
      : 'w-13 h-19 sm:w-15 sm:h-22 md:w-16 md:h-24 mobile-landscape:w-11 mobile-landscape:h-16 rounded-lg text-base shrink-0';

  if (card.hidden || !card.rank || !card.suit) {
    return (
      <div
        className={`${dims} animate-deal relative flex items-center justify-center border border-amber-600/45 bg-gradient-to-br from-[#1f2922] via-[#0e1712] to-[#070b09] shadow-md select-none`}
      >
        <div className="inset-1 absolute rounded border border-amber-500/25 bg-[radial-gradient(#b45309_1px,transparent_1px)] [background-size:6px_6px] opacity-45" />
        <span className="relative text-amber-400/55 text-xs mobile-landscape:text-[10px] font-serif">
          ♠
        </span>
      </div>
    );
  }

  const isRed = card.suit === 'H' || card.suit === 'D';
  const suitChar = SUIT_SYMBOL[card.suit];
  const rankStr = RANK_LABEL[card.rank];

  return (
    <button
      type="button"
      disabled={!selectable && !onClick}
      onClick={onClick}
      className={`${dims} animate-deal relative flex flex-col justify-between p-1 sm:p-1.5 mobile-landscape:p-0.5 bg-gradient-to-b from-[#faf6ee] to-[#eae0cc] border shadow-lg select-none transition-transform ${
        selected
          ? 'border-amber-400 ring-2 ring-amber-400 -translate-y-1'
          : selectable
            ? 'border-amber-400/70 hover:-translate-y-0.5 cursor-pointer'
            : 'border-stone-400/80 cursor-default'
      }`}
    >
      {isHole && (
        <span className="absolute -top-1.5 -right-1.5 px-1 py-0.2 rounded bg-stone-900 border border-amber-500/60 text-[9px] mobile-landscape:text-[8px] leading-tight font-bold text-amber-300 shadow">
          底
        </span>
      )}

      <div
        className={`flex flex-col items-start leading-none font-black tracking-tight ${
          isRed ? 'text-red-600' : 'text-stone-900'
        }`}
      >
        <span
          className={
            size === 'sm'
              ? 'text-[11px] mobile-landscape:text-[9px]'
              : 'text-sm sm:text-base mobile-landscape:text-xs'
          }
        >
          {rankStr}
        </span>
        <span
          className={
            size === 'sm'
              ? 'text-[10px] mobile-landscape:text-[8px]'
              : 'text-xs mobile-landscape:text-[10px]'
          }
        >
          {suitChar}
        </span>
      </div>

      <div
        className={`self-center leading-none ${
          isRed ? 'text-red-600' : 'text-stone-900'
        } ${
          size === 'sm'
            ? 'text-base mobile-landscape:text-xs'
            : 'text-2xl sm:text-3xl mobile-landscape:text-lg'
        }`}
      >
        {suitChar}
      </div>

      <div
        className={`self-end rotate-180 leading-none font-black ${
          isRed ? 'text-red-600' : 'text-stone-900'
        } ${
          size === 'sm'
            ? 'text-[9px] mobile-landscape:hidden'
            : 'text-[11px] mobile-landscape:text-[9px]'
        }`}
      >
        {rankStr}
      </div>
    </button>
  );
};
