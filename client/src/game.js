import { createConnection, serverUrl } from './net/connection.js';
import { loadModels, onLoadProgress } from './render/models.js';
import { createTableView } from './render/tableView.js';
import { ERRORS } from './ui/format.js';
import { createHud } from './ui/hud.js';
import { createLookPicker } from './ui/lookPicker.js';
import { loadProfile, saveProfile } from './ui/profile.js';
import { createTitle } from './ui/title.js';
import { createAudio } from './audio.js';

// The game (main.js starts it). Wires the screens together: the title (name, look, create/join), then the 3D
// table with the HUD over it once the server seats you. Dev params:
// ?server=<url> picks the server, ?room=<code> fills in the code, ?lite draws cheaper
// (phones and small tablets do anyway, unless ?full), ?debug adds a 3rd
// person view to the room's menu.

const params = new URLSearchParams(window.location.search);
const profile = loadProfile();
const audio = createAudio();
// The avatar picker (one preview renderer), on the title's second step.
const picker = createLookPicker();
const view = createTableView(document.getElementById('world'), { onStory: () => hud.openStory(), onSound: name => audio.play(name), lite: params.has('lite') || (!params.has('full') && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900) });
const status = document.getElementById('status');

let inRoom = false;
let previousState = null;

function setRoomInUrl(code) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState(null, '', url);
}

const conn = createConnection(serverUrl(window.location.href), {
  room: params.get('room'),
  onState(state) {
    if (!state.you) return;
    if (inRoom && previousState?.code === state.code && previousState.round.number === state.round.number) {
      const revealed = state.round.phase === 'revealed';
      if (revealed && previousState.round.phase !== 'revealed') {
        audio.play(state.round.summary?.celebrate ? 'consensus' : 'reveal');
      } else if (state.round.phase === 'voting' && previousState.round.phase === 'waiting') {
        // The story goes up: the paper's magic, with a chime.
        audio.play('story');
      } else if (!revealed && state.players.some(p => {
        const before = previousState.players.find(old => old.id === p.id);
        return before && (before.voted !== p.voted || before.card !== p.card);
      })) audio.play('card');
    }
    previousState = state;
    if (!inRoom) {
      inRoom = true;
      title.hide();
      hud.show();
      setRoomInUrl(state.code);
    }
    if (state.event) audio.loadBattle();
    hud.setState(state);
    view.setState(state);
    audio.battleMusic(state.event?.phase === 'battle');
    audio.setScene(state.scene);
  },
  onError(reason) {
    if (inRoom) {
      console.warn('[poker] refused:', reason);
      hud.refused();
      return;
    }
    title.show(ERRORS[reason] ?? `Error: ${reason}`);
  },
  onEmote(from, emote) {
    if (!inRoom) return;
    hud.emoted(from, view.emote(from, emote));
    audio.play(emote);
  },
  onPaper(from, target) {
    if (!inRoom) return;
    view.paper(from, target);
    hud.paper(from, target);
    audio.play('paper');
  },
  onStatus(s) {
    status.hidden = s !== 'offline';
    status.textContent = ERRORS.offline;
    // Offline while seated: the seat is kept; the HELLO on reconnect rejoins.
  },
});

const title = createTitle(document.getElementById('title'), {
  profile,
  code: (params.get('room') ?? '').toUpperCase(),
  picker,
  onChange: saveProfile,
  onCreate: ({ deck, scene }) => conn.create({ name: profile.name, avatar: profile.avatar, deck, scene }),
  onJoin: (code, { spectator } = {}) => conn.join({ code, name: profile.name, avatar: profile.avatar, spectator }),
});

const hud = createHud(document.getElementById('hud'), {
  audio,
  actions: conn,
  debug: params.has('debug'),
  onMagic: on => view.setMagic(on),
  onView(thirdPerson) {
    view.setThirdPerson(thirdPerson);
  },
  onLeave() {
    conn.leave();
    audio.stop();
    audio.battleMusic(false);
    audio.setScene(null);
    inRoom = false;
    previousState = null;
    hud.hide();
    setRoomInUrl(null);
    title.setCode('');
    title.show();
    view.setState({ scene: 'tavern', players: [], round: { phase: 'waiting' }, you: null });
  },
});
hud.hide();

// The loading screen (index.html) until the models are in; the title waits underneath.
const loading = document.getElementById('loading');
const stopProgress = onLoadProgress((f) => {
  const percent = Math.round(f * 100);
  loading.querySelector('.loadingBar span').style.width = `${percent}%`;
  loading.querySelector('.loadingBar').setAttribute('aria-valuenow', String(percent));
  loading.querySelector('.loadingText').textContent = `Loading ${percent} %`;
});
loadModels()
  .then(() => document.fonts?.ready)
  .then(() => {
    stopProgress();
    loading.classList.add('done');
    setTimeout(() => loading.remove(), 600);
  })
  .catch(() => {
    loading.querySelector('.loadingText').replaceWith(Object.assign(document.createElement('div'), {
      className: 'loadingError',
      innerHTML: '<p>Couldn’t load the table. Check your connection.</p><button type="button">Try again</button>',
    }));
    loading.querySelector('.loadingError button').onclick = () => window.location.reload();
  });

if (import.meta.env.DEV) window.poker = { view, conn, audio };
