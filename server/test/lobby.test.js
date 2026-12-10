import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_ROOM_SECONDS, REJOIN_SECONDS } from '../../shared/protocol.js';
import { CODE_LENGTH, createLobby } from '../lobby.js';

function lobby() {
  let t = 0;
  let k = 0;
  return createLobby({ pick: n => (k++ * 7) % n, makeToken: () => `tok${t++}` });
}

test('a new room gets a fresh 5-letter code with no look-alike characters', () => {
  const l = lobby();
  const a = l.create('a', { name: 'A' }).room;
  const b = l.create('b', { name: 'B' }).room;
  assert.equal(a.code.length, CODE_LENGTH);
  assert.notEqual(a.code, b.code);
  assert.doesNotMatch(a.code + b.code, /[01OIL]/);
});

test('a room code is found whatever its case and spacing', () => {
  const l = lobby();
  const { room } = l.create('a', { name: 'A' });
  assert.equal(l.join('b', { code: ` ${room.code.toLowerCase()} `, name: 'B' }).room, room);
  assert.equal(l.join('c', { code: 'ZZZZZ', name: 'C' }).error, 'no-room');
});

test('a bad first join leaves no room behind', () => {
  const l = lobby();
  assert.equal(l.create('a', { name: '' }).error, 'bad-request');
  assert.equal(l.rooms.size, 0);
});

test('a token takes back a dropped seat, but not once it expired', () => {
  const l = lobby();
  const { room } = l.create('a', { name: 'A' });
  const token = room.players.get('a').token;
  l.drop(room, 'a', 0);
  assert.equal(l.rejoin(token).id, 'a');
  l.drop(room, 'a', 0);
  l.tick(REJOIN_SECONDS * 1000);
  assert.equal(l.rejoin(token).error, 'no-seat');
});

test('an empty room closes after EMPTY_ROOM_SECONDS, unless someone comes back', () => {
  const l = lobby();
  const { room } = l.create('a', { name: 'A' });
  l.leave(room, 'a', 0);
  l.tick(EMPTY_ROOM_SECONDS * 1000 - 1);
  assert.equal(l.rooms.size, 1);
  l.tick(EMPTY_ROOM_SECONDS * 1000);
  assert.equal(l.rooms.size, 0);

  const kept = l.create('b', { name: 'B' }).room;
  l.drop(kept, 'b', 0);
  l.tick(1000);
  l.rejoin(kept.players.get('b').token);
  l.tick(EMPTY_ROOM_SECONDS * 1000 + 1000);
  assert.equal(l.rooms.size, 1);
});
