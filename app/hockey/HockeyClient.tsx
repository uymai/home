'use client';

import { useEffect, useReducer, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import Link from 'next/link';
import DiceReport from './DiceReport';
import RinkSurface from './RinkSurface';
import { contestChance } from './dice';
import {
  BRACE_BONUS,
  FREEZE_AFTER_TURNS,
  GOALS_TO_WIN,
  PROFILES,
  TEAM_NAMES,
  canBrace,
  carrierOf,
  checkContest,
  createInitialState,
  legalSteps,
  legsBonus,
  nameOf,
  oneTimerChance,
  oneTimerContests,
  opponentOf,
  passContest,
  profileOf,
  reduceGameState,
  shotContest,
  stepCost,
  stepTarget,
  turnsUntilFrozen,
} from './engine';
import { FEET_PER_CELL, RINK_LENGTH_FT, RINK_WIDTH_FT, cellCenterFt, distanceInCells, isInFrontOfGoalLine, openNetFraction } from './rink';
import { Contest, Direction, GameAction, GameState, Skater, Team } from './types';

const DIRECTION_LABELS: Record<Direction, { arrow: string; name: string }> = {
  N: { arrow: '↑', name: 'up' },
  NE: { arrow: '↗', name: 'up and right' },
  E: { arrow: '→', name: 'right' },
  SE: { arrow: '↘', name: 'down and right' },
  S: { arrow: '↓', name: 'down' },
  SW: { arrow: '↙', name: 'down and left' },
  W: { arrow: '←', name: 'left' },
  NW: { arrow: '↖', name: 'up and left' },
};

// Arranges the 8 direction buttons as a compass around a blank center cell.
const COMPASS_LAYOUT: Array<Direction | null> = ['NW', 'N', 'NE', 'W', null, 'E', 'SW', 'S', 'SE'];

// How many screen pixels represent one foot of ice. Purely visual, so it lives here and
// not in the rules. The far view fits the whole rink across a desktop-width page.
const ZOOM_PX_PER_FOOT = { close: 8, far: 3.6 };

// A press that moves less than this is a tap on a player, not a drag of the ice.
const DRAG_THRESHOLD_PX = 6;

// Teams differ by shape as well as color, so nobody has to tell blue from orange.
const TEAM_TOKEN: Record<Team, string> = {
  home: 'bg-blue-700 rounded-full',
  away: 'bg-orange-700 rounded-md',
};
const TEAM_TEXT: Record<Team, string> = {
  home: 'text-blue-700 dark:text-blue-300',
  away: 'text-orange-700 dark:text-orange-300',
};

const BUTTON = 'rounded-lg px-4 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40';

// The puck ices over the longer one player keeps it. Indexed by Puck.turnsHeld.
const PUCK_COLORS = ['bg-black', 'bg-black', 'bg-sky-700', 'bg-sky-400'];

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
  isDragging: boolean;
};

// These don't depend on where anyone is standing, so they'd be noise on the buttons.
const NOT_ABOUT_POSITION = ['Fresh legs', 'Base', 'Puck control', 'Shooter'];

// Why these odds: each modifier from the acting player's side, so minus is always bad.
function reasons({ attack, defend }: Contest): string {
  return [...attack.modifiers, ...defend.modifiers.map(({ label, value }) => ({ label, value: -value }))]
    .filter(({ label, value }) => value !== 0 && !NOT_ABOUT_POSITION.includes(label))
    .map(({ label, value }) => `${label} ${value > 0 ? '+' : '−'}${Math.abs(value)}`)
    .join(', ');
}

function ActionButton({ label, chance, why, color, onClick }: { label: string; chance: number; why: string; color: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${BUTTON} ${color}`}>
      {label} · {percent(chance)}
      {why && <span className="block text-xs font-normal">{why}</span>}
    </button>
  );
}

function percent(chance: number): string {
  return `${Math.round(chance * 100)}%`;
}

// Who to select when the player hasn't picked anyone: their puck carrier, or else their
// closest skater to the puck.
function defaultSkater(state: GameState): Skater {
  const carrier = carrierOf(state);
  if (carrier?.team === state.turn) {
    return carrier;
  }
  return state.skaters
    .filter((skater) => skater.team === state.turn && skater.profileId !== 'goalie')
    .reduce((best, skater) =>
      distanceInCells(skater.position, state.puck.position) < distanceInCells(best.position, state.puck.position) ? skater : best,
    );
}

export default function HockeyClient() {
  // The third argument builds the first state once, on mount, with a random seed.
  const [state, dispatch] = useReducer(reduceGameState, undefined, () => createInitialState());
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<keyof typeof ZOOM_PX_PER_FOOT>('close');
  const pxPerFoot = ZOOM_PX_PER_FOOT[zoom];
  const cellPx = FEET_PER_CELL * pxPerFoot;

  // A pick only counts while it belongs to the team whose turn it is, so handing the
  // device over never leaves the other side's player selected.
  const picked = state.skaters.find((skater) => skater.id === pickedId && skater.team === state.turn);
  const selected = picked ?? defaultSkater(state);
  const steps = legalSteps(state, selected.id);
  const isSkating = state.phase === 'skate';

  const takeStep = (direction: Direction) => {
    setPickedId(selected.id);
    dispatch({ type: 'step', skaterId: selected.id, direction });
  };
  // After an action the puck may have moved, so let the default selection follow it.
  const act = (action: GameAction) => {
    setPickedId(null);
    dispatch(action);
  };

  // --- Camera ---------------------------------------------------------------------------
  // The rink is larger than the box it is shown in. We keep the selected skater centered
  // (or the puck, between turns), and let people drag the ice to look around.
  const viewportRef = useRef<HTMLDivElement>(null);
  // A ref rather than state: dragging changes it on every pixel and nothing on screen
  // depends on it, so re-rendering would be wasted work.
  const dragRef = useRef<DragState | null>(null);
  const hasCenteredRef = useRef(false);

  const focus = cellCenterFt(isSkating ? selected.position : state.puck.position);
  const focusX = focus.x * pxPerFoot;
  const focusY = focus.y * pxPerFoot;
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    viewport.scrollTo({
      left: focusX - viewport.clientWidth / 2,
      top: focusY - viewport.clientHeight / 2,
      // Jump on page load, glide after that.
      behavior: hasCenteredRef.current ? 'smooth' : 'auto',
    });
    hasCenteredRef.current = true;
  }, [focusX, focusY]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const viewport = event.currentTarget;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
      isDragging: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const movedX = event.clientX - drag.startX;
    const movedY = event.clientY - drag.startY;
    if (!drag.isDragging) {
      if (Math.hypot(movedX, movedY) < DRAG_THRESHOLD_PX) {
        return;
      }
      drag.isDragging = true;
      // Capturing keeps the drag alive outside the box. It also redirects the click that
      // follows, so it must wait until we know this isn't a tap on a player.
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    // Scroll opposite to the pointer, like pulling a map toward you.
    event.currentTarget.scrollLeft = drag.scrollLeft - movedX;
    event.currentTarget.scrollTop = drag.scrollTop - movedY;
  };

  const handlePointerEnd = () => {
    dragRef.current = null;
  };

  // --- What the current player can do -----------------------------------------------------
  const carrier = carrierOf(state);
  const shot = shotContest(state);
  const passes = state.skaters.flatMap((skater) => {
    const contest = passContest(state, skater.id);
    return contest ? [{ skater, contest }] : [];
  });
  const oneTimers = state.skaters.flatMap((skater) => {
    const contests = oneTimerContests(state, skater.id);
    return contests ? [{ skater, contests }] : [];
  });
  const checks = state.skaters.flatMap((skater) => {
    const contest = checkContest(state, skater.id);
    return contest ? [{ skater, contest }] : [];
  });
  const braceAllowed = canBrace(state);
  const hasAction = shot !== null || passes.length > 0 || checks.length > 0 || braceAllowed;

  // While moving a goalie, show how much net the puck can currently see.
  const opponent = opponentOf(selected.team);
  const openNet =
    selected.profileId === 'goalie' && carrier?.team !== selected.team && isInFrontOfGoalLine(state.puck.position, opponent)
      ? openNetFraction(state.puck.position, selected.position, opponent)
      : null;

  const profile = profileOf(selected);
  const puckCenter = cellCenterFt(state.puck.position);
  // A carried puck sits on the corner of its carrier's token instead of hiding under it.
  const puckOffset = carrier ? cellPx * 0.32 : 0;

  return (
    <div className="mx-auto min-h-screen max-w-4xl p-4 sm:p-12">
      <header className="mb-6 text-center">
        <Link href="/" className="inline-block">
          <h1 className="text-4xl font-bold tracking-tight">Checks and Creases</h1>
          <p className="mt-2 text-xl text-gray-600 dark:text-gray-400">Pass-and-play tabletop hockey for two</p>
        </Link>
      </header>

      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-2xl font-bold tabular-nums">
          <span className={TEAM_TEXT.home}>Home {state.score.home}</span>
          <span className="mx-2 text-gray-500">–</span>
          <span className={TEAM_TEXT.away}>{state.score.away} Away</span>
        </p>
        <button
          type="button"
          onClick={() => setZoom(zoom === 'close' ? 'far' : 'close')}
          className="rounded-lg border border-gray-400 px-3 py-2 text-sm font-semibold dark:border-gray-600"
        >
          {zoom === 'close' ? 'Zoom out' : 'Zoom in'}
        </button>
      </div>

      {/* `touch-action: none` hands touch drags to the handlers above instead of the
          browser's own scrolling, so the two never fight over the scroll position. */}
      <div
        ref={viewportRef}
        className="relative max-h-[55vh] w-full cursor-grab touch-none overflow-auto rounded-2xl border border-slate-400 active:cursor-grabbing dark:border-slate-700"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <div className="relative mx-auto" style={{ width: RINK_LENGTH_FT * pxPerFoot, height: RINK_WIDTH_FT * pxPerFoot }}>
          <RinkSurface pxPerFoot={pxPerFoot} />

          {/* Cells the selected skater can step to. Tap one to move there. */}
          {steps.map((direction) => {
            const target = stepTarget(selected, direction);
            const cost = stepCost(selected, target);
            return (
              <button
                key={direction}
                type="button"
                aria-label={`Skate ${DIRECTION_LABELS[direction].name}, costs ${cost}`}
                onClick={() => takeStep(direction)}
                className="absolute rounded-md border-2 border-dashed border-emerald-600 bg-emerald-400/30 text-xs font-bold text-emerald-900 hover:bg-emerald-400/60 dark:text-emerald-100"
                style={{ left: target.col * cellPx, top: target.row * cellPx, width: cellPx, height: cellPx }}
              >
                {cost > 1 ? cost : ''}
              </button>
            );
          })}

          {state.skaters.map((skater) => {
            const center = cellCenterFt(skater.position);
            const size = cellPx * 0.8;
            return (
              <button
                key={skater.id}
                type="button"
                aria-label={`${nameOf(skater)}, ${profileOf(skater).role}${skater.id === carrier?.id ? ', has the puck' : ''}`}
                aria-pressed={isSkating && skater.id === selected.id}
                disabled={!isSkating || skater.team !== state.turn}
                onClick={() => setPickedId(skater.id)}
                className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center font-bold text-white transition-all duration-300 ${TEAM_TOKEN[skater.team]} ${
                  isSkating && skater.id === selected.id ? 'ring-4 ring-emerald-500' : 'ring-1 ring-black/40'
                } ${skater.braced ? 'outline-2 outline-offset-4 outline-dashed outline-slate-700 dark:outline-slate-200' : ''}`}
                style={{ left: center.x * pxPerFoot, top: center.y * pxPerFoot, width: size, height: size, fontSize: size * 0.42 }}
              >
                {skater.label}
              </button>
            );
          })}

          {/* pointer-events-none so the puck never blocks a tap on the player holding it. */}
          <div
            aria-hidden
            data-puck
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white transition-all duration-300 ${PUCK_COLORS[state.puck.turnsHeld]}`}
            style={{
              left: puckCenter.x * pxPerFoot + puckOffset,
              top: puckCenter.y * pxPerFoot + puckOffset,
              width: cellPx * 0.32,
              height: cellPx * 0.32,
            }}
          />
        </div>
      </div>

      <section className="mt-6 flex flex-col items-center gap-4" aria-live="polite">
        {state.lastContest && <DiceReport report={state.lastContest} />}

        {state.phase === 'faceoff' && (
          <>
            {/* After a whistle, say why. After a goal the dice report above already has. */}
            {!state.lastContest && <p className="text-center text-xl font-bold">{state.log.at(-1)}</p>}
            <p className="text-center text-lg font-semibold">Faceoff. Highest d20 gets the puck and goes first.</p>
            <button type="button" onClick={() => act({ type: 'drop-puck' })} className={`${BUTTON} bg-emerald-700`}>
              Drop the puck
            </button>
          </>
        )}

        {state.phase === 'roll' && (
          <>
            {state.faceoffRolls && (
              <p className="tabular-nums">
                Faceoff: Home rolled {state.faceoffRolls.home}, Away rolled {state.faceoffRolls.away}.
              </p>
            )}
            <p className={`text-xl font-bold ${TEAM_TEXT[state.turn]}`}>{TEAM_NAMES[state.turn]}, you&apos;re up. Take the device and roll.</p>
            <button type="button" onClick={() => act({ type: 'roll' })} className={`${BUTTON} bg-emerald-700`}>
              Roll d20 for movement
            </button>
          </>
        )}

        {state.phase === 'game-over' && state.winner && (
          <>
            <p className={`text-2xl font-bold ${TEAM_TEXT[state.winner]}`}>{TEAM_NAMES[state.winner]} wins!</p>
            <button type="button" onClick={() => act({ type: 'new-game' })} className={`${BUTTON} bg-emerald-700`}>
              Play again
            </button>
          </>
        )}

        {isSkating && (
          <>
            <p className="text-center text-lg">
              <strong className={TEAM_TEXT[state.turn]}>{TEAM_NAMES[state.turn]}</strong> rolled {state.roll}.{' '}
              <strong className="tabular-nums">
                {state.points} point{state.points === 1 ? '' : 's'} left
              </strong>
              {!state.actionUsed && state.points > 0 && <span className="tabular-nums"> (+{legsBonus(state.points)} to your action)</span>}
            </p>

            {carrier && turnsUntilFrozen(state) === 1 && (
              <p className="rounded-lg border-2 border-sky-500 px-3 py-2 text-center font-semibold">
                The puck is freezing! If {nameOf(carrier)} still has it when you end this turn, the whistle blows.
              </p>
            )}

            <div className="grid w-full gap-6 sm:grid-cols-2">
              <div className="flex flex-col items-center gap-3">
                <p className="text-center">
                  <strong>{nameOf(selected)}</strong> · {profile.role}
                  {selected.freeSteps > 0 && ` · ${selected.freeSteps} free step${selected.freeSteps === 1 ? '' : 's'}`}
                  <span className="block text-sm text-gray-600 dark:text-gray-400">
                    {openNet === null ? profile.perk : `The puck can see ${Math.round(openNet * 100)}% of your net from there.`}
                  </span>
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {COMPASS_LAYOUT.map((direction, index) =>
                    direction ? (
                      <button
                        key={direction}
                        type="button"
                        aria-label={`Skate ${DIRECTION_LABELS[direction].name}`}
                        onClick={() => takeStep(direction)}
                        disabled={!steps.includes(direction)}
                        className="h-12 w-12 rounded-lg bg-sky-700 text-xl font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {DIRECTION_LABELS[direction].arrow}
                      </button>
                    ) : (
                      <div key={`spacer-${index}`} />
                    ),
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <p className="font-semibold">Your one action</p>
                {shot && (
                  <ActionButton label="Shoot" chance={contestChance(shot)} why={reasons(shot)} color="bg-red-700" onClick={() => act({ type: 'shoot' })} />
                )}
                {oneTimers.map(({ skater, contests }) => (
                  <ActionButton
                    key={skater.id}
                    label={`One-timer to ${skater.label}`}
                    chance={oneTimerChance(contests)}
                    why={`Shot: ${reasons(contests.shot)}`}
                    color="bg-red-700"
                    onClick={() => act({ type: 'one-timer', targetId: skater.id })}
                  />
                ))}
                {checks.map(({ skater, contest }) => (
                  <ActionButton
                    key={skater.id}
                    label={`Check with ${skater.label}`}
                    chance={contestChance(contest)}
                    why={reasons(contest)}
                    color="bg-red-700"
                    onClick={() => act({ type: 'check', skaterId: skater.id })}
                  />
                ))}
                {passes.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {passes.map(({ skater, contest }) => (
                      <ActionButton
                        key={skater.id}
                        label={`Pass ${skater.label}`}
                        chance={contestChance(contest)}
                        why={reasons(contest)}
                        color="bg-sky-700"
                        onClick={() => act({ type: 'pass', targetId: skater.id })}
                      />
                    ))}
                  </div>
                )}
                {braceAllowed && (
                  <button type="button" onClick={() => act({ type: 'brace' })} className={`${BUTTON} bg-slate-600`}>
                    Take a check · +{BRACE_BONUS} to keep the puck
                  </button>
                )}
                {!hasAction && (
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {state.actionUsed
                      ? 'Used this turn. You can still skate.'
                      : state.points === 0
                        ? 'No points left to act with.'
                        : carrier
                          ? 'Get next to the puck carrier to throw a check.'
                          : 'Skate over the loose puck to pick it up.'}
                  </p>
                )}
                <button type="button" onClick={() => act({ type: 'end-turn' })} className={`${BUTTON} mt-2 bg-emerald-700`}>
                  End turn
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <section className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2">
        <div>
          <h2 className="mb-3 text-xl font-bold">How to play</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            <li>First to {GOALS_TO_WIN} goals wins. Home attacks right, Away attacks left.</li>
            <li>Roll a d20 for movement points. Spend them on as many of your players as you like.</li>
            <li>You get one action a turn: pass, shoot, check, or take a check.</li>
            <li>
              A one-timer is a pass and a shot in one action, for a teammate past the red line. The goalie is still set for the passer, so
              go cross-ice.
            </li>
            <li>The more points you have left when you act, the better your odds.</li>
            <li>Shots need to come from past the red line. Closer and straighter is better, with the goalie off your angle and nobody on you.</li>
            <li>Passes suffer when you are pressured, your target is covered, or someone is in the lane.</li>
            <li>Check from between the carrier and the net, not from behind. Teammates closing in and the boards both help.</li>
            <li>
              Don&apos;t sit on the puck. A player gets worse with it every turn they hold it, and after {FREEZE_AFTER_TURNS} full turns it freezes:
              whistle, faceoff in that zone. A goalie gets just one. Passing warms it up again.
            </li>
            <li>Skate over a loose puck to pick it up.</li>
          </ul>
        </div>

        <div>
          <h2 className="mb-3 text-xl font-bold">Log</h2>
          <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-lg border border-gray-300 p-3 text-sm dark:border-gray-700">
            {/* Newest first. Keys come from the original order, which never changes. */}
            {state.log.map((entry, index) => <li key={index}>{entry}</li>).reverse()}
          </ul>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-xl font-bold">Characters</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {Object.values(PROFILES).map(({ id, name, role, perk, dice }) => (
            <li key={id} className="rounded-lg border border-gray-300 p-3 dark:border-gray-700">
              <p className="font-semibold">
                {name} · {role}
              </p>
              <p className="text-sm text-gray-600 dark:text-gray-400">{perk}</p>
              <p className="mt-1 text-sm tabular-nums">
                {id === 'goalie'
                  ? `Save d${dice.save} · Pass d${dice.pass} · Puck control d${dice.handle}`
                  : `Pass d${dice.pass} · Shoot d${dice.shoot} · Check d${dice.check} · Puck control d${dice.handle}`}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-10 text-center">
        <button type="button" onClick={() => act({ type: 'new-game' })} className={`${BUTTON} bg-gray-600`}>
          New game
        </button>
      </div>

      <footer className="mt-16 pb-8 text-center text-sm text-gray-500 dark:text-gray-400">
        <p>© {new Date().getFullYear()} uymai.net. All rights reserved.</p>
      </footer>
    </div>
  );
}
