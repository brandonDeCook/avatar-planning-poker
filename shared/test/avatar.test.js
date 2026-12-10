import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AVATAR, MAX_NAME, dressAs, sanitizeAvatar, sanitizeName } from '../avatar.js';

test('a good avatar comes through unchanged', () => {
  const a = {
    body: 'female', skin: 0, hair: 'buns', hairColor: 3, beard: true,
    top: 'knight-cloth', topColor: 2, legs: 'noble', legsColor: 1, feet: 'wizard', feetColor: 0,
    headwear: 'crown', shoulders: 'knight-spike', neck: 'scarf', gearColor: 1,
  };
  assert.deepEqual(sanitizeAvatar(a), a);
});

test('missing, out-of-range or odd fields take the default', () => {
  assert.deepEqual(sanitizeAvatar(null), { ...DEFAULT_AVATAR });
  const a = sanitizeAvatar({
    body: '<script>', skin: 99, hair: 7, hairColor: -1, beard: 'yes', top: 'x'.repeat(40), topColor: 1.5,
    legs: 'knight-cloth', feet: null, headwear: 'hat', shoulders: 3, neck: {}, gearColor: 3, extra: 'dropped',
  });
  assert.deepEqual(a, { ...DEFAULT_AVATAR });
});

test('an avatar saved before the full kit keeps its outfit, colour and hood', () => {
  const a = sanitizeAvatar({ body: 'male', skin: 1, hair: 'long', hairColor: 2, beard: false, outfit: 'ranger', outfitColor: 1, hood: true });
  assert.deepEqual(a, { ...dressAs({ body: 'male', skin: 1, hair: 'long', hairColor: 2, beard: false }, 'ranger', 1), headwear: 'hood' });
});

test('names are trimmed, single-spaced and capped', () => {
  assert.equal(sanitizeName('  Ada   Lovelace '), 'Ada Lovelace');
  assert.equal(sanitizeName('x'.repeat(50)).length, MAX_NAME);
  assert.equal(sanitizeName('a\u0000b\nc'), 'abc');
  assert.equal(sanitizeName('   '), null);
  assert.equal(sanitizeName(42), null);
});
