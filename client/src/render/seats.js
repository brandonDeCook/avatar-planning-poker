// Where the seats go round the table, pure so it can be tested. The table is
// an ellipse (wider than deep) centred on the origin, with 12 places round it;
// seat 0 is at the front. Seen through your own eyes (first person), you want
// faces across the table, not elbows beside you, so the seats fill opposite
// first: a team of four sits front, back, right and left, and later seats
// fill the gaps between.

export const TABLE = { rx: 3.4, rz: 2.0, height: 0.78 };
/** How far out from the table's edge a chair sits (m). */
export const CHAIR_GAP = 0.75;

/** The place round the table (0 = front, counting anticlockwise from above) each seat takes, in the order they fill. */
export const SEAT_ORDER = [0, 6, 3, 9, 2, 8, 5, 11, 1, 7, 4, 10];

/** The angle (radians, 0 = +z, the front) of seat `seat` of `count` places. */
export function seatAngle(seat, count) {
  const step = (Math.PI * 2) / count;
  return (SEAT_ORDER[seat] ?? seat) * step;
}

/** A seat's chair position and the way it faces (the table's centre). */
export function seatPlace(seat, count) {
  const a = seatAngle(seat, count);
  const x = Math.sin(a) * (TABLE.rx + CHAIR_GAP);
  const z = Math.cos(a) * (TABLE.rz + CHAIR_GAP);
  return { x, z, facing: Math.atan2(-x, -z) };
}

/** Where a seat's card lies on the table: between the chair and the centre, near the edge. */
export function cardPlace(seat, count) {
  const a = seatAngle(seat, count);
  return { x: Math.sin(a) * TABLE.rx * 0.72, z: Math.cos(a) * TABLE.rz * 0.62 };
}
