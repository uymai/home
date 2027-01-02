import { SkateRoute } from './types';

// Below this many pixels a square is too small to hold a readable number.
const MIN_CELL_PX_FOR_PRICES = 24;

// Paints everywhere the selected skater can reach, with what it costs to get there. Only a
// picture: HockeyClient.tsx works out which square was tapped.
export default function SkateRange({ routes, cellPx }: { routes: SkateRoute[]; cellPx: number }) {
  const hasPrices = cellPx >= MIN_CELL_PX_FOR_PRICES;
  // A gap between big squares makes them look tappable. Between tiny ones it is just noise.
  const gap = hasPrices ? 1 : 0;
  return (
    <div aria-hidden data-skate-range>
      {routes.map(({ to, cost, offside }) => (
        <span
          key={`${to.col},${to.row}`}
          className={`absolute flex cursor-pointer items-center justify-center text-[0.625rem] tabular-nums ${
            hasPrices ? 'rounded-sm' : ''
          } ${offside.length > 0 ? 'bg-amber-400/30 text-amber-950 dark:bg-amber-950/70 dark:text-amber-100' : 'bg-emerald-400/15 text-emerald-950 dark:text-emerald-100'
          }`}
          style={{ left: to.col * cellPx + gap, top: to.row * cellPx + gap, width: cellPx - 2 * gap, height: cellPx - 2 * gap }}
        >
          {hasPrices && `${cost || ''}${offside.length > 0 ? '!' : ''}`}
        </span>
      ))}
    </div>
  );
}
