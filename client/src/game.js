import { createConnection, serverUrl } from './net/connection.js';
import { createTableView } from './render/tableView.js';
import { ERRORS } from './ui/format.js';
import { createHud } from './ui/hud.js';
import { loadProfile, saveProfile } from './ui/profile.js';
import { createTitle } from './ui/title.js';

// The game (main.js starts it). Wires the screens together: the title (name, look, create/join), then the 3D
// table with the HUD over it once the server seats you. Dev params:
// ?server=<url> picks the server, ?room=<code> fills in the code, ?lite draws cheaper.

const params = new URLSearchParams(window.location.search);
const profile = loadProfile();
const view = createTableView(document.getElementById('world'), { lite: params.has('lite') });
const status = document.getElementById('status');

let inRoom = false;

function setRoomInUrl(code) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState(null, '', url);
}

const conn = createConnection(serverUrl(window.location.href), {
  onState(state) {
    if (!state.you) return;
    if (!inRoom) {
      inRoom = true;
      title.hide();
      hud.show();
      setRoomInUrl(state.code);
    }
    hud.setState(state);
    view.setState(state);
  },
  onError(reason) {
    if (inRoom) {
      console.warn('[poker] refused:', reason);
      return;
    }
    title.show(ERRORS[reason] ?? `Error: ${reason}`);
  },
  onEmote: (from, emote) => view.emote(from, emote),
  onStatus(s) {
    status.hidden = s !== 'offline';
    status.textContent = ERRORS.offline;
    // Offline while seated: the seat is kept; the HELLO on reconnect rejoins.
  },
});

const title = createTitle(document.getElementById('title'), {
  profile,
  code: (params.get('room') ?? '').toUpperCase(),
  onChange: saveProfile,
  onCreate: ({ deck, scene }) => conn.create({ name: profile.name, avatar: profile.avatar, deck, scene }),
  onJoin: (code, { spectator } = {}) => conn.join({ code, name: profile.name, avatar: profile.avatar, spectator }),
});

const hud = createHud(document.getElementById('hud'), {
  actions: conn,
  onLeave() {
    conn.leave();
    inRoom = false;
    hud.hide();
    setRoomInUrl(null);
    title.setCode('');
    title.show();
    view.setState({ scene: 'tavern', players: [], round: { revealed: false }, you: null });
  },
});
hud.hide();

if (import.meta.env.DEV) window.poker = { view, conn };
