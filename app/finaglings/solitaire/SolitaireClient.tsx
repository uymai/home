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
  mulberry32,
  nearlyWonGame,
  newGame,
  smartMove,
  type Card,
  type DrawCount,
  type GameState,
  type Source,
  type Target,
} from './engine';
import { dailySeed, dateKey, dealQuery, formatDuration, parseParams, randomSeed, shareText } from './daily';

const MODE_KEY = 'solitaire-draw-count';
const BACK_KEY = 'solitaire-card-back';
const CARD_BACKS = [
  { id: 'classic', name: 'Classic', src: '/finaglings/solitaire/card-back.jpg' },
  { id: 'mask', name: 'Masked', src: '/finaglings/solitaire/card-back-mask.jpg' },
  { id: 'tired', name: 'Tired', src: '/finaglings/solitaire/card-back-tired.jpg' },
  { id: 'pirate', name: 'Pirate', src: '/finaglings/solitaire/card-back-pirate.jpg' },
  { id: 'hero', name: 'Hero', src: '/finaglings/solitaire/card-back-hero.jpg' },
  { id: 'vampire', name: 'Vampire', src: '/finaglings/solitaire/card-back-vampire.jpg' },
  { id: 'chef', name: 'Chef', src: '/finaglings/solitaire/card-back-chef.jpg' },
] as const;
type BackId = (typeof CARD_BACKS)[number]['id'];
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

const formatTime = formatDuration;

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

function CardBack({ src }: { src: string }) {
  return (
    <div className="absolute inset-0 rounded-[8%/6%] bg-white border border-gray-300 shadow-sm p-[5%]">
      <div
        className="w-full h-full rounded-[6%/4%]"
        style={{ backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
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

interface Deal {
  seed: number;
  daily: string | null; // YYYY-MM-DD when this is a daily deal
  test: boolean; // ?test=finish board, never saved as a daily result
}

interface DailyRecord {
  moves: number;
  ms: number;
  undos: number;
}

function readMode(): DrawCount {
  try {
    return window.localStorage.getItem(MODE_KEY) === '3' ? 3 : 1;
  } catch {
    return 1;
  }
}

function readBack(): BackId {
  try {
    const saved = window.localStorage.getItem(BACK_KEY);
    return CARD_BACKS.find((b) => b.id === saved)?.id ?? 'classic';
  } catch {
    return 'classic';
  }
}

const dailyKey = (date: string, draw: DrawCount) => `solitaire-daily:${date}:${draw}`;

function readDaily(date: string, draw: DrawCount): DailyRecord | null {
  try {
    const raw = window.localStorage.getItem(dailyKey(date, draw));
    return raw ? (JSON.parse(raw) as DailyRecord) : null;
  } catch {
    return null;
  }
}

function saveDaily(date: string, draw: DrawCount, rec: DailyRecord) {
  try {
    const prev = readDaily(date, draw);
    // Keep the first solve: that's the one that counts for sharing.
    if (!prev) window.localStorage.setItem(dailyKey(date, draw), JSON.stringify(rec));
  } catch {
    /* storage unavailable — fine */
  }
}

function dealGame(deal: Deal, mode: DrawCount): GameState {
  return deal.test ? nearlyWonGame(mode) : newGame(mode, mulberry32(deal.seed));
}

function initialDeal(): { deal: Deal; mode: DrawCount } {
  const params = parseParams(window.location.search, dateKey(new Date()));
  const mode = params.draw ?? readMode();
  if (params.test === 'finish') return { deal: { seed: 0, daily: null, test: true }, mode };
  if (params.daily) return { deal: { seed: dailySeed(params.daily), daily: params.daily, test: false }, mode };
  return { deal: { seed: params.seed ?? randomSeed(), daily: null, test: false }, mode };
}

function Game() {
  const [initial] = useState(initialDeal);
  const [deal, setDeal] = useState<Deal>(initial.deal);
  const [game, setGame] = useState<GameState>(() => dealGame(initial.deal, initial.mode));
  const [undos, setUndos] = useState(0);
  const [shareNote, setShareNote] = useState('');
  const [history, setHistory] = useState<GameState[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [autoRunning, setAutoRunning] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [backId, setBackId] = useState<BackId>(readBack);
  const [pickingBack, setPickingBack] = useState(false);
  const backSrc = CARD_BACKS.find((b) => b.id === backId)!.src;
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

  const startDeal = useCallback((next: Deal, mode: DrawCount) => {
    try {
      window.localStorage.setItem(MODE_KEY, String(mode));
    } catch {
      /* fine */
    }
    setDeal(next);
    setGame(dealGame(next, mode));
    setUndos(0);
    setShareNote('');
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
    setUndos((n) => n + 1);
    setFinishedAt(null);
  }, [autoRunning, history]);

  // Keep the address bar pointing at this exact deal, so reloading or copying the URL replays it.
  useEffect(() => {
    if (deal.test) return;
    window.history.replaceState(null, '', window.location.pathname + dealQuery(deal, game.drawCount));
  }, [deal, game.drawCount]);

  // Record the first solve of each day's deal.
  useEffect(() => {
    if (won && deal.daily && startedAt !== null && finishedAt !== null) {
      saveDaily(deal.daily, game.drawCount, { moves: game.moves, ms: finishedAt - startedAt, undos });
    }
  }, [won, deal.daily, game.drawCount, game.moves, startedAt, finishedAt, undos]);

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

  const onStockSlot = () => {
    if (autoRunning || won) return;
    commit(drawFromStock(game), game);
  };

  const elapsed = startedAt === null ? 0 : (finishedAt ?? now) - startedAt;
  const dailyRecord = deal.daily ? readDaily(deal.daily, game.drawCount) : null;
  const today = dateKey(new Date());

  const newRandom = () => startDeal({ seed: randomSeed(), daily: null, test: false }, game.drawCount);
  const playDaily = () => startDeal({ seed: dailySeed(today), daily: today, test: false }, game.drawCount);
  const restart = () => startDeal(deal, game.drawCount);

  const share = async () => {
    const url = window.location.origin + window.location.pathname + dealQuery(deal, game.drawCount);
    // Replaying a daily you already solved still shares the solve, not the replay.
    const rec = !won && dailyRecord;
    const text = rec
      ? shareText({ game: { ...game, moves: rec.moves }, seed: deal.seed, daily: deal.daily, won: true, ms: rec.ms, undos: rec.undos, url })
      : shareText({ game, seed: deal.seed, daily: deal.daily, won, ms: elapsed, undos, url });
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShareNote('Copied to clipboard');
    } catch {
      setShareNote('Could not share — copy the address bar instead');
    }
    window.setTimeout(() => setShareNote(''), 2500);
  };
  const chooseBack = (id: BackId) => {
    setBackId(id);
    try {
      window.localStorage.setItem(BACK_KEY, id);
    } catch {
      /* fine */
    }
  };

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
                if (game.moves > 0 && !won && !window.confirm(`Restart this deal as Draw ${mode}?`)) return;
                startDeal(deal, mode);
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
          onClick={newRandom}
          className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          New game
        </button>
        <button
          type="button"
          onClick={playDaily}
          disabled={deal.daily === today}
          className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
        >
          Daily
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

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm text-gray-600 dark:text-gray-400">
        <span className="font-medium text-gray-800 dark:text-gray-200">
          {deal.test ? 'Test board' : deal.daily ? `Daily deal · ${deal.daily}` : `Game #${deal.seed}`}
        </span>
        {dailyRecord && (
          <span>
            ✅ Solved in {dailyRecord.moves} moves, {formatTime(dailyRecord.ms)}
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {shareNote && <span aria-live="polite">{shareNote}</span>}
          <button
            type="button"
            onClick={() => setPickingBack((v) => !v)}
            aria-expanded={pickingBack}
            className="underline hover:no-underline"
          >
            Card back
          </button>
          <button type="button" onClick={restart} className="underline hover:no-underline">
            Restart
          </button>
          {!deal.test && (
            <button type="button" onClick={share} className="underline hover:no-underline">
              Share
            </button>
          )}
        </span>
      </div>

      {pickingBack && (
        <div className="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Card back">
          {CARD_BACKS.map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={b.id === backId}
              aria-label={b.name}
              title={b.name}
              onClick={() => chooseBack(b.id)}
              className={`relative w-12 sm:w-14 aspect-[5/7] rounded-md ${
                b.id === backId ? 'ring-4 ring-amber-500' : 'opacity-75 hover:opacity-100'
              }`}
            >
              <CardBack src={b.src} />
            </button>
          ))}
        </div>
      )}

      <div className="rounded-xl bg-emerald-800 p-2 sm:p-3 shadow-inner">
        <div ref={boardRef} className="relative select-none" style={{ height: layout.height }}>
          {/* Empty-pile slots */}
          <button
            type="button"
            aria-label={game.stock.length ? 'Draw' : 'Recycle waste'}
            // Deck cards draw on pointer-down, so the empty slot must too. If it
            // waited for the click, drawing the last card would expose this slot
            // and the same tap's click would recycle the waste straight away.
            onPointerDown={(e) => {
              if (e.button === 0) onStockSlot();
            }}
            // detail === 0 means keyboard (Enter/Space); pointer clicks were handled above.
            onClick={(e) => {
              if (e.detail === 0) onStockSlot();
            }}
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
                {p.card.faceUp ? <CardFace card={p.card} w={cardW} /> : <CardBack src={backSrc} />}
              </div>
            );
          })}

          {won && (
            <div className="absolute inset-0 z-[2000] flex items-start justify-center pt-[30%]">
              <div className="rounded-xl bg-white/95 dark:bg-gray-900/95 px-6 py-5 text-center shadow-xl">
                <div className="text-2xl font-bold mb-1">You won! 👍</div>
                <div className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                  {game.moves} moves · {formatTime(elapsed)} · Draw {game.drawCount}
                  {undos > 0 && ` · ${undos} undo${undos === 1 ? '' : 's'}`}
                </div>
                <div className="flex gap-2 justify-center">
                  {!deal.test && (
                    <button
                      type="button"
                      onClick={share}
                      className="px-4 py-2 rounded-lg bg-amber-500 text-white font-semibold hover:bg-amber-600"
                    >
                      Share
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={newRandom}
                    className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
                  >
                    New game
                  </button>
                </div>
                {shareNote && <div className="mt-2 text-xs text-gray-500">{shareNote}</div>}
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">
        Tap a card to send it somewhere useful, or drag it where you want it. Tap the deck to draw. Build the
        foundations up from Ace to King by suit. Everyone gets the same Daily deal, so share
        your result and compare. The game number is in the address bar too. No ads, no banner, no &quot;watch a video to undo&quot;.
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
