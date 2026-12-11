import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldRejoin } from '../src/net/connection.js';

test('a reload takes your seat back; an invite to another room goes there instead', () => {
  assert.equal(shouldRejoin({ token: 't', savedRoom: 'ABCDE', wantedRoom: 'ABCDE' }), true, 'a reload in your room');
  assert.equal(shouldRejoin({ token: 't', savedRoom: 'ABCDE', wantedRoom: ' abcde ' }), true, 'whatever the case');
  assert.equal(shouldRejoin({ token: 't', savedRoom: 'ABCDE', wantedRoom: null }), true, 'no room in the link');
  assert.equal(shouldRejoin({ token: 't', savedRoom: 'ABCDE', wantedRoom: 'XYZ23' }), false, 'an invite to another room');
  assert.equal(shouldRejoin({ token: 't', savedRoom: null, wantedRoom: 'XYZ23' }), false, 'a seat saved before rooms were remembered');
  assert.equal(shouldRejoin({ token: null, savedRoom: 'ABCDE', wantedRoom: 'ABCDE' }), false, 'no seat');
});
