import { useState } from 'react';
import { BUTTON } from './teamStyles';

// Starting over throws the current game away, so ask first, unless there is nothing to lose.
export default function NewGameButton({ isInProgress, onNewGame }: { isInProgress: boolean; onNewGame: () => void }) {
  // 'kept' is the same as 'idle', except that focus comes back from the question.
  const [step, setStep] = useState<'idle' | 'asking' | 'kept'>('idle');
  const start = () => {
    setStep('idle');
    onNewGame();
  };

  if (step !== 'asking') {
    return (
      <button
        type="button"
        autoFocus={step === 'kept'}
        onClick={() => (isInProgress ? setStep('asking') : start())}
        className={`${BUTTON} bg-gray-600`}
      >
        New game
      </button>
    );
  }
  return (
    <div role="group" aria-labelledby="new-game-question">
      <p id="new-game-question" className="mb-3 font-semibold">
        Start over? This ends the current game.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {/* The safe answer gets focus, so pressing Enter twice can't wipe a game. */}
        <button type="button" autoFocus aria-describedby="new-game-question" onClick={() => setStep('kept')} className={`${BUTTON} bg-emerald-700`}>
          Keep playing
        </button>
        <button type="button" onClick={start} className={`${BUTTON} bg-red-700`}>
          Start over
        </button>
      </div>
    </div>
  );
}
