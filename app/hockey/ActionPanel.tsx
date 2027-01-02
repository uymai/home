import { useRef } from 'react';
import type { ReactNode } from 'react';
import { actionHint, endTurnNote, missingActions, percent, skaterNote } from './advice';
import { contestChance } from './dice';
import {
  TEAM_NAMES,
  carrierOf,
  isOffside,
  legsBonus,
  nameOf,
  shotContest,
  turnsUntilFrozen,
} from './engine';
import { OneTimerOption, PlayerOption, checkOptions, teammatesOf } from './options';
import { BUTTON, TEAM_TEXT } from './teamStyles';
import { Contest, GameAction, GameState, Skater } from './types';
import { useFocusRescue } from './useFocusRescue';

const POSITION_NAMES: Record<string, string> = {
  C: 'Center',
  LW: 'Left wing',
  RW: 'Right wing',
  LD: 'Left defense',
  RD: 'Right defense',
  G: 'Goalie',
};

// These don't depend on where anyone is standing, so they'd be noise on the buttons.
const NOT_ABOUT_POSITION = ['Fresh legs', 'Base', 'Puck control', 'Shooter'];

// Biggest first. A short screen has room for one on each button, a normal phone for two, and a
// laptop for the lot. The dice screen lists them all under "Why?".
const REASON_VISIBILITY = ['', 'hidden [@media(min-height:40rem)]:inline'];
// A one-timer has two rolls to explain, so it gets one fewer for each.
const ONE_TIMER_REASON_VISIBILITY = ['hidden [@media(min-height:40rem)]:inline'];
const EXTRA_REASON_VISIBILITY = 'hidden [@media(min-width:48rem)_and_(min-height:40rem)]:inline';

// Why these odds: each modifier from the acting player's side, so minus is always bad.
function Reasons({ contest: { attack, defend }, visibility = REASON_VISIBILITY }: { contest: Contest; visibility?: string[] }) {
  const reasons = [...attack.modifiers, ...defend.modifiers.map(({ label, value }) => ({ label, value: -value }))]
    .filter(({ label, value }) => value !== 0 && !NOT_ABOUT_POSITION.includes(label))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .map(({ label, value }) => `${label} ${value > 0 ? '+' : '−'}${Math.abs(value)}`);
  return reasons.map((reason, index) => (
    <span key={reason} className={visibility[index] ?? EXTRA_REASON_VISIBILITY}>
      {index > 0 && ', '}
      {reason}
    </span>
  ));
}

function ActionButton({ label, note, color, onClick }: { label: ReactNode; note?: ReactNode; color: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${BUTTON} ${color} min-h-12 leading-tight [@media(max-height:40rem)]:py-1`}>
      {label}
      {note && <span className="block text-xs font-normal">{note}</span>}
    </button>
  );
}

export type Menu = 'main' | 'pass' | 'one-timer';

type Props = {
  state: GameState;
  selected: Skater;
  // Who would be put offside by one of the squares right next to the selected skater.
  willBeOffside: string[];
  // Passes and one-timers each need a target, so they open a second list instead of filling the
  // panel with a button per teammate. The ice shows the same targets while a list is open.
  menu: Menu;
  passes: PlayerOption[];
  oneTimers: OneTimerOption[];
  onMenu: (menu: Menu) => void;
  onSelect: (skaterId: string) => void;
  onAction: (action: GameAction) => void;
};

// Everything the current player can do on their turn, apart from skating itself, which is done
// by tapping the ice.
export default function ActionPanel({ state, selected, willBeOffside, menu, passes, oneTimers, onMenu, onSelect, onAction }: Props) {
  // Opening or closing a list replaces the button that was just pressed.
  const panelRef = useRef<HTMLDivElement>(null);
  const focusRescue = useFocusRescue(panelRef);

  const carrier = carrierOf(state);
  const teammates = teammatesOf(state);
  const offside = teammates.filter((skater) => isOffside(state, skater)).map(({ label }) => label);
  const shot = shotContest(state);
  const isTapIn = shot !== null && state.actionUsed;
  const hint = actionHint(state, selected);
  const missing = missingActions(state);
  const endNote = endTurnNote(state);
  const best = (options: { chance: number }[]) => `Best ${percent(Math.max(...options.map(({ chance }) => chance)))}`;

  return (
    <div ref={panelRef} tabIndex={-1} {...focusRescue} className="flex h-full flex-col gap-2 outline-none [@media(max-height:40rem)]:gap-1.5">
      <p className="flex flex-wrap items-baseline justify-between gap-x-2">
        <strong className={TEAM_TEXT[state.turn]}>
          {TEAM_NAMES[state.turn]} <span aria-hidden>{state.turn === 'home' ? '→' : '←'}</span> {state.points} point{state.points === 1 ? '' : 's'}
        </strong>
        {(!state.actionUsed || state.passingOpen) && state.points > 0 && <span className="text-sm">Act now: +{legsBonus(state.points)} on dice</span>}
      </p>

      {menu === 'main' && (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Choose a player">
            {teammates.map((skater) => (
              <button
                key={skater.id}
                type="button"
                aria-label={`Select ${POSITION_NAMES[skater.label]}${skater.id === carrier?.id ? ', has the puck' : ''}${isOffside(state, skater) ? ', offside' : ''}`}
                aria-pressed={skater.id === selected.id}
                onClick={() => onSelect(skater.id)}
                className={`h-9 flex-1 rounded-lg border-2 text-sm font-bold ${
                  skater.id === selected.id ? 'border-emerald-600 bg-emerald-100 dark:bg-emerald-950' : 'border-gray-300 dark:border-gray-700'
                }`}
              >
                {skater.label}
                {skater.id === carrier?.id && ' ●'}
                {isOffside(state, skater) && <span className="text-amber-800 dark:text-amber-400"> !</span>}
              </button>
            ))}
          </div>

          {carrier && turnsUntilFrozen(state) === 1 ? (
            <p className="text-sm font-semibold text-sky-800 dark:text-sky-300">
              The puck is freezing! If {nameOf(carrier)} still has it when you end this turn, the whistle blows.
            </p>
          ) : (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              <strong>{POSITION_NAMES[selected.label]}.</strong>{' '}
              {skaterNote(state, selected, willBeOffside)}
            </p>
          )}
        </>
      )}

      {/* Only this part scrolls, so the button below is always in reach. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {menu === 'main' && (
          <div className="grid grid-cols-2 gap-2 [@media(max-height:40rem)]:gap-1.5">
            {shot && (
              <ActionButton
                label={`${isTapIn ? 'Tap it in' : 'Shoot'} · ${percent(contestChance(shot))}`}
                note={<Reasons contest={shot} />}
                color="bg-red-700"
                onClick={() => onAction({ type: 'shoot' })}
              />
            )}
            {oneTimers.length > 0 && <ActionButton label="One-timer…" note={best(oneTimers)} color="bg-red-700" onClick={() => onMenu('one-timer')} />}
            {checkOptions(state).map(({ skater, contest, chance }) => (
              <ActionButton
                key={skater.id}
                label={`${skater.label} checks · ${percent(chance)}`}
                note={<Reasons contest={contest} />}
                color="bg-red-700"
                onClick={() => onAction({ type: 'check', skaterId: skater.id })}
              />
            ))}
            {passes.length > 0 && <ActionButton label="Pass…" note={best(passes)} color="bg-sky-700" onClick={() => onMenu('pass')} />}
            {hint && <p className="col-span-2 text-sm text-gray-600 dark:text-gray-400">{hint}</p>}
            {/* Short screens only have room for one or the other, and the hint is the newer news. */}
            {missing.length > 0 && (
              <div className={`col-span-2 text-xs text-gray-600 dark:text-gray-400 ${hint ? '[@media(max-height:40rem)]:hidden' : ''}`}>
                {missing.map((reason) => (
                  <p key={reason}>{reason}</p>
                ))}
              </div>
            )}
          </div>
        )}

        {menu !== 'main' && (
          <div className="grid grid-cols-2 gap-2 [@media(max-height:40rem)]:gap-1.5">
            {menu === 'pass' &&
              passes.map(({ skater, contest, chance }) => (
                <ActionButton
                  key={skater.id}
                  label={`Pass ${skater.label} · ${percent(chance)}`}
                  note={<Reasons contest={contest} />}
                  color="bg-sky-700"
                  onClick={() => onAction({ type: 'pass', targetId: skater.id })}
                />
              ))}
            {menu === 'one-timer' && <p className="col-span-2 text-sm">Costs 2 points. Both rolls have to work.</p>}
            {menu === 'one-timer' &&
              oneTimers.map(({ skater, contests, chance }) => (
                <ActionButton
                  key={skater.id}
                  label={`One-timer ${skater.label} · ${percent(chance)}`}
                  note={
                    <>
                      {[{ name: 'Pass', contest: contests.pass }, { name: 'Shot', contest: contests.shot }].map(({ name, contest }) => (
                        <span key={name} className="mx-1 inline-block [@media(min-height:40rem)]:block">
                          {name} {percent(contestChance(contest))} <Reasons contest={contest} visibility={ONE_TIMER_REASON_VISIBILITY} />
                        </span>
                      ))}
                    </>
                  }
                  color="bg-red-700"
                  onClick={() => onAction({ type: 'one-timer', targetId: skater.id })}
                />
              ))}
            {offside.length > 0 && (
              <p className="col-span-2 text-sm text-gray-600 dark:text-gray-400">
                {offside.join(' and ')} got in ahead of the puck (offside). Skate back to the blue line first.
              </p>
            )}
          </div>
        )}
      </div>

      {menu === 'main' ? (
        <div className="flex shrink-0 gap-2">
          {state.undo && <ActionButton label="Undo" color="bg-slate-600" onClick={() => onAction({ type: 'undo' })} />}
          {/* On one line, because small screens have no room for a taller button here. */}
          <ActionButton
            label={
              <>
                End turn{endNote && <span className="text-xs font-normal"> · {endNote}</span>}
              </>
            }
            color="bg-emerald-700 flex-1"
            onClick={() => onAction({ type: 'end-turn' })}
          />
        </div>
      ) : (
        <ActionButton label="Back" color="bg-slate-600 shrink-0" onClick={() => onMenu('main')} />
      )}
    </div>
  );
}
