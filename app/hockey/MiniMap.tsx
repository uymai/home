import { CENTER_LINE_X_FT, CORNER_RADIUS_FT, GOAL_LINE_X_FT, RINK_LENGTH_FT, RINK_WIDTH_FT, cellCenterFt } from './rink';
import { GameState } from './types';

// The whole rink at a glance, since a phone can only show part of it at a size you can tap.
// Same shapes and colors as the real thing: circles are home, squares are away.
export default function MiniMap({ state, selectedId }: { state: GameState; selectedId: string | null }) {
  const puck = cellCenterFt(state.puck.position);
  return (
    <svg viewBox={`-1 -1 ${RINK_LENGTH_FT + 2} ${RINK_WIDTH_FT + 2}`} className="block h-10 w-auto sm:h-12" aria-hidden>
      <rect width={RINK_LENGTH_FT} height={RINK_WIDTH_FT} rx={CORNER_RADIUS_FT} className="fill-sky-50 stroke-slate-500 dark:fill-slate-800" strokeWidth={2} />
      {[...GOAL_LINE_X_FT, CENTER_LINE_X_FT].map((x) => (
        <line key={x} x1={x} x2={x} y1={x === CENTER_LINE_X_FT ? 0 : 12} y2={x === CENTER_LINE_X_FT ? RINK_WIDTH_FT : RINK_WIDTH_FT - 12} className="stroke-red-500" strokeWidth={1.5} />
      ))}
      {state.skaters.map((skater) => {
        const { x, y } = cellCenterFt(skater.position);
        const ring = skater.id === selectedId ? 'stroke-emerald-500' : 'stroke-none';
        return skater.team === 'home' ? (
          <circle key={skater.id} cx={x} cy={y} r={4} className={`fill-blue-700 dark:fill-blue-400 ${ring}`} strokeWidth={3} />
        ) : (
          <rect key={skater.id} x={x - 3.5} y={y - 3.5} width={7} height={7} className={`fill-orange-700 dark:fill-orange-400 ${ring}`} strokeWidth={3} />
        );
      })}
      <circle cx={puck.x + 3} cy={puck.y + 3} r={3} className="fill-black stroke-white" strokeWidth={1} />
    </svg>
  );
}
