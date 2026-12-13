'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  RANK_LABEL,
  SUIT_SYMBOL,
  autoStep,
  canAutoComplete,
  cardsAt,
  drawFromStock,
  isRed,
  isWon,
  moveCards,
  newGame,
  smartMove,
  type Card,
  type DrawCount,
  type GameState,
  type Source,
  type Target,
} from './engine';

const MODE_KEY = 'solitaire-draw-count';
const CARD_BACK = '/finaglings/solitaire/card-back.jpg';
const DRAG_THRESHOLD = 6;

type Loc = Source | { kind: 'stock' };

interface Placed {
  card: Card;
  x: number;
  y: number;
  z: number;
  loc: Loc;
}

interface Layout {
  cardW: number;
  cardH: number;
  gap: number;
  colX: (col: number) => number;
  tableauTop: number;
  height: number;
  placed: Placed[];
}

function computeLayout(game: GameState, width: number): Layout {
  const gap = Math.max(4, Math.round(width * 0.012));
  const cardW = (width - gap * 6) / 7;
  const cardH = cardW * 1.4;
  const colX = (col: number) => col * (cardW + gap);
  const tableauTop = cardH + gap * 2.5;
  const downStep = cardH * 0.1;
  const upStep = cardH * 0.25;
  const placed: Placed[] = [];

  game.stock.forEach((card, i) => placed.push({ card, x: colX(0), y: 0, z: i, loc: { kind: 'stock' } }));

  const fanStart = Math.max(0, game.waste.length - (game.drawCount === 3 ? 3 : 1));
  const fanStep = cardW * 0.3;
  game.waste.forEach((card, i) => {
    const x = colX(1) + (i >= fanStart ? (i - fanStart) * fanStep : 0);
    placed.push({ card, x, y: 0, z: 100 + i, loc: { kind: 'waste' } });
  });

  game.foundations.forEach((pile, f) =>
    pile.forEach((card, i) => placed.push({ card, x: colX(3 + f), y: 0, z: 200 + i, loc: { kind: 'foundation', index: f } })),
  );

  let tallest = cardH * 3;
  game.tableau.forEach((pile, t) => {
    let y = tableauTop;
    pile.forEach((card, i) => {
      placed.push({ card, x: colX(t), y, z: 300 + i, loc: { kind: 'tableau', index: t, cardIndex: i } });
      if (i < pile.length - 1) y += card.faceUp ? upStep : downStep;
    });
    tallest = Math.max(tallest, y - tableauTop + cardH);
  });

  return { cardW, cardH, gap, colX, tableauTop, height: tableauTop + tallest + gap, placed };
}

function formatTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---- Card visuals ----------------------------------------------------------

function CardFace({ card, w }: { card: Card; w: number }) {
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

function CardBack() {
  return (
    <div className="absolute inset-0 rounded-[8%/6%] bg-white border border-gray-300 shadow-sm p-[5%]">
      <div
        className="w-full h-full rounded-[6%/4%]"
        style={{ backgroundImage: `url(${CARD_BACK})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
      />
    </div>
  );
}

// ---- Game ------------------------------------------------------------------

interface DragState {
  ids: Set<string>;
  dx: number;
  dy: number;
}

function readMode(): DrawCount {
  try {
    return window.localStorage.getItem(MODE_KEY) === '3' ? 3 : 1;
  } catch {
    return 1;
  }
}

function Game() {
  const [game, setGame] = useState<GameState>(() => newGame(readMode()));
  const [history, setHistory] = useState<GameState[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [autoRunning, setAutoRunning] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [width, setWidth] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = computeLayout(game, width || 700);
  const won = isWon(game);

  // Running clock
  useEffect(() => {
    if (startedAt === null || finishedAt !== null) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [startedAt, finishedAt]);

  const commit = useCallback(
    (next: GameState | null, prev: GameState, record = true) => {
      if (!next) return false;
      if (record) setHistory((h) => [...h, prev]);
      setGame(next);
      const t = Date.now();
      setNow(t);
      setStartedAt((s) => s ?? t);
      if (isWon(next)) setFinishedAt(t);
      return true;
    },
    [],
  );

  const deal = useCallback((mode: DrawCount) => {
    try {
      window.localStorage.setItem(MODE_KEY, String(mode));
    } catch {
      /* fine */
    }
    setGame(newGame(mode));
    setHistory([]);
    setStartedAt(null);
    setFinishedAt(null);
    setAutoRunning(false);
    setDrag(null);
  }, []);

  const undo = useCallback(() => {
    if (autoRunning || history.length === 0) return;
    setGame(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
    setFinishedAt(null);
  }, [autoRunning, history]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  // Auto-finish: play one card up every tick until done.
  useEffect(() => {
    if (!autoRunning) return;
    const id = window.setTimeout(() => {
      const next = autoStep(game);
      if (!next) setAutoRunning(false);
      else commit(next, game, false);
    }, 90);
    return () => window.clearTimeout(id);
  }, [autoRunning, game, commit]);

  const startAuto = () => {
    setHistory((h) => [...h, game]);
    setAutoRunning(true);
  };

  const targetAt = (x: number, y: number): Target | null => {
    const col = Math.min(6, Math.max(0, Math.floor((x + layout.gap / 2) / (layout.cardW + layout.gap))));
    if (y < layout.tableauTop - layout.gap) return col >= 3 ? { kind: 'foundation', index: col - 3 } : null;
    return { kind: 'tableau', index: col };
  };

  const onCardPointerDown = (e: React.PointerEvent, p: Placed) => {
    if (e.button !== 0 || autoRunning || won) return;
    if (p.loc.kind === 'stock') {
      commit(drawFromStock(game), game);
      return;
    }
    const src = p.loc;
    const cards = cardsAt(game, src);
    if (!cards) return;
    e.preventDefault();
    const board = boardRef.current!.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const ids = new Set(cards.map((c) => c.id));
    let moved = false;
    let last = { dx: 0, dy: 0 };
    const state = game;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      moved = true;
      last = { dx, dy };
      setDrag({ ids, dx, dy });
    };
    const finish = (ev: PointerEvent, cancelled: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      setDrag(null);
      if (cancelled) return;
      if (!moved) {
        commit(smartMove(state, src), state);
        return;
      }
      // Try where the dragged card's centre landed, then where the pointer is.
      const candidates = [
        targetAt(p.x + last.dx + layout.cardW / 2, p.y + last.dy + layout.cardH / 2),
        targetAt(ev.clientX - board.left, ev.clientY - board.top),
      ];
      for (const t of candidates) {
        if (t && commit(moveCards(state, src, t), state)) return;
      }
    };
    const onUp = (ev: PointerEvent) => finish(ev, false);
    const onCancel = (ev: PointerEvent) => finish(ev, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const onStockSlotClick = () => {
    if (autoRunning || won) return;
    commit(drawFromStock(game), game);
  };

  const elapsed = startedAt === null ? 0 : (finishedAt ?? now) - startedAt;
  const { cardW, cardH, colX, tableauTop } = layout;
  const slot = 'absolute rounded-[8%/6%] border-2 border-white/25';

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
        <div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-700 overflow-hidden" role="group" aria-label="Draw mode">
          {([1, 3] as DrawCount[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                if (mode === game.drawCount) return;
                if (game.moves > 0 && !won && !window.confirm(`Start a new Draw ${mode} game?`)) return;
                deal(mode);
              }}
              className={`px-3 py-1.5 ${
                game.drawCount === mode
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
              aria-pressed={game.drawCount === mode}
            >
              Draw {mode}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => deal(game.drawCount)}
          className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          New game
        </button>
        <button
          type="button"
          onClick={undo}
          disabled={history.length === 0 || autoRunning}
          className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
        >
          Undo
        </button>
        {canAutoComplete(game) && !autoRunning && (
          <button
            type="button"
            onClick={startAuto}
            className="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-semibold hover:bg-amber-600"
          >
            Auto-finish
          </button>
        )}
        <div className="ml-auto flex gap-4 tabular-nums text-gray-600 dark:text-gray-400">
          <span>Moves {game.moves}</span>
          <span>{formatTime(elapsed)}</span>
        </div>
      </div>

      <div className="rounded-xl bg-emerald-800 p-2 sm:p-3 shadow-inner">
        <div ref={boardRef} className="relative select-none" style={{ height: layout.height }}>
          {/* Empty-pile slots */}
          <button
            type="button"
            aria-label={game.stock.length ? 'Draw' : 'Recycle waste'}
            onClick={onStockSlotClick}
            className={`${slot} flex items-center justify-center text-white/40`}
            style={{ left: colX(0), top: 0, width: cardW, height: cardH, fontSize: cardW * 0.4 }}
          >
            {game.stock.length === 0 && game.waste.length > 0 ? '↻' : ''}
          </button>
          {[0, 1, 2, 3].map((f) => (
            <div
              key={`f${f}`}
              className={`${slot} flex items-center justify-center text-white/25 font-bold`}
              style={{ left: colX(3 + f), top: 0, width: cardW, height: cardH, fontSize: cardW * 0.35 }}
            >
              A
            </div>
          ))}
          {[0, 1, 2, 3, 4, 5, 6].map((t) => (
            <div
              key={`t${t}`}
              className={`${slot} flex items-center justify-center text-white/25 font-bold`}
              style={{ left: colX(t), top: tableauTop, width: cardW, height: cardH, fontSize: cardW * 0.35 }}
            >
              K
            </div>
          ))}

          {/* Cards — keyed by id so moves animate */}
          {layout.placed.map((p) => {
            const dragging = drag?.ids.has(p.card.id) ?? false;
            const dx = dragging ? drag!.dx : 0;
            const dy = dragging ? drag!.dy : 0;
            return (
              <div
                key={p.card.id}
                onPointerDown={(e) => onCardPointerDown(e, p)}
                className="absolute top-0 left-0 cursor-pointer"
                style={{
                  width: cardW,
                  height: cardH,
                  transform: `translate(${p.x + dx}px, ${p.y + dy}px)`,
                  zIndex: dragging ? 1000 + p.z : p.z,
                  transition: dragging || width === 0 ? 'none' : 'transform 160ms ease-out',
                  touchAction: 'none',
                  filter: dragging ? 'drop-shadow(0 8px 10px rgb(0 0 0 / 0.35))' : undefined,
                }}
              >
                {p.card.faceUp ? <CardFace card={p.card} w={cardW} /> : <CardBack />}
              </div>
            );
          })}

          {won && (
            <div className="absolute inset-0 z-[2000] flex items-start justify-center pt-[30%]">
              <div className="rounded-xl bg-white/95 dark:bg-gray-900/95 px-6 py-5 text-center shadow-xl">
                <div className="text-2xl font-bold mb-1">You won! 👍</div>
                <div className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                  {game.moves} moves · {formatTime(elapsed)} · Draw {game.drawCount}
                </div>
                <button
                  type="button"
                  onClick={() => deal(game.drawCount)}
                  className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
                >
                  Deal again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">
        Tap a card to send it somewhere useful, or drag it where you want it. Tap the deck to draw. Build the
        foundations up from Ace to King by suit. No ads, no banner, no &quot;watch a video to undo&quot;.
      </p>
    </div>
  );
}

const noopSubscribe = () => () => {};

export default function SolitaireClient() {
  // The deal is random, so render the game on the client only.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return <div className="rounded-xl bg-emerald-800 aspect-[7/5]" />;
  return <Game />;
}
