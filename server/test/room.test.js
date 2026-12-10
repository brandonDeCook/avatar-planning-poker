import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SEATS, MAX_SPECTATORS } from '../../shared/constants.js';
import { REJOIN_SECONDS } from '../../shared/protocol.js';
import { createRoom } from '../room.js';

function room(n = 3) {
  const r = createRoom({ code: 'ABCDE', deck: 'fibonacci', scene: 'tavern' });
  for (let i = 0; i < n; i++) r.join({ id: `p${i}`, token: `t${i}`, name: `P${i}` });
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

test('once the seats are full newcomers watch, and then the room is full', () => {
  const r = room(MAX_SEATS);
  r.join({ id: 'late', token: 't', name: 'Late' });
  assert.equal(r.players.get('late').seat, null);
  for (let i = 1; i < MAX_SPECTATORS; i++) r.join({ id: `s${i}`, token: `ts${i}`, name: 'S' });
  assert.equal(r.join({ id: 'over', token: 'to', name: 'Over' }), 'full');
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

test('a new round clears the cards and can name its story', () => {
  const r = room(2);
  r.vote('p0', '3');
  r.reveal('p0');
  r.reset('p1', '  Login page  ');
  assert.equal(r.round.number, 2);
  assert.equal(r.round.story, 'Login page');
  assert.equal(r.round.revealed, false);
  assert.equal(r.round.summary, null);
  assert.ok([...r.players.values()].every(p => p.card === null));
});

test('only the host changes the deck or scene; a new deck clears the votes', () => {
  const r = room(2);
  r.vote('p1', '8');
  assert.equal(r.configure('p1', { deck: 'tshirt' }), 'bad-request');
  assert.equal(r.configure('p0', { deck: 'tshirt', scene: 'outside' }), true);
  assert.equal(r.settings.deck, 'tshirt');
  assert.equal(r.settings.scene, 'outside');
  assert.equal(r.players.get('p1').card, null);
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
  const r = room(1);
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

test('reset and deck changes cancel pending reveals; leaving cannot produce an empty result', () => {
  for (const cancel of [r => r.reset('p0'), r => r.configure('p0', { deck: 'tshirt' })]) {
    const r = room(2);
    r.vote('p0', '5');
    r.requestReveal('p0', 0);
    cancel(r);
    assert.equal(r.round.revealAt, null);
    assert.equal(r.finishReveal(3000), false);
    assert.equal(r.round.revealed, false);
  }
  const r = room(2);
  assert.equal(r.requestReveal('p0', 0), 'bad-request');
  assert.equal(r.requestReveal('outsider', 0), 'no-seat');
  r.vote('p0', '5');
  r.requestReveal('p0', 0);
  r.leave('p0');
  assert.equal(r.finishReveal(3000), true);
  assert.equal(r.round.revealAt, null);
  assert.equal(r.round.revealed, false);
  assert.equal(r.round.summary, null);
});

test('only the host reveals or calls a countdown off', () => {
  const r = room(2);
  r.vote('p1', '5');
  assert.equal(r.requestReveal('p1', 0), 'bad-request');
  assert.equal(r.round.revealAt, null);
  assert.equal(r.requestReveal('p0', 0), true);
  assert.equal(r.reset('p1'), 'bad-request');
  assert.notEqual(r.round.revealAt, null);
  assert.equal(r.reset('p0'), true);
  assert.equal(r.round.revealAt, null);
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
