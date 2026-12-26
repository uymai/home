import { ContestReport, ContestSide, DieRoll } from './types';

// One side of a contest: each die with its result, then every modifier, then the total.
function Side({ title, side, rolls, total }: { title: string; side: ContestSide; rolls: DieRoll[]; total: number }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <span className="font-semibold">{title}</span>
      {rolls.map((roll, index) => (
        <span key={index} className="rounded border border-current px-2 py-0.5 tabular-nums">
          d{roll.sides}: <strong>{roll.value}</strong>
        </span>
      ))}
      {side.modifiers
        .filter((modifier) => modifier.value !== 0)
        .map((modifier) => (
          <span key={modifier.label} className="tabular-nums">
            {modifier.label} {modifier.value > 0 ? '+' : ''}
            {modifier.value}
          </span>
        ))}
      <strong className="tabular-nums">= {total}</strong>
    </div>
  );
}

// The full arithmetic behind the last pass, shot or check, for anyone who asks "why?". A
// one-timer shows its pass first, then the shot.
export default function DiceReport({ report }: { report: ContestReport }) {
  const { contest, result } = report;
  return (
    <div className="flex flex-col gap-2">
      {report.setup && <DiceReport report={report.setup} />}
      <p className="font-semibold">{report.headline}</p>
      <Side title="Roll" side={contest.attack} rolls={result.attackRolls} total={result.attackTotal} />
      <Side title="To beat" side={contest.defend} rolls={result.defendRolls} total={result.defendTotal} />
    </div>
  );
}
