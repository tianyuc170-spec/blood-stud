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
      ? 'w-10 h-14 rounded-md text-xs'
      : 'w-14 h-20 sm:w-16 sm:h-24 rounded-lg text-base';

  if (card.hidden || !card.rank || !card.suit) {
    return (
      <div
        className={`${dims} animate-deal relative flex items-center justify-center border border-amber-600/40 bg-gradient-to-br from-[#2a0c10] via-[#170709] to-[#0d0506] shadow-md select-none`}
      >
        <div className="inset-1 absolute rounded border border-amber-500/25 bg-[radial-gradient(#7f1d1d_1px,transparent_1px)] [background-size:6px_6px] opacity-60" />
        <span className="relative text-amber-400/50 text-xs font-serif">血</span>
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
      className={`${dims} animate-deal relative flex flex-col justify-between p-1 sm:p-1.5 bg-gradient-to-b from-[#faf6ee] to-[#eae0cc] border shadow-lg select-none transition-transform ${
        selected
          ? 'border-amber-400 ring-2 ring-amber-400 -translate-y-1'
          : selectable
            ? 'border-amber-400/70 hover:-translate-y-0.5 cursor-pointer'
            : 'border-stone-400/80 cursor-default'
      }`}
    >
      {isHole && (
        <span className="absolute -top-1.5 -right-1.5 px-1 py-0.2 rounded bg-stone-900 border border-amber-500/60 text-[9px] leading-tight font-bold text-amber-300 shadow">
          底
        </span>
      )}

      <div
        className={`flex flex-col items-start leading-none font-black tracking-tight ${
          isRed ? 'text-red-600' : 'text-stone-900'
        }`}
      >
        <span className={size === 'sm' ? 'text-[11px]' : 'text-sm sm:text-base'}>
          {rankStr}
        </span>
        <span className={size === 'sm' ? 'text-[10px]' : 'text-xs'}>{suitChar}</span>
      </div>

      <div
        className={`self-center leading-none ${
          isRed ? 'text-red-600' : 'text-stone-900'
        } ${size === 'sm' ? 'text-base' : 'text-2xl sm:text-3xl'}`}
      >
        {suitChar}
      </div>

      <div
        className={`self-end rotate-180 leading-none font-black ${
          isRed ? 'text-red-600' : 'text-stone-900'
        } ${size === 'sm' ? 'text-[9px]' : 'text-[11px]'}`}
      >
        {rankStr}
      </div>
    </button>
  );
};
