import { TEAM_NAMES, carrierOf, isOffside, movementDie, nameOf, profileOf, turnsUntilFrozen } from './engine';
import { BLUE_LINE_X_FT, cellCenterFt } from './rink';
import { GameState, Position, Skater } from './types';

// The game in words, for people who play with a screen reader and can't see the ice.

// "left end, column 3, row 9". Counted from 1, from the top left, like seats in a theater.
function locationName(position: Position): string {
  const { x } = cellCenterFt(position);
  const [leftBlueLine, rightBlueLine] = BLUE_LINE_X_FT;
  const zone = x < leftBlueLine ? 'left end' : x > rightBlueLine ? 'right end' : 'center ice';
  return `${zone}, column ${position.col + 1}, row ${position.row + 1}`;
}

export function skaterDescription(state: GameState, skater: Skater): string {
  return [
    nameOf(skater),
    profileOf(skater).role,
    locationName(skater.position),
    ...(state.puck.carrierId === skater.id ? ['has the puck'] : []),
    ...(skater.protecting ? ['protecting it'] : []),
    ...(isOffside(state, skater) ? ['offside'] : []),
  ].join(', ');
}

// What to read out after every change. The dice screens announce themselves, so once one has
// been seen this moves on to what happens next instead of repeating it.
export function announcement(state: GameState, selected: Skater): string {
  const news = state.lastContest ? '' : `${state.log.at(-1)} `;
  const team = TEAM_NAMES[state.turn];
  switch (state.phase) {
    case 'faceoff':
      return `${news}Faceoff. Drop the puck.`;
    case 'roll':
      return `${news}${team}'s turn. Roll a d${movementDie(state)} for movement${state.bonusMovement > 0 ? `, plus ${state.bonusMovement} for the missed check` : ''}.`;
    case 'game-over':
      return state.winner ? `${TEAM_NAMES[state.winner]} wins the game.` : '';
    case 'skate':
      return [
        // A completed pass is worth repeating, because its screen closes by itself. Once is
        // enough though, not again after every bit of skating.
        ...(state.passingOpen && !state.undo && state.lastContest ? [state.lastContest.headline] : []),
        `${team} has ${state.points} point${state.points === 1 ? '' : 's'} left.`,
        ...(state.lastContest?.kind === 'check' && state.lastContest.success && !state.actionUsed && !state.undo ? ['You still have your action.'] : []),
        `Selected: ${skaterDescription(state, selected)}.`,
        ...(state.passingOpen && state.points > 0 ? ['You can pass again.'] : []),
        ...(carrierOf(state) ? [] : [`The puck is loose: ${locationName(state.puck.position)}.`]),
        ...(turnsUntilFrozen(state) === 1 ? ['The puck freezes if they still have it when this turn ends.'] : []),
      ].join(' ');
  }
}
