import test from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { EVENTS, PROTOCOL_VERSION } from '../../shared/protocol.js';
import { createPokerServer } from '../app.js';

// Real sockets against the server on a free port.

async function start() {
  const server = createPokerServer({ clientOrigins: ['http://localhost'] });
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

test('/health answers', async () => {
  const s = await start();
  const res = await fetch(`${s.url}/health`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).protocol, PROTOCOL_VERSION);
  await s.stop();
});

test('two players vote and reveal; nobody sees a card early', async () => {
  const s = await start();
  const a = await s.client();
  const b = await s.client();

  a.emit(EVENTS.CREATE, { name: 'Ada', avatar: { skin: 1 } });
  const created = await next(a, EVENTS.STATE);
  assert.equal(created.you.host, true);

  b.emit(EVENTS.JOIN, { code: created.code, name: 'Bob' });
  const joined = await next(b, EVENTS.STATE);
  assert.equal(joined.players.length, 2);
  await next(a, EVENTS.STATE);

  a.emit(EVENTS.VOTE, { card: '8' });
  const bSees = await next(b, EVENTS.STATE);
  const ada = bSees.players.find(p => p.name === 'Ada');
  assert.deepEqual([ada.voted, ada.card], [true, null]);
  await next(a, EVENTS.STATE);

  b.emit(EVENTS.VOTE, { card: '5' });
  await next(a, EVENTS.STATE);
  await next(b, EVENTS.STATE);

  b.emit(EVENTS.REVEAL, {});
  const revealed = await next(a, EVENTS.STATE);
  assert.equal(revealed.round.revealed, true);
  assert.equal(revealed.round.summary.nearest, '8');
  assert.equal(revealed.players.find(p => p.name === 'Bob').card, '5');
  await s.stop();
});

test('a dropped player takes their seat back with the token', async () => {
  const s = await start();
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
  await s.stop();
});

test('errors come back as reasons', async () => {
  const s = await start();
  const a = await s.client();
  a.emit(EVENTS.JOIN, { code: 'NOPE2', name: 'Ada' });
  assert.equal((await next(a, EVENTS.ERROR)).reason, 'no-room');
  a.emit(EVENTS.VOTE, { card: '5' });
  assert.equal((await next(a, EVENTS.ERROR)).reason, 'no-seat');
  a.emit(EVENTS.REJOIN, { token: 'made-up' });
  assert.equal((await next(a, EVENTS.ERROR)).reason, 'no-seat');
  await s.stop();
});

test('emotes go to the whole room; unknown ones are dropped', async () => {
  const s = await start();
  const a = await s.client();
  const b = await s.client();
  a.emit(EVENTS.CREATE, { name: 'Ada' });
  const { code, you } = await next(a, EVENTS.STATE);
  b.emit(EVENTS.JOIN, { code, name: 'Bob' });
  await next(b, EVENTS.STATE);
  b.emit(EVENTS.EMOTE, { emote: 'not-one' });
  a.emit(EVENTS.EMOTE, { emote: 'wave' });
  assert.deepEqual(await next(b, EVENTS.EMOTE), { from: you.id, emote: 'wave' });
  await s.stop();
});
