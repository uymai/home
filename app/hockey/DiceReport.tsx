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

// Shows both players the dice behind the last pass, shot or check. A one-timer shows its pass
// first, then the shot.
export default function DiceReport({ report }: { report: ContestReport }) {
  const { contest, result } = report;
  const natural = result.attackRolls[0].value;
  return (
    <>
      {report.setup && <DiceReport report={report.setup} />}
      <div className="w-full rounded-lg border border-gray-300 p-3 text-center text-sm dark:border-gray-700">
        <p className="mb-2 text-lg font-bold">{report.headline}</p>
        <div className="flex flex-col gap-2">
          <Side title="Roll" side={contest.attack} rolls={result.attackRolls} total={result.attackTotal} />
          <Side title="To beat" side={contest.defend} rolls={result.defendRolls} total={result.defendTotal} />
        </div>
        {natural === 20 && <p className="mt-2 font-semibold">Natural 20: always works!</p>}
        {natural === 1 && <p className="mt-2 font-semibold">Natural 1: always fails.</p>}
      </div>
    </>
  );
}
