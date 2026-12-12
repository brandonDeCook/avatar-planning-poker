import test from 'node:test';
import assert from 'node:assert/strict';
import { EMOTE_GAP_MS, EVENT, MAX_HISTORY, MAX_PEOPLE } from '../../shared/constants.js';
import { REJOIN_SECONDS } from '../../shared/protocol.js';
import { createRoom } from '../room.js';

/** A room with `n` seated (p0 hosts), voting on a story unless `story` is empty. Its dice never bring a monster unless `rand` says. */
function room(n = 3, story = 'Login page', rand = () => 0.99) {
  const r = createRoom({ code: 'ABCDE', deck: 'fibonacci', scene: 'tavern', rand });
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

test('one emote at a time: the next waits EMOTE_GAP_MS (the shortest emote’s animation)', () => {
  const r = room(2);
  assert.equal(r.canEmote('p0', 1000), true);
  assert.equal(r.canEmote('p0', 1000 + EMOTE_GAP_MS - 1), false, 'still acting it out');
  assert.equal(r.canEmote('p1', 1001), true, 'everyone has their own');
  assert.equal(r.canEmote('p0', 1000 + EMOTE_GAP_MS), true);
  assert.equal(r.canEmote('nobody', 1e9), false);
});

// Monsters (shared/constants.js EVENT; the fight itself: shared/test/battle.test.js).

/** A room whose dice always bring a monster after an estimate, voting on its first story. */
function haunted(n = 3) {
  return room(n, 'Login page', () => 0);
}

test('now and then a monster turns up as the host settles an estimate, never soon after the last', () => {
  const r = haunted(2);
  r.vote('p0', '3');
  r.reveal('p0');
  assert.equal(r.estimate('p0', '3', 1000), true);
  assert.equal(r.event.phase, 'vote');
  assert.equal(r.event.monster, 'orc');
  assert.equal(r.event.endsAt, 1000 + EVENT.voteMs);
  // It leaves (nobody fights); the next ones wait EVENT.gap rounds.
  r.tickEvent(1000 + EVENT.voteMs);
  assert.equal(r.event.result, 'declined');
  r.tickEvent(1e9);
  assert.equal(r.event, null);
  for (let i = 0; i < EVENT.gap; i++) {
    r.story('p0', `Story ${i}`);
    r.estimate('p0', null, 2e9);
    assert.equal(r.event, null);
  }
  r.story('p0', 'One more');
  r.estimate('p0', null, 3e9);
  assert.equal(r.event?.phase, 'vote');
});

test('the host can summon one, except mid-reveal; the scene picks the monster', () => {
  const r = room(2);
  assert.equal(r.summon('p1', 0), 'bad-request');
  r.vote('p0', '5');
  r.requestReveal('p0', 0);
  assert.equal(r.summon('p0', 0), 'bad-request');
  r.cancelReveal('p0');
  r.configure('p0', { scene: 'outside' });
  assert.equal(r.summon('p0', 0), true);
  assert.equal(r.event.monster, 'dragon');
  assert.equal(r.summon('p0', 0), 'bad-request', 'one at a time');
});

test('while a monster is here the round waits', () => {
  const r = room(2);
  r.summon('p0', 0);
  assert.equal(r.vote('p1', '3'), 'bad-request');
  assert.equal(r.requestReveal('p0', 0), 'bad-request');
  assert.equal(r.story('p0', 'Other'), 'bad-request');
  assert.equal(r.estimate('p0', null, 0), 'bad-request');
  assert.equal(r.revote('p0'), 'bad-request');
  assert.equal(r.configure('p0', { scene: 'outside' }), 'bad-request');
  assert.equal(r.profile('p1', { spectator: true }), 'bad-request');
  assert.equal(r.canThrow('p0', 'p1'), false);
});

test('the table votes: a majority fights, a tie lets it go, and everyone in settles it early', () => {
  const tie = room(2);
  tie.summon('p0', 0);
  tie.fight('p0', true, 10);
  assert.equal(tie.event.phase, 'vote');
  tie.fight('p1', false, 20);
  assert.equal(tie.event.phase, 'over');
  assert.equal(tie.event.result, 'declined');
  assert.equal(tie.event.until, 20 + EVENT.leaveMs);

  const r = room(3);
  r.join({ id: 'w', token: 'tw', name: 'Watcher', spectator: true });
  r.summon('p0', 0);
  assert.equal(r.fight('w', true, 5), 'no-seat', 'watchers watch');
  r.fight('p0', true, 5);
  r.fight('p1', true, 6);
  r.fight('p1', false, 7);
  r.fight('p1', true, 8);
  assert.deepEqual(r.view('p0').event.votes, { fight: ['p0', 'p1'], flee: [] });
  assert.equal(r.tickEvent(EVENT.voteMs - 1), false);
  assert.equal(r.tickEvent(EVENT.voteMs), true);
  assert.equal(r.event.phase, 'battle');
  assert.deepEqual(r.event.battle.heroes.map(h => h.id), ['p0', 'p1', 'p2'], 'everyone at the table fights, voted or not');
  assert.equal(r.event.startsAt, EVENT.voteMs + EVENT.introMs);
});

test('the fight: commands once it starts, the monster\'s turns on the tick, then back to the table', () => {
  const r = room(2);
  r.summon('p0', 0);
  r.fight('p0', true, 0);
  r.fight('p1', true, 0);
  const { battle, startsAt } = r.event;
  const hero = battle.heroes[0];
  assert.equal(r.command(hero.id, { skill: 'attack' }, startsAt - 1), 'bad-request');
  assert.equal(r.command(hero.id, { skill: 'attack' }, hero.readyAt), true);
  assert.ok(battle.hp < battle.maxHp);
  assert.equal(r.command(hero.id, { skill: 'attack' }, hero.readyAt - 1), 'bad-request', 'not ready again yet');
  // The monster swings once the hero's swing has played out (shared/battle.js STAGE).
  assert.equal(r.tickEvent(Math.max(battle.readyAt, battle.busyUntil)), true);
  assert.equal(battle.log.at(-1).actor, 'monster');

  battle.hp = 1;
  const at = Math.max(hero.readyAt, battle.busyUntil);
  r.command(hero.id, { skill: 'attack' }, at);
  // Won, but not over until the winning blow has played out (2026-12-12: victory showed before it landed).
  assert.equal(battle.result, 'won');
  assert.equal(r.event.phase, 'battle');
  const done = battle.busyUntil;
  assert.ok(done > at);
  assert.equal(r.tickEvent(done - 1), false);
  assert.equal(r.tickEvent(done), true);
  assert.equal(r.event.phase, 'over');
  assert.equal(r.event.result, 'won');
  assert.equal(r.view('p1').event.result, 'won');
  assert.equal(r.tickEvent(done + EVENT.overMs - 1), false);
  assert.equal(r.tickEvent(done + EVENT.overMs), true);
  assert.equal(r.event, null);
  assert.equal(r.view('p0').event, null);
  assert.equal(r.story('p0', 'Back to work'), true);
});

test("a healer's Cure and Cura reach everyone: the healed health is in every view", () => {
  const r = room(4);
  r.summon('p0', 0);
  for (let i = 0; i < 4; i++) r.fight(`p${i}`, true, 0);
  const { battle, startsAt } = r.event;
  const healer = battle.heroes.find(h => h.role === 'healer');
  const hurt = battle.heroes.find(h => h.role === 'fighter');
  hurt.hp = 40;
  const at = Math.max(healer.readyAt, startsAt);
  // As the transport passes it on: the target's id as a string.
  assert.equal(r.command(healer.id, { skill: 'cure', target: String(hurt.id) }, at), true);
  const healed = 40 + Math.round(hurt.maxHp * 0.45);
  for (let i = 0; i < 4; i++) assert.equal(r.view(`p${i}`).event.battle.heroes.find(h => h.id === hurt.id).hp, healed);
  for (const h of battle.heroes) h.hp = 30;
  assert.equal(r.command(healer.id, { skill: 'cura' }, healer.readyAt), true);
  for (const h of r.view('p1').event.battle.heroes) assert.equal(h.hp, 30 + Math.round(h.maxHp * 0.25), h.role);
});

test('someone who drops mid-fight just stands there: nobody takes their turn', () => {
  const r = room(2);
  r.summon('p0', 0);
  r.fight('p0', true, 0);
  r.fight('p1', true, 0);
  const { battle } = r.event;
  battle.readyAt = 1e12;
  r.drop('p1', 100);
  const p1 = battle.heroes.find(h => h.id === 'p1');
  assert.equal(r.tickEvent(p1.readyAt + 60000), false);
  assert.ok(!battle.log.some(e => e.actor === 'p1'));
});
