'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ItemArt } from './art';
import { play, setMuted, unlockAudio } from './audio';
import {
  DECISION_LABEL,
  GUARD_HEIGHT_CM,
  ITEM_BY_ID,
  LAST_DAY,
  MEMOS,
  PEEK_SECONDS,
  currentCustomer,
  decide,
  formatClock,
  newGame,
  nextDay,
  peek,
  rulesForDay,
  startShift,
  tick,
} from './engine';
import type { Decision, GameState } from './engine';

const TICK_MS = 250;
const BEST_KEY = 'no-bags-please-best';
const BEST_EVENT = 'no-bags-please-best-change';

// ---- Best run (localStorage as an external store) --------------------------
// Stored as "days|bucks": shifts survived, then savings at the end.
function subscribeBest(cb: () => void) {
  window.addEventListener(BEST_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(BEST_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}
function readBest(): string {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}
function parseBest(raw: string): { days: number; bucks: number } | null {
  const [d, b] = raw.split('|').map(Number);
  return Number.isFinite(d) && Number.isFinite(b) ? { days: d, bucks: b } : null;
}
function saveBest(days: number, bucks: number) {
  try {
    const cur = parseBest(readBest());
    if (!cur || days > cur.days || (days === cur.days && bucks > cur.bucks)) {
      window.localStorage.setItem(BEST_KEY, `${days}|${bucks}`);
      window.dispatchEvent(new Event(BEST_EVENT));
    }
  } catch {
    /* storage unavailable — fine */
  }
}

const STAMP_STYLE: Record<Decision, string> = {
  wave: 'bg-emerald-700 hover:bg-emerald-600 active:bg-emerald-500',
  check: 'bg-amber-600 hover:bg-amber-500 active:bg-amber-400',
  deny: 'bg-red-700 hover:bg-red-600 active:bg-red-500',
};
const STAMP_KEY: Record<Decision, string> = { wave: '1', check: '2', deny: '3' };
const DECISIONS: Decision[] = ['wave', 'check', 'deny'];

const btn =
  'rounded-lg px-4 py-2 text-sm font-semibold select-none touch-manipulation bg-slate-800 text-slate-100 hover:bg-slate-700 active:bg-slate-600 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400';

const bucks = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n)} TB`;

export default function NoBagsPleaseClient() {
  const [game, setGame] = useState<GameState>(() => newGame(1));
  const [muted, setMutedState] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const best = parseBest(useSyncExternalStore(subscribeBest, readBest, () => ''));
  const primaryRef = useRef<HTMLButtonElement>(null);

  // A fresh random seed once we're in the browser (the server render uses seed 1).
  useEffect(() => {
    const t = setTimeout(() => setGame(newGame()), 0);
    return () => clearTimeout(t);
  }, []);

  // The shift clock.
  const inBooth = game.phase === 'booth';
  useEffect(() => {
    if (!inBooth) return;
    const id = setInterval(() => {
      if (document.hidden) return;
      setGame((g) => tick(g, TICK_MS / 1000));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [inBooth]);

  // Sounds and saving on phase changes.
  const { phase, day, savings } = game;
  useEffect(() => {
    if (phase === 'ledger') play('closing');
    if (phase === 'fired') {
      play('fired');
      saveBest(day - 1, 0);
    }
    if (phase === 'won') {
      play('won');
      saveBest(LAST_DAY, savings);
    }
    if (phase !== 'booth') primaryRef.current?.focus();
  }, [phase, day, savings]);

  const onDecide = useCallback((d: Decision) => {
    unlockAudio();
    play('stamp');
    setGame((g) => decide(g, d));
  }, []);

  const { last } = game;
  useEffect(() => {
    if (last && !last.correct) play('writeUp');
  }, [last]);

  const onPeek = useCallback(() => {
    unlockAudio();
    play('peek');
    setGame((g) => peek(g));
  }, []);

  const onContinue = useCallback(() => {
    unlockAudio();
    setGame((g) => (g.phase === 'memo' ? startShift(g) : g.phase === 'ledger' ? nextDay(g) : newGame()));
  }, []);

  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'b') setBookOpen((o) => !o);
      if (!inBooth) return;
      if (k === '1') onDecide('wave');
      else if (k === '2') onDecide('check');
      else if (k === '3') onDecide('deny');
      else if (k === 'p') onPeek();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inBooth, onDecide, onPeek]);

  const customer = currentCustomer(game);
  const item = customer ? ITEM_BY_ID[customer.itemId] : null;
  const left = game.queue.length - game.index;
  const rules = rulesForDay(game.day);
  const newRules = MEMOS[game.day].rules;

  return (
    <div className="mt-6 space-y-4">
      {/* HUD */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-slate-900 px-4 py-2 text-sm text-slate-100">
        <span className="font-semibold">
          Day {game.day}/{LAST_DAY}
        </span>
        <span className="font-mono tabular-nums">🕘 {formatClock(game.clock)}</span>
        <span>🧍 In line: {game.phase === 'booth' ? left : '—'}</span>
        <span className={game.writeUps > 2 ? 'text-red-400' : ''}>📝 Write-ups: {game.writeUps}</span>
        <span>
          💵 Today: <span className="font-mono">{bucks(game.earned - game.fines)}</span>
        </span>
        <span>
          🏦 Savings: <span className="font-mono">{bucks(game.savings)}</span>
        </span>
      </div>

      {/* Main panel */}
      {game.phase === 'memo' && (
        <article className="mx-auto max-w-xl rounded-sm border border-stone-300 bg-stone-50 p-6 text-stone-900 shadow-lg rotate-[-0.5deg]">
          <p className="text-xs font-bold tracking-widest text-red-700">HEAD OFFICE · MEMO · DAY {game.day}</p>
          <h2 className="mt-2 text-2xl font-bold">{MEMOS[game.day].title}</h2>
          <div className="mt-3 space-y-2 text-sm leading-relaxed">
            {MEMOS[game.day].body.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          <ul className="mt-4 space-y-1 border-t border-dashed border-stone-400 pt-3 text-sm font-semibold">
            {newRules.map((r) => (
              <li key={r}>➤ {r}</li>
            ))}
          </ul>
          <button type="button" ref={primaryRef} className={`${btn} mt-5 w-full`} onClick={onContinue}>
            {game.day === 1 ? 'Put on the vest' : 'Start shift'}
          </button>
        </article>
      )}

      {game.phase === 'booth' && customer && item && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <section className="relative rounded-xl border border-slate-700 bg-gradient-to-b from-sky-950 to-slate-900 p-4 text-slate-100">
              <p className="text-xs uppercase tracking-wider text-slate-400">At the door</p>
              <p className="text-lg font-bold">{customer.name}</p>
              <p className="mt-2 inline-block max-w-full rounded-2xl rounded-tl-none bg-white px-3 py-2 text-sm text-slate-900 shadow">
                “{customer.claim}”
              </p>
              <ItemArt key={game.index} id={item.id} className="mx-auto mt-2 h-56 w-full max-w-xs animate-[nbp-slide_0.3s_ease-out]" />
            </section>

            <section className="rounded-xl border border-slate-300 bg-amber-50 p-4 text-slate-900 dark:border-slate-700">
              <p className="text-xs uppercase tracking-wider text-slate-500">Inspection</p>
              <p className="text-lg font-bold">{item.name}</p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-slate-500">Height</dt>
                <dd className={item.heightCm > GUARD_HEIGHT_CM ? 'font-semibold text-red-700' : ''}>
                  {item.heightCm} cm {item.heightCm > GUARD_HEIGHT_CM && '(taller than you)'}
                </dd>
                <dt className="text-slate-500">Wheels</dt>
                <dd className={item.wheels ? 'font-semibold' : ''}>{item.wheels ? 'Yes' : 'None'}</dd>
                <dt className="text-slate-500">Carries things</dt>
                <dd>{item.carryall ? 'Yes' : 'No'}</dd>
              </dl>
              <ul className="mt-3 space-y-1 text-sm">
                {item.features.map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>
              <div className="mt-3 min-h-16 rounded-lg border border-dashed border-slate-400 p-2 text-sm">
                {!item.carryall ? (
                  <span className="text-slate-500">Nothing to peek into. It is, regrettably, just the {item.name.toLowerCase()}.</span>
                ) : game.peeked ? (
                  <span>
                    <span className="font-semibold">Inside:</span> {item.contents}
                  </span>
                ) : (
                  <button type="button" className={btn} onClick={onPeek}>
                    👀 Peek inside (P) · −{PEEK_SECONDS}s
                  </button>
                )}
              </div>
            </section>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {DECISIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onDecide(d)}
                className={`${STAMP_STYLE[d]} rounded-xl px-2 py-4 text-sm font-black uppercase tracking-wide text-white shadow select-none touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:text-base`}
              >
                {DECISION_LABEL[d]}
                <span className="block text-xs font-normal opacity-75">({STAMP_KEY[d]})</span>
              </button>
            ))}
          </div>
        </>
      )}

      {game.phase === 'ledger' && game.ledger && (
        <article className="mx-auto max-w-md rounded-sm border border-stone-300 bg-white p-6 font-mono text-sm text-stone-900 shadow-lg">
          <p className="text-center font-bold">*** END OF SHIFT · DAY {game.day} ***</p>
          <p className="mt-1 text-center text-xs text-stone-500">
            Served {game.ledger.served} · Left in line {game.ledger.missed} · Write-ups {game.writeUps}
          </p>
          <table className="mt-4 w-full">
            <tbody>
              <LedgerRow label="Savings" amount={game.ledger.before} />
              <LedgerRow label={`Pay (${game.correct} correct calls)`} amount={game.ledger.earned} sign="+" />
              {game.ledger.fines > 0 && <LedgerRow label="Write-up fines" amount={game.ledger.fines} sign="−" />}
              {game.ledger.expenses.map((e) => (
                <LedgerRow key={e.label} label={e.label} amount={e.amount} sign="−" />
              ))}
              <tr className="border-t-2 border-double border-stone-900 font-bold">
                <td className="pt-1">Total</td>
                <td className={`pt-1 text-right ${game.ledger.after < 0 ? 'text-red-700' : ''}`}>{bucks(game.ledger.after)}</td>
              </tr>
            </tbody>
          </table>
          <button type="button" ref={primaryRef} className={`${btn} mt-5 w-full font-sans`} onClick={onContinue}>
            {game.ledger.after < 0 ? 'Uh oh' : game.day >= LAST_DAY ? 'Collect your plaque' : 'Go home, come back tomorrow'}
          </button>
        </article>
      )}

      {(game.phase === 'fired' || game.phase === 'won') && (
        <article className="mx-auto max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 text-center text-slate-100 shadow-lg">
          <p className="text-4xl">{game.phase === 'won' ? '🏆' : '📦'}</p>
          <h2 className="mt-2 text-2xl font-bold">
            {game.phase === 'won' ? 'Employee of the Month' : "You're fired."}
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            {game.phase === 'won'
              ? `Your photo goes up by the customer service desk, laminated. You leave with ${bucks(game.savings)} and the respect of Head Office, which is not redeemable.`
              : `You couldn't make rent on day ${game.day}. Hand in the vest. The new guard is already asking whether a harp is a bag.`}
          </p>
          <p className="mt-3 text-xs text-slate-400">
            {game.totalCorrect} correct calls · {game.totalWrong} write-ups
          </p>
          <button type="button" ref={primaryRef} className={`${btn} mt-5 bg-amber-600 hover:bg-amber-500`} onClick={onContinue}>
            Reapply for the job
          </button>
        </article>
      )}

      {/* Last call */}
      <p role="status" aria-live="polite" className="min-h-6 text-center text-sm">
        {game.phase === 'booth' && game.last && (
          <span
            key={game.index}
            className={`inline-block rounded px-3 py-1 ${game.last.correct ? 'bg-emerald-100 text-emerald-900' : 'bg-pink-100 text-pink-900 rotate-[-1deg]'}`}
          >
            {game.last.correct ? (
              <>
                ✔ {game.last.itemName}: {DECISION_LABEL[game.last.decision]}.
              </>
            ) : (
              <>
                <strong>WRITE-UP:</strong> {game.last.itemName} should have been{' '}
                <strong>{DECISION_LABEL[game.last.expected.decision].toUpperCase()}</strong>. {game.last.expected.reason}
                {game.last.fined && <> Fined.</>}
              </>
            )}
          </span>
        )}
      </p>

      {/* Rulebook */}
      <div className="rounded-xl border border-slate-300 dark:border-slate-700">
        <button
          type="button"
          className="flex w-full items-center justify-between px-4 py-2 text-left text-sm font-semibold"
          aria-expanded={bookOpen}
          onClick={() => setBookOpen((o) => !o)}
        >
          <span>📘 Rulebook (B)</span>
          <span>{bookOpen ? '▲' : '▼'}</span>
        </button>
        {bookOpen && (
          <div className="border-t border-slate-300 px-4 py-3 text-sm dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              If more than one rule applies, the first match in this order wins: contraband, wheels, fire code,
              bagpipes, milk, instruments, bags.
            </p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              {rules.map((r) => (
                <li key={r} className={newRules.includes(r) && game.day > 1 ? 'font-semibold' : ''}>
                  {r}
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              You are {GUARD_HEIGHT_CM} cm tall. Head Office measured.
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" className={btn} aria-pressed={muted} onClick={toggleMute}>
          {muted ? '🔇 Muted' : '🔊 Sound'}
        </button>
        <span className="text-xs text-gray-600 dark:text-gray-400">
          Best: {best ? (best.days >= LAST_DAY ? `Employee of the Month, ${bucks(best.bucks)}` : `survived ${best.days} day${best.days === 1 ? '' : 's'}`) : '—'}
        </span>
      </div>

      <p className="text-center text-xs text-gray-500 dark:text-gray-400">
        Read the item, not the customer. Stamp with 1 / 2 / 3, peek with P, open the rulebook with B. The shift runs 9 to 9.
        Two free write-ups a day; after that they cost you.
      </p>

      <style>{`@keyframes nbp-slide { from { transform: translateX(40%); opacity: 0 } to { transform: none; opacity: 1 } }`}</style>
    </div>
  );
}

function LedgerRow({ label, amount, sign }: { label: string; amount: number; sign?: '+' | '−' }) {
  return (
    <tr>
      <td className="py-0.5">{label}</td>
      <td className="py-0.5 text-right">
        {sign ?? ''}
        {bucks(amount)}
      </td>
    </tr>
  );
}
