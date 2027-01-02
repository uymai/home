import { useEffect, useState } from 'react';
import { Replay } from './replay';

// Time to find the players on the ice, then for each stretch the puck travels.
const LOOK_MS = 650;
const TRAVEL_MS = 450;

// Runs a clip one stop at a time, then clears itself. `stop` is where the puck should be now;
// the puck's own CSS transition does the gliding in between.
export function useReplay() {
  const [playing, setPlaying] = useState<{ replay: Replay; stop: number } | null>(null);

  useEffect(() => {
    if (!playing) {
      return;
    }
    const { replay, stop } = playing;
    const next = stop + 1 < replay.stops.length ? { replay, stop: stop + 1 } : null;
    const timer = setTimeout(() => setPlaying(next), stop === 0 ? LOOK_MS : TRAVEL_MS);
    return () => clearTimeout(timer);
  }, [playing]);

  return {
    replay: playing?.replay ?? null,
    puck: playing ? playing.replay.stops[playing.stop] : null,
    // Skipped for anyone who has asked for less motion: they go straight to the dice.
    play: (replay: Replay | null) => {
      if (replay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setPlaying({ replay, stop: 0 });
      }
    },
    skip: () => setPlaying(null),
  };
}
