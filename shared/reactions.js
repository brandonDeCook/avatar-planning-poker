import { DECKS } from './decks.js';
import { DISCUSSION_GAP } from './constants.js';

const atTable = p => p.seat !== null && p.connected;
const estimate = card => card !== null && card !== '?' && card !== '☕';

/** Celebrate agreement only when everyone currently at the table has estimated. */
export function allAgree(players) {
  const voters = players.filter(atTable);
  return voters.length > 1 && estimate(voters[0].card) && voters.every(p => p.card === voters[0].card);
}

/** Pick one person at either end of a wide gap; seat order breaks ties. */
export function discussionPair(deckId, players) {
  const order = DECKS[deckId].cards.filter(c => estimate(c.label)).map(c => c.label);
  const voters = players.filter(p => atTable(p) && order.includes(p.card)).sort((a, b) => a.seat - b.seat);
  if (voters.length < 2) return null;
  const low = voters.reduce((a, b) => order.indexOf(b.card) < order.indexOf(a.card) ? b : a);
  const high = voters.reduce((a, b) => order.indexOf(b.card) > order.indexOf(a.card) ? b : a);
  return order.indexOf(high.card) - order.indexOf(low.card) >= DISCUSSION_GAP ? { low: low.id, high: high.id } : null;
}
