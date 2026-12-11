import { randomInt, randomUUID } from 'node:crypto';
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { EMOTES, PAPER_COOLDOWN_MS } from '../shared/constants.js';
import { EVENTS, PROTOCOL_VERSION } from '../shared/protocol.js';
import { createLobby } from './lobby.js';

// Builds the HTTP + Socket.IO server without listening, so tests can start it
// on a free port. Transport only: payloads are rate-limited here and handed to
// the lobby and its rooms (lobby.js, room.js), which check them. Whenever a
// room changes, everyone in it gets their own view of it (room.view): one
// player's card is never sent to another before the reveal.

/** The biggest message a client may send (bytes): an avatar and a name fit easily. */
const MAX_MESSAGE_BYTES = 4096;
/**
 * Messages a socket may send: `rate` a second on average, bursts up to `burst`.
 * Anything over is dropped; a socket that keeps flooding is cut off.
 */
const LIMITS = {
  [EVENTS.VOTE]: { rate: 4, burst: 8 },
  [EVENTS.EMOTE]: { rate: 2, burst: 5 },
  [EVENTS.PAPER]: { rate: 1000 / PAPER_COOLDOWN_MS, burst: 1 },
  other: { rate: 3, burst: 8 },
};
const MAX_DROPPED = 100;
/** How often (ms) a room with a monster in it moves on: the vote's deadline, the monster's turns. */
const EVENT_TICK_MS = 200;

/** Token buckets per kind of message; `allow(kind, now)` says whether one more fits. */
export function rateLimiter(limits = LIMITS) {
  const buckets = new Map();
  return {
    dropped: 0,
    allow(kind, now) {
      const { rate, burst } = limits[kind] ?? limits.other;
      const b = buckets.get(kind) ?? { tokens: burst, at: now };
      b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * rate);
      b.at = now;
      buckets.set(kind, b);
      if (b.tokens < 1) {
        this.dropped++;
        return false;
      }
      b.tokens--;
      return true;
    },
  };
}

export function createPokerServer({ clientOrigins, now = () => Date.now(), sweepMs = 1000, rand = Math.random }) {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, { cors: { origin: clientOrigins }, maxHttpBufferSize: MAX_MESSAGE_BYTES });
  const lobby = createLobby({ pick: n => randomInt(n), makeToken: () => randomUUID(), rand });
  /** socket.id → { room, id } */
  const seats = new Map();
  const reveals = new Map();

  app.get('/health', (_req, res) => {
    res.json({ ok: true, protocol: PROTOCOL_VERSION, connections: io.engine.clientsCount, rooms: lobby.rooms.size, players: lobby.players() });
  });

  /** Sends everyone connected in `room` their own view of it. */
  function broadcast(room) {
    const pending = reveals.get(room);
    if (pending?.at !== room.round.revealAt) {
      if (pending) clearTimeout(pending.timer);
      reveals.delete(room);
      if (room.round.revealAt !== null) {
        const at = room.round.revealAt;
        const timer = setTimeout(() => {
          reveals.delete(room);
          // A timer can fire a millisecond before the clock reads its deadline: it's this deadline's, so it's time.
          room.finishReveal(Math.max(now(), at));
          broadcast(room);
        }, Math.max(1, at - now()));
        timer.unref();
        reveals.set(room, { at, timer });
      }
    }
    for (const [sid, at] of seats) {
      if (at.room === room) io.to(sid).emit(EVENTS.STATE, { ...room.view(at.id), serverNow: now() });
    }
  }

  function sit(socket, room, id) {
    seats.set(socket.id, { room, id });
    socket.join(room.code);
    broadcast(room);
  }

  function unsit(socket) {
    const at = seats.get(socket.id);
    if (!at) return null;
    seats.delete(socket.id);
    socket.leave(at.room.code);
    return at;
  }

  io.on('connection', (socket) => {
    const limiter = rateLimiter();
    /** Handle `event` with `fn(payload)`, dropping messages over the rate limit. */
    const on = (event, fn) => socket.on(event, (payload) => {
      if (!limiter.allow(event, performance.now())) {
        if (limiter.dropped > MAX_DROPPED) socket.disconnect(true);
        return;
      }
      fn(payload && typeof payload === 'object' ? payload : {});
    });
    const fail = reason => socket.emit(EVENTS.ERROR, { reason });
    /** Runs a room action for this socket's seat; a change goes to the whole room. */
    const act = (fn) => {
      const at = seats.get(socket.id);
      if (!at) return fail('no-seat');
      const result = fn(at.room, at.id);
      if (result === true) broadcast(at.room);
      else if (typeof result === 'string') fail(result);
    };

    socket.emit(EVENTS.HELLO, { protocol: PROTOCOL_VERSION });

    on(EVENTS.CREATE, (p) => {
      if (seats.has(socket.id)) return fail('bad-request');
      const id = randomUUID();
      const { room, error } = lobby.create(id, p);
      if (error) return fail(error);
      sit(socket, room, id);
    });

    on(EVENTS.JOIN, (p) => {
      if (seats.has(socket.id)) return fail('bad-request');
      const id = randomUUID();
      const { room, error } = lobby.join(id, p);
      if (error) return fail(error);
      sit(socket, room, id);
    });

    on(EVENTS.REJOIN, ({ token }) => {
      if (seats.has(socket.id)) return fail('bad-request');
      const { room, id, error } = lobby.rejoin(token);
      if (error) return fail(error);
      // The same seat open in another tab: that tab loses it.
      for (const [sid, at] of seats) {
        if (at.room === room && at.id === id) {
          seats.delete(sid);
          io.sockets.sockets.get(sid)?.leave(room.code);
        }
      }
      sit(socket, room, id);
    });

    on(EVENTS.LEAVE, () => {
      const at = unsit(socket);
      if (at && lobby.leave(at.room, at.id, now())) broadcast(at.room);
    });

    on(EVENTS.PROFILE, p => act((room, id) => room.profile(id, p)));
    on(EVENTS.VOTE, ({ card }) => act((room, id) => room.vote(id, card === null ? null : String(card))));
    on(EVENTS.STORY, ({ story }) => act((room, id) => room.story(id, story)));
    on(EVENTS.REVEAL, () => act((room, id) => room.requestReveal(id, now())));
    on(EVENTS.CANCEL, () => act((room, id) => room.cancelReveal(id)));
    on(EVENTS.REVOTE, () => act((room, id) => room.revote(id)));
    on(EVENTS.ESTIMATE, ({ card }) => act((room, id) => room.estimate(id, card === null || card === undefined ? null : String(card), now())));
    on(EVENTS.SETTINGS, p => act((room, id) => room.configure(id, { deck: p.deck, scene: p.scene })));
    on(EVENTS.SUMMON, () => act((room, id) => room.summon(id, now())));
    on(EVENTS.FIGHT, ({ fight }) => act((room, id) => room.fight(id, fight === true, now())));
    on(EVENTS.COMMAND, ({ skill, target }) => act((room, id) => room.command(id, { skill: String(skill), target: target === undefined ? undefined : String(target) }, now())));

    on(EVENTS.EMOTE, ({ emote }) => {
      const at = seats.get(socket.id);
      if (!at || !EMOTES.includes(emote) || !at.room.canEmote(at.id, now())) return;
      io.to(at.room.code).emit(EVENTS.EMOTE, { from: at.id, emote });
    });

    on(EVENTS.PAPER, ({ target }) => {
      const at = seats.get(socket.id);
      if (!at?.room.canThrow(at.id, target)) return;
      io.to(at.room.code).emit(EVENTS.PAPER, { from: at.id, target });
    });

    socket.on('disconnect', () => {
      const at = unsit(socket);
      if (at && lobby.drop(at.room, at.id, now())) broadcast(at.room);
    });
  });

  // Dropped seats expire and empty rooms close (lobby.tick).
  const sweep = setInterval(() => {
    for (const room of lobby.tick(now())) broadcast(room);
  }, sweepMs);
  sweep.unref();
  // Monsters: the vote runs out, the fight goes on between commands.
  const events = setInterval(() => {
    for (const room of lobby.rooms.values()) if (room.event && room.tickEvent(now())) broadcast(room);
  }, EVENT_TICK_MS);
  events.unref();

  return {
    app,
    io,
    lobby,
    listen(port) {
      return new Promise((resolve) => {
        httpServer.listen(port, () => resolve(httpServer.address().port));
      });
    },
    close() {
      clearInterval(sweep);
      clearInterval(events);
      for (const { timer } of reveals.values()) clearTimeout(timer);
      reveals.clear();
      return new Promise(resolve => io.close(() => resolve()));
    },
  };
}
