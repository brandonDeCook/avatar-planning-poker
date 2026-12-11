import * as THREE from 'three';
import { DEFAULT_AVATAR, dressAs } from '../../../shared/avatar.js';
import { MAX_SEATS } from '../../../shared/constants.js';
import { createAvatar } from './avatarModel.js';
import { piece } from './models.js';
import { TABLE, seatAngle } from './seats.js';

// The tavern's waitress (the user's idea, 2026-12-10): she waits at the bar,
// then takes a beer round to someone at the table who hasn't got one, or
// clears a mug someone's had a while (or left behind) and brings it back to
// the bar to fill again. She walks a ring round the table behind the chairs,
// steps in between two of them, and reaches over to set the mug down or pick
// it up. Each player's screen has its own waitress: she's scenery, not part
// of the game.
//
// `createWaitress(models, { bar: { x, z, facing, top } })` → { group,
// tick(dt, seats), dispose() }, `seats` being a Set of the seats people sit
// in now; at the bar she stands at (x, z) turned `facing`, its top `top` m up.

/** The library's clips she uses (standing; the reach picks something up in the left hand, 0.45 m ahead at table height). */
const CLIP = { idle: 'Idle_Loop', walk: 'Walk_Loop', reach: 'PickUp_Table' };
/** Walking pace (m/s, Walk_Loop's stride), the ring she walks (this far out from the table's edge: behind the chairs), and how far out she stands to reach over. */
const WALK = { speed: 0.82, ring: 1.85, stand: 0.15 };
/** When in the reach her hand is down where the mug is (s). */
const GRAB = 0.2;
/** Seconds at the bar between rounds; how long a beer lasts before she clears it. */
const PACE = { rest: [5, 14], drink: [70, 150] };
/** The mugs' size (the props kit's, 0.18 m tall). */
const MUG = { scale: 0.8, height: 0.18 };
/** How far out a mug can stand on the table (of its radius). */
const ON_TABLE = 0.9;

const HER = dressAs({ ...DEFAULT_AVATAR, body: 'female', skin: 1, hair: 'buns', hairColor: 5 }, 'peasant', 1);

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export function createWaitress(models, { bar }) {
  const avatar = createAvatar(models, HER);
  const group = new THREE.Group();
  group.add(avatar.group);
  const body = avatar.group;
  body.position.set(bar.x, 0, bar.z);
  body.rotation.y = bar.facing + Math.PI;
  avatar.play(CLIP.idle, { fade: 0 });

  /** The beers on the table: seat → { mesh, until (s, when she clears it) }. */
  const mugs = new Map();
  /** In her hand, if anything; the mug waiting on the bar to be filled again. */
  let carrying = null;
  let onBar = null;
  /** What she's doing now, then the rest: { walk: [Vector3] } | { face: angle } | { act: clip, then() } | { wait: s }. */
  let steps = [{ wait: 3 + Math.random() * 5 }];
  let left = 0;
  let acted = false;
  let clock = 0;

  const ringPoint = a => new THREE.Vector3(Math.sin(a) * (TABLE.rx + WALK.ring), 0, Math.cos(a) * (TABLE.rz + WALK.ring));
  const angleOf = p => Math.atan2(p.x / (TABLE.rx + WALK.ring), p.z / (TABLE.rz + WALK.ring));
  const rest = () => PACE.rest[0] + Math.random() * (PACE.rest[1] - PACE.rest[0]);

  /** Out to the ring, round it the short way, and in to `to`. */
  function route(from, to) {
    const a = angleOf(from);
    let b = angleOf(to);
    while (b - a > Math.PI) b -= Math.PI * 2;
    while (a - b > Math.PI) b += Math.PI * 2;
    const path = [];
    const n = Math.ceil(Math.abs(b - a) / 0.2);
    for (let i = 0; i <= n; i++) path.push(ringPoint(a + ((b - a) * i) / n));
    path.push(to.clone());
    return path;
  }

  /** Where to stand for seat `seat` (in the gap beside its chair), turned toward the table in front of the seat. */
  function spotFor(seat) {
    const a = seatAngle(seat, MAX_SEATS);
    const gap = a + (Math.PI / MAX_SEATS) * (seat % 2 ? 1 : -1);
    const stand = new THREE.Vector3(Math.sin(gap) * (TABLE.rx + WALK.stand), 0, Math.cos(gap) * (TABLE.rz + WALK.stand));
    const toward = new THREE.Vector3(Math.sin(a) * TABLE.rx * 0.8, 0, Math.cos(a) * TABLE.rz * 0.8).sub(stand);
    return { stand, facing: Math.atan2(toward.x, toward.z) };
  }

  /** The middle of her left palm (world). */
  function palm(out) {
    body.getObjectByName('hand_l').getWorldPosition(out);
    return out.lerp(body.getObjectByName('middle_01_l').getWorldPosition(_w), 0.6);
  }

  /** The next round: clear a mug that's done (or whose drinker left), else bring one to someone without; or wait. */
  function plan(seats) {
    const done = [...mugs].find(([seat, m]) => !seats.has(seat) || clock > m.until);
    const thirsty = [...seats].filter(s => !mugs.has(s) && s < MAX_SEATS);
    const home = new THREE.Vector3(bar.x, 0, bar.z);
    const reach = then => ({ act: CLIP.reach, then });
    if (done) {
      const [seat, m] = done;
      const spot = spotFor(seat);
      mugs.delete(seat);
      steps = [
        { walk: route(home, spot.stand) },
        { face: spot.facing },
        reach(() => take(m.mesh)),
        { walk: route(spot.stand, home) },
        { face: bar.facing },
        reach(() => put(null, bar.top)),
        { face: bar.facing + Math.PI },
        { wait: rest() },
      ];
    } else if (thirsty.length) {
      const seat = thirsty[Math.floor(Math.random() * thirsty.length)];
      const spot = spotFor(seat);
      steps = [
        { face: bar.facing },
        reach(() => take(fill())),
        { walk: route(home, spot.stand) },
        { face: spot.facing },
        reach(() => put(seat, TABLE.height)),
        { walk: route(spot.stand, home) },
        { face: bar.facing + Math.PI },
        { wait: rest() },
      ];
    } else {
      steps = [{ wait: rest() }];
    }
  }

  /** A full mug off the bar: the one she brought back, or a new one, in her palm. */
  function fill() {
    const mesh = onBar ?? piece(models.kits.props, 'Mug');
    onBar = null;
    group.add(mesh);
    group.updateMatrixWorld(true);
    mesh.scale.setScalar(MUG.scale);
    mesh.quaternion.identity();
    palm(mesh.position).y -= (MUG.height * MUG.scale) / 2;
    return mesh;
  }

  /** Into her left hand, from wherever it stands. */
  function take(mesh) {
    group.updateMatrixWorld(true);
    body.getObjectByName('hand_l').attach(mesh);
    carrying = mesh;
  }

  /** Sets the mug in hand down upright under her palm, on a top `y` m up: by seat `seat`, or on the bar (seat null). */
  function put(seat, y) {
    if (!carrying) return;
    const mesh = carrying;
    carrying = null;
    group.updateMatrixWorld(true);
    group.attach(mesh);
    palm(mesh.position).y = y;
    // On the table, never off its edge (her reach varies with the angle she stands at).
    const out = Math.hypot(mesh.position.x / TABLE.rx, mesh.position.z / TABLE.rz);
    if (seat !== null && out > ON_TABLE) mesh.position.multiply(_v.set(ON_TABLE / out, 1, ON_TABLE / out));
    mesh.quaternion.setFromAxisAngle(_v.set(0, 1, 0), Math.random() * Math.PI * 2);
    mesh.scale.setScalar(MUG.scale);
    if (seat === null) {
      onBar?.removeFromParent();
      onBar = mesh;
    } else mugs.set(seat, { mesh, until: clock + PACE.drink[0] + Math.random() * (PACE.drink[1] - PACE.drink[0]) });
  }

  /** Turns her toward `angle` a little; returns how far is left (radians). */
  function turnToward(angle, dt) {
    const d = Math.atan2(Math.sin(angle - body.rotation.y), Math.cos(angle - body.rotation.y));
    body.rotation.y += d * Math.min(1, dt * 7);
    return Math.abs(d);
  }

  return {
    group,
    tick(dt, seats) {
      clock += dt;
      const step = steps[0];
      if (!step) plan(seats);
      else if (step.wait !== undefined) {
        step.wait -= dt;
        if (step.wait <= 0) steps.shift();
      } else if (step.face !== undefined) {
        if (turnToward(step.face, dt) < 0.05) steps.shift();
      } else if (step.walk) {
        avatar.play(CLIP.walk);
        let go = WALK.speed * dt;
        while (go > 0 && step.walk.length) {
          const d = _v.subVectors(step.walk[0], body.position).setY(0);
          const far = d.length();
          if (far <= go) {
            body.position.copy(step.walk.shift());
            go -= far;
          } else {
            body.position.addScaledVector(d, go / far);
            turnToward(Math.atan2(d.x, d.z), dt);
            go = 0;
          }
        }
        if (!step.walk.length) {
          avatar.play(CLIP.idle);
          steps.shift();
        }
      } else if (step.act) {
        const length = models.clips.get(step.act)?.duration ?? 1;
        if (!acted) {
          avatar.act({ clip: step.act });
          acted = true;
          left = length;
        }
        const was = left;
        left -= dt;
        if (was > length - GRAB && left <= length - GRAB) step.then();
        if (left <= 0) {
          acted = false;
          steps.shift();
        }
      }
      avatar.tick(dt);
    },
    dispose() {
      avatar.dispose();
    },
  };
}
