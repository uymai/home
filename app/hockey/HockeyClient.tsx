'use client';

import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import Link from 'next/link';
import ActionPanel, { Menu } from './ActionPanel';
import MiniMap from './MiniMap';
import NewGameButton from './NewGameButton';
import ResultOverlay from './ResultOverlay';
import RinkSurface from './RinkSurface';
import SkateRange from './SkateRange';
import { checkAftermath, percent } from './advice';
import { announcement, skaterDescription } from './announce';
import { frameAround, nearestTo, sharedFocus } from './camera';
import {
  FREEZE_AFTER_TURNS,
  GOALS_TO_WIN,
  JUST_WON_BONUS,
  MISSED_CHECK_MOVEMENT,
  PROFILES,
  SHORT_PASS_CELLS,
  TEAM_NAMES,
  carrierOf,
  createInitialState,
  isOffside,
  movementDie,
  reduceGameState,
  skateRoutes,
} from './engine';
import { oneTimerOptions, passOptions } from './options';
import { DIRECTIONS, FEET_PER_CELL, PointFt, RINK_LENGTH_FT, RINK_WIDTH_FT, cellCenterFt, directionDelta, distanceInCells, isAdjacent, targetGoalFt } from './rink';
import styles from './hockey.module.css';
import { BUTTON, TEAM_TEXT, TEAM_TOKEN } from './teamStyles';
import { ContestReport, Direction, GameAction, GameState, Position, Skater } from './types';
import { oneTimerReplay } from './replay';
import { useFocusRescue } from './useFocusRescue';
import { useReplay } from './useReplay';
import { useStrayTaps } from './useStrayTaps';

const DIRECTION_NAMES: Record<Direction, string> = {
  N: 'up',
  NE: 'up and right',
  E: 'right',
  SE: 'down and right',
  S: 'down',
  SW: 'down and left',
  W: 'left',
  NW: 'up and left',
};

// How many screen pixels represent one foot of ice, in the close-up view. We fit the width of
// the rink to the space available, within these limits: any smaller and the squares are too
// small to tap, any larger and you can't see your teammates.
const MIN_PX_PER_FOOT = 5.5;
const MAX_PX_PER_FOOT = 8;

// A press that moves less than this is a tap on a player, not a drag of the ice.
const DRAG_THRESHOLD_PX = 6;

// Squares smaller than this can't be tapped with any accuracy. Phones make it worse by pulling
// each tap toward the nearest button, so at that size the ice is only for looking at.
const MIN_TAPPABLE_CELL_PX = 20;
// While choosing who to pass to, a tap this close to a teammate counts as tapping them.
const TARGET_REACH_PX = 32;

const FRAME_MARGIN_FT = 2 * FEET_PER_CELL;
// The least ice to keep between the edge of the view and the player or puck it is showing.
const FOCUS_MARGIN_FT = 2.5 * FEET_PER_CELL;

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

// Who to select when the player hasn't picked anyone: their puck carrier, or else their
// closest skater to the puck. Offside players can't touch it, so only pick one as a last resort.
function defaultSkater(state: GameState): Skater {
  const carrier = carrierOf(state);
  if (carrier?.team === state.turn) {
    return carrier;
  }
  const skaters = state.skaters.filter((skater) => skater.team === state.turn && skater.profileId !== 'goalie');
  const onside = skaters.filter((skater) => !isOffside(state, skater));
  return (onside.length > 0 ? onside : skaters).reduce((best, skater) =>
    distanceInCells(skater.position, state.puck.position) < distanceInCells(best.position, state.puck.position) ? skater : best,
  );
}

function directionTo(from: Position, to: Position): Direction {
  return DIRECTIONS.find((direction) => {
    const { dc, dr } = directionDelta(direction);
    return from.col + dc === to.col && from.row + dr === to.row;
  })!;
}

// As a share of the rink rather than in pixels, so that players glide when they skate but stay put
// when the camera zooms.
function placeOnRink({ x, y }: PointFt) {
  return { left: `${(x / RINK_LENGTH_FT) * 100}%`, top: `${(y / RINK_WIDTH_FT) * 100}%` };
}

export default function HockeyClient() {
  // The third argument builds the first state once, on mount, with a random seed.
  const [game, dispatch] = useReducer(reduceGameState, undefined, () => createInitialState());
  // While a one-timer is being replayed, everything shows the game as it was just before, or the
  // scoreboard and the faceoff lineup would give the result away.
  const { replay, puck: replayPuck, play: playReplay, skip: skipReplay } = useReplay();
  const state = replay?.before ?? game;
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [isWholeRink, setIsWholeRink] = useState(false);
  // A spot tapped on the whole-rink view, to look at until the next move.
  const [lookAt, setLookAt] = useState<PointFt | null>(null);
  const [pickedMenu, setPickedMenu] = useState<Menu>('main');
  // The last contest the players have tapped past. Until it matches the latest one, the result
  // is on screen and the controls wait.
  const [seenContest, setSeenContest] = useState<ContestReport | null>(null);
  const unseenContest = !replay && state.lastContest !== seenContest ? state.lastContest : null;
  // Nothing can be played until the replay and the dice are done.
  const isWaiting = replay !== null || unseenContest !== null;

  // A pick only counts while it belongs to the team whose turn it is, so handing the
  // device over never leaves the other side's player selected.
  const picked = state.skaters.find((skater) => skater.id === pickedId && skater.team === state.turn);
  const selected = picked ?? defaultSkater(state);
  const isSkating = state.phase === 'skate';
  const carrier = carrierOf(state);

  const strayTaps = useStrayTaps();

  const select = (skaterId: string) => {
    setPickedId(skaterId);
    setLookAt(null);
  };
  const openMenu = (next: Menu) => {
    strayTaps.buttonsChanged();
    setPickedMenu(next);
  };
  const skateTo = (to: Position) => {
    select(selected.id);
    dispatch({ type: 'skate', skaterId: selected.id, to });
  };
  // After an action the puck may have moved, so let the default selection follow it. Undoing
  // keeps whoever was selected, since they are the one who just moved.
  const act = (action: GameAction) => {
    setLookAt(null);
    setPickedMenu('main');
    if (action.type !== 'undo') {
      setPickedId(null);
      strayTaps.buttonsChanged();
    }
    if (action.type === 'one-timer') {
      // The reducer is pure, so asking it early what will happen changes nothing.
      playReplay(oneTimerReplay(game, reduceGameState(game, action), action.targetId));
    }
    dispatch(action);
  };

  // --- Choosing a target ------------------------------------------------------------------
  // With the pass or one-timer list open, the ice shows everyone it could go to, and tapping one
  // is the same as pressing their button. Skating waits until the list is closed.
  const canPlay = isSkating && !isWaiting;
  const passes = canPlay ? passOptions(state) : [];
  const oneTimers = canPlay ? oneTimerOptions(state) : [];
  // Points or passes may have run out since the list was opened.
  const menu = (pickedMenu === 'pass' && passes.length > 0) || (pickedMenu === 'one-timer' && oneTimers.length > 0) ? pickedMenu : 'main';
  const targets = menu === 'pass' ? passes : menu === 'one-timer' ? oneTimers : [];
  const chooseTarget = (targetId: string) => act({ type: menu === 'one-timer' ? 'one-timer' : 'pass', targetId });

  const controlsRef = useRef<HTMLElement>(null);
  const focusRescue = useFocusRescue(controlsRef);

  // --- Camera ---------------------------------------------------------------------------
  // The rink is larger than the box it is shown in. We follow the selected skater, along with the
  // puck when it is near enough (or just the puck, between turns), and let people drag the ice to
  // look around. A replay, or a list of targets, zooms out to fit everything that matters.
  const viewportRef = useRef<HTMLDivElement>(null);
  // Unknown until the page has been laid out, so the first render guesses.
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number } | null>(null);
  // A ref rather than state: dragging changes it on every pixel and nothing on screen
  // depends on it, so re-rendering would be wasted work.
  const dragRef = useRef<DragState | null>(null);
  const hasCenteredRef = useRef(false);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const observer = new ResizeObserver(() => setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight }));
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const closeUp = viewportSize ? Math.min(MAX_PX_PER_FOOT, Math.max(MIN_PX_PER_FOOT, viewportSize.height / RINK_WIDTH_FT)) : MAX_PX_PER_FOOT;
  const wholeRink = viewportSize ? Math.min(viewportSize.width / RINK_LENGTH_FT, viewportSize.height / RINK_WIDTH_FT) : closeUp;
  const targetFrame =
    targets.length > 0 && carrier
      ? frameAround(
          [cellCenterFt(carrier.position), ...targets.map(({ skater }) => cellCenterFt(skater.position)), ...(menu === 'one-timer' ? [targetGoalFt(state.turn)] : [])],
          FRAME_MARGIN_FT,
        )
      : null;
  const frame = replay?.frame ?? targetFrame;
  const frameFit = frame && viewportSize ? Math.min(viewportSize.width / (frame.right - frame.left), viewportSize.height / (frame.bottom - frame.top)) : closeUp;
  const pxPerFoot = frame ? Math.min(closeUp, frameFit) : isWholeRink ? wholeRink : closeUp;
  const cellPx = FEET_PER_CELL * pxPerFoot;

  const isLookOnly = isWholeRink && !frame && cellPx < MIN_TAPPABLE_CELL_PX;

  const puckSpot = cellCenterFt(state.puck.position);
  const skaterSpot = cellCenterFt(selected.position);
  const viewFt = { width: (viewportSize?.width ?? 0) / pxPerFoot, height: (viewportSize?.height ?? 0) / pxPerFoot };
  const focus = frame
    ? { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 }
    : (lookAt ??
      (isSkating
        ? { x: sharedFocus(skaterSpot.x, puckSpot.x, viewFt.width, FOCUS_MARGIN_FT), y: sharedFocus(skaterSpot.y, puckSpot.y, viewFt.height, FOCUS_MARGIN_FT) }
        : puckSpot));
  const focusX = focus.x * pxPerFoot;
  const focusY = focus.y * pxPerFoot;
  // Not a reason to move the camera again, just something to tell when it does.
  const cameraStarted = useEffectEvent(strayTaps.cameraStarted);
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !viewportSize) {
      return;
    }
    // The browser won't scroll past the edges, so work out whether this is going to move at all.
    const left = Math.max(0, Math.min(viewport.scrollWidth - viewport.clientWidth, focusX - viewportSize.width / 2));
    const top = Math.max(0, Math.min(viewport.scrollHeight - viewport.clientHeight, focusY - viewportSize.height / 2));
    if (Math.hypot(left - viewport.scrollLeft, top - viewport.scrollTop) > 1) {
      cameraStarted();
    }
    viewport.scrollTo({
      left,
      top,
      // Jump on page load, glide after that, unless this person has asked for less motion.
      behavior: hasCenteredRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto',
    });
    hasCenteredRef.current = true;
  }, [focusX, focusY, viewportSize]);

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
    // The button was let go outside the box, before we had captured the pointer.
    if (event.buttons === 0) {
      dragRef.current = null;
      return;
    }
    const movedX = event.clientX - drag.startX;
    const movedY = event.clientY - drag.startY;
    if (!drag.isDragging) {
      if (Math.hypot(movedX, movedY) < DRAG_THRESHOLD_PX) {
        return;
      }
      drag.isDragging = true;
      strayTaps.iceDragged();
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

  const routes = canPlay && targets.length === 0 ? skateRoutes(state, selected.id) : [];
  // The squares right next to the skater are real buttons, which is what makes skating work with
  // a keyboard or screen reader. Hundreds more would make the page impossible to tab through, so
  // farther squares are only painted, and a tap on the ice finds the one under the finger.
  const nextSquares = routes.filter(({ to }) => isAdjacent(to, selected.position));
  const willBeOffside = [...new Set(nextSquares.flatMap(({ offside }) => offside))];
  const handleIceClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    // Buttons on the ice handle their own clicks, which then bubble up to here.
    if ((event.target as Element).closest('button')) {
      return;
    }
    const ice = event.currentTarget.getBoundingClientRect();
    const tap = { x: (event.clientX - ice.left) / pxPerFoot, y: (event.clientY - ice.top) / pxPerFoot };
    if (targets.length > 0) {
      const target = nearestTo<{ skater: Skater }>(tap, targets, ({ skater }) => cellCenterFt(skater.position), TARGET_REACH_PX / pxPerFoot);
      if (target) {
        chooseTarget(target.skater.id);
      }
      return;
    }
    if (isLookOnly) {
      setIsWholeRink(false);
      setLookAt(tap);
      return;
    }
    const col = Math.floor(tap.x / FEET_PER_CELL);
    const row = Math.floor(tap.y / FEET_PER_CELL);
    if (routes.some(({ to }) => to.col === col && to.row === row)) {
      skateTo({ col, row });
    }
  };
  const puckCenter = replayPuck ?? puckSpot;
  // A carried puck sits on the corner of its carrier's token instead of hiding under it.
  const puckOffset = carrier ? cellPx * 0.32 : 0;

  // A goal leaves the game at a faceoff or over, with the shot that did it as the last contest.
  // `turn` still belongs to the scorer until the next puck drop.
  const goal =
    unseenContest?.kind === 'shot' && unseenContest.success
      ? { team: state.turn, score: state.score, isWinner: state.phase === 'game-over' }
      : null;

  return (
    <div
      className="mx-auto max-w-4xl"
      {...focusRescue}
      {...strayTaps.everywhere}
    >
      {/* Only heard, never seen. Quiet while a result is up, which announces itself. */}
      <p role="status" className="sr-only">
        {isWaiting ? '' : announcement(state, selected)}
      </p>

      {/* The game itself fills exactly one screen: score on top, ice in the middle taking
          whatever is left, controls pinned below. `dvh` accounts for a phone's address bar. */}
      <div className={`flex h-dvh min-h-[34rem] flex-col gap-2 p-3 ${styles.screen}`}>
        <header inert={isWaiting} className={`flex flex-wrap items-center justify-between gap-x-3 ${styles.header}`}>
          <div>
            <h1 className="text-sm font-semibold text-gray-600 dark:text-gray-400">
              <Link href="/">Checks and Creases</Link>
            </h1>
            <p className="text-xl leading-tight font-bold tabular-nums sm:text-2xl">
              <span className={`whitespace-nowrap ${TEAM_TEXT.home}`}>Home {state.score.home}</span>
              <span className="mx-2 text-gray-500">–</span>
              <span className={`whitespace-nowrap ${TEAM_TEXT.away}`}>{state.score.away} Away</span>
            </p>
          </div>
          {/* Hidden while a result is waiting, because the map would give it away. */}
          <button
            type="button"
            aria-label={isWholeRink ? 'Zoom in' : 'Show the whole rink'}
            onClick={() => {
              setIsWholeRink(!isWholeRink);
              setLookAt(null);
            }}
            className={`rounded-lg border border-gray-400 p-1 text-sm font-semibold dark:border-gray-600 ${isWaiting ? 'invisible' : ''}`}
          >
            {isWholeRink ? (
              <span className="flex h-10 w-24 items-center justify-center">Zoom in</span>
            ) : (
              <MiniMap state={state} selectedId={isSkating ? selected.id : null} />
            )}
          </button>
        </header>

        <div className={`flex min-h-0 flex-1 flex-col gap-2 ${styles.board}`}>
          <div inert={isWaiting} className={`relative min-h-0 flex-1 ${styles.ice}`}>
            {isLookOnly && (
              <p className="pointer-events-none absolute inset-x-0 top-2 z-10 text-center text-sm font-semibold">Tap the ice to zoom in there</p>
            )}
            {/* `touch-action: none` hands touch drags to the handlers above instead of the
                browser's own scrolling, so the two never fight over the scroll position. */}
            <div
              ref={viewportRef}
              className="flex h-full w-full cursor-grab touch-none overflow-auto rounded-2xl border border-slate-400 [scrollbar-width:none] active:cursor-grabbing dark:border-slate-700"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onScroll={strayTaps.cameraMoving}
              {...strayTaps.onIce}
            >
              {/* m-auto centers the rink when it is smaller than the box, and unlike the flexbox
                  centering classes it doesn't cut off the top and left when it is larger. */}
              {/* When the ice itself decides what was tapped, the buttons on it let taps through.
                  They still work from the keyboard. */}
              <div className={`relative m-auto shrink-0 ${isLookOnly || targets.length > 0 ? '[&_button]:pointer-events-none' : ''}`} onClick={handleIceClick} style={{ width: RINK_LENGTH_FT * pxPerFoot, height: RINK_WIDTH_FT * pxPerFoot }}>
                <RinkSurface pxPerFoot={pxPerFoot} />
                <SkateRange routes={routes.filter((route) => !nextSquares.includes(route))} cellPx={cellPx} />
                {nextSquares.map(({ to, cost, offside }) => (
                  <button
                    key={directionTo(selected.position, to)}
                    type="button"
                    aria-label={`Skate ${DIRECTION_NAMES[directionTo(selected.position, to)]}, costs ${cost}${
                      offside.length === 0 ? '' : offside.includes(selected.label) ? ', goes offside' : `, puts ${offside.join(' and ')} offside`
                    }`}
                    onClick={() => skateTo(to)}
                    className={`absolute rounded-md border-2 text-xs font-bold ${
                      offside.length > 0
                        ? 'border-dotted border-amber-700 bg-amber-400/40 text-amber-950 hover:bg-amber-400/70 dark:border-amber-400 dark:text-amber-100'
                        : 'border-dashed border-emerald-600 bg-emerald-400/30 text-emerald-900 hover:bg-emerald-400/60 dark:text-emerald-100'
                    }`}
                    style={{ left: to.col * cellPx, top: to.row * cellPx, width: cellPx, height: cellPx }}
                  >
                    {cost > 0 && cost}
                    {offside.length > 0 && '!'}
                  </button>
                ))}

                {state.skaters.map((skater) => {
                  const center = cellCenterFt(skater.position);
                  const size = cellPx * 0.8;
                  const target = targets.find((option) => option.skater.id === skater.id);
                  const ring = target
                    ? menu === 'pass'
                      ? 'ring-4 ring-sky-500'
                      : 'ring-4 ring-red-600'
                    : isSkating && skater.id === selected.id
                      ? 'ring-4 ring-emerald-500'
                      : 'ring-1 ring-black/40 dark:ring-white/70';
                  return (
                    <button
                      key={skater.id}
                      type="button"
                      aria-label={`${target ? `${menu === 'pass' ? 'Pass to' : 'One-timer from'} ` : ''}${skaterDescription(state, skater)}${target ? `, ${percent(target.chance)}` : ''}`}
                      aria-pressed={isSkating && skater.id === selected.id}
                      disabled={!isSkating || isWaiting || skater.team !== state.turn}
                      onClick={() => (target ? chooseTarget(skater.id) : select(skater.id))}
                      className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center font-bold text-white transition-all duration-300 motion-reduce:transition-none ${TEAM_TOKEN[skater.team]} ${ring} ${skater.braced ? 'outline-2 outline-offset-4 outline-dashed outline-slate-700 focus-visible:outline-4 focus-visible:outline-solid dark:outline-slate-200' : ''}`}
                      style={{ ...placeOnRink(center), width: size, height: size, fontSize: size * 0.42 }}
                    >
                      {skater.label}
                      {target && (
                        <span className="absolute top-full z-10 mt-1 rounded bg-black px-1 text-xs text-white tabular-nums">{percent(target.chance)}</span>
                      )}
                      {isOffside(state, skater) && (
                        <span className="absolute -top-1/4 -right-1/4 flex h-3/5 w-3/5 items-center justify-center rounded-full bg-amber-300 text-black ring-1 ring-black">!</span>
                      )}
                    </button>
                  );
                })}

                {/* pointer-events-none so the puck never blocks a tap on the player holding it. */}
                <div
                  aria-hidden
                  data-puck
                  className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white transition-all duration-300 motion-reduce:transition-none ${PUCK_COLORS[state.puck.turnsHeld]}`}
                  style={{
                    ...placeOnRink(puckCenter),
                    marginLeft: puckOffset,
                    marginTop: puckOffset,
                    width: cellPx * 0.32,
                    height: cellPx * 0.32,
                  }}
                />
              </div>
            </div>
          </div>

          {/* A fixed height, so the ice doesn't jump around as the buttons change. */}
          <section ref={controlsRef} tabIndex={-1} inert={isWaiting} aria-label="Controls" className={`h-[clamp(18rem,46dvh,21rem)] shrink-0 outline-none ${styles.controls}`}>
            {replay && <p className="flex h-full items-center justify-center text-center text-xl font-bold">{replay.caption}</p>}
            {!isWaiting && isSkating && (
              <ActionPanel
                state={state}
                selected={selected}
                willBeOffside={willBeOffside}
                menu={menu}
                passes={passes}
                oneTimers={oneTimers}
                onMenu={openMenu}
                onSelect={select}
                onAction={act}
              />
            )}

            {!isWaiting && !isSkating && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                {state.phase === 'faceoff' && (
                  <>
                    <p className="text-lg font-bold">{state.log.at(-1)}</p>
                    <p>Faceoff. Highest d20 (that&apos;s a 20-sided die) gets the puck and goes first.</p>
                    <button type="button" onClick={() => act({ type: 'drop-puck' })} className={`${BUTTON} min-h-12 bg-emerald-700 px-6`}>
                      Drop the puck
                    </button>
                  </>
                )}
                {state.phase === 'roll' && (
                  <>
                    {state.faceoffRolls && (
                      <p className="tabular-nums">
                        Faceoff: Home rolled {state.faceoffRolls.home}, Away rolled {state.faceoffRolls.away}. Winning the draw used up part of
                        the turn, so movement is a d{movementDie(state)}.
                      </p>
                    )}
                    <p className={`text-xl font-bold ${TEAM_TEXT[state.turn]}`}>{TEAM_NAMES[state.turn]}, you&apos;re up. Take the device and roll.</p>
                    {state.bonusMovement > 0 && <p>Their check missed, so you get +{state.bonusMovement} movement.</p>}
                    <p className="text-sm">{state.turn === 'home' ? 'You attack the net on the right →' : '← You attack the net on the left'}</p>
                    <button type="button" onClick={() => act({ type: 'roll' })} className={`${BUTTON} min-h-12 bg-emerald-700 px-6`}>
                      Roll d{movementDie(state)}
                      {state.bonusMovement > 0 && ` + ${state.bonusMovement}`} for movement
                    </button>
                  </>
                )}
                {state.phase === 'game-over' && state.winner && (
                  <>
                    <p className={`text-2xl font-bold ${TEAM_TEXT[state.winner]}`}>{TEAM_NAMES[state.winner]} wins!</p>
                    <button type="button" onClick={() => act({ type: 'new-game' })} className={`${BUTTON} min-h-12 bg-emerald-700 px-6`}>
                      Play again
                    </button>
                  </>
                )}
                <a href="#how-to-play" className="text-sm underline">
                  How to play
                </a>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Tap anywhere, or press Enter or Space, to skip to the dice. Taking the focus is also what
          gets the caption read out. */}
      {replay && (
        <button
          type="button"
          autoFocus
          aria-label={`${replay.caption} Skip to the dice.`}
          onClick={() => {
            strayTaps.buttonsChanged();
            skipReplay();
          }}
          className="fixed inset-0 z-40 cursor-pointer focus-visible:-outline-offset-4"
        />
      )}

      {unseenContest && (
        <ResultOverlay
          key={state.log.length}
          report={unseenContest}
          goal={goal}
          aftermath={checkAftermath(state)}
          onContinue={() => {
            strayTaps.buttonsChanged();
            setSeenContest(unseenContest);
          }}
        />
      )}

      <div inert={isWaiting} className="p-4 sm:p-8">
        <section id="how-to-play" className="grid grid-cols-1 gap-8 sm:grid-cols-2">
          <div>
            <h2 className="mb-3 text-xl font-bold">How to play</h2>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
              <li>C is your center, LW and RW are wings, LD and RD are defense, and G is the goalie.</li>
              <li>First to {GOALS_TO_WIN} goals wins. Home attacks right, Away attacks left.</li>
              <li>Roll a d20 for movement points, or a d10 right after a faceoff. Spend them on as many of your players as you like.</li>
              <li>You get one action a turn: a passing play, a shot, a check, or protecting the puck, which makes the carrier harder to check until your next turn.</li>
              <li>
                A passing play can be as many passes as you like, 1 point each, as long as they connect. Skate players into position in between.
                Once you have passed, the only shot you can take is a one-timer.
              </li>
              <li>
                Offside: the puck has to cross the blue line before your players do. Anyone who gets there first is marked ! and can&apos;t take
                a pass or pick up a loose puck until they skate back to the line. If the puck comes back out, everyone still in there is offside
                too. They can still check, or pick off a pass. Amber squares marked ! would put someone offside.
              </li>
              <li>
                A one-timer is a pass that gets shot straight away, by a teammate inside the attacking zone. It can finish a passing play. The goalie is still set for the passer, so
                go cross-ice.
              </li>
              <li>The more points you have left when you act, the better your odds.</li>
              <li>Shots need to come from past the red line. Closer and straighter is better, with the goalie off your angle and nobody on you. Shooting from outside the blue line costs extra.</li>
              <li>Passes suffer when you are pressured, your target is covered, or someone is in the lane.</li>
              <li>Check from between the carrier and your own net, not from behind. Teammates closing in and the boards both help.</li>
              <li>
                Don&apos;t sit on the puck. A player gets worse with it every turn they hold it, and after {FREEZE_AFTER_TURNS} full turns it freezes:
                whistle, faceoff in that zone. A goalie gets just one. Passing warms it up again, as long as it goes {SHORT_PASS_CELLS} squares or more.
              </li>
              <li>A big check win steals the puck. A narrow one knocks it loose, so keep some movement to chase it. Either way you get your action back, so you can pass or shoot.</li>
              <li>Miss a check and the other team gets +{MISSED_CHECK_MOVEMENT} movement on their next roll.</li>
              <li>Take the puck from the other team and you are +{JUST_WON_BONUS} against checks until your next turn, so it&apos;s hard to steal straight back.</li>
              <li>Get to your own rebound in the same turn and you can tap it in: the only second shot in the game.</li>
              <li>Tap any colored square to skate there by the cheapest route. Undo takes back skating, but never dice.</li>
              <li>Skate over a loose puck to pick it up. Drag the ice to look around, or tap the small map to see all of it.</li>
              <li>To pass, open the list and tap a button, or tap your teammate on the ice.</li>
            </ul>
          </div>

          <div>
            <h2 className="mb-3 text-xl font-bold">Log</h2>
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-lg border border-gray-300 p-3 text-sm dark:border-gray-700">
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
          <NewGameButton
            isInProgress={state.phase !== 'game-over' && state.log.length > 1}
            onNewGame={() => {
              act({ type: 'new-game' });
              window.scrollTo({ top: 0 });
            }}
          />
        </div>
      </div>
    </div>
  );
}
