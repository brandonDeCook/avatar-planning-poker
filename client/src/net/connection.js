import { io } from 'socket.io-client';
import { EVENTS, PROTOCOL_VERSION } from '../../../shared/protocol.js';

// The socket to the poker server, and taking your seat back after a reload or
// a dropped connection: the room's token lives in sessionStorage (per tab), so
// a reload rejoins and a second tab is a second person.

const TOKEN_KEY = 'poker.token';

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

export function createConnection(url, { onState, onError, onEmote, onPaper, onStatus }) {
  const socket = io(url, { transports: ['websocket'] });
  let token = storage()?.getItem(TOKEN_KEY) ?? null;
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
    reveal: () => send(EVENTS.REVEAL),
    reset: story => send(EVENTS.RESET, story === undefined ? {} : { story }),
    story: story => send(EVENTS.STORY, { story }),
    settings: p => send(EVENTS.SETTINGS, p),
    emote: emote => send(EVENTS.EMOTE, { emote }),
    paper: target => send(EVENTS.PAPER, { target }),
  };
}
