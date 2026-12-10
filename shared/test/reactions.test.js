import test from 'node:test';
import assert from 'node:assert/strict';
import { allAgree, discussionPair } from '../reactions.js';

const players = labels => labels.map((card, seat) => ({ id: `p${seat}`, seat, card, connected: true }));

test('discussion picks one stable low and high player across a wide deck gap', () => {
  assert.deepEqual(discussionPair('fibonacci', players(['3', '13', '3', '8', '?'])), { low: 'p0', high: 'p1' });
  assert.equal(discussionPair('fibonacci', players(['3', '8'])), null);
  assert.deepEqual(discussionPair('tshirt', players(['XS', 'L', '☕'])), { low: 'p0', high: 'p1' });
  assert.equal(discussionPair('fibonacci', players(['?', '☕', null])), null);
  const group = players(['0', '21', '5']);
  group[0].seat = null;
  group[1].connected = false;
  assert.equal(discussionPair('fibonacci', group), null);
});

test('confetti requires everyone seated and connected to agree on an estimate', () => {
  assert.equal(allAgree(players(['5', '5'])), true);
  for (const labels of [[], ['5'], ['5', null], ['5', '8'], ['?', '?'], ['☕', '☕']]) {
    assert.equal(allAgree(players(labels)), false);
  }
  const group = players(['5', '5', null, null]);
  group[2].seat = null;
  group[3].connected = false;
  assert.equal(allAgree(group), true);
});
