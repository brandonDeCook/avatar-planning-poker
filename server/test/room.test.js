import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_HISTORY, MAX_PEOPLE } from '../../shared/constants.js';
import { REJOIN_SECONDS } from '../../shared/protocol.js';
import { createRoom } from '../room.js';

/** A room with `n` seated (p0 hosts), voting on a story unless `story` is empty. */
function room(n = 3, story = 'Login page') {
  const r = createRoom({ code: 'ABCDE', deck: 'fibonacci', scene: 'tavern' });
  for (let i = 0; i < n; i++) r.join({ id: `p${i}`, token: `t${i}`, name: `P${i}` });
  if (n && story) r.story('p0', story);
  return r;
}

test('the first to join hosts and everyone gets the lowest free seat', () => {
  const r = room(3);
  assert.equal(r.hostId, 'p0');
  assert.deepEqual([...r.players.values()].map(p => p.seat), [0, 1, 2]);
  r.leave('p1');
  r.join({ id: 'p3', token: 't3', name: 'P3' });
  assert.equal(r.players.get('p3').seat, 1);
});

test('a join without a usable name is refused', () => {
  assert.equal(room(0).join({ id: 'x', token: 't', name: '   ' }), 'bad-request');
});

test('a room holds MAX_PEOPLE, seated or watching, and everyone can sit', () => {
  assert.equal(MAX_PEOPLE, 10);
  const r = room(MAX_PEOPLE - 1);
  r.join({ id: 'w', token: 'tw', name: 'W', spectator: true });
  assert.equal(r.join({ id: 'over', token: 'to', name: 'Over' }), 'full');
  assert.equal(r.join({ id: 'over', token: 'to', name: 'Over', spectator: true }), 'full');
  assert.equal(r.profile('w', { spectator: false }), true);
  assert.equal(r.players.get('w').seat, MAX_PEOPLE - 1);
  r.leave('p3');
  assert.equal(r.join({ id: 'next', token: 'tn', name: 'Next' }), true);
});

test('others see that you voted but not what, until the reveal', () => {
  const r = room(2);
  assert.equal(r.vote('p0', '5'), true);
  const theirs = r.view('p1').players.find(p => p.id === 'p0');
  assert.deepEqual([theirs.voted, theirs.card], [true, null]);
  assert.equal(r.view('p0').players.find(p => p.id === 'p0').card, '5');
  r.reveal('p1');
  assert.equal(r.view('p1').players.find(p => p.id === 'p0').card, '5');
});

test('a card not in the deck, a spectator\'s vote and a vote after the reveal are refused', () => {
  const r = room(2);
  r.join({ id: 'w', token: 'tw', name: 'W', spectator: true });
  assert.equal(r.vote('p0', '4'), 'bad-request');
  assert.equal(r.vote('w', '5'), 'no-seat');
  r.vote('p0', '5');
  r.reveal('p0');
  assert.equal(r.vote('p1', '8'), 'bad-request');
});

test('a vote can be changed and taken back before the reveal', () => {
  const r = room(1);
  r.vote('p0', '3');
  r.vote('p0', '8');
  assert.equal(r.players.get('p0').card, '8');
  assert.equal(r.vote('p0', null), true);
  assert.equal(r.players.get('p0').card, null);
  assert.equal(r.vote('p0', null), false);
});

test('a reveal needs at least one vote, and sums up the round', () => {
  const r = room(3);
  assert.equal(r.reveal('p0'), 'bad-request');
  r.vote('p0', '3');
  r.vote('p1', '5');
  assert.equal(r.reveal('p2'), true);
  assert.equal(r.round.summary.votes, 2);
  assert.equal(r.round.summary.nearest, '5');
  assert.equal(r.reveal('p2'), false);
});

test('a round waits for the host to write its story; then the table votes', () => {
  const r = room(2, '');
  assert.equal(r.round.phase, 'waiting');
  assert.equal(r.vote('p1', '5'), 'bad-request');
  assert.equal(r.story('p1', 'Not mine to write'), 'bad-request');
  assert.equal(r.story('p0', '   '), false);
  assert.equal(r.story('p0', '  Login page  '), true);
  assert.deepEqual([r.round.phase, r.round.story], ['voting', 'Login page']);
  assert.equal(r.vote('p1', '5'), true);
  // Reworded but not rubbed out; the votes stand.
  assert.equal(r.story('p0', 'Login page, with SSO'), true);
  assert.equal(r.story('p0', ''), 'bad-request');
  assert.equal(r.players.get('p1').card, '5');
});

test('the host picks the estimate: it goes in the history and the next round waits for its story', () => {
  const r = room(3);
  r.vote('p1', '3');
  r.vote('p2', '5');
  assert.equal(r.estimate('p0', '5'), 'bad-request', 'not before the reveal');
  r.reveal('p0');
  assert.equal(r.estimate('p1', '5'), 'bad-request', 'host only');
  assert.equal(r.estimate('p0', '4'), 'bad-request', 'not in the deck');
  assert.equal(r.estimate('p0', '5'), true);
  assert.deepEqual(r.history, [{ number: 1, story: 'Login page', estimate: '5', votes: 2, average: 4 }]);
  assert.deepEqual([r.round.number, r.round.phase, r.round.story, r.round.summary], [2, 'waiting', '', null]);
  assert.ok([...r.players.values()].every(p => p.card === null));
  assert.deepEqual(r.view('p1').history, r.history);
  // Skipping a story the team can't estimate yet.
  r.story('p0', 'Search');
  r.vote('p1', '8');
  assert.equal(r.estimate('p0', null), true);
  assert.deepEqual(r.history[1], { number: 2, story: 'Search', estimate: null, votes: 0, average: null });
  assert.equal(r.estimate('p0', null), 'bad-request', 'nothing to skip while waiting');
});

test('the history keeps the last MAX_HISTORY stories', () => {
  const r = room(1, '');
  for (let i = 0; i <= MAX_HISTORY; i++) {
    r.story('p0', `Story ${i}`);
    r.estimate('p0', null);
  }
  assert.equal(r.history.length, MAX_HISTORY);
  assert.equal(r.history[0].story, 'Story 1');
});

test('the host can have the table vote again on the same story', () => {
  const r = room(2);
  r.vote('p1', '3');
  r.reveal('p0');
  assert.equal(r.revote('p1'), 'bad-request');
  assert.equal(r.revote('p0'), true);
  assert.deepEqual([r.round.number, r.round.phase, r.round.story, r.round.summary], [1, 'voting', 'Login page', null]);
  assert.equal(r.players.get('p1').card, null);
  assert.equal(r.vote('p1', '5'), true);
});

test('only the host changes the deck or scene; a new deck clears the votes', () => {
  const r = room(2);
  r.vote('p1', '8');
  assert.equal(r.configure('p1', { deck: 'tshirt' }), 'bad-request');
  assert.equal(r.configure('p0', { deck: 'tshirt', scene: 'outside' }), true);
  assert.equal(r.settings.deck, 'tshirt');
  assert.equal(r.settings.scene, 'outside');
  assert.equal(r.players.get('p1').card, null);
  assert.equal(r.round.phase, 'voting');
  assert.equal(r.configure('p0', { scene: 'moon' }), 'bad-request');
});

test('when the host leaves, the longest-seated connected player hosts', () => {
  const r = room(3);
  r.drop('p1', 0);
  r.leave('p0');
  assert.equal(r.hostId, 'p2');
});

test('a dropped player keeps their seat and vote for REJOIN_SECONDS', () => {
  const r = room(2);
  r.vote('p1', '5');
  r.drop('p1', 1000);
  assert.deepEqual(r.expire(1000 + REJOIN_SECONDS * 1000 - 1), []);
  assert.equal(r.rejoin('p1'), true);
  assert.equal(r.players.get('p1').card, '5');
  r.drop('p1', 5000);
  assert.deepEqual(r.expire(5000 + REJOIN_SECONDS * 1000), ['p1']);
  assert.equal(r.players.has('p1'), false);
});

test('switching to spectator frees the seat and the vote; back takes a free seat', () => {
  const r = room(2);
  r.vote('p1', '5');
  r.profile('p1', { spectator: true });
  assert.deepEqual([r.players.get('p1').seat, r.players.get('p1').card], [null, null]);
  r.profile('p1', { spectator: false, name: 'Renamed', avatar: { skin: 0 } });
  assert.equal(r.players.get('p1').seat, 1);
  assert.equal(r.players.get('p1').name, 'Renamed');
  assert.equal(r.players.get('p1').avatar.skin, 0);
});

test('stories are cleaned and capped', () => {
  const r = room(1, '');
  r.story('p0', 'a\nb'.padEnd(500, 'x'));
  assert.ok(r.round.story.startsWith('a b'));
  assert.equal(r.round.story.length, 120);
});

test('countdown locks votes and keeps cards private until its deadline', () => {
  const r = room(2);
  r.vote('p0', '3');
  r.vote('p1', '13');
  assert.equal(r.requestReveal('p0', 1000), true);
  assert.equal(r.round.revealAt, 4000);
  assert.equal(r.requestReveal('p0', 2000), false);
  assert.equal(r.requestReveal('p1', 2000), 'bad-request');
  assert.equal(r.vote('p1', '5'), 'bad-request');
  assert.equal(r.profile('p1', { spectator: true }), 'bad-request');
  assert.equal(r.view('p0').players[1].card, null);
  assert.equal(r.round.summary, null);
  assert.equal(r.finishReveal(3999), false);
  assert.equal(r.finishReveal(4000), true);
  assert.equal(r.view('p0').players[1].card, '13');
  assert.deepEqual(r.round.summary.discussion, { low: 'p0', high: 'p1' });
  assert.equal(r.finishReveal(5000), false);
});

test('cancelling, voting again and deck changes stop pending reveals; leaving cannot produce an empty result', () => {
  for (const cancel of [r => r.cancelReveal('p0'), r => r.revote('p0'), r => r.configure('p0', { deck: 'tshirt' })]) {
    const r = room(2);
    r.vote('p0', '5');
    r.requestReveal('p0', 0);
    cancel(r);
    assert.equal(r.round.revealAt, null);
    assert.equal(r.finishReveal(3000), false);
    assert.equal(r.round.phase, 'voting');
  }
  const r = room(2);
  assert.equal(r.requestReveal('p0', 0), 'bad-request');
  assert.equal(r.requestReveal('outsider', 0), 'no-seat');
  r.vote('p0', '5');
  r.requestReveal('p0', 0);
  r.leave('p0');
  assert.equal(r.finishReveal(3000), true);
  assert.equal(r.round.revealAt, null);
  assert.equal(r.round.phase, 'voting');
  assert.equal(r.round.summary, null);
});

test('only the host reveals or calls a countdown off', () => {
  const r = room(2);
  r.vote('p1', '5');
  assert.equal(r.requestReveal('p1', 0), 'bad-request');
  assert.equal(r.round.revealAt, null);
  assert.equal(r.requestReveal('p0', 0), true);
  assert.equal(r.cancelReveal('p1'), 'bad-request');
  assert.equal(r.estimate('p0', null), 'bad-request', 'not mid-countdown');
  assert.notEqual(r.round.revealAt, null);
  assert.equal(r.cancelReveal('p0'), true);
  assert.equal(r.round.revealAt, null);
  // The votes stay, unlocked.
  assert.equal(r.players.get('p1').card, '5');
  assert.equal(r.cancelReveal('p0'), false);
  // The host leaving passes it on, reveal and all.
  r.vote('p1', '5');
  r.leave('p0');
  assert.equal(r.requestReveal('p1', 0), true);
});

test('paper balls only target another connected seated player still thinking', () => {
  const r = room(3);
  r.join({ id: 'watcher', token: 'tw', name: 'Watcher', spectator: true });
  assert.equal(r.canThrow('p0', 'p1'), true);
  for (const [from, to] of [['p0', 'p0'], ['p0', 'missing'], ['watcher', 'p1'], ['p0', 'watcher']]) {
    assert.equal(r.canThrow(from, to), false);
  }
  r.vote('p1', '5');
  assert.equal(r.canThrow('p0', 'p1'), false);
  r.drop('p2', 0);
  assert.equal(r.canThrow('p0', 'p2'), false);
  r.rejoin('p2');
  r.requestReveal('p0', 0);
  assert.equal(r.canThrow('p0', 'p2'), false);
});
