'use client';

import { useCallback, useEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  bustChance,
  CHARGE_TARGET,
  MAX_ROUNDS,
  createInitialState,
  generateDailySeed,
  generateSeed,
  getModuleTemplate,
  MIN_COLLECTION_SIZE,
  previewEffect,
  reduceGameState,
  wouldBust,
} from './engine';
import { CoreKind, CoreModule, GameAction, GameMode, GameState, ResolvedEffect, RoundSnapshot } from './types';

type Dispatch = React.Dispatch<GameAction>;

type WarpProtocolClientProps = {
  initialSeed?: string;
  /** Used for the first game when there is no `initialSeed`. */
  randomSeed: string;
  initialMode?: GameMode;
  initialDailyDate?: string;
};

const ANIMATIONS = `
@keyframes wp-pop { 0% { transform: scale(0.6) translateY(-8px); opacity: 0; } 70% { transform: scale(1.06); opacity: 1; } 100% { transform: scale(1); } }
@keyframes wp-shake { 0%,100% { transform: translateX(0); } 20% { transform: translateX(-6px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(4px); } }
@keyframes wp-glow { 0%,100% { box-shadow: 0 0 0 0 rgba(34,211,238,0); } 50% { box-shadow: 0 0 24px 4px rgba(34,211,238,0.45); } }
.wp-pop { animation: wp-pop 260ms ease-out both; }
.wp-shake { animation: wp-shake 380ms ease-in-out; }
.wp-glow { animation: wp-glow 1.6s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .wp-pop, .wp-shake, .wp-glow { animation: none; } }
`;

function todayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function bestKey(seed: string): string {
  return `warp-protocol:best:${seed}`;
}

function readBest(seed: string): number | null {
  try {
    const value = window.localStorage.getItem(bestKey(seed));
    return value ? Number.parseInt(value, 10) : null;
  } catch {
    return null;
  }
}

const BEST_EVENT = 'warp-protocol:best';

function writeBest(seed: string, rounds: number) {
  try {
    window.localStorage.setItem(bestKey(seed), String(rounds));
  } catch {
    // Storage unavailable; best scores are a convenience only.
  }
  window.dispatchEvent(new Event(BEST_EVENT));
}

function subscribeBest(onChange: () => void): () => void {
  window.addEventListener(BEST_EVENT, onChange);
  return () => window.removeEventListener(BEST_EVENT, onChange);
}

function roundEmoji(round: RoundSnapshot): string {
  if (round.outcome === 'busted') return '🟥';
  if (round.bonuses.some((bonus) => bonus.label.startsWith('Redline'))) return '🔥';
  if (round.outcome === 'clean-sweep') return '✨';
  return round.charge > 0 ? '🟩' : '⬜';
}

// ---------------------------------------------------------------------------
// Small presentational pieces

function EffectPills({ effect, text }: { effect: ResolvedEffect; text?: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs">
      {effect.flux !== 0 ? <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-300">+{effect.flux} ⚡</span> : null}
      {effect.charge !== 0 ? <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-semibold text-cyan-300">+{effect.charge} ✦</span> : null}
      <span
        className={`rounded px-1.5 py-0.5 font-semibold ${
          effect.heat > 0 ? 'bg-rose-500/15 text-rose-300' : effect.heat < 0 ? 'bg-sky-500/15 text-sky-300' : 'bg-slate-700/50 text-slate-400'
        }`}
      >
        {effect.heat > 0 ? '+' : ''}
        {effect.heat} heat
      </span>
      {text ? <span className="text-slate-400">{text}</span> : null}
    </span>
  );
}

function baseEffect(core: Omit<CoreModule, 'id'>): ResolvedEffect {
  return { flux: core.flux, charge: core.charge, heat: core.heat };
}

function ModuleIcon({ item, tone = 'normal' }: { item: Omit<CoreModule, 'id'>; tone?: 'normal' | 'danger' | 'charge' }) {
  const toneClass =
    tone === 'danger'
      ? 'border-rose-500 bg-rose-500/20 text-rose-200'
      : tone === 'charge'
        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
        : 'border-slate-600 bg-slate-800 text-slate-100';
  return (
    <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-lg ${toneClass}`} aria-hidden>
      {item.icon}
    </span>
  );
}

function HeatGauge({ heat, limit }: { heat: number; limit: number }) {
  const segments = Array.from({ length: limit }, (_, index) => index + 1);
  const over = heat > limit;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-semibold text-slate-300">Reactor heat</span>
        <span className={`font-mono text-lg font-bold ${over ? 'text-rose-400' : heat === limit ? 'text-orange-300' : 'text-slate-100'}`}>
          {heat} / {limit}
        </span>
      </div>
      <div className="flex gap-1" role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={heat} aria-label="Reactor heat">
        {segments.map((segment) => {
          const filled = segment <= heat;
          const ratio = segment / limit;
          const color = !filled
            ? 'bg-slate-800'
            : over
              ? 'bg-rose-500'
              : ratio > 0.85
                ? 'bg-orange-500'
                : ratio > 0.6
                  ? 'bg-amber-400'
                  : 'bg-emerald-400';
          return <div key={segment} className={`h-4 flex-1 rounded-sm transition-colors duration-200 ${color}`} />;
        })}
        {over ? <div className="h-4 w-4 rounded-sm bg-rose-500 text-center text-[10px] font-bold leading-4">!</div> : null}
      </div>
    </div>
  );
}

function ChargeBar({ charge, target, pending }: { charge: number; target: number; pending: number }) {
  const pct = Math.min(100, (charge / target) * 100);
  const pendingPct = Math.min(100 - pct, (pending / target) * 100);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-semibold text-slate-300">Jump drive</span>
        <span className="font-mono font-bold text-cyan-300">
          ✦ {charge}
          {pending > 0 ? <span className="text-cyan-500"> (+{pending})</span> : null} / {target}
        </span>
      </div>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-800">
        <div className="h-full bg-cyan-400 transition-all duration-300" style={{ width: `${pct}%` }} />
        <div className="h-full bg-cyan-400/35 transition-all duration-300" style={{ width: `${pendingPct}%` }} />
      </div>
    </div>
  );
}

function Panel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-slate-800 bg-slate-900/80 p-4 ${className}`}>{children}</section>;
}

// ---------------------------------------------------------------------------
// Phase views

function DrawingView({ state, dispatch }: { state: GameState; dispatch: Dispatch }) {
  const chance = bustChance(state);
  const pct = Math.round(chance * 100);
  const redlineReady = state.roundCharge > 0 && state.roundHeat === state.heatLimit;
  const bagGroups = useMemo(() => {
    const groups = new Map<CoreKind, { module: CoreModule; count: number; danger: number }>();
    for (const core of state.bag) {
      const entry = groups.get(core.kind) ?? { module: core, count: 0, danger: 0 };
      entry.count += 1;
      if (wouldBust(state, core)) entry.danger += 1;
      groups.set(core.kind, entry);
    }
    return [...groups.values()].sort((a, b) => a.module.cost - b.module.cost || a.module.name.localeCompare(b.module.name));
  }, [state]);

  const riskColor = pct === 0 ? 'text-emerald-300' : pct < 25 ? 'text-amber-200' : pct < 50 ? 'text-orange-300' : 'text-rose-400';

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Panel className="space-y-4 lg:col-span-3">
        <HeatGauge heat={state.roundHeat} limit={state.heatLimit} />

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-slate-950 p-2">
            <p className="text-[11px] uppercase tracking-wide text-slate-500">Overheat risk</p>
            <p className={`text-2xl font-bold ${riskColor}`}>{pct}%</p>
          </div>
          <div className="rounded-lg bg-slate-950 p-2">
            <p className="text-[11px] uppercase tracking-wide text-slate-500">This round</p>
            <p className="text-2xl font-bold text-amber-300">+{state.roundFlux} ⚡</p>
          </div>
          <div className="rounded-lg bg-slate-950 p-2">
            <p className="text-[11px] uppercase tracking-wide text-slate-500">This round</p>
            <p className="text-2xl font-bold text-cyan-300">
              +{state.roundCharge}
              {redlineReady ? ' ×2' : ''} ✦
            </p>
          </div>
        </div>

        {state.peek ? (
          <div className={`rounded-lg border p-3 text-sm ${wouldBust(state, state.peek) ? 'border-rose-500 bg-rose-500/10 text-rose-200' : 'border-emerald-500 bg-emerald-500/10 text-emerald-200'}`}>
            Scanner: next module is <strong>{state.peek.icon} {state.peek.name}</strong>
            {wouldBust(state, state.peek) ? ' — it will overheat you.' : ' — safe to draw.'}
          </div>
        ) : null}
        {redlineReady ? (
          <div className="wp-glow rounded-lg border border-cyan-400 bg-cyan-500/10 p-3 text-sm text-cyan-100">
            🔥 Redline! Heat is exactly at the limit — bank now to <strong>double</strong> this round&apos;s charge.
          </div>
        ) : null}

        <div>
          <p className="mb-2 text-xs uppercase tracking-wide text-slate-500">Installed this round</p>
          {state.drawn.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing yet. Draw your first module.</p>
          ) : (
            <ol className="flex flex-wrap gap-2">
              {state.drawn.map(({ module: core, effect }) => (
                <li key={core.id} className="wp-pop flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 py-1 pl-1 pr-2">
                  <ModuleIcon item={core} tone={effect.charge > 0 ? 'charge' : 'normal'} />
                  <span>
                    <span className="block text-xs font-semibold text-slate-200">{core.name}</span>
                    <EffectPills effect={effect} />
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => dispatch({ type: 'draw-module' })}
            className="flex-1 rounded-lg bg-cyan-600 px-4 py-3 text-base font-bold text-white transition hover:bg-cyan-500 active:scale-95"
          >
            Draw <kbd className="ml-1 rounded bg-cyan-800 px-1 text-xs">Space</kbd>
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: 'stop-and-bank' })}
            disabled={state.drawn.length === 0}
            className="flex-1 rounded-lg bg-emerald-600 px-4 py-3 text-base font-bold text-white transition hover:bg-emerald-500 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
          >
            Bank <kbd className="ml-1 rounded bg-emerald-800 px-1 text-xs">B</kbd>
          </button>
        </div>
      </Panel>

      <Panel className="lg:col-span-2">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-semibold">Bag</h2>
          <span className="text-xs text-slate-400">{state.bag.length} left</span>
        </div>
        <p className="mb-3 text-xs text-slate-500">Red modules would overheat the reactor if drawn now.</p>
        <ul className="space-y-2">
          {bagGroups.map(({ module: core, count, danger }) => {
            const effect = previewEffect(state, core);
            return (
              <li
                key={core.kind}
                className={`flex items-center gap-2 rounded-lg border p-1.5 transition-colors ${danger > 0 ? 'border-rose-500/60 bg-rose-500/5' : 'border-slate-800 bg-slate-950'}`}
              >
                <ModuleIcon item={core} tone={danger > 0 ? 'danger' : effect.charge > 0 ? 'charge' : 'normal'} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {count}× {core.name}
                  </p>
                  <EffectPills effect={effect} />
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );
}

function SalvageView({ state, dispatch }: { state: GameState; dispatch: Dispatch }) {
  return (
    <Panel className="wp-pop border-rose-500/70 bg-rose-950/40 text-center">
      <p className="text-4xl" aria-hidden>
        💥
      </p>
      <h2 className="mt-1 text-2xl font-bold text-rose-200">Overheat!</h2>
      <p className="mt-1 text-sm text-rose-100/80">
        Heat hit {state.roundHeat}/{state.heatLimit}. The crew can save one thing from the wreckage.
      </p>
      <div className="mx-auto mt-4 flex max-w-md flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => dispatch({ type: 'salvage', choice: 'flux' })}
          className="flex-1 rounded-lg bg-amber-600 px-4 py-3 font-bold text-white transition hover:bg-amber-500 active:scale-95"
        >
          Keep +{state.roundFlux} ⚡ <kbd className="ml-1 rounded bg-amber-800 px-1 text-xs">1</kbd>
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: 'salvage', choice: 'charge' })}
          className="flex-1 rounded-lg bg-cyan-600 px-4 py-3 font-bold text-white transition hover:bg-cyan-500 active:scale-95"
        >
          Keep +{state.roundCharge} ✦ <kbd className="ml-1 rounded bg-cyan-800 px-1 text-xs">2</kbd>
        </button>
      </div>
    </Panel>
  );
}

function RoundResult({ round }: { round: RoundSnapshot }) {
  const title =
    round.outcome === 'busted' ? `Round ${round.number}: overheated` : round.outcome === 'clean-sweep' ? `Round ${round.number}: clean sweep!` : `Round ${round.number}: banked`;
  return (
    <div
      className={`wp-pop rounded-lg border p-3 ${round.outcome === 'busted' ? 'border-rose-500/60 bg-rose-500/10' : 'border-emerald-500/60 bg-emerald-500/10'}`}
    >
      <p className="font-semibold">
        {roundEmoji(round)} {title}
      </p>
      <p className="text-sm text-slate-300">
        +{round.flux} ⚡ · +{round.charge} ✦
        {round.salvaged ? ` (salvaged ${round.salvaged})` : ''}
        {round.bonuses.map((bonus) => ` · ${bonus.label} +${bonus.charge} ✦`).join('')}
      </p>
    </div>
  );
}

function ShopView({ state, dispatch }: { state: GameState; dispatch: Dispatch }) {
  const lastRound = state.history.at(-1);
  const canScrap = state.collection.length > MIN_COLLECTION_SIZE && state.flux >= state.scrapCost;
  const collectionGroups = useMemo(() => {
    const groups = new Map<CoreKind, CoreModule[]>();
    for (const core of state.collection) {
      groups.set(core.kind, [...(groups.get(core.kind) ?? []), core]);
    }
    return [...groups.values()].sort((a, b) => a[0].cost - b[0].cost || a[0].name.localeCompare(b[0].name));
  }, [state.collection]);
  const collectionHeat = state.collection.reduce((sum, core) => sum + core.heat, 0);

  return (
    <div className="space-y-4">
      {lastRound ? <RoundResult round={lastRound} /> : null}
      <div className="grid gap-4 lg:grid-cols-5">
        <Panel className="lg:col-span-3">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-semibold">Shipyard</h2>
            <span className="font-mono text-lg font-bold text-amber-300">{state.flux} ⚡</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {state.shopKinds.map((kind) => {
              const template = getModuleTemplate(kind);
              const affordable = state.flux >= template.cost;
              return (
                <button
                  key={kind}
                  type="button"
                  disabled={!affordable}
                  onClick={() => dispatch({ type: 'buy-module', kind })}
                  className="flex items-start gap-2 rounded-lg border border-slate-700 bg-slate-950 p-2 text-left transition hover:border-cyan-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-700"
                >
                  <ModuleIcon item={template} tone={template.charge > 0 || kind === 'redline-capacitor' ? 'charge' : 'normal'} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold">{template.name}</span>
                      <span className="text-sm font-bold text-amber-300">{template.cost} ⚡</span>
                    </span>
                    <EffectPills effect={baseEffect(template)} text={template.effectText} />
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              disabled={state.flux < state.nextHeatLimitCost}
              onClick={() => dispatch({ type: 'buy-heat-limit' })}
              className="flex items-start gap-2 rounded-lg border border-dashed border-slate-600 bg-slate-950 p-2 text-left transition hover:border-cyan-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-600"
            >
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-orange-500 bg-orange-500/20 text-lg" aria-hidden>
                ⛨
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold">Reinforce reactor</span>
                  <span className="text-sm font-bold text-amber-300">{state.nextHeatLimitCost} ⚡</span>
                </span>
                <span className="text-xs text-slate-400">
                  Heat limit {state.heatLimit} → {state.heatLimit + 1} (permanent)
                </span>
              </span>
            </button>
          </div>
        </Panel>

        <Panel className="lg:col-span-2">
          <div className="mb-1 flex items-baseline justify-between">
            <h2 className="font-semibold">Your modules</h2>
            <span className="text-xs text-slate-400">
              {state.collection.length} modules · {collectionHeat} total heat
            </span>
          </div>
          <p className="mb-3 text-xs text-slate-500">
            Scrap a module for {state.scrapCost} ⚡ to thin your bag (minimum {MIN_COLLECTION_SIZE}).
          </p>
          <ul className="space-y-2">
            {collectionGroups.map((modules) => {
              const core = modules[0];
              return (
                <li key={core.kind} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 p-1.5">
                  <ModuleIcon item={core} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {modules.length}× {core.name}
                    </p>
                    <EffectPills effect={baseEffect(core)} text={core.effectText} />
                  </div>
                  <button
                    type="button"
                    disabled={!canScrap}
                    onClick={() => dispatch({ type: 'scrap-module', id: modules[modules.length - 1].id })}
                    className="rounded px-2 py-1 text-xs font-semibold text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                    aria-label={`Scrap one ${core.name}`}
                  >
                    Scrap
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <button
        type="button"
        onClick={() => dispatch({ type: 'start-next-round' })}
        className="w-full rounded-lg bg-indigo-600 px-4 py-3 text-base font-bold text-white transition hover:bg-indigo-500 active:scale-[0.99]"
      >
        Launch round {state.rounds + 1} of {state.maxRounds} <kbd className="ml-1 rounded bg-indigo-800 px-1 text-xs">Enter</kbd>
      </button>
    </div>
  );
}

function EndView({
  state,
  best,
  onShare,
  shareCopied,
  onNewRun,
}: {
  state: GameState;
  best: number | null;
  onShare: () => void;
  shareCopied: boolean;
  onNewRun: () => void;
}) {
  const won = state.status === 'won';
  const lastRound = state.history.at(-1);
  return (
    <div className="space-y-4">
      {lastRound ? <RoundResult round={lastRound} /> : null}
      <Panel className={`wp-pop text-center ${won ? 'border-cyan-400 bg-cyan-950/40' : 'border-slate-600'}`}>
        <p className="text-5xl" aria-hidden>
          {won ? '🚀' : '🛰️'}
        </p>
        <h2 className="mt-2 text-2xl font-bold">{won ? `Warp jump in round ${state.rounds}!` : 'The drive never caught.'}</h2>
        <p className="mt-1 text-slate-300">
          {won
            ? `Charged ${state.charge}/${state.chargeTarget} with ${state.maxRounds - state.rounds} round${state.maxRounds - state.rounds === 1 ? '' : 's'} to spare.`
            : `Out of time at ${state.charge}/${state.chargeTarget} charge.`}
          {best !== null ? ` Your best on this seed: round ${best}.` : ''}
        </p>
        <p className="mt-3 text-2xl tracking-wider">{state.history.map(roundEmoji).join('')}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onShare} className="rounded-lg bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-500">
            {shareCopied ? 'Copied!' : 'Share result'}
          </button>
          <button type="button" onClick={onNewRun} className="rounded-lg bg-fuchsia-600 px-4 py-2 font-bold text-white hover:bg-fuchsia-500">
            New run
          </button>
        </div>
      </Panel>
    </div>
  );
}

function HowToPlay() {
  return (
    <details className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">
      <summary className="cursor-pointer font-semibold text-slate-100">How to play</summary>
      <ul className="mt-3 list-disc space-y-1 pl-5">
        <li>
          Charge the jump drive to <strong>✦ {CHARGE_TARGET}</strong> within <strong>{MAX_ROUNDS} rounds</strong>. Fewer rounds is a better score.
        </li>
        <li>Each round, draw modules from your bag one at a time. They make flux ⚡ (money), charge ✦ (progress) and heat.</li>
        <li>
          If heat goes <strong>over</strong> the limit you overheat and only salvage your flux <em>or</em> your charge. Bank before that to keep both.
        </li>
        <li>
          <strong>Redline:</strong> bank with heat exactly at the limit to double that round&apos;s charge. <strong>Clean sweep:</strong> draw your whole bag
          without overheating for +1 ✦.
        </li>
        <li>Between rounds, spend flux on Warp Cores (your main charge source), coolers, special modules or a bigger heat limit. Scrap weak modules to thin the bag.</li>
      </ul>
    </details>
  );
}

// ---------------------------------------------------------------------------

export default function WarpProtocolClient({ initialSeed, randomSeed, initialMode = 'random', initialDailyDate }: WarpProtocolClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  // Kept from the first render: `randomSeed` is different every time the server renders the page.
  const [seed] = useState(() => initialSeed?.trim() || randomSeed);
  const [state, dispatch] = useReducer(reduceGameState, seed, (startingSeed) =>
    createInitialState(startingSeed, { mode: initialMode, dailyDate: initialDailyDate ?? null }),
  );
  const [seedInput, setSeedInput] = useState(initialSeed ?? '');
  const [shareCopied, setShareCopied] = useState(false);
  const best = useSyncExternalStore(
    subscribeBest,
    () => readBest(state.seed),
    () => null,
  );

  const replaceRunUrl = useCallback(
    (nextMode: GameMode, nextSeed: string, nextDailyDate?: string | null) => {
      const params = new URLSearchParams();
      params.set('mode', nextMode);
      if (nextMode === 'daily') params.set('date', nextDailyDate ?? todayDateString());
      params.set('seed', nextSeed);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router],
  );

  useEffect(() => {
    if (!initialSeed) replaceRunUrl(initialMode, seed, initialDailyDate ?? null);
  }, [initialDailyDate, initialMode, initialSeed, replaceRunUrl, seed]);

  // Record the best (fewest rounds) win per seed.
  useEffect(() => {
    if (state.status !== 'won') return;
    const stored = readBest(state.seed);
    if (stored === null || state.rounds < stored) writeBest(state.seed, state.rounds);
  }, [state.seed, state.status, state.rounds]);

  const startRandomRun = useCallback(() => {
    const nextSeed = generateSeed();
    dispatch({ type: 'new-run', seed: nextSeed, mode: 'random', dailyDate: null });
    setSeedInput(nextSeed);
    replaceRunUrl('random', nextSeed, null);
  }, [replaceRunUrl]);

  // Keyboard shortcuts.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (state.status !== 'playing') return;
      if (state.roundStatus === 'drawing') {
        if (event.key === ' ' || event.key === 'd') {
          event.preventDefault();
          dispatch({ type: 'draw-module' });
        } else if (event.key === 'b') {
          dispatch({ type: 'stop-and-bank' });
        }
      } else if (state.roundStatus === 'salvage') {
        if (event.key === '1') dispatch({ type: 'salvage', choice: 'flux' });
        if (event.key === '2') dispatch({ type: 'salvage', choice: 'charge' });
      } else if (state.roundStatus === 'shop' && event.key === 'Enter' && target?.tagName !== 'BUTTON') {
        dispatch({ type: 'start-next-round' });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.status, state.roundStatus]);

  const challengeLabel = state.mode === 'daily' ? `Daily ${state.dailyDate ?? todayDateString()}` : `Seed ${state.seed.split(':').at(-1)}`;
  const pendingCharge = state.roundStatus === 'drawing' ? state.roundCharge : 0;

  async function copyShareResult() {
    const result = state.status === 'won' ? `Jumped in round ${state.rounds}/${state.maxRounds}` : `Stranded at ✦${state.charge}/${state.chargeTarget}`;
    const url = `${window.location.origin}${pathname}?mode=${state.mode}${state.mode === 'daily' ? `&date=${state.dailyDate}` : ''}&seed=${encodeURIComponent(state.seed)}`;
    const text = `Warp Protocol · ${challengeLabel}\n${result}\n${state.history.map(roundEmoji).join('')}\n${url}`;
    try {
      await navigator.clipboard.writeText(text);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 1500);
    } catch {
      window.prompt('Copy your result:', text);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-6 text-slate-100 sm:p-10">
      <style>{ANIMATIONS}</style>
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Warp Protocol</h1>
            <p className="text-xs text-slate-400">
              {challengeLabel} · {state.seedModifier}
            </p>
          </div>
          <Link href="/" className="text-sm text-cyan-300 hover:text-cyan-200">
            Back to home
          </Link>
        </div>

        <Panel className="grid gap-4 sm:grid-cols-[auto_1fr_auto] sm:items-center">
          <div className="text-center sm:text-left">
            <p className="text-[11px] uppercase tracking-wide text-slate-500">Round</p>
            <p className="font-mono text-2xl font-bold">
              {Math.min(state.rounds + (state.status === 'playing' && state.roundStatus !== 'shop' ? 1 : 0), state.maxRounds) || 1}
              <span className="text-slate-500">/{state.maxRounds}</span>
            </p>
          </div>
          <ChargeBar charge={state.charge} target={state.chargeTarget} pending={pendingCharge} />
          <div className="flex justify-center gap-4 text-center sm:justify-end">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Flux</p>
              <p className="font-mono text-2xl font-bold text-amber-300">{state.flux} ⚡</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">History</p>
              <p className="text-lg leading-8">{state.history.length ? state.history.map(roundEmoji).join('') : '—'}</p>
            </div>
          </div>
        </Panel>

        {state.status !== 'playing' ? (
          <EndView state={state} best={best} onShare={copyShareResult} shareCopied={shareCopied} onNewRun={startRandomRun} />
        ) : state.roundStatus === 'drawing' ? (
          <DrawingView key={`round-${state.rounds}`} state={state} dispatch={dispatch} />
        ) : state.roundStatus === 'salvage' ? (
          <div className="space-y-4">
            <SalvageView state={state} dispatch={dispatch} />
            <div className="wp-shake">
              <Panel>
                <HeatGauge heat={state.roundHeat} limit={state.heatLimit} />
              </Panel>
            </div>
          </div>
        ) : (
          <ShopView state={state} dispatch={dispatch} />
        )}

        <HowToPlay />

        <details className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Runs &amp; seeds</summary>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={startRandomRun} className="rounded bg-slate-800 px-3 py-2 font-semibold hover:bg-slate-700">
              New random run
            </button>
            <button
              type="button"
              onClick={() => {
                const nextDailyDate = todayDateString();
                const nextSeed = generateDailySeed(nextDailyDate);
                dispatch({ type: 'new-run', seed: nextSeed, mode: 'daily', dailyDate: nextDailyDate });
                replaceRunUrl('daily', nextSeed, nextDailyDate);
              }}
              className="rounded bg-slate-800 px-3 py-2 font-semibold hover:bg-slate-700"
            >
              Today&apos;s daily
            </button>
            <input
              type="text"
              value={seedInput}
              onChange={(event) => setSeedInput(event.target.value)}
              placeholder="Enter a seed"
              className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <button
              type="button"
              onClick={() => {
                const nextSeed = seedInput.trim() || state.seed;
                dispatch({ type: 'new-run', seed: nextSeed, mode: 'seeded', dailyDate: null });
                setSeedInput(nextSeed);
                replaceRunUrl('seeded', nextSeed, null);
              }}
              className="rounded bg-slate-800 px-3 py-2 font-semibold hover:bg-slate-700"
            >
              Play seed
            </button>
          </div>
          <p className="mt-2 break-all font-mono text-xs text-slate-500">{state.seed}</p>
        </details>

        <details className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Run log</summary>
          <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto text-slate-400">
            {state.log.map((entry, index) => (
              <li key={`${index}-${entry}`}>{entry}</li>
            ))}
          </ul>
        </details>
      </div>
    </main>
  );
}
