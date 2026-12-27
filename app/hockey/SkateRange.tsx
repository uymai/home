import { SkateRoute } from './types';

// Below this many pixels a square is too small to hold a readable number.
const MIN_CELL_PX_FOR_PRICES = 24;

// Paints everywhere the selected skater can reach, with what it costs to get there. Only a
// picture: HockeyClient.tsx works out which square was tapped.
export default function SkateRange({ routes, cellPx }: { routes: SkateRoute[]; cellPx: number }) {
  return (
    <div aria-hidden data-skate-range>
      {routes.map(({ to, cost, offside }) => (
        <span
          key={`${to.col},${to.row}`}
          className={`absolute flex cursor-pointer items-center justify-center rounded-sm text-[0.625rem] tabular-nums ${
            offside.length > 0 ? 'bg-amber-400/30 text-amber-950 dark:text-amber-100' : 'bg-emerald-400/15 text-emerald-950 dark:text-emerald-100'
          }`}
          style={{ left: to.col * cellPx + 1, top: to.row * cellPx + 1, width: cellPx - 2, height: cellPx - 2 }}
        >
          {cellPx >= MIN_CELL_PX_FOR_PRICES && cost > 0 && cost}
        </span>
      ))}
    </div>
  );
}
