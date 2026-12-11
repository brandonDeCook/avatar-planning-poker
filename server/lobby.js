import { EMPTY_ROOM_SECONDS } from '../shared/protocol.js';
import { createRoom } from './room.js';

// Every open room, by code, and which room each rejoin token belongs to.
// `pick(n)` (a random 0…n-1), `makeToken()` and the rooms' dice `rand()`
// (0–1: monsters, battles) come in so tests are exact.

/** No 0/O, 1/I/L: codes get read out on calls. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

export function normalizeCode(raw) {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

export function createLobby({ pick, makeToken, rand = Math.random }) {
  const rooms = new Map();
  /** token → { code, id } */
  const tokens = new Map();
  /** code → when it emptied (ms) */
  const emptySince = new Map();

  function newCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[pick(ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
  }

  function forget(room, ids) {
    for (const [t, at] of tokens) if (at.code === room.code && (!ids || ids.includes(at.id))) tokens.delete(t);
  }

  function seat(room, id, payload) {
    const token = makeToken();
    const result = room.join({ id, token, ...payload });
    if (result !== true) return { error: result };
    tokens.set(token, { code: room.code, id });
    emptySince.delete(room.code);
    return { room };
  }

  return {
    rooms,

    create(id, { name, avatar, deck, scene, spectator }) {
      const room = createRoom({ code: newCode(), deck, scene, rand });
      const seated = seat(room, id, { name, avatar, spectator });
      if (seated.room) rooms.set(room.code, room);
      return seated;
    },

    join(id, { code, name, avatar, spectator }) {
      const room = rooms.get(normalizeCode(code));
      if (!room) return { error: 'no-room' };
      return seat(room, id, { name, avatar, spectator });
    },

    /** A dropped player back with their token, under a new connection id: `{ room, id }` or `{ error }`. */
    rejoin(token) {
      const at = typeof token === 'string' ? tokens.get(token) : null;
      const room = at && rooms.get(at.code);
      if (!room || !room.rejoin(at.id)) return { error: 'no-seat' };
      emptySince.delete(room.code);
      return { room, id: at.id };
    },

    leave(room, id, now) {
      if (!room.leave(id)) return false;
      forget(room, [id]);
      if (room.empty) emptySince.set(room.code, now);
      return true;
    },

    drop(room, id, now) {
      return room.drop(id, now);
    },

    /** Once a second: frees expired seats (the rooms that changed) and closes rooms empty too long. */
    tick(now) {
      const changed = [];
      for (const room of rooms.values()) {
        const gone = room.expire(now);
        if (gone.length) {
          forget(room, gone);
          changed.push(room);
          if (room.empty) emptySince.set(room.code, now);
        }
        // A room where everyone dropped counts as empty too.
        if (!room.empty && ![...room.players.values()].some(p => p.connected) && !emptySince.has(room.code)) emptySince.set(room.code, now);
      }
      for (const [code, since] of emptySince) {
        const room = rooms.get(code);
        if (room && [...room.players.values()].some(p => p.connected)) {
          emptySince.delete(code);
          continue;
        }
        if (now - since >= EMPTY_ROOM_SECONDS * 1000) {
          if (room) forget(room);
          rooms.delete(code);
          emptySince.delete(code);
        }
      }
      return changed;
    },

    players() {
      let n = 0;
      for (const room of rooms.values()) n += room.players.size;
      return n;
    },
  };
}
