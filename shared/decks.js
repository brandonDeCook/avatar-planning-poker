// The card decks a room can play with. `value` is what the averages use; a
// card without one (?, coffee, T-shirt sizes) is counted but never averaged.

const card = (label, value = null) => ({ label, value });
const numbers = list => list.map(v => card(String(v), v));
const UNSURE = card('?');
const BREAK = card('☕');

export const DECKS = {
  fibonacci: {
    name: 'Fibonacci',
    cards: [...numbers([0, 1, 2, 3, 5, 8, 13, 21]), UNSURE, BREAK],
  },
  modified: {
    name: 'Modified Fibonacci',
    cards: [card('0', 0), card('½', 0.5), ...numbers([1, 2, 3, 5, 8, 13, 20, 40, 100]), UNSURE, BREAK],
  },
  tshirt: {
    name: 'T-shirt sizes',
    cards: [...['XS', 'S', 'M', 'L', 'XL', 'XXL'].map(s => card(s)), UNSURE, BREAK],
  },
  powers: {
    name: 'Powers of 2',
    cards: [...numbers([0, 1, 2, 4, 8, 16, 32, 64]), UNSURE, BREAK],
  },
};

export const DEFAULT_DECK = 'fibonacci';

export function isCard(deckId, label) {
  return DECKS[deckId]?.cards.some(c => c.label === label) ?? false;
}

/**
 * What a revealed round came to: how many of each card, the average and median
 * of the numeric ones, whether everyone agreed, and the deck card nearest the
 * average (what the team would most likely settle on).
 */
export function summarize(deckId, labels) {
  const deck = DECKS[deckId];
  const counts = {};
  for (const l of labels) counts[l] = (counts[l] ?? 0) + 1;
  const order = new Map(deck.cards.map((c, i) => [c.label, i]));
  const tally = Object.entries(counts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || order.get(a.label) - order.get(b.label));

  const values = labels.map(l => deck.cards.find(c => c.label === l)?.value).filter(v => v !== null && v !== undefined).sort((a, b) => a - b);
  const average = values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
  const median = values.length
    ? (values.length % 2 ? values[(values.length - 1) / 2] : (values[values.length / 2 - 1] + values[values.length / 2]) / 2)
    : null;
  let nearest = null;
  if (average !== null) {
    // Ties go up: an estimate between 3 and 5 is a 5.
    for (const c of deck.cards) {
      if (c.value === null) continue;
      if (!nearest || Math.abs(c.value - average) <= Math.abs(nearest.value - average)) nearest = c;
    }
  }
  return {
    votes: labels.length,
    tally,
    average: average === null ? null : Math.round(average * 10) / 10,
    median,
    nearest: nearest?.label ?? null,
    consensus: labels.length > 1 && tally.length === 1,
    spread: values.length ? values[values.length - 1] - values[0] : null,
  };
}
