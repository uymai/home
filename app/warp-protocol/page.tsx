import type { Metadata } from 'next';
import WarpProtocolClient from './WarpProtocolClient';
import { GameMode } from './types';
import { generateDailySeed, generateSeed } from './engine';

export const metadata: Metadata = {
  title: "Warp Protocol",
  description: "A push-your-luck bag-building game: draw reactor modules, dodge overheats, and charge the jump drive in 10 rounds.",
};

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function WarpProtocolPage({ searchParams }: PageProps) {
  const params = searchParams ? await searchParams : undefined;
  const rawSeed = params?.seed;
  const rawMode = params?.mode;
  const rawDate = params?.date;
  const seed = Array.isArray(rawSeed) ? rawSeed[0] : rawSeed;
  const modeValue = Array.isArray(rawMode) ? rawMode[0] : rawMode;
  const dateValue = Array.isArray(rawDate) ? rawDate[0] : rawDate;
  const mode: GameMode = modeValue === 'seeded' || modeValue === 'daily' ? modeValue : 'random';
  const resolvedDailyDate = dateValue ?? new Date().toISOString().slice(0, 10);
  const dailyDate = mode === 'daily' ? resolvedDailyDate : undefined;
  const initialSeed = mode === 'daily' ? seed ?? generateDailySeed(resolvedDailyDate) : seed;

  return (
    <WarpProtocolClient
      initialSeed={initialSeed}
      // Picked here, not in the client, so the server and browser render the same game.
      randomSeed={generateSeed()}
      initialMode={mode}
      initialDailyDate={dailyDate}
    />
  );
}
