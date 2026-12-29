'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Card } from '../../components/cards/deck';
import {
  CardBackPicker,
  PlacedCard,
  WinOverlay,
  slotClass,
  toolbarButton,
  useCardBack,
} from '../../components/cards/CardViews';
import { columnAt, startGesture } from '../../components/cards/drag';
import { dailySeed, dateKey, formatDuration, parseDaily, parseSeed, plural } from '../../components/cards/seed';
import {
  readDaily,
  saveDaily,
  shareOrCopy,
  useBoardWidth,
  useCardGame,
  useUndoKey,
} from '../../components/cards/useCardGame';
import {
  CELLS,
  COLUMNS,
  autoplayAll,
  canAutoComplete,
  cardsAt,
  dailyGame,
  finishStep,
  isStuck,
  isWon,
  maxMovable,
  moveCards,
  nearlyWonGame,
  newGame,
  randomGame,
  shareText,
  smartMove,
  type GameState,
  type Source,
  type Target,
} from './engine';

interface Placed {
  card: Card;
  x: number;
  y: number;
  z: number;
  src: Source | null; // null for foundation cards, which stay put
}

function computeLayout(game: GameState, width: number) {
  const gap = Math.max(3, Math.round(width * 0.01));
  const cardW = (width - gap * (COLUMNS - 1)) / COLUMNS;
  const cardH = cardW * 1.4;
  const colX = (col: number) => col * (cardW + gap);
  const tableauTop = cardH + gap * 3;
  const step = Math.max(cardH * 0.26, 14);
  const placed: Placed[] = [];

  game.cells.forEach((card, index) => {
    if (card) placed.push({ card, x: colX(index), y: 0, z: 10, src: { kind: 'cell', index } });
  });
  game.foundations.forEach((pile, f) =>
    pile.forEach((card, i) => placed.push({ card, x: colX(CELLS + f), y: 0, z: 20 + i, src: null })),
  );
  let tallest = cardH * 3;
  game.tableau.forEach((pile, index) => {
    pile.forEach((card, i) =>
      placed.push({ card, x: colX(index), y: tableauTop + i * step, z: 100 + i, src: { kind: 'tableau', index, cardIndex: i } }),
    );
    tallest = Math.max(tallest, (pile.length - 1) * step + cardH);
  });
  return { gap, cardW, cardH, colX, tableauTop, height: tableauTop + tallest + gap, placed };
}

interface Deal {
  game: number; // Microsoft game number
  daily: string | null;
  test: boolean;
}

const dailyKey = (date: string) => `freecell-daily:${date}`;

function dealQuery(deal: Deal): string {
  return deal.daily ? `?daily=${deal.daily}` : `?game=${deal.game}`;
}

function initialDeal(): Deal {
  const q = new URLSearchParams(window.location.search);
  if (q.get('test') === 'finish') return { game: 0, daily: null, test: true };
  const daily = parseDaily(q, dateKey(new Date()));
  if (daily) return { game: dailyGame(dailySeed(daily)), daily, test: false };
  const game = parseSeed(q.get('game'));
  return { game: game && game > 0 ? game : randomGame(), daily: null, test: false };
}

// The test board skips the opening auto-moves, or it would win itself on load.
const dealGame = (deal: Deal) => (deal.test ? nearlyWonGame() : autoplayAll(newGame(deal.game)));

function Game() {
  const [initial] = useState(initialDeal);
  const [deal, setDeal] = useState<Deal>(initial);
  const { game, commit, pushHistory, undo, canUndo, reset, undos, elapsed, startedAt, finishedAt } = useCardGame(
    () => dealGame(initial),
    isWon,
  );
  const [drag, setDrag] = useState<{ ids: Set<string>; dx: number; dy: number } | null>(null);
  const [autoRunning, setAutoRunning] = useState(false);
  const [note, setNote] = useState('');
  const [pickingBack, setPickingBack] = useState(false);
  const { backId, backSrc, chooseBack } = useCardBack();
  const { ref: boardRef, width } = useBoardWidth();

  const layout = computeLayout(game, width || 700);
  const won = isWon(game);
  const stuck = isStuck(game);
  const today = dateKey(new Date());
  const dailyRecord = deal.daily ? readDaily(dailyKey(deal.daily)) : null;

  const safeUndo = () => {
    if (!autoRunning) undo();
  };
  useUndoKey(safeUndo);

  const flash = (text: string) => {
    setNote(text);
    window.setTimeout(() => setNote(''), 2500);
  };

  // Keep the address bar on this deal, so reloading or copying the URL replays it.
  useEffect(() => {
    if (deal.test) return;
    window.history.replaceState(null, '', window.location.pathname + dealQuery(deal));
  }, [deal]);

  useEffect(() => {
    if (won && deal.daily && startedAt !== null && finishedAt !== null) {
      saveDaily(dailyKey(deal.daily), { moves: game.moves, ms: finishedAt - startedAt, undos });
    }
  }, [won, deal.daily, game.moves, startedAt, finishedAt, undos]);

  // Auto-finish: one card up per tick.
  useEffect(() => {
    if (!autoRunning) return;
    const id = window.setTimeout(() => {
      const next = finishStep(game);
      if (!next) setAutoRunning(false);
      else commit(next, game, false);
    }, 90);
    return () => window.clearTimeout(id);
  }, [autoRunning, game, commit]);

  /** Play a move, then send up any card that's safe to auto-move. */
  const play = (next: GameState | null) => commit(next && autoplayAll(next), game);

  const tooMany = (cards: Card[], toEmpty: boolean) => {
    const max = maxMovable(game, toEmpty);
    if (cards.length > max) flash(`You can move ${plural(max, 'card')} at once right now. Free a cell or a column for more.`);
  };

  const targetAt = (x: number, y: number): Target | null => {
    const col = columnAt(x, layout.cardW, layout.gap, COLUMNS);
    if (y < layout.tableauTop - layout.gap) {
      return col < CELLS ? { kind: 'cell', index: col } : { kind: 'foundation', index: col - CELLS };
    }
    return { kind: 'tableau', index: col };
  };

  const onPointerDown = (e: React.PointerEvent, p: Placed) => {
    if (e.button !== 0 || autoRunning || won || !p.src) return;
    const src = p.src;
    const cards = cardsAt(game, src);
    if (!cards) return;
    const board = boardRef.current!.getBoundingClientRect();
    const ids = new Set(cards.map((c) => c.id));
    startGesture(e, {
      onDrag: (dx, dy) => setDrag({ ids, dx, dy }),
      onEnd: () => setDrag(null),
      onTap: () => {
        if (!play(smartMove(game, src)) && cards.length > 1) tooMany(cards, false);
      },
      onDrop: (dx, dy, cx, cy) => {
        const targets = [
          targetAt(p.x + dx + layout.cardW / 2, p.y + dy + layout.cardH / 2),
          targetAt(cx - board.left, cy - board.top),
        ];
        for (const t of targets) if (t && play(moveCards(game, src, t))) return;
        const t = targets[0];
        if (t?.kind === 'tableau' && cards.length > 1) tooMany(cards, game.tableau[t.index].length === 0);
      },
    });
  };

  const startDeal = (next: Deal) => {
    setDeal(next);
    reset(dealGame(next));
    setAutoRunning(false);
    setDrag(null);
    setNote('');
  };
  const newRandom = () => startDeal({ game: randomGame(), daily: null, test: false });
  const playDaily = () => startDeal({ game: dailyGame(dailySeed(today)), daily: today, test: false });
  const restart = () => startDeal(deal);
  const startAuto = () => {
    pushHistory(game);
    setAutoRunning(true);
  };

  const share = async () => {
    const url = window.location.origin + window.location.pathname + dealQuery(deal);
    const rec = !won && dailyRecord;
    const text = rec
      ? shareText({ game: { ...game, moves: rec.moves }, seed: deal.game, daily: deal.daily, won: true, ms: rec.ms, undos: rec.undos, url })
      : shareText({ game, seed: deal.game, daily: deal.daily, won, ms: elapsed, undos, url });
    const result = await shareOrCopy(text);
    if (result) flash(result);
  };

  const { cardW, cardH, colX, tableauTop } = layout;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
        <button type="button" onClick={newRandom} className={toolbarButton}>
          New game
        </button>
        <button type="button" onClick={playDaily} disabled={deal.daily === today} className={toolbarButton}>
          Daily
        </button>
        <button type="button" onClick={safeUndo} disabled={!canUndo || autoRunning} className={toolbarButton}>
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
          <span>{formatDuration(elapsed)}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm text-gray-600 dark:text-gray-400">
        <span className="font-medium text-gray-800 dark:text-gray-200">
          {deal.test ? 'Test board' : deal.daily ? `Daily deal · ${deal.daily}` : `Game #${deal.game}`}
        </span>
        {dailyRecord && (
          <span>
            ✅ Solved in {dailyRecord.moves} moves, {formatDuration(dailyRecord.ms)}
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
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

      {pickingBack && <CardBackPicker backId={backId} onChoose={chooseBack} />}

      <div className="min-h-6 mb-1 text-sm text-amber-700 dark:text-amber-400" aria-live="polite">
        {note || (stuck && 'No moves left. Undo, or try another game.')}
      </div>

      <div className="rounded-xl bg-emerald-800 p-2 sm:p-3 shadow-inner">
        <div ref={boardRef} className="relative select-none" style={{ height: layout.height }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={`c${i}`} className={slotClass} style={{ left: colX(i), top: 0, width: cardW, height: cardH }} />
          ))}
          {[0, 1, 2, 3].map((f) => (
            <div
              key={`f${f}`}
              className={`${slotClass} flex items-center justify-center text-white/25 font-bold`}
              style={{ left: colX(CELLS + f), top: 0, width: cardW, height: cardH, fontSize: cardW * 0.35 }}
            >
              A
            </div>
          ))}
          {[...Array(COLUMNS).keys()].map((t) => (
            <div key={`t${t}`} className={slotClass} style={{ left: colX(t), top: tableauTop, width: cardW, height: cardH }} />
          ))}

          {layout.placed.map((p) => (
            <PlacedCard
              key={p.card.id}
              card={p.card}
              x={p.x}
              y={p.y}
              z={p.z}
              w={cardW}
              h={cardH}
              backSrc={backSrc}
              drag={drag?.ids.has(p.card.id) ? drag : null}
              still={width === 0}
              onPointerDown={(e) => onPointerDown(e, p)}
            />
          ))}

          {won && (
            <WinOverlay
              summary={`${plural(game.moves, 'move')} · ${formatDuration(elapsed)}${undos > 0 ? ` · ${plural(undos, 'undo')}` : ''}`}
              note={note}
              onShare={deal.test ? null : share}
              onNewGame={newRandom}
            />
          )}
        </div>
      </div>

      <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">
        Every card is face up, so it&apos;s all skill. Build down in alternating colours, park single cards in the
        four free cells on the left, and build the foundations up from Ace to King by suit. Tap a card to send it
        somewhere useful, or drag it. Cards that are safe to send home go up on their own. Game numbers match the
        Windows ones, so #11982 is still the one nobody can win.
      </p>
    </div>
  );
}

const noopSubscribe = () => () => {};

export default function FreeCellClient() {
  // The deal is random, so render the game on the client only.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return <div className="rounded-xl bg-emerald-800 aspect-[8/5]" />;
  return <Game />;
}
