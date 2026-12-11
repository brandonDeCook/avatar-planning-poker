import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { AMBIENCE, BATTLE_SOUNDS, MUSIC, SOUND_FILES, seamless } from '../src/audio.js';
import { EMOTES, SCENES } from '../../shared/constants.js';

test('every reaction has an imported WAV and the whole selection stays under 2 MB', () => {
  for (const name of ['card', 'tick', 'reveal', 'consensus', 'paper', ...EMOTES]) {
    assert.ok(SOUND_FILES[name]?.length, name);
  }
  let bytes = 0;
  for (const file of new Set(Object.values(SOUND_FILES).flat())) {
    const path = new URL(`../public/sounds/${file}`, import.meta.url);
    const data = readFileSync(path);
    assert.equal(data.toString('ascii', 0, 4), 'RIFF', file);
    assert.equal(data.toString('ascii', 8, 12), 'WAVE', file);
    bytes += statSync(path).size;
  }
  assert.ok(bytes < 2 * 1024 * 1024, `${bytes} bytes of audio`);
});

test('every scene has a small MP3 background', () => {
  assert.deepEqual(Object.keys(AMBIENCE).sort(), Object.keys(SCENES).sort());
  for (const { file, gain } of Object.values(AMBIENCE)) {
    const path = new URL(`../public/sounds/${file}`, import.meta.url);
    const data = readFileSync(path);
    // An ID3 tag, or straight into an MPEG frame.
    assert.ok(data.toString('ascii', 0, 3) === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0), file);
    assert.ok(statSync(path).size < 1.5 * 1024 * 1024, file);
    assert.ok(gain > 0 && gain < 3, file);
  }
});

test('a background loops without a seam: its end runs into its start', () => {
  const rate = 100;
  const source = Float32Array.from({ length: 1000 }, (_, i) => i);
  const fake = {
    createBuffer: (channels, length, sampleRate) => {
      const data = new Float32Array(length);
      return { numberOfChannels: channels, length, sampleRate, getChannelData: () => data };
    },
  };
  const loop = seamless(fake, { numberOfChannels: 1, length: 1000, sampleRate: rate, getChannelData: () => source }, 2);
  const trim = 5;
  const out = loop.getChannelData(0);
  assert.equal(loop.length, 1000 - 2 * trim - 200);
  // The last sample is the clip's, and the first carries on straight after it.
  assert.equal(out[loop.length - 1], source[trim + loop.length - 1]);
  assert.equal(out[0], source[trim + loop.length]);
  // Past the blend, it's the clip as it was.
  assert.equal(out[300], source[trim + 300]);
});

test('every fight sound is on disk, and each music track is a small MP3 made to loop', () => {
  for (const file of new Set(Object.values(BATTLE_SOUNDS).flat())) {
    const size = statSync(new URL(`../public/sounds/${file}`, import.meta.url)).size;
    assert.ok(size > 1000 && size < 200 * 1024, `${file}: ${size} bytes`);
  }
  assert.ok(MUSIC.length >= 2, 'a different track from the last fight');
  for (const { file, seconds, gain } of MUSIC) {
    const data = readFileSync(new URL(`../public/sounds/${file}`, import.meta.url));
    assert.ok(data.toString('ascii', 0, 3) === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0), file);
    assert.ok(data.length < 1.5 * 1024 * 1024, file);
    // About 112 kbit/s: the file's length says how long the track is.
    assert.ok(Math.abs(data.length * 8 / 112000 - seconds) < 3, `${file}: ${seconds} s`);
    assert.ok(gain > 0 && gain < 0.5, file);
  }
});
