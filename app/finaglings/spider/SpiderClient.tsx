'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { mulberry32, type Card } from '../../components/cards/deck';
import {
  CardBack,
  CardBackPicker,
  CardFace,
  PlacedCard,
  WinOverlay,
  slotClass,
  toolbarButton,
  useCardBack,
} from '../../components/cards/CardViews';
import { columnAt, startGesture } from '../../components/cards/drag';
import { dailySeed, dateKey, formatDuration, parseDaily, parseSeed, plural, randomSeed } from '../../components/cards/seed';
import {
  readDaily,
  saveDaily,
  shareOrCopy,
  useBoardWidth,
  useCardGame,
  useUndoKey,
} from '../../components/cards/useCardGame';
import {
  COLUMNS,
  RUNS_TO_WIN,
  SUIT_COUNTS,
  cardsAt,
  deal as dealRow,
  dealBlocker,
  dealsLeft,
  hint,
  isWon,
  moveCards,
  nearlyWonGame,
  newGame,
  shareText,
  smartMove,
  suitLabel,
  type GameState,
  type Source,
  type SuitCount,
} from './engine';

const SUITS_KEY = 'spider-suits';

interface Placed {
  card: Card;
  x: number;
  y: number;
  z: number;
  src: Source;
}

function computeLayout(game: GameState, width: number) {
  const gap = Math.max(2, Math.round(width * 0.008));
  const cardW = (width - gap * (COLUMNS - 1)) / COLUMNS;
  const cardH = cardW * 1.4;
  const colX = (col: number) => col * (cardW + gap);
  const tableauTop = cardH + gap * 3;
  // Face-up cards need room to show their rank; face-down ones just a sliver.
  const upStep = Math.max(cardH * 0.27, 14);
  const downStep = Math.max(cardH * 0.1, 5);
  const placed: Placed[] = [];
  let tallest = cardH * 3;
  game.tableau.forEach((pile, index) => {
    let y = tableauTop;
    pile.forEach((card, i) => {
      placed.push({ card, x: colX(index), y, z: 100 + i, src: { index, cardIndex: i } });
      if (i < pile.length - 1) y += card.faceUp ? upStep : downStep;
    });
    tallest = Math.max(tallest, y - tableauTop + cardH);
  });
  return { gap, cardW, cardH, colX, tableauTop, height: tableauTop + tallest + gap, placed };
}

interface Deal {
  seed: number;
  daily: string | null;
  test: boolean;
}

const dailyKey = (date: string, suits: SuitCount) => `spider-daily:${date}:${suits}`;

function dealQuery(deal: Deal, suits: SuitCount): string {
  return deal.daily ? `?daily=${deal.daily}&suits=${suits}` : `?seed=${deal.seed}&suits=${suits}`;
}

function parseSuits(raw: string | null): SuitCount | null {
  return raw === '1' ? 1 : raw === '2' ? 2 : raw === '4' ? 4 : null;
}

function readSuits(): SuitCount {
  try {
    return parseSuits(window.localStorage.getItem(SUITS_KEY)) ?? 1;
  } catch {
    return 1;
  }
}

function initialDeal(): { deal: Deal; suits: SuitCount } {
  const q = new URLSearchParams(window.location.search);
  const suits = parseSuits(q.get('suits')) ?? readSuits();
  if (q.get('test') === 'finish') return { deal: { seed: 0, daily: null, test: true }, suits };
  const daily = parseDaily(q, dateKey(new Date()));
  if (daily) return { deal: { seed: dailySeed(daily), daily, test: false }, suits };
  return { deal: { seed: parseSeed(q.get('seed')) ?? randomSeed(), daily: null, test: false }, suits };
}

const dealGame = (deal: Deal, suits: SuitCount) =>
  deal.test ? nearlyWonGame(suits) : newGame(suits, mulberry32(deal.seed));

function Game() {
  const [initial] = useState(initialDeal);
  const [deal, setDeal] = useState<Deal>(initial.deal);
  const { game, commit, undo, canUndo, reset, undos, elapsed, startedAt, finishedAt } = useCardGame(
    () => dealGame(initial.deal, initial.suits),
    isWon,
  );
  const [drag, setDrag] = useState<{ ids: Set<string>; dx: number; dy: number } | null>(null);
  const [hinted, setHinted] = useState<Set<string> | null>(null);
  const [note, setNote] = useState('');
  const [pickingBack, setPickingBack] = useState(false);
  const { backId, backSrc, chooseBack } = useCardBack();
  const { ref: boardRef, width } = useBoardWidth();

  const layout = computeLayout(game, width || 700);
  const won = isWon(game);
  const today = dateKey(new Date());
  const dailyRecord = deal.daily ? readDaily(dailyKey(deal.daily, game.suits)) : null;
  const nextHint = won ? null : hint(game);
  const blocker = dealBlocker(game);
  const outOfMoves = !won && !nextHint && blocker === 'No deals left';

  useUndoKey(undo);

  const flash = (text: string) => {
    setNote(text);
    window.setTimeout(() => setNote(''), 2500);
  };

  useEffect(() => {
    if (deal.test) return;
    window.history.replaceState(null, '', window.location.pathname + dealQuery(deal, game.suits));
  }, [deal, game.suits]);

  useEffect(() => {
    if (won && deal.daily && startedAt !== null && finishedAt !== null) {
      saveDaily(dailyKey(deal.daily, game.suits), { moves: game.moves, ms: finishedAt - startedAt, undos, score: game.score });
    }
  }, [won, deal.daily, game.suits, game.moves, game.score, startedAt, finishedAt, undos]);

  const play = (next: GameState | null) => {
    if (next) setHinted(null);
    return commit(next, game);
  };

  const onDeal = () => {
    if (won) return;
    if (blocker) flash(blocker === 'No deals left' ? 'No deals left.' : 'Fill every empty column before dealing.');
    else play(dealRow(game));
  };

  const showHint = () => {
    if (!nextHint) {
      flash(blocker ? (blocker === 'No deals left' ? 'No useful moves left. Undo, or try another game.' : 'Nothing to move. Fill the empty column, then deal.') : 'Nothing useful to move. Deal a new row.');
      return;
    }
    const pile = game.tableau[nextHint.src.index];
    const target = game.tableau[nextHint.dst];
    const ids = new Set([...pile.slice(nextHint.src.cardIndex), ...target.slice(-1)].map((c) => c.id));
    setHinted(ids);
    window.setTimeout(() => setHinted((h) => (h === ids ? null : h)), 1600);
  };

  const onPointerDown = (e: React.PointerEvent, p: Placed) => {
    if (e.button !== 0 || won) return;
    const src = p.src;
    const cards = cardsAt(game, src);
    if (!cards) return;
    const board = boardRef.current!.getBoundingClientRect();
    const ids = new Set(cards.map((c) => c.id));
    startGesture(e, {
      onDrag: (dx, dy) => setDrag({ ids, dx, dy }),
      onEnd: () => setDrag(null),
      onTap: () => play(smartMove(game, src)),
      onDrop: (dx, dy, cx) => {
        const cols = [
          columnAt(p.x + dx + layout.cardW / 2, layout.cardW, layout.gap, COLUMNS),
          columnAt(cx - board.left, layout.cardW, layout.gap, COLUMNS),
        ];
        for (const col of cols) if (play(moveCards(game, src, col))) return;
      },
    });
  };

  const startDeal = (next: Deal, suits: SuitCount) => {
    try {
      window.localStorage.setItem(SUITS_KEY, String(suits));
    } catch {
      /* fine */
    }
    setDeal(next);
    reset(dealGame(next, suits));
    setDrag(null);
    setHinted(null);
    setNote('');
  };
  const newRandom = () => startDeal({ seed: randomSeed(), daily: null, test: false }, game.suits);
  const playDaily = () => startDeal({ seed: dailySeed(today), daily: today, test: false }, game.suits);
  const restart = () => startDeal(deal, game.suits);

  const share = async () => {
    const url = window.location.origin + window.location.pathname + dealQuery(deal, game.suits);
    const rec = !won && dailyRecord;
    const text = rec
      ? shareText({
          game: { ...game, moves: rec.moves, score: rec.score ?? game.score },
          seed: deal.seed,
          daily: deal.daily,
          won: true,
          ms: rec.ms,
          undos: rec.undos,
          url,
        })
      : shareText({ game, seed: deal.seed, daily: deal.daily, won, ms: elapsed, undos, url });
    const result = await shareOrCopy(text);
    if (result) flash(result);
  };

  const { cardW, cardH, colX, tableauTop, gap } = layout;
  const deals = dealsLeft(game);
  const stockStep = Math.min(gap + 4, cardW * 0.15);
  const doneStep = Math.min(cardW * 0.35, 18);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
        <div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-700 overflow-hidden" role="group" aria-label="Suits">
          {SUIT_COUNTS.map((suits) => (
            <button
              key={suits}
              type="button"
              onClick={() => {
                if (suits === game.suits) return;
                if (game.moves > 0 && !won && !window.confirm(`Start this deal again with ${suitLabel(suits)}?`)) return;
                startDeal(deal, suits);
              }}
              className={`px-3 py-1.5 ${
                game.suits === suits
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
              aria-pressed={game.suits === suits}
            >
              {suitLabel(suits)}
            </button>
          ))}
        </div>
        <button type="button" onClick={newRandom} className={toolbarButton}>
          New game
        </button>
        <button type="button" onClick={playDaily} disabled={deal.daily === today} className={toolbarButton}>
          Daily
        </button>
        <button type="button" onClick={undo} disabled={!canUndo} className={toolbarButton}>
          Undo
        </button>
        <button type="button" onClick={showHint} disabled={won} className={toolbarButton}>
          Hint
        </button>
        <div className="ml-auto flex gap-4 tabular-nums text-gray-600 dark:text-gray-400">
          <span>Score {game.score}</span>
          <span>Moves {game.moves}</span>
          <span>{formatDuration(elapsed)}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm text-gray-600 dark:text-gray-400">
        <span className="font-medium text-gray-800 dark:text-gray-200">
          {deal.test ? 'Test board' : deal.daily ? `Daily deal · ${deal.daily}` : `Game #${deal.seed}`}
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
        {note || (outOfMoves && 'No useful moves left. Undo, or try another game.')}
      </div>

      <div className="rounded-xl bg-emerald-800 p-2 sm:p-3 shadow-inner">
        <div ref={boardRef} className="relative select-none" style={{ height: layout.height }}>
          {/* Cleared runs, shown as their Kings, bottom left like Windows has them. */}
          <div
            className="absolute flex items-center text-white/40 text-xs"
            style={{ left: 0, top: 0, height: cardH }}
            aria-label={`${game.completed.length} of ${RUNS_TO_WIN} runs cleared`}
          >
            {game.completed.length === 0 && <span className="pl-1">Runs: 0/{RUNS_TO_WIN}</span>}
          </div>
          {game.completed.map((suit, i) => (
            <div
              key={`done${i}`}
              className="absolute"
              style={{ left: i * doneStep, top: 0, width: cardW, height: cardH, zIndex: 10 + i }}
            >
              <CardFace card={{ id: `done${i}`, suit, rank: 13, faceUp: true }} w={cardW} />
            </div>
          ))}

          {/* Stock: one back per deal left. Tap to deal a row. */}
          <button
            type="button"
            onClick={onDeal}
            disabled={deals === 0 || won}
            aria-label={deals ? `Deal a row, ${plural(deals, 'deal')} left` : 'No deals left'}
            className={`${deals ? '' : slotClass} absolute`}
            style={{
              left: colX(COLUMNS - 1) - stockStep * Math.max(0, deals - 1),
              top: 0,
              width: cardW + stockStep * Math.max(0, deals - 1),
              height: cardH,
            }}
          >
            {[...Array(deals).keys()].map((i) => (
              <span key={i} className="absolute top-0" style={{ left: i * stockStep, width: cardW, height: cardH }}>
                <CardBack src={backSrc} />
              </span>
            ))}
          </button>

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
              glow={hinted?.has(p.card.id)}
              onPointerDown={(e) => onPointerDown(e, p)}
            />
          ))}

          {won && (
            <WinOverlay
              summary={`Score ${game.score} · ${plural(game.moves, 'move')} · ${formatDuration(elapsed)} · ${suitLabel(game.suits)}${
                undos > 0 ? ` · ${plural(undos, 'undo')}` : ''
              }`}
              note={note}
              onShare={deal.test ? null : share}
              onNewGame={newRandom}
            />
          )}
        </div>
      </div>

      <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">
        Build down in any suit, but only a run in one suit moves together. A full King-to-Ace run in one suit
        leaves the table; clear all eight to win. Tap the deck to deal a new card onto every column (every column
        needs a card first). Tap a run to move it somewhere useful, or drag it. 1 suit is relaxing, 4 suits is not.
      </p>
    </div>
  );
}

const noopSubscribe = () => () => {};

export default function SpiderClient() {
  // The deal is random, so render the game on the client only.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return <div className="rounded-xl bg-emerald-800 aspect-[10/7]" />;
  return <Game />;
}
