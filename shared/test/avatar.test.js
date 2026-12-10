import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AVATAR, MAX_NAME, sanitizeAvatar, sanitizeName } from '../avatar.js';

test('a good avatar comes through unchanged', () => {
  const a = { body: 'female', skin: 0, hair: 'buns', hairColor: 3, beard: true, outfit: 'ranger', outfitColor: 1, hood: true };
  assert.deepEqual(sanitizeAvatar(a), a);
});

test('missing, out-of-range or odd fields take the default', () => {
  assert.deepEqual(sanitizeAvatar(null), { ...DEFAULT_AVATAR });
  const a = sanitizeAvatar({ body: '<script>', skin: 99, hair: 7, hairColor: -1, beard: 'yes', outfit: 'x'.repeat(40), outfitColor: 1.5, hood: 1, extra: 'dropped' });
  assert.deepEqual(a, { ...DEFAULT_AVATAR });
});

test('names are trimmed, single-spaced and capped', () => {
  assert.equal(sanitizeName('  Ada   Lovelace '), 'Ada Lovelace');
  assert.equal(sanitizeName('x'.repeat(50)).length, MAX_NAME);
  assert.equal(sanitizeName('a\u0000b\nc'), 'abc');
  assert.equal(sanitizeName('   '), null);
  assert.equal(sanitizeName(42), null);
});
