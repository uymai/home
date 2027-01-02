import { Team } from './types';

// Teams differ by shape as well as color, so nobody has to tell blue from orange.
export const TEAM_TOKEN: Record<Team, string> = {
  home: 'bg-blue-700 rounded-full',
  // A percentage, so the corners stay square when someone enlarges their text.
  away: 'bg-orange-700 rounded-[22%]',
};
export const TEAM_TEXT: Record<Team, string> = {
  home: 'text-blue-700 dark:text-blue-300',
  away: 'text-orange-700 dark:text-orange-300',
};
export const TEAM_BACKGROUND: Record<Team, string> = { home: 'bg-blue-700', away: 'bg-orange-700' };

export const BUTTON = 'rounded-lg px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40';
