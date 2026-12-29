'use client';

// Card faces, card backs and the card-back picker shared by the solitaire games.
// The picked back is saved once, so it follows the player from game to game.

import { useState } from 'react';
import { RANK_LABEL, SUIT_SYMBOL, isRed, type Card } from './deck';

const BACK_KEY = 'solitaire-card-back';

export const CARD_BACKS = [
  { id: 'classic', name: 'Classic', src: '/finaglings/solitaire/card-back.jpg' },
  { id: 'mask', name: 'Masked', src: '/finaglings/solitaire/card-back-mask.jpg' },
  { id: 'tired', name: 'Tired', src: '/finaglings/solitaire/card-back-tired.jpg' },
  { id: 'pirate', name: 'Pirate', src: '/finaglings/solitaire/card-back-pirate.jpg' },
  { id: 'hero', name: 'Hero', src: '/finaglings/solitaire/card-back-hero.jpg' },
  { id: 'vampire', name: 'Vampire', src: '/finaglings/solitaire/card-back-vampire.jpg' },
  { id: 'chef', name: 'Chef', src: '/finaglings/solitaire/card-back-chef.jpg' },
] as const;
export type BackId = (typeof CARD_BACKS)[number]['id'];

function readBack(): BackId {
  try {
    const saved = window.localStorage.getItem(BACK_KEY);
    return CARD_BACKS.find((b) => b.id === saved)?.id ?? 'classic';
  } catch {
    return 'classic';
  }
}

/** The saved card back. Call it only on the client (the games render after mount). */
export function useCardBack() {
  const [backId, setBackId] = useState<BackId>(readBack);
  const choose = (id: BackId) => {
    setBackId(id);
    try {
      window.localStorage.setItem(BACK_KEY, id);
    } catch {
      /* storage unavailable — fine */
    }
  };
  const src = CARD_BACKS.find((b) => b.id === backId)!.src;
  return { backId, backSrc: src, chooseBack: choose };
}

export function CardFace({ card, w }: { card: Card; w: number }) {
  const color = isRed(card.suit) ? 'text-red-600' : 'text-gray-900';
  const corner = Math.max(10, w * 0.24);
  return (
    <div className={`absolute inset-0 rounded-[8%/6%] bg-white border border-gray-300 shadow-sm ${color} select-none`}>
      <div className="absolute leading-none font-bold text-center" style={{ left: w * 0.06, top: w * 0.05, fontSize: corner }}>
        <div>{RANK_LABEL[card.rank]}</div>
        <div style={{ fontSize: corner * 0.9 }}>{SUIT_SYMBOL[card.suit]}</div>
      </div>
      <div className="absolute leading-none" style={{ right: w * 0.07, top: w * 0.07, fontSize: corner * 0.85 }}>
        {SUIT_SYMBOL[card.suit]}
      </div>
      <div
        className="absolute inset-x-0 flex justify-center leading-none"
        style={{ bottom: w * 0.12, fontSize: card.rank > 10 ? w * 0.4 : w * 0.55 }}
      >
        {card.rank > 10 ? (
          <span className="font-serif font-bold">
            {RANK_LABEL[card.rank]}
            {SUIT_SYMBOL[card.suit]}
          </span>
        ) : (
          SUIT_SYMBOL[card.suit]
        )}
      </div>
    </div>
  );
}

export function CardBack({ src }: { src: string }) {
  return (
    <div className="absolute inset-0 rounded-[8%/6%] bg-white border border-gray-300 shadow-sm p-[5%]">
      <div
        className="w-full h-full rounded-[6%/4%]"
        style={{ backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
      />
    </div>
  );
}

export function CardBackPicker({ backId, onChoose }: { backId: BackId; onChoose: (id: BackId) => void }) {
  return (
    <div className="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Card back">
      {CARD_BACKS.map((b) => (
        <button
          key={b.id}
          type="button"
          role="radio"
          aria-checked={b.id === backId}
          aria-label={b.name}
          title={b.name}
          onClick={() => onChoose(b.id)}
          className={`relative w-12 sm:w-14 aspect-[5/7] rounded-md ${
            b.id === backId ? 'ring-4 ring-amber-500' : 'opacity-75 hover:opacity-100'
          }`}
        >
          <CardBack src={b.src} />
        </button>
      ))}
    </div>
  );
}

interface PlacedCardProps {
  card: Card;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  backSrc: string;
  /** Pixel offset while this card is being dragged, or null. */
  drag: { dx: number; dy: number } | null;
  /** Skip the slide animation (first layout, or while resizing). */
  still?: boolean;
  /** Outline the card, e.g. for a hint. */
  glow?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
}

/** One absolutely positioned card on a board. Keyed by card id, so moves slide. */
export function PlacedCard({ card, x, y, z, w, h, backSrc, drag, still, glow, onPointerDown }: PlacedCardProps) {
  const dx = drag?.dx ?? 0;
  const dy = drag?.dy ?? 0;
  return (
    <div
      onPointerDown={onPointerDown}
      className="absolute top-0 left-0 cursor-pointer"
      style={{
        width: w,
        height: h,
        transform: `translate(${x + dx}px, ${y + dy}px)`,
        zIndex: drag ? 1000 + z : z,
        transition: drag || still ? 'none' : 'transform 160ms ease-out',
        touchAction: 'none',
        filter: drag
          ? 'drop-shadow(0 8px 10px rgb(0 0 0 / 0.35))'
          : glow
            ? 'drop-shadow(0 0 3px rgb(245 158 11)) drop-shadow(0 0 3px rgb(245 158 11))'
            : undefined,
      }}
    >
      {card.faceUp ? <CardFace card={card} w={w} /> : <CardBack src={backSrc} />}
    </div>
  );
}

export const toolbarButton =
  'px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40';
export const slotClass = 'absolute rounded-[8%/6%] border-2 border-white/25';

interface WinOverlayProps {
  summary: string;
  note: string;
  onShare: (() => void) | null;
  onNewGame: () => void;
}

/** The "You won!" card over a finished board. */
export function WinOverlay({ summary, note, onShare, onNewGame }: WinOverlayProps) {
  return (
    <div className="absolute inset-0 z-[2000] flex items-start justify-center pt-[20%]">
      <div className="rounded-xl bg-white/95 dark:bg-gray-900/95 px-6 py-5 text-center shadow-xl">
        <div className="text-2xl font-bold mb-1">You won! 👍</div>
        <div className="text-sm text-gray-600 dark:text-gray-400 mb-4">{summary}</div>
        <div className="flex gap-2 justify-center">
          {onShare && (
            <button
              type="button"
              onClick={onShare}
              className="px-4 py-2 rounded-lg bg-amber-500 text-white font-semibold hover:bg-amber-600"
            >
              Share
            </button>
          )}
          <button
            type="button"
            onClick={onNewGame}
            className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
          >
            New game
          </button>
        </div>
        {note && <div className="mt-2 text-xs text-gray-500">{note}</div>}
      </div>
    </div>
  );
}
