import { useRef, useState } from 'react';
import { contestChance } from './dice';
import {
  BRACE_BONUS,
  TEAM_NAMES,
  canBrace,
  carrierOf,
  isOffside,
  checkContest,
  legsBonus,
  nameOf,
  oneTimerChance,
  oneTimerContests,
  opponentOf,
  passContest,
  profileOf,
  shotContest,
  turnsUntilFrozen,
} from './engine';
import { isInFrontOfGoalLine, openNetFraction } from './rink';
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

function percent(chance: number): string {
  return `${Math.round(chance * 100)}%`;
}

// These don't depend on where anyone is standing, so they'd be noise on the buttons.
const NOT_ABOUT_POSITION = ['Fresh legs', 'Base', 'Puck control', 'Shooter'];

// Why these odds: each modifier from the acting player's side, so minus is always bad.
function reasons({ attack, defend }: Contest): string {
  return [...attack.modifiers, ...defend.modifiers.map(({ label, value }) => ({ label, value: -value }))]
    .filter(({ label, value }) => value !== 0 && !NOT_ABOUT_POSITION.includes(label))
    .map(({ label, value }) => `${label} ${value > 0 ? '+' : '−'}${Math.abs(value)}`)
    .join(', ');
}

function ActionButton({ label, note, color, onClick }: { label: string; note?: string; color: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${BUTTON} ${color} min-h-12 leading-tight`}>
      {label}
      {note && <span className="block text-xs font-normal">{note}</span>}
    </button>
  );
}

// One line under the player chips: whatever is most useful to know about this skater now.
function skaterNote(state: GameState, selected: Skater): string {
  if (isOffside(state, selected)) {
    return 'Offside! No passes until they skate back to the blue line.';
  }
  const opponent = opponentOf(selected.team);
  const carrier = carrierOf(state);
  // While moving a goalie, that is how much net the puck can currently see.
  if (selected.profileId === 'goalie' && carrier?.team !== selected.team && isInFrontOfGoalLine(state.puck.position, opponent)) {
    return `The puck can see ${percent(openNetFraction(state.puck.position, selected.position, opponent))} of your net from there.`;
  }
  return profileOf(selected).perk;
}

type Props = {
  state: GameState;
  selected: Skater;
  onSelect: (skaterId: string) => void;
  onAction: (action: GameAction) => void;
};

// Everything the current player can do on their turn, apart from skating itself, which is done
// by tapping the ice. Mounted fresh for each turn and after each action, so `menu` resets.
export default function ActionPanel({ state, selected, onSelect, onAction }: Props) {
  // Passes and one-timers each need a target, so they open a second list instead of filling
  // the panel with a button per teammate.
  const [menu, setMenu] = useState<'main' | 'pass' | 'one-timer'>('main');
  // Opening or closing a list replaces the button that was just pressed.
  const panelRef = useRef<HTMLDivElement>(null);
  const focusRescue = useFocusRescue(panelRef);

  const carrier = carrierOf(state);
  const teammates = state.skaters.filter((skater) => skater.team === state.turn);
  const shot = shotContest(state);
  const passes = teammates.flatMap((skater) => {
    const contest = passContest(state, skater.id);
    return contest ? [{ skater, contest, chance: contestChance(contest) }] : [];
  });
  const offside = teammates.filter((skater) => isOffside(state, skater)).map(({ label }) => label);
  const oneTimers = teammates.flatMap((skater) => {
    const contests = oneTimerContests(state, skater.id);
    return contests ? [{ skater, contests, chance: oneTimerChance(contests) }] : [];
  });
  const checks = teammates.flatMap((skater) => {
    const contest = checkContest(state, skater.id);
    return contest ? [{ skater, contest }] : [];
  });
  const braceAllowed = canBrace(state);
  const best = (options: { chance: number }[]) => `Best ${percent(Math.max(...options.map(({ chance }) => chance)))}`;

  // Points or passes may have run out since the list was opened.
  const openMenu = (menu === 'pass' && passes.length > 0) || (menu === 'one-timer' && oneTimers.length > 0) ? menu : 'main';
  const isTapIn = shot !== null && state.actionUsed;

  let hint: string | null = null;
  if (state.passingOpen && passes.length > 0) {
    // A one-timer needs two points: one for the pass and one for the shot.
    hint = state.points > 1 ? 'Nice pass! Keep it moving, or finish with a one-timer.' : 'Nice pass! You have the points for one more.';
  } else if (!shot && passes.length === 0 && checks.length === 0) {
    // A tap-in costs a point, so don't promise one to a team that has none left.
    if (state.reboundLive && !carrier && state.points > 0) hint = 'Rebound! Get to it for a tap-in.';
    else if (!carrier) hint = 'Skate over the loose puck to pick it up.';
    else if (state.actionUsed) hint = 'Action used. You can still skate.';
    else if (state.points === 0) hint = 'No points left to act with.';
    else hint = 'Get next to the puck carrier to throw a check.';
  }

  return (
    <div ref={panelRef} tabIndex={-1} {...focusRescue} className="flex h-full flex-col gap-2 outline-none">
      <p className="flex flex-wrap items-baseline justify-between gap-x-2">
        <strong className={TEAM_TEXT[state.turn]}>
          {TEAM_NAMES[state.turn]}: {state.points} point{state.points === 1 ? '' : 's'} left
        </strong>
        {(!state.actionUsed || state.passingOpen) && state.points > 0 && <span className="text-sm">+{legsBonus(state.points)} if you act now</span>}
      </p>

      {openMenu === 'main' && (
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
                {isOffside(state, skater) && <span className="text-amber-700 dark:text-amber-400"> !</span>}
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
              {selected.freeSteps > 0 && !isOffside(state, selected) ? `${selected.freeSteps} free step${selected.freeSteps === 1 ? '' : 's'}. Tap a green square to skate.` : skaterNote(state, selected)}
            </p>
          )}
        </>
      )}

      {/* Only this part scrolls, so the button below is always in reach. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {openMenu === 'main' && (
          <div className="grid grid-cols-2 gap-2">
            {shot && (
              <ActionButton
                label={`${isTapIn ? 'Tap it in' : 'Shoot'} · ${percent(contestChance(shot))}`}
                note={reasons(shot)}
                color="bg-red-700"
                onClick={() => onAction({ type: 'shoot' })}
              />
            )}
            {oneTimers.length > 0 && <ActionButton label="One-timer…" note={best(oneTimers)} color="bg-red-700" onClick={() => setMenu('one-timer')} />}
            {checks.map(({ skater, contest }) => (
              <ActionButton
                key={skater.id}
                label={`${skater.label} checks · ${percent(contestChance(contest))}`}
                note={reasons(contest)}
                color="bg-red-700"
                onClick={() => onAction({ type: 'check', skaterId: skater.id })}
              />
            ))}
            {passes.length > 0 && <ActionButton label="Pass…" note={best(passes)} color="bg-sky-700" onClick={() => setMenu('pass')} />}
            {braceAllowed && <ActionButton label="Protect puck" note={`+${BRACE_BONUS} if they check you`} color="bg-slate-600" onClick={() => onAction({ type: 'brace' })} />}
            {hint && <p className="flex items-center text-sm text-gray-600 dark:text-gray-400">{hint}</p>}
          </div>
        )}

        {openMenu !== 'main' && (
          <div className="grid grid-cols-2 gap-2">
            {openMenu === 'pass' &&
              passes.map(({ skater, contest, chance }) => (
                <ActionButton
                  key={skater.id}
                  label={`Pass ${skater.label} · ${percent(chance)}`}
                  note={reasons(contest)}
                  color="bg-sky-700"
                  onClick={() => onAction({ type: 'pass', targetId: skater.id })}
                />
              ))}
            {openMenu === 'one-timer' &&
              oneTimers.map(({ skater, contests, chance }) => (
                <ActionButton
                  key={skater.id}
                  label={`One-timer ${skater.label} · ${percent(chance)}`}
                  note={`Shot: ${reasons(contests.shot)}`}
                  color="bg-red-700"
                  onClick={() => onAction({ type: 'one-timer', targetId: skater.id })}
                />
              ))}
            {offside.length > 0 && (
              <p className="flex items-center text-sm text-gray-600 dark:text-gray-400">
                Can&apos;t pass to {offside.join(' or ')}: offside.
              </p>
            )}
          </div>
        )}
      </div>

      {openMenu === 'main' ? (
        <ActionButton label="End turn" color="bg-emerald-700 shrink-0" onClick={() => onAction({ type: 'end-turn' })} />
      ) : (
        <ActionButton label="Back" color="bg-slate-600 shrink-0" onClick={() => setMenu('main')} />
      )}
    </div>
  );
}
