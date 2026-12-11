import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SEATS } from '../../shared/constants.js';
import { SEAT_ORDER, TABLE, cardPlace, seatAngle, seatPlace } from '../src/render/seats.js';

test('seat 0 is at the front, seat 1 across from it, then the ends: a small team faces each other', () => {
  assert.equal(MAX_SEATS, 10);
  const front = seatAngle(0, MAX_SEATS);
  assert.ok(Math.cos(front) > 0.9, 'at the front');
  assert.ok(Math.abs(seatAngle(1, MAX_SEATS) - front - Math.PI) < 1e-9);
  const [right, left] = [seatAngle(2, MAX_SEATS), seatAngle(3, MAX_SEATS)];
  assert.ok(Math.abs(right - Math.PI / 2) < 1e-9 && Math.abs(left - (Math.PI * 3) / 2) < 1e-9);
  assert.equal(new Set(SEAT_ORDER).size, MAX_SEATS, 'every place used once');
});

test('every seat has its own place, outside the table, facing its centre', () => {
  const places = Array.from({ length: MAX_SEATS }, (_, i) => seatPlace(i, MAX_SEATS));
  const keys = new Set(places.map(p => `${p.x.toFixed(3)},${p.z.toFixed(3)}`));
  assert.equal(keys.size, MAX_SEATS);
  for (const p of places) {
    assert.ok((p.x / TABLE.rx) ** 2 + (p.z / TABLE.rz) ** 2 > 1, 'outside the table');
    // Facing (rotation.y) turns +z toward the centre.
    const fx = Math.sin(p.facing);
    const fz = Math.cos(p.facing);
    assert.ok(fx * -p.x + fz * -p.z > 0, 'faces the centre');
  }
});

test('cards lie on the table, nearer the centre than their chair', () => {
  for (let i = 0; i < MAX_SEATS; i++) {
    const c = cardPlace(i, MAX_SEATS);
    const s = seatPlace(i, MAX_SEATS);
    assert.ok((c.x / TABLE.rx) ** 2 + (c.z / TABLE.rz) ** 2 < 1);
    assert.ok(Math.hypot(c.x, c.z) < Math.hypot(s.x, s.z));
  }
});
