import test from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { EVENTS, PROTOCOL_VERSION } from '../../shared/protocol.js';
import { createPokerServer, rateLimiter } from '../app.js';

// Real sockets against the server on a free port.

async function start(options = {}) {
  // Dice that never bring a monster, unless a test asks.
  const server = createPokerServer({ clientOrigins: ['http://localhost'], rand: () => 0.99, ...options });
  const port = await server.listen(0);
  const url = `http://localhost:${port}`;
  const clients = [];
  const client = async () => {
    const c = connect(url, { transports: ['websocket'], forceNew: true });
    clients.push(c);
    watch(c);
    const hello = await next(c, EVENTS.HELLO);
    assert.equal(hello.protocol, PROTOCOL_VERSION);
    return c;
  };
  const stop = async () => {
    for (const c of clients) c.close();
    await server.close();
  };
  return { server, url, client, stop };
}

/** Queues every message from the moment the socket opens, so one that arrives before the test asks isn't lost. */
function watch(socket) {
  socket.inbox = new Map();
  socket.waiting = new Map();
  socket.onAny((name, payload) => {
    const waiter = socket.waiting.get(name)?.shift();
    if (waiter) waiter(payload);
    else socket.inbox.set(name, [...(socket.inbox.get(name) ?? []), payload]);
  });
}

/** The next `event` the socket got, in order. */
function next(socket, event) {
  const queued = socket.inbox.get(event);
  if (queued?.length) return Promise.resolve(queued.shift());
  return new Promise(resolve => socket.waiting.set(event, [...(socket.waiting.get(event) ?? []), resolve]));
}

test('/health answers', async (t) => {
  const s = await start();
  t.after(s.stop);
  const res = await fetch(`${s.url}/health`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).protocol, PROTOCOL_VERSION);
});

test('the host writes the story, both vote, the host reveals and picks the estimate; nobody sees a card early', async (t) => {
  const s = await start();
  // Closed even when an assertion fails, so a failure can't leave the run hanging.
  t.after(s.stop);
  const a = await s.client();
  const b = await s.client();

  a.emit(EVENTS.CREATE, { name: 'Ada', avatar: { skin: 1 } });
  const created = await next(a, EVENTS.STATE);
  assert.equal(created.you.host, true);

  b.emit(EVENTS.JOIN, { code: created.code, name: 'Bob' });
  const joined = await next(b, EVENTS.STATE);
  assert.equal(joined.players.length, 2);
  await next(a, EVENTS.STATE);

  // Only the host writes the story; writing it starts the voting.
  b.emit(EVENTS.STORY, { story: 'Mine' });
  assert.equal((await next(b, EVENTS.ERROR)).reason, 'bad-request');
  b.emit(EVENTS.VOTE, { card: '5' });
  assert.equal((await next(b, EVENTS.ERROR)).reason, 'bad-request');
  a.emit(EVENTS.STORY, { story: 'Login page' });
  assert.deepEqual([(await next(b, EVENTS.STATE)).round.phase, (await next(a, EVENTS.STATE)).round.story], ['voting', 'Login page']);

  a.emit(EVENTS.VOTE, { card: '8' });
  const bSees = await next(b, EVENTS.STATE);
  const ada = bSees.players.find(p => p.name === 'Ada');
  assert.deepEqual([ada.voted, ada.card], [true, null]);
  await next(a, EVENTS.STATE);

  b.emit(EVENTS.VOTE, { card: '5' });
  await next(a, EVENTS.STATE);
  await next(b, EVENTS.STATE);

  // Only the host reveals: Bob's is refused.
  b.emit(EVENTS.REVEAL, {});
  assert.equal((await next(b, EVENTS.ERROR)).reason, 'bad-request');
  a.emit(EVENTS.REVEAL, {});
  const counting = await next(a, EVENTS.STATE);
  assert.equal(counting.round.phase, 'voting');
  assert.equal(counting.round.revealAt - counting.serverNow <= 3000, true);
  assert.equal(counting.players.find(p => p.name === 'Bob').card, null);
  assert.equal(counting.round.summary, null);
  const revealed = await next(a, EVENTS.STATE);
  assert.equal(revealed.round.phase, 'revealed');
  assert.equal(revealed.round.summary.nearest, '8');
  assert.equal(revealed.players.find(p => p.name === 'Bob').card, '5');

  // Bob's counting and revealed states.
  await next(b, EVENTS.STATE);
  await next(b, EVENTS.STATE);
  b.emit(EVENTS.ESTIMATE, { card: '5' });
  assert.equal((await next(b, EVENTS.ERROR)).reason, 'bad-request');
  a.emit(EVENTS.ESTIMATE, { card: 8 });
  const nextRound = await next(b, EVENTS.STATE);
  assert.deepEqual(nextRound.history, [{ number: 1, story: 'Login page', estimate: '8', votes: 2, average: 6.5 }]);
  assert.deepEqual([nextRound.round.number, nextRound.round.phase, nextRound.round.story], [2, 'waiting', '']);
});

test('a dropped player takes their seat back with the token', async (t) => {
  const s = await start();
  t.after(s.stop);
  const a = await s.client();
  const b = await s.client();
  a.emit(EVENTS.CREATE, { name: 'Ada' });
  const { code } = await next(a, EVENTS.STATE);
  b.emit(EVENTS.JOIN, { code, name: 'Bob' });
  const { you } = await next(b, EVENTS.STATE);
  await next(a, EVENTS.STATE);

  b.close();
  const dropped = await next(a, EVENTS.STATE);
  assert.equal(dropped.players.find(p => p.name === 'Bob').connected, false);

  const b2 = await s.client();
  b2.emit(EVENTS.REJOIN, { token: you.token });
  const back = await next(b2, EVENTS.STATE);
  assert.equal(back.you.id, you.id);
  assert.equal(back.players.find(p => p.name === 'Bob').connected, true);
});

test('errors come back as reasons', async (t) => {
  const s = await start();
  t.after(s.stop);
  const a = await s.client();
  a.emit(EVENTS.JOIN, { code: 'NOPE2', name: 'Ada' });
  assert.equal((await next(a, EVENTS.ERROR)).reason, 'no-room');
  a.emit(EVENTS.VOTE, { card: '5' });
  assert.equal((await next(a, EVENTS.ERROR)).reason, 'no-seat');
  a.emit(EVENTS.REJOIN, { token: 'made-up' });
  assert.equal((await next(a, EVENTS.ERROR)).reason, 'no-seat');
});

test('emotes go to the whole room; unknown ones are dropped', async (t) => {
  const s = await start();
  t.after(s.stop);
  const a = await s.client();
  const b = await s.client();
  a.emit(EVENTS.CREATE, { name: 'Ada' });
  const { code, you } = await next(a, EVENTS.STATE);
  b.emit(EVENTS.JOIN, { code, name: 'Bob' });
  await next(b, EVENTS.STATE);
  b.emit(EVENTS.EMOTE, { emote: 'not-one' });
  a.emit(EVENTS.EMOTE, { emote: 'wave' });
  assert.deepEqual(await next(b, EVENTS.EMOTE), { from: you.id, emote: 'wave' });
});

test('paper balls are room-scoped, rate-limited, and cannot forge the sender', { timeout: 5000 }, async (t) => {
  const s = await start();
  t.after(s.stop);
  const a = await s.client();
  const b = await s.client();
  const outsider = await s.client();
  a.emit(EVENTS.CREATE, { name: 'Ada' });
  const created = await next(a, EVENTS.STATE);
  b.emit(EVENTS.JOIN, { code: created.code, name: 'Bob' });
  await next(b, EVENTS.STATE);
  await next(a, EVENTS.STATE);
  // Paper balls fly while the table votes.
  a.emit(EVENTS.STORY, { story: 'Login page' });
  const joined = await next(b, EVENTS.STATE);
  await next(a, EVENTS.STATE);
  outsider.emit(EVENTS.CREATE, { name: 'Other room' });
  const other = await next(outsider, EVENTS.STATE);
  outsider.emit(EVENTS.PAPER, { target: joined.you.id });
  const before = joined.round;
  a.emit(EVENTS.PAPER, { target: joined.you.id, from: other.you.id });
  a.emit(EVENTS.PAPER, { target: joined.you.id });
  assert.deepEqual(await next(b, EVENTS.PAPER), { from: created.you.id, target: joined.you.id });
  // A later message on the same socket is a barrier: both throws have been handled.
  a.emit(EVENTS.STORY, { story: 'Barrier' });
  const after = await next(b, EVENTS.STATE);
  assert.deepEqual(after.round, { ...before, story: 'Barrier' });
  assert.equal(b.inbox.get(EVENTS.PAPER)?.length ?? 0, 0);
  assert.equal(outsider.inbox.get(EVENTS.PAPER)?.length ?? 0, 0);
  const limiter = rateLimiter();
  assert.equal(limiter.allow(EVENTS.PAPER, 0), true);
  assert.equal(limiter.allow(EVENTS.PAPER, 1999), false);
  assert.equal(limiter.allow(EVENTS.PAPER, 2000), true);
});

test('cancel stops the scheduled reveal and a reconnect receives the remaining countdown', { timeout: 7000 }, async (t) => {
  const s = await start();
  t.after(s.stop);
  const a = await s.client();
  a.emit(EVENTS.CREATE, { name: 'Ada' });
  const created = await next(a, EVENTS.STATE);
  a.emit(EVENTS.STORY, { story: 'Login page' });
  await next(a, EVENTS.STATE);
  a.emit(EVENTS.VOTE, { card: '5' });
  await next(a, EVENTS.STATE);
  a.emit(EVENTS.REVEAL, {});
  const counting = await next(a, EVENTS.STATE);
  const b = await s.client();
  b.emit(EVENTS.REJOIN, { token: created.you.token });
  const back = await next(b, EVENTS.STATE);
  assert.equal(back.round.revealAt, counting.round.revealAt);
  assert.equal(back.round.phase, 'voting');
  b.emit(EVENTS.CANCEL, {});
  const cancelled = await next(b, EVENTS.STATE);
  assert.equal(cancelled.round.revealAt, null);
  assert.equal(cancelled.players[0].card, '5', 'the vote stays');
  await new Promise(resolve => setTimeout(resolve, 3100));
  b.emit(EVENTS.STORY, { story: 'Still collecting' });
  const after = await next(b, EVENTS.STATE);
  assert.equal(after.round.phase, 'voting');
  assert.equal(after.round.number, 1);
  assert.equal(after.round.story, 'Still collecting');
});

test('the reveal comes when its timer fires, even on a clock that lags the timers', { timeout: 7000 }, async (t) => {
  // This clock runs 1 % slow: when the 3 s timer fires it reads 30 ms short of
  // the deadline, as a real one can by a millisecond (it failed CI that way).
  const base = Date.now();
  const s = await start({ now: () => base + (Date.now() - base) * 0.99 });
  t.after(s.stop);
  const a = await s.client();
  a.emit(EVENTS.CREATE, { name: 'Ada' });
  await next(a, EVENTS.STATE);
  a.emit(EVENTS.STORY, { story: 'Login page' });
  await next(a, EVENTS.STATE);
  a.emit(EVENTS.VOTE, { card: '5' });
  await next(a, EVENTS.STATE);
  a.emit(EVENTS.REVEAL, {});
  assert.notEqual((await next(a, EVENTS.STATE)).round.revealAt, null);
  // The very next state is the reveal, not a "still counting" one.
  assert.equal((await next(a, EVENTS.STATE)).round.phase, 'revealed');
});

test('the host summons a monster, the table votes to fight, and commands reach the battle', { timeout: 7000 }, async (t) => {
  const s = await start();
  t.after(s.stop);
  const a = await s.client();
  a.emit(EVENTS.CREATE, { name: 'Ada', avatar: {}, scene: 'outside' });
  await next(a, EVENTS.STATE);
  a.emit(EVENTS.SUMMON, {});
  const summoned = await next(a, EVENTS.STATE);
  assert.equal(summoned.event.monster, 'dragon');
  assert.equal(summoned.event.phase, 'vote');
  a.emit(EVENTS.FIGHT, { fight: true });
  const fighting = await next(a, EVENTS.STATE);
  assert.equal(fighting.event.phase, 'battle');
  const me = fighting.event.battle.heroes[0];
  assert.equal(me.id, fighting.you.id);
  // Too soon: the party is still taking its places.
  a.emit(EVENTS.COMMAND, { skill: 'attack' });
  assert.equal((await next(a, EVENTS.ERROR)).reason, 'bad-request');
});
