import test from 'node:test';
import assert from 'node:assert/strict';
import { DECKS } from '../../shared/decks.js';
import { matchCard } from '../src/ui/cardKeys.js';

const labels = deck => DECKS[deck].cards.map(c => c.label);

test('typing a card plays it, waiting when a longer card starts the same way', () => {
  const fib = labels('fibonacci');
  assert.deepEqual(matchCard(fib, '5'), { pick: '5', wait: false });
  assert.deepEqual(matchCard(fib, '1'), { pick: '1', wait: true }, '13 starts with 1');
  assert.deepEqual(matchCard(fib, '13'), { pick: '13', wait: false });
  assert.deepEqual(matchCard(fib, '2'), { pick: '2', wait: true }, '21');
  assert.deepEqual(matchCard(fib, '4'), { pick: null, wait: false });
  assert.deepEqual(matchCard(labels('modified'), '10'), { pick: null, wait: true }, '100');
});

test('t-shirt sizes by letters, and the cards you can\'t type by stand-ins', () => {
  const sizes = labels('tshirt');
  assert.deepEqual(matchCard(sizes, 'x'), { pick: null, wait: true });
  assert.deepEqual(matchCard(sizes, 'xs'), { pick: 'XS', wait: false });
  assert.deepEqual(matchCard(sizes, 'X'), { pick: null, wait: true }, 'either case');
  assert.deepEqual(matchCard(sizes, 'xl'), { pick: 'XL', wait: false });
  assert.deepEqual(matchCard(sizes, 'l'), { pick: 'L', wait: false });
  assert.deepEqual(matchCard(sizes, '?'), { pick: '?', wait: false });
  assert.deepEqual(matchCard(sizes, 'c'), { pick: '☕', wait: false });
  assert.deepEqual(matchCard(labels('modified'), 'h'), { pick: '½', wait: false });
  assert.deepEqual(matchCard(labels('fibonacci'), 'h'), { pick: null, wait: false }, 'no ½ in this deck');
});
