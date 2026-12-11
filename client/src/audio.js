// User-supplied WAVs, decoded once, and each location's background sound,
// looping quietly while you're at its table. Audio only starts after a user
// gesture.
export const SOUND_FILES = {
  card: ['card-1.wav', 'card-2.wav', 'card-3.wav'],
  tick: ['tick.wav'], reveal: ['reveal.wav'], consensus: ['consensus.wav'],
  paper: ['paper.wav'], story: ['story.wav'], wave: ['wave.wav'], 'thumbs-up': ['thumbs-up.wav'],
  laugh: ['laugh.wav'], facepalm: ['facepalm.wav'], cheer: ['consensus.wav'],
};
/**
 * The monster fight's sounds (scripts/import-battle-sounds.ps1), loaded the
 * first time a monster turns up (`loadBattle`), not on every visit.
 */
export const BATTLE_SOUNDS = Object.fromEntries([
  'door', 'monster', 'battle', 'victory', 'defeat', 'leave', 'heal', 'cast', 'roar', 'ready', 'guard', 'provoke',
  'fire', 'thunder', 'charge', 'frost', 'chill', 'gust', 'crush', 'stomp', 'smash', 'power', 'potion',
].map(name => [name, [`battle/${name}.mp3`]]).concat([
  ['swing', ['battle/swing-1.mp3', 'battle/swing-2.mp3']],
  ['hit', ['battle/hit-1.mp3', 'battle/hit-2.mp3', 'battle/hit-3.mp3']],
  // The fight menu's tones (battleHud.js).
  ...['cursor', 'confirm', 'back', 'error'].map(name => [name, [`battle/ui-${name}.mp3`]]),
]));
/**
 * The fight's music (the user's Battle Background Music Vol 1, 2026-12-11):
 * a track a fight, never the same one twice running, in place of the
 * scene's background while the fight's on. Each is made to loop as it is
 * (`seconds` long, no fade-out); `gain` brings all six to about -32 LUFS,
 * a little over the tavern's background and under the fanfares. Only the
 * next fight's track is fetched, while the table votes.
 */
export const MUSIC = [
  { file: 'battle/music-double-axe.mp3', seconds: 88, gain: 0.115 },
  { file: 'battle/music-espada.mp3', seconds: 80, gain: 0.111 },
  { file: 'battle/music-machado.mp3', seconds: 91.03449, gain: 0.112 },
  { file: 'battle/music-marreta.mp3', seconds: 100.173923, gain: 0.127 },
  { file: 'battle/music-martelo.mp3', seconds: 97.62712, gain: 0.115 },
  { file: 'battle/music-tambor.mp3', seconds: 82.758639, gain: 0.106 },
];
/**
 * Each scene's background (the user's picks, 2026-12-10; scripts/import-ambience.ps1)
 * and its gain: both come out at the same quiet level, about 12 dB under a
 * card being played ("low", and 10 % louder than the music it replaced).
 */
export const AMBIENCE = {
  tavern: { file: 'ambience-tavern.mp3', gain: 1.14 },
  outside: { file: 'ambience-outside.mp3', gain: 1.98 },
};
const KEY = 'poker.muted';
const MASTER = 0.65;
/** Seconds the background takes to come in, or to give way to another; the fight's music comes in quicker. */
const AMBIENCE_FADE = 2;
const MUSIC_FADE = 0.8;

/**
 * A clip made to loop without a seam: its ends trimmed (an MP3's padding)
 * and its last `fade` seconds blended into its start, so the end of one
 * pass runs straight into the next.
 */
export function seamless(context, buffer, fade = 2) {
  const rate = buffer.sampleRate;
  const trim = Math.floor(0.05 * rate);
  const blend = Math.floor(fade * rate);
  const length = buffer.length - 2 * trim - blend;
  const out = context.createBuffer(buffer.numberOfChannels, length, rate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const from = buffer.getChannelData(c);
    const to = out.getChannelData(c);
    to.set(from.subarray(trim, trim + length));
    // Equal power: two different stretches of noise add up to the same loudness.
    for (let i = 0; i < blend; i++) {
      const k = i / blend;
      to[i] = from[trim + i] * Math.sqrt(k) + from[trim + length + i] * Math.sqrt(1 - k);
    }
  }
  return out;
}

export function createAudio() {
  let muted = false;
  try { muted = window.localStorage.getItem(KEY) === 'true'; } catch { /* Storage is optional. */ }
  let context = null;
  let master = null;
  const buffers = new Map();
  const playing = new Set();
  const volumes = {
    card: 0.45, tick: 0.2, reveal: 0.45, consensus: 0.3, paper: 0.3, story: 0.35, ready: 0.2, monster: 0.35, battle: 0.3, victory: 0.35, defeat: 0.3, leave: 0.3, door: 0.4,
    frost: 0.3, chill: 0.2, cursor: 0.6, confirm: 0.35, back: 0.45, error: 0.35,
  };
  let battleLoaded = false;
  /** The scene whose background should play (null: none), what's playing, and the one loop kept decoded. */
  let wanted = null;
  let ambience = null;
  let loop = null;
  /** The fight's track while one's on (its file), the last one played, and the next fight's (fetched ahead). */
  let fight = null;
  let lastTrack = null;
  let nextTrack = null;
  /** Bytes fetched ahead (the next fight's track), used once. */
  const fetched = new Map();
  const get = file => fetch(`${import.meta.env.BASE_URL}sounds/${file}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
  function bytes(file) {
    const ahead = fetched.get(file);
    fetched.delete(file);
    return ahead ?? get(file);
  }
  const background = key => AMBIENCE[key] ?? MUSIC.find(m => m.file === key);
  function pickTrack() {
    const options = MUSIC.filter(m => m !== lastTrack);
    const track = options[Math.floor(Math.random() * options.length)];
    const ahead = get(track.file);
    ahead.catch(() => fetched.delete(track.file));
    fetched.set(track.file, ahead);
    return track;
  }

  function fadeOut(a) {
    const now = context.currentTime;
    a.gain?.gain.cancelScheduledValues(now);
    a.gain?.gain.setValueAtTime(a.gain.gain.value, now);
    a.gain?.gain.linearRampToValueAtTime(0, now + AMBIENCE_FADE);
    a.source?.stop(now + AMBIENCE_FADE);
  }

  /** Brings the wanted background in (the fight's music, else the scene's) and the old one out, loading it the first time. */
  function updateAmbience() {
    const key = fight ?? wanted;
    if (!context || ambience?.key === key) return;
    if (ambience) fadeOut(ambience);
    ambience = key && !muted ? { key } : null;
    if (!ambience) return;
    const mine = ambience;
    const { file, gain, seconds } = background(key);
    // One decoded minute is about 20 MB: keep only the one playing.
    const ready = loop?.key === key ? Promise.resolve(loop.buffer)
      : bytes(file)
        .then(data => context.decodeAudioData(data))
        .then((buffer) => {
          // A track loops as it is; a recorded background needs its ends blended.
          loop = { key, buffer: seconds ? buffer : seamless(context, buffer) };
          return loop.buffer;
        });
    ready.then((buffer) => {
      if (ambience !== mine) return;
      mine.source = context.createBufferSource();
      mine.source.buffer = buffer;
      mine.source.loop = true;
      if (seconds) {
        // Some browsers decode an MP3 with a sliver of padding first (Chrome doesn't): loop the track itself, not the padding.
        mine.source.loopStart = Math.max(0, Math.min(0.03, buffer.duration - seconds));
        mine.source.loopEnd = mine.source.loopStart + Math.min(seconds, buffer.duration);
      }
      mine.gain = context.createGain();
      mine.gain.gain.setValueAtTime(0, context.currentTime);
      mine.gain.gain.linearRampToValueAtTime(gain, context.currentTime + (seconds ? MUSIC_FADE : AMBIENCE_FADE));
      mine.source.connect(mine.gain).connect(master);
      mine.source.onended = () => { mine.source.disconnect(); mine.gain.disconnect(); };
      // Music from its start; a background somewhere in the loop, not always its first second.
      mine.source.start(0, seconds ? mine.source.loopStart : Math.random() * buffer.duration);
    }).catch(() => {}); // Silence is fine.
  }

  function load(list) {
    for (const file of new Set(Object.values(list).flat())) {
      fetch(`${import.meta.env.BASE_URL}sounds/${file}`)
        .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(bytes => context.decodeAudioData(bytes))
        .then(buffer => buffers.set(file, buffer))
        .catch(() => {}); // A missing sound must never interrupt a round.
    }
  }

  function unlock() {
    if (muted) return;
    try {
      if (!context) {
        context = new window.AudioContext();
        master = context.createGain();
        master.gain.value = MASTER;
        master.connect(context.destination);
        load(SOUND_FILES);
        if (battleLoaded) load(BATTLE_SOUNDS);
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
      updateAmbience();
    } catch { /* Browsers without Web Audio can still play the game. */ }
  }
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });

  function stop() {
    for (const source of playing) source.stop();
    playing.clear();
  }

  return {
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      if (muted) {
        stop();
        if (ambience && context) fadeOut(ambience);
        ambience = null;
      }
      if (master) master.gain.value = muted ? 0 : MASTER;
      if (!muted) unlock();
      try { window.localStorage.setItem(KEY, String(muted)); } catch { /* Storage is optional. */ }
      return muted;
    },
    /** A monster's here: its sounds, once, and the next fight's music fetched ahead. */
    loadBattle() {
      if (!fight && !nextTrack) nextTrack = pickTrack();
      if (battleLoaded) return;
      battleLoaded = true;
      if (context) load(BATTLE_SOUNDS);
    },
    /** The fight's on (its music in place of the scene's background) or over. */
    battleMusic(on) {
      if (on === !!fight) return;
      if (on) {
        nextTrack ??= pickTrack();
        fight = nextTrack.file;
        lastTrack = nextTrack;
        nextTrack = null;
      } else fight = null;
      updateAmbience();
    },
    /** The background for scene `id` (null: none, e.g. back at the title). */
    setScene(id) {
      wanted = AMBIENCE[id] ? id : null;
      updateAmbience();
    },
    play(name) {
      if (muted || !master || context?.state !== 'running' || document.hidden) return;
      const files = SOUND_FILES[name] ?? BATTLE_SOUNDS[name];
      const buffer = files && buffers.get(files[Math.floor(Math.random() * files.length)]);
      if (!buffer) return;
      // Bound overlapping reactions, especially with a full table.
      if (playing.size >= 8) {
        const oldest = playing.values().next().value;
        oldest.stop();
        playing.delete(oldest);
      }
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = volumes[name] ?? 0.25;
      source.connect(gain).connect(master);
      playing.add(source);
      source.onended = () => { playing.delete(source); source.disconnect(); gain.disconnect(); };
      source.start();
    },
    stop,
    dispose() {
      stop();
      if (ambience && context) fadeOut(ambience);
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
      context?.close().catch(() => {});
    },
  };
}
