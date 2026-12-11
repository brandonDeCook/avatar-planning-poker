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
  'fire', 'thunder', 'charge', 'inferno', 'gust', 'crush', 'stomp', 'smash', 'power', 'potion',
].map(name => [name, [`battle/${name}.mp3`]]).concat([
  ['swing', ['battle/swing-1.mp3', 'battle/swing-2.mp3']],
  ['hit', ['battle/hit-1.mp3', 'battle/hit-2.mp3', 'battle/hit-3.mp3']],
]));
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
/** Seconds the background takes to come in, or to give way to another. */
const AMBIENCE_FADE = 2;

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
  const volumes = { card: 0.45, tick: 0.2, reveal: 0.45, consensus: 0.3, paper: 0.3, story: 0.35, ready: 0.2, monster: 0.35, battle: 0.3, victory: 0.35, defeat: 0.3, leave: 0.3, door: 0.4 };
  let battleLoaded = false;
  /** The scene whose background should play (null: none), what's playing, and the one loop kept decoded. */
  let wanted = null;
  let ambience = null;
  let loop = null;

  function fadeOut(a) {
    const now = context.currentTime;
    a.gain?.gain.cancelScheduledValues(now);
    a.gain?.gain.setValueAtTime(a.gain.gain.value, now);
    a.gain?.gain.linearRampToValueAtTime(0, now + AMBIENCE_FADE);
    a.source?.stop(now + AMBIENCE_FADE);
  }

  /** Brings the wanted scene's background in (and the old one out), loading it the first time. */
  function updateAmbience() {
    if (!context || ambience?.scene === wanted) return;
    if (ambience) fadeOut(ambience);
    ambience = wanted && !muted ? { scene: wanted } : null;
    if (!ambience) return;
    const mine = ambience;
    const { file, gain } = AMBIENCE[wanted];
    // One decoded minute is about 20 MB: keep only this scene's.
    const ready = loop?.scene === wanted ? Promise.resolve(loop.buffer)
      : fetch(`${import.meta.env.BASE_URL}sounds/${file}`)
        .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(bytes => context.decodeAudioData(bytes))
        .then((buffer) => {
          loop = { scene: mine.scene, buffer: seamless(context, buffer) };
          return loop.buffer;
        });
    ready.then((buffer) => {
      if (ambience !== mine) return;
      mine.source = context.createBufferSource();
      mine.source.buffer = buffer;
      mine.source.loop = true;
      mine.gain = context.createGain();
      mine.gain.gain.setValueAtTime(0, context.currentTime);
      mine.gain.gain.linearRampToValueAtTime(gain, context.currentTime + AMBIENCE_FADE);
      mine.source.connect(mine.gain).connect(master);
      mine.source.onended = () => { mine.source.disconnect(); mine.gain.disconnect(); };
      // Somewhere in the loop, not always its first second.
      mine.source.start(0, Math.random() * buffer.duration);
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
    /** A monster's here: its sounds, once. */
    loadBattle() {
      if (battleLoaded) return;
      battleLoaded = true;
      if (context) load(BATTLE_SOUNDS);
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
