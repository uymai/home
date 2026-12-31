import {
  MISSED_CHECK_MOVEMENT,
  PROTECT_BONUS,
  TEAM_NAMES,
  carrierOf,
  coldHands,
  isInOwnEnd,
  isOffside,
  opponentOf,
  profileOf,
  protectorAtTurnEnd,
  shotContest,
  turnsUntilFrozen,
} from './engine';
import { checkOptions, oneTimerOptions, passOptions, teammatesOf } from './options';
import { isInAttackingHalf, isInAttackingZone, isInFrontOfGoalLine, openNetFraction } from './rink';
import { GameState, Skater } from './types';

// The help text next to the buttons: what to do next, and why something isn't on offer. It only
// ever describes the rules in engine.ts, and never decides them.

export function percent(chance: number): string {
  return `${Math.round(chance * 100)}%`;
}

// One line about the selected skater: whatever is most useful to know about them now.
// `willBeOffside` is who one more step could put offside.
export function skaterNote(state: GameState, selected: Skater, willBeOffside: string[]): string {
  if (isOffside(state, selected)) {
    return 'Offside: got in ahead of the puck. Skate back to the blue line to play it.';
  }
  if (willBeOffside.includes(selected.label)) {
    return '! is offside: the puck has to cross the blue line first.';
  }
  if (willBeOffside.length > 0) {
    return `! takes the puck out of the zone and leaves ${willBeOffside.join(' and ')} offside.`;
  }
  const opponent = opponentOf(selected.team);
  const carrier = carrierOf(state);
  const cold = coldHands(state).value;
  if (carrier?.id === selected.id && cold < 0) {
    return `Cold hands −${Math.abs(cold)}. Pass it ${isInOwnEnd(selected) ? 'out of your end' : 'on'}.`;
  }
  // While moving a goalie, that is how much net the puck can currently see.
  if (selected.profileId === 'goalie' && carrier?.team !== selected.team && isInFrontOfGoalLine(state.puck.position, opponent)) {
    return `The puck can see ${percent(openNetFraction(state.puck.position, selected.position, opponent))} of your net from there.`;
  }
  if (selected.freeSteps > 0) {
    return `${selected.freeSteps} free step${selected.freeSteps === 1 ? '' : 's'}. Tap a green square.`;
  }
  // Their perk is those free steps, so there is nothing more to say about it.
  if (selected.profileId === 'center' || selected.profileId === 'wing') {
    return 'No free steps left.';
  }
  return profileOf(selected).perk;
}

// What to do next, when the buttons don't make it obvious. Null when they do.
export function actionHint(state: GameState, selected: Skater): string | null {
  const carrier = carrierOf(state);
  const isOurs = carrier?.team === state.turn;
  const headline = state.lastContest?.headline ?? '';

  if (state.passingOpen && passOptions(state).length > 0) {
    const next =
      oneTimerOptions(state).length > 0
        ? 'Keep it moving, or finish with a one-timer.'
        : state.points > 1
          ? 'Skate, or pass again.'
          : 'Enough for one more pass.';
    return `${headline} ${next}`;
  }
  const justWonCheck = state.lastContest?.kind === 'check' && state.lastContest.success && !state.actionUsed && state.points > 0;
  if (justWonCheck && isOurs) {
    return 'You won the puck, and you still have your action.';
  }
  if (shotContest(state) || passOptions(state).length > 0 || checkOptions(state).length > 0) {
    return null;
  }
  if (!carrier) {
    // Offside players can't touch a loose puck, and the line about the skater already says so.
    if (isOffside(state, selected)) return 'Pick someone else to go and get the puck.';
    // A tap-in costs a point, so don't promise one to a team that has none left.
    if (state.reboundLive && state.points > 0) return 'Rebound! Get to it for a tap-in.';
    if (justWonCheck) return 'Knocked loose! Get to the puck: you still have your action.';
    return 'Skate over the loose puck to pick it up.';
  }
  if (isOurs && state.reboundLive && state.points > 0) {
    return 'You got the rebound! Skate it out in front of the net to tap it in.';
  }
  if (state.actionUsed) return 'Action used. You can still skate.';
  if (state.points === 0) return 'No points left to act with.';
  if (isOurs) return 'Nobody to pass to: all of your skaters are offside. Bring one back to the blue line.';
  return 'Get next to the puck carrier to throw a check.';
}

// What ending the turn now does with the puck, for the End turn button.
export function endTurnNote(state: GameState): string | null {
  if (turnsUntilFrozen(state) === 1) {
    return 'Whistle, faceoff';
  }
  const protector = protectorAtTurnEnd(state);
  return protector && `${protector.label} protects, +${PROTECT_BONUS}`;
}

// What a check changed besides the puck, for the dice screen. Null after anything else.
export function checkAftermath(state: GameState): string | null {
  if (state.lastContest?.kind !== 'check') {
    return null;
  }
  if (!state.lastContest.success) {
    return `${TEAM_NAMES[opponentOf(state.turn)]} gets +${MISSED_CHECK_MOVEMENT} movement on their next roll.`;
  }
  return state.points > 0 ? 'You still have your action.' : null;
}

// Why the puck carrier can't shoot, or finish with a one-timer. Without this the buttons just come
// and go. Empty when the reason is plain: no puck, points or action.
export function missingActions(state: GameState): string[] {
  const carrier = carrierOf(state);
  if (state.phase !== 'skate' || carrier?.team !== state.turn || state.points === 0 || (state.actionUsed && !state.passingOpen)) {
    return [];
  }
  const reasons: string[] = [];
  if (carrier.profileId !== 'goalie' && !shotContest(state)) {
    if (state.passingOpen) reasons.push('Shoot: after a pass, only a one-timer.');
    else if (!isInAttackingHalf(carrier.position, carrier.team)) reasons.push('Shoot: get past the red line.');
    else reasons.push('Shoot: get in front of the net.');
  }
  if (oneTimerOptions(state).length === 0) {
    const inZone = teammatesOf(state).filter((skater) => skater.id !== carrier.id && isInAttackingZone(skater.position, skater.team) && !isOffside(state, skater));
    if (inZone.length === 0) reasons.push('One-timer: needs a teammate onside in the attacking zone.');
    else if (state.points < 2) reasons.push('One-timer: needs 2 points, to pass and to shoot.');
    else reasons.push('One-timer: needs a teammate in front of the net.');
  }
  return reasons;
}
