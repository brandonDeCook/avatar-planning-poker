import { io } from 'socket.io-client';
import { EVENTS, PROTOCOL_VERSION } from '../../../shared/protocol.js';

// The socket to the poker server, and taking your seat back after a reload or
// a dropped connection: the room's token lives in sessionStorage (per tab), so
// a reload rejoins and a second tab is a second person. An invite link to a
// different room, opened in the same tab, goes to that room, not back to the
// seat (the user's bug, 2026-12-10: it kept loading the old room).

const TOKEN_KEY = 'poker.token';
/** The room the saved seat is in. */
const ROOM_KEY = 'poker.tokenRoom';

/** Whether to take back the saved seat (in `savedRoom`), given the room the page's link asks for (`wantedRoom`, or none). */
export function shouldRejoin({ token, savedRoom, wantedRoom }) {
  if (!token) return false;
  if (!wantedRoom) return true;
  return !!savedRoom && savedRoom.trim().toUpperCase() === wantedRoom.trim().toUpperCase();
}

export function serverUrl(href) {
  const param = new URL(href).searchParams.get('server');
  return param || import.meta.env?.VITE_SERVER_URL || 'http://localhost:5200';
}

function storage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** `room`: the room the page's link asks for (?room=), if any. */
export function createConnection(url, { room = null, onState, onError, onEmote, onPaper, onStatus }) {
  const socket = io(url, { transports: ['websocket'] });
  let token = storage()?.getItem(TOKEN_KEY) ?? null;
  // A link to another room: that's where you're going (the old seat expires on its own).
  if (!shouldRejoin({ token, savedRoom: storage()?.getItem(ROOM_KEY), wantedRoom: room })) forget();
  let rejoining = false;

  socket.on(EVENTS.HELLO, ({ protocol }) => {
    if (protocol !== PROTOCOL_VERSION) {
      onError('version');
      socket.close();
      return;
    }
    onStatus('online');
    if (token) {
      rejoining = true;
      socket.emit(EVENTS.REJOIN, { token });
    } else {
      onStatus('ready');
    }
  });
  socket.on('disconnect', () => onStatus('offline'));
  socket.on('connect_error', () => onStatus('offline'));

  socket.on(EVENTS.STATE, (state) => {
    rejoining = false;
    if (state.you?.token && state.you.token !== token) {
      token = state.you.token;
      storage()?.setItem(TOKEN_KEY, token);
    }
    if (state.code) storage()?.setItem(ROOM_KEY, state.code);
    onState(state);
  });
  socket.on(EVENTS.ERROR, ({ reason }) => {
    if (rejoining) {
      // The seat's gone (expired, or the server restarted): start again.
      rejoining = false;
      forget();
      onStatus('ready');
      return;
    }
    onError(reason);
  });
  socket.on(EVENTS.EMOTE, ({ from, emote }) => onEmote(from, emote));
  socket.on(EVENTS.PAPER, ({ from, target }) => onPaper?.(from, target));

  function forget() {
    token = null;
    storage()?.removeItem(TOKEN_KEY);
    storage()?.removeItem(ROOM_KEY);
  }

  const send = (event, payload = {}) => socket.emit(event, payload);
  return {
    create: p => send(EVENTS.CREATE, p),
    join: p => send(EVENTS.JOIN, p),
    leave() {
      send(EVENTS.LEAVE);
      forget();
    },
    profile: p => send(EVENTS.PROFILE, p),
    vote: card => send(EVENTS.VOTE, { card }),
    story: story => send(EVENTS.STORY, { story }),
    reveal: () => send(EVENTS.REVEAL),
    cancel: () => send(EVENTS.CANCEL),
    revote: () => send(EVENTS.REVOTE),
    estimate: card => send(EVENTS.ESTIMATE, { card }),
    settings: p => send(EVENTS.SETTINGS, p),
    emote: emote => send(EVENTS.EMOTE, { emote }),
    paper: target => send(EVENTS.PAPER, { target }),
    summon: () => send(EVENTS.SUMMON),
    fight: fight => send(EVENTS.FIGHT, { fight }),
    command: (skill, target) => send(EVENTS.COMMAND, { skill, target }),
  };
}
