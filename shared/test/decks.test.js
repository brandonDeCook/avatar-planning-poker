import test from 'node:test';
import assert from 'node:assert/strict';
import { DECKS, isCard, summarize } from '../decks.js';

test('every deck has unique labels and ends with ? and coffee', () => {
  for (const [id, deck] of Object.entries(DECKS)) {
    const labels = deck.cards.map(c => c.label);
    assert.equal(new Set(labels).size, labels.length, id);
    assert.deepEqual(labels.slice(-2), ['?', '☕'], id);
  }
});

test('isCard knows a deck\'s cards and nothing else', () => {
  assert.ok(isCard('fibonacci', '8'));
  assert.ok(!isCard('fibonacci', '4'));
  assert.ok(isCard('tshirt', 'XL'));
  assert.ok(!isCard('nope', '1'));
});

test('a numeric round has its average, median, nearest card and spread', () => {
  const s = summarize('fibonacci', ['3', '5', '5', '8']);
  assert.equal(s.votes, 4);
  assert.deepEqual(s.tally, [{ label: '5', count: 2 }, { label: '3', count: 1 }, { label: '8', count: 1 }]);
  assert.equal(s.average, 5.3);
  assert.equal(s.median, 5);
  assert.equal(s.nearest, '5');
  assert.equal(s.spread, 5);
  assert.equal(s.consensus, false);
});

test('? and coffee are counted but not averaged', () => {
  const s = summarize('fibonacci', ['2', '?', '☕']);
  assert.equal(s.votes, 3);
  assert.equal(s.average, 2);
  assert.equal(s.median, 2);
});

test('a tie between two cards rounds up', () => {
  assert.equal(summarize('fibonacci', ['3', '5']).nearest, '5');
});

test('everyone on the same card is consensus; one voter is not', () => {
  assert.equal(summarize('fibonacci', ['8', '8', '8']).consensus, true);
  assert.equal(summarize('fibonacci', ['8']).consensus, false);
});

test('a T-shirt round has a tally but no numbers', () => {
  const s = summarize('tshirt', ['M', 'L', 'M']);
  assert.deepEqual(s.tally[0], { label: 'M', count: 2 });
  assert.equal(s.average, null);
  assert.equal(s.median, null);
  assert.equal(s.nearest, null);
});

test('the half card averages as 0.5', () => {
  assert.equal(summarize('modified', ['½', '½']).average, 0.5);
});
