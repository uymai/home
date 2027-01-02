import {
  BLUE_LINE_X_FT,
  CENTER_LINE_X_FT,
  CORNER_RADIUS_FT,
  CREASE_RADIUS_FT,
  FACEOFF_CIRCLES,
  FACEOFF_CIRCLE_RADIUS_FT,
  FACEOFF_DOT_RADIUS_FT,
  GOAL_LINE_X_FT,
  NET_WIDTH_FT,
  RINK_LENGTH_FT,
  RINK_MID_WIDTH_FT,
  RINK_WIDTH_FT,
} from './rink';

const NET_DEPTH_FT = 4;

// The painted ice: boards, lines, circles, creases and nets. It never changes during a
// game. Everything is drawn in feet (that is what the viewBox does), so only the outer
// width and height need to know about pixels or zoom.
export default function RinkSurface({ pxPerFoot }: { pxPerFoot: number }) {
  const rinkWidthPx = RINK_LENGTH_FT * pxPerFoot;
  const rinkHeightPx = RINK_WIDTH_FT * pxPerFoot;
  return (
    <svg
      width={rinkWidthPx}
      height={rinkHeightPx}
      viewBox={`0 0 ${RINK_LENGTH_FT} ${RINK_WIDTH_FT}`}
      className="block select-none"
    >
      {/*
        A clip path shaped exactly like the ice surface below (same rect,
        same corner radius). Every marking is drawn inside a <g> using this
        clip so nothing — a goal line, a faceoff circle, whatever gets added
        later — can ever render past the rounded boards, even where a
        marking's own math (e.g. a goal line drawn full-height) would
        otherwise poke through a rounded corner.
      */}
      <defs>
        <clipPath id="rink-boundary">
          <rect x={0.5} y={0.5} width={RINK_LENGTH_FT - 1} height={RINK_WIDTH_FT - 1} rx={CORNER_RADIUS_FT} ry={CORNER_RADIUS_FT} />
        </clipPath>
      </defs>

      {/* The ice surface itself — also the visual source of truth for the rounded
          corners that rink.ts's isPlayableCell independently tests against. */}
      <rect
        x={0.5}
        y={0.5}
        width={RINK_LENGTH_FT - 1}
        height={RINK_WIDTH_FT - 1}
        rx={CORNER_RADIUS_FT}
        ry={CORNER_RADIUS_FT}
        className="fill-sky-50 stroke-slate-400 dark:fill-slate-800 dark:stroke-slate-600"
        strokeWidth={0.5}
      />

      <g clipPath="url(#rink-boundary)">
        {/*
          Each crease is a semicircle sitting on its goal line, bulging into
          the zone (toward center ice) rather than out past the boards. The
          SVG arc command's sweep flag controls which of the two possible
          semicircles gets drawn between the same two endpoints: sweep=1
          bulges toward +x (right), sweep=0 toward -x (left). The left goal
          line (index 0) needs to bulge right (toward center), and the right
          goal line (index 1) needs to bulge left (toward center) — hence
          `sweep = index === 0 ? 1 : 0`.
        */}
        {GOAL_LINE_X_FT.map((goalX, index) => {
          const sweep = index === 0 ? 1 : 0;
          return (
            <path
              key={`crease-${index}`}
              d={`M ${goalX} ${RINK_MID_WIDTH_FT - CREASE_RADIUS_FT} A ${CREASE_RADIUS_FT} ${CREASE_RADIUS_FT} 0 0 ${sweep} ${goalX} ${
                RINK_MID_WIDTH_FT + CREASE_RADIUS_FT
              } Z`}
              className="fill-sky-200 dark:fill-sky-900"
            />
          );
        })}

        {/* The nets, sitting just behind each goal line. */}
        {GOAL_LINE_X_FT.map((x, index) => (
          <rect
            key={`net-${index}`}
            x={index === 0 ? x - NET_DEPTH_FT : x}
            y={RINK_MID_WIDTH_FT - NET_WIDTH_FT / 2}
            width={NET_DEPTH_FT}
            height={NET_WIDTH_FT}
            className="fill-slate-300 stroke-red-600 dark:fill-slate-600"
            strokeWidth={0.5}
          />
        ))}

        {GOAL_LINE_X_FT.map((x, index) => (
          <line key={`goal-${index}`} x1={x} y1={0} x2={x} y2={RINK_WIDTH_FT} className="stroke-red-500" strokeWidth={0.5} />
        ))}

        {BLUE_LINE_X_FT.map((x, index) => (
          <line key={`blue-${index}`} x1={x} y1={0} x2={x} y2={RINK_WIDTH_FT} className="stroke-blue-500" strokeWidth={0.8} />
        ))}

        <line x1={CENTER_LINE_X_FT} y1={0} x2={CENTER_LINE_X_FT} y2={RINK_WIDTH_FT} className="stroke-red-500" strokeWidth={0.8} />

        {/* One blue circle at center ice, four red circles (2 per zone) — see
            FACEOFF_CIRCLES in rink.ts for how their positions are computed. */}
        {FACEOFF_CIRCLES.map((circle, index) => (
          <g key={`faceoff-${index}`}>
            <circle
              cx={circle.x}
              cy={circle.y}
              r={FACEOFF_CIRCLE_RADIUS_FT}
              fill="none"
              className={circle.color === 'blue' ? 'stroke-blue-500' : 'stroke-red-500'}
              strokeWidth={0.5}
            />
            <circle
              cx={circle.x}
              cy={circle.y}
              r={FACEOFF_DOT_RADIUS_FT}
              className={circle.color === 'blue' ? 'fill-blue-500' : 'fill-red-500'}
            />
          </g>
        ))}
      </g>
    </svg>
  );
}
