import { useEffect, useEffectEvent, useRef, useState } from 'react';
import DiceReport from './DiceReport';
import styles from './hockey.module.css';
import { TEAM_BACKGROUND } from './teamStyles';
import { ContestReport, ContestSide, DieRoll, Team } from './types';

// Long enough to feel like a roll, short enough not to be waiting around.
const TUMBLE_MS = 900;
// A pass that connects closes by itself, so a long passing play keeps moving. This is long
// enough to read the result, which the controls then repeat.
const PASS_TUMBLE_MS = 600;
const PASS_RESULT_MS = 1200;

const WORDS: Record<ContestReport['kind'], { suspense: string; attacker: string; defender: string }> = {
  pass: { suspense: 'The pass is away…', attacker: 'Passer', defender: 'Needs' },
  check: { suspense: 'Here comes the check…', attacker: 'Checker', defender: 'Carrier' },
  shot: { suspense: 'Shot on net…', attacker: 'Shooter', defender: 'Goalie' },
};

function DiceRow({ name, side, rolls, total, revealed }: { name: string; side: ContestSide; rolls: DieRoll[]; total: number; revealed: boolean }) {
  const bonus = side.modifiers.reduce((sum, { value }) => sum + value, 0);
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <span className="w-16 text-right text-sm font-semibold">{name}</span>
      {rolls.map((roll, index) => (
        <span
          key={index}
          className={`flex h-11 w-11 items-center justify-center rounded-lg border-2 border-current text-xl font-bold tabular-nums ${revealed ? '' : styles.tumble}`}
        >
          {revealed ? roll.value : '?'}
        </span>
      ))}
      <span className="w-20 text-left tabular-nums">
        {revealed && (
          <>
            {rolls.length > 0 && `${bonus < 0 ? '−' : '+'}${Math.abs(bonus)} = `}
            <strong className="text-xl">{total}</strong>
          </>
        )}
      </span>
    </div>
  );
}

type Props = {
  report: ContestReport;
  // Set only when this contest was a goal.
  goal: { team: Team; score: Record<Team, number>; isWinner: boolean } | null;
  // Anything else the result changed, in a sentence.
  aftermath: string | null;
  onContinue: () => void;
};

// The big moment after a pass, check or shot: the dice tumble, then the result lands. It takes
// the whole screen so it can't be scrolled out of sight, and so the scoreboard can't give the
// ending away. Give it a new `key` for each contest so the dice roll again.
export default function ResultOverlay({ report, goal, aftermath, onContinue }: Props) {
  const [revealed, setRevealed] = useState(false);
  // Opening the maths means they want to read it, so stop the clock.
  const [isReading, setIsReading] = useState(false);
  // Move keyboard and screen reader users here straight away. Continue takes over once it shows.
  const overlayRef = useRef<HTMLDivElement>(null);
  useEffect(() => overlayRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const timer = setTimeout(() => setRevealed(true), report.kind === 'pass' ? PASS_TUMBLE_MS : TUMBLE_MS);
    return () => clearTimeout(timer);
  }, [report.kind]);

  const closesItself = revealed && !isReading && report.kind === 'pass' && report.success;
  // The parent passes a new function every render, which mustn't restart the clock.
  const close = useEffectEvent(onContinue);
  useEffect(() => {
    if (!closesItself) {
      return;
    }
    const timer = setTimeout(() => close(), PASS_RESULT_MS);
    return () => clearTimeout(timer);
  }, [closesItself]);

  const { result, contest } = report;
  const words = WORDS[report.kind];
  const natural = result.attackRolls[0].value;
  const celebrate = revealed && goal !== null;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-label="Dice result"
      tabIndex={-1}
      // Tapping anywhere works: first to skip the tumble, then to move on.
      onClick={() => (revealed ? onContinue() : setRevealed(true))}
      className={`fixed inset-0 z-50 flex cursor-pointer overflow-y-auto outline-none p-4 text-center ${
        celebrate ? `${TEAM_BACKGROUND[goal.team]} text-white` : 'bg-white text-gray-900 dark:bg-slate-950 dark:text-gray-100'
      }`}
    >
      {celebrate && <div aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-red-500 to-transparent opacity-40 ${styles.goalLight}`} />}

      {/* m-auto centers this, and still lets you scroll to the top if it doesn't fit. */}
      <div className="m-auto flex max-w-full flex-col items-center gap-3">
        <div role="status" className="relative">
          {/* The headline of a goal names the passer already. */}
          {report.setup && !celebrate && <p className="text-lg">{report.setup.headline}</p>}
          {!revealed && <p className="text-2xl font-bold">{words.suspense}</p>}
          {celebrate && <p className={`text-[min(4.5rem,22vw)] leading-none font-black tracking-tight sm:text-9xl ${styles.pop}`}>GOAL!</p>}
          {revealed && <p className={`text-2xl font-bold ${celebrate ? '' : styles.pop}`}>{report.headline}</p>}
          {revealed && aftermath && <p>{aftermath}</p>}
          {celebrate && (
            <p className="mt-2 text-3xl font-bold tabular-nums">
              Home {goal.score.home} – {goal.score.away} Away
            </p>
          )}
          {celebrate && goal.isWinner && <p className="mt-2 text-3xl font-black">{goal.team === 'home' ? 'Home' : 'Away'} wins the game!</p>}
        </div>

        <div className="relative flex flex-col gap-2">
          <DiceRow name={words.attacker} side={contest.attack} rolls={result.attackRolls} total={result.attackTotal} revealed={revealed} />
          <DiceRow name={words.defender} side={contest.defend} rolls={result.defendRolls} total={result.defendTotal} revealed={revealed} />
        </div>

        {revealed && (
          <>
            {natural === 20 && <p className="relative font-semibold">Natural 20: always works!</p>}
            {natural === 1 && <p className="relative font-semibold">Natural 1: always fails.</p>}
            {natural > 1 && natural < 20 && result.attackTotal === result.defendTotal && (
              <p className="relative font-semibold">A tie goes to the {words.attacker.toLowerCase()}!</p>
            )}
            {/* Opening the maths shouldn't count as a tap to continue. Reaching it with the
                keyboard stops the clock too, or it could vanish just before they press it. */}
            <details
              className="relative max-w-md text-sm"
              onClick={(event) => event.stopPropagation()}
              onFocus={() => setIsReading(true)}
              onToggle={() => setIsReading(true)}
            >
              <summary className="cursor-pointer px-6 py-3 underline">Why?</summary>
              <DiceReport report={report} />
            </details>
            {/* No handler of its own: the click bubbles up to the container. Left out when the
                screen is about to close, or a tap aimed at it could land on the ice instead. */}
            {!closesItself && (
              <button type="button" autoFocus={!isReading} className="relative rounded-lg border-2 border-current px-6 py-2 font-semibold">
                Continue
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
