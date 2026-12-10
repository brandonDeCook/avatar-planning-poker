import * as THREE from 'three';

// Poses made by hand on the bones, laid over whatever clip is playing: the
// free animation library has sitting idles but no waving, cheering or
// reaching for a card. Arms are aimed: each bone is pointed along a
// direction in the avatar's own space (+x its left, +y up, +z forward),
// turned from the rig's T-pose rest. Heads and backs are nudged: turned
// about an axis on top of the clip, so a laugh still breathes.
//
// A gesture is a list of layers `{ bone, dir, twist? }` (twist: radians
// rolled about dir, to turn a palm), `{ bone, axis, angle }`, or
// `{ bone, local, angle }` (turned about the bone's own axis: a finger curling),
// built for a moment `t` (seconds in) so it can move; its weight eases in
// and out over its length.

const v = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
/** The avatar's right side is -x. */
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** The forearm and hand rolled so the palm faces its owner, thumb out (the user's call: "facing inwards", like holding a phone; the T-pose's palm faces down). */
const GRIP = -2.8;

/** Holding a card up in the right hand, in front of the chest, its back to the table. */
export const HOLD = [
  { bone: 'upperarm_r', dir: v(-0.25, -0.85, 0.45) },
  { bone: 'lowerarm_r', dir: v(0.3, 0.35, 0.9), twist: GRIP },
  { bone: 'hand_r', dir: v(0.25, 0.55, 0.8), twist: GRIP },
];

/** Yours, seen from your own eyes: higher and further out, so your hand and card are in the bottom right of your view. */
export const HOLD_SELF = [
  { bone: 'upperarm_r', dir: v(-0.1, -0.05, 0.99) },
  { bone: 'lowerarm_r', dir: v(-0.16, 0.42, 0.89), twist: GRIP },
  { bone: 'hand_r', dir: v(0, 0.6, 0.8), twist: GRIP },
];

/** Seconds into `throw` when the ball leaves the hand. */
export const THROW_RELEASE = 0.36;

/** Gestures: length in seconds and the layers at time t. `lay` is the card going down on the table. */
export const GESTURES = {
  lay: {
    seconds: 1.1,
    layers: () => [
      { bone: 'spine_03', axis: X, angle: 0.25 },
      { bone: 'upperarm_r', dir: v(-0.12, -0.3, 0.95) },
      { bone: 'lowerarm_r', dir: v(0.12, -0.5, 0.86) },
      { bone: 'hand_r', dir: v(0.05, -0.75, 0.66) },
    ],
  },
  /** Yours, slower, so you see your hand put it down. */
  'lay-self': {
    seconds: 1.7,
    layers: () => [
      { bone: 'spine_03', axis: X, angle: 0.05 },
      { bone: 'upperarm_r', dir: v(-0.05, 0.12, 0.99) },
      { bone: 'lowerarm_r', dir: v(0.12, 0.05, 0.99) },
      { bone: 'hand_r', dir: v(0.05, -0.25, 0.97) },
    ],
  },
  wave: {
    seconds: 2.4,
    layers: t => [
      { bone: 'upperarm_r', dir: v(-0.8, 0.45, 0.25) },
      { bone: 'lowerarm_r', dir: v(-0.1 + Math.sin(t * 11) * 0.45, 1, 0.15) },
      { bone: 'hand_r', dir: v(-0.1 + Math.sin(t * 11 - 0.6) * 0.55, 1, 0.2) },
      { bone: 'Head', axis: Z, angle: 0.12 },
    ],
  },
  /** Tossing a paper ball: the arm back and up, then over and forward; it leaves the hand at THROW_RELEASE. */
  throw: {
    seconds: 1,
    layers: (t) => {
      const k = Math.min(1, Math.max(0, (t - 0.25) / 0.15));
      const swing = k * k * (3 - 2 * k);
      const arc = (back, ahead) => v(...back.map((b, i) => b + (ahead[i] - b) * swing));
      return [
        { bone: 'upperarm_r', dir: arc([-0.7, 0.55, -0.35], [-0.35, 0.35, 0.87]) },
        { bone: 'lowerarm_r', dir: arc([-0.2, 0.95, -0.2], [-0.1, 0.3, 0.95]) },
        { bone: 'hand_r', dir: arc([-0.1, 0.9, -0.3], [0, 0.1, 1]) },
        { bone: 'spine_03', axis: Y, angle: 0.25 - swing * 0.45 },
      ];
    },
  },
  'thumbs-up': {
    seconds: 2.2,
    layers: () => [
      { bone: 'upperarm_r', dir: v(-0.35, -0.25, 0.9) },
      { bone: 'lowerarm_r', dir: v(0, 0.6, 0.8) },
      { bone: 'hand_r', dir: v(0, 0.95, 0.3) },
      { bone: 'Head', axis: X, angle: -0.1 },
    ],
  },
  think: {
    seconds: 2.6,
    layers: t => [
      { bone: 'upperarm_r', dir: v(-0.2, -0.7, 0.68) },
      { bone: 'lowerarm_r', dir: v(0.5, 0.82, 0.3) },
      { bone: 'hand_r', dir: v(0.35, 0.9, 0.25) },
      { bone: 'Head', axis: Z, angle: -0.18 },
      { bone: 'Head', axis: Y, angle: 0.25 + Math.sin(t * 2) * 0.08 },
      { bone: 'Head', axis: X, angle: -0.12 },
    ],
  },
  facepalm: {
    seconds: 2.4,
    layers: () => [
      { bone: 'upperarm_r', dir: v(-0.1, -0.35, 0.93) },
      { bone: 'lowerarm_r', dir: v(0.3, 0.78, 0.55) },
      { bone: 'hand_r', dir: v(0.2, 0.75, 0.6) },
      { bone: 'spine_03', axis: X, angle: 0.15 },
      { bone: 'Head', axis: X, angle: 0.4 },
    ],
  },
  laugh: {
    seconds: 2.4,
    layers: t => [
      { bone: 'spine_03', axis: X, angle: -0.18 + Math.sin(t * 17) * 0.06 },
      { bone: 'Head', axis: X, angle: -0.25 + Math.sin(t * 17 + 1) * 0.06 },
      { bone: 'upperarm_r', dir: v(-0.3, -0.9, 0.3) },
      { bone: 'lowerarm_r', dir: v(0.75, -0.15, 0.65) },
      { bone: 'upperarm_l', dir: v(0.3, -0.9, 0.3) },
      { bone: 'lowerarm_l', dir: v(-0.75, -0.15, 0.65) },
    ],
  },
  cheer: {
    seconds: 2.4,
    layers: (t) => {
      const pump = Math.sin(t * 9) * 0.25;
      return [
        { bone: 'upperarm_r', dir: v(-0.45, 0.88, 0.1) },
        { bone: 'lowerarm_r', dir: v(-0.15, 1, 0.1 + pump) },
        { bone: 'upperarm_l', dir: v(0.45, 0.88, 0.1) },
        { bone: 'lowerarm_l', dir: v(0.15, 1, 0.1 + pump) },
        { bone: 'Head', axis: X, angle: -0.2 },
      ];
    },
  },
};

/** 0 → 1 → 0 over a gesture's length: in over the first 0.3 s, out over the last 0.35 s. */
export function envelope(t, seconds) {
  const s = x => x * x * (3 - 2 * x);
  return Math.min(s(Math.min(1, t / 0.3)), s(Math.min(1, Math.max(0, (seconds - t) / 0.35))));
}

/** The bones poses touch, parents before children (each one's world turn builds on its parent's). */
export const POSE_BONES = ['spine_03', 'neck_01', 'Head', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'upperarm_l', 'lowerarm_l', 'hand_l',
  ...['index', 'middle', 'ring', 'pinky', 'thumb'].flatMap(f => [1, 2, 3].map(n => `${f}_0${n}_r`))];

/** Each bone's child that gives its rest direction. */
const TIP = { upperarm_r: 'lowerarm_r', lowerarm_r: 'hand_r', hand_r: 'middle_01_r', upperarm_l: 'lowerarm_l', lowerarm_l: 'hand_l', hand_l: 'middle_01_l', spine_03: 'neck_01', neck_01: 'Head' };

const _a = new THREE.Quaternion();
const _b = new THREE.Quaternion();
const _c = new THREE.Quaternion();
const _root = new THREE.Quaternion();
const _t = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _axis = new THREE.Vector3();

/**
 * Each pose bone's rest orientation and direction in the body's own space,
 * read before any clip moves it (the body freshly cloned at the origin).
 */
export function readRest(body) {
  body.updateMatrixWorld(true);
  const rest = new Map();
  for (const name of POSE_BONES) {
    const bone = body.getObjectByName(name);
    if (!bone) continue;
    const tip = TIP[name] && body.getObjectByName(TIP[name]);
    const dir = new THREE.Vector3(0, 1, 0);
    if (tip) dir.copy(tip.getWorldPosition(_q)).sub(bone.getWorldPosition(_p)).normalize();
    rest.set(name, { bone, q: bone.getWorldQuaternion(new THREE.Quaternion()), dir, local: bone.quaternion.clone() });
  }
  return rest;
}

/**
 * Puts the posed bones back as they rest, each frame before the clip: the
 * clip sets the bones it moves, and the rest would keep last frame's pose,
 * so a layer turning a bone the clip doesn't move (the sitting clips leave
 * the fingers alone) would add up frame on frame and spin it.
 */
export function resetPose(rest) {
  for (const r of rest.values()) r.bone.quaternion.copy(r.local);
}

/**
 * Lays `layers` over the bones at `weight` (0–1). `root` is the avatar's
 * group: its world turn takes avatar space to world space.
 */
export function applyLayers(rest, root, layers, weight) {
  if (weight <= 0.001) return;
  root.getWorldQuaternion(_root);
  for (const layer of layers) {
    const r = rest.get(layer.bone);
    if (!r) continue;
    const { bone } = r;
    if (layer.local) {
      bone.quaternion.multiply(_c.setFromAxisAngle(layer.local, layer.angle * weight));
      continue;
    }
    bone.parent.getWorldQuaternion(_a);
    _b.copy(_a).multiply(bone.quaternion); // the bone's world turn as the clip left it
    if (layer.dir) {
      // Aimed: the rest turn, swung so the bone points along dir.
      _c.setFromUnitVectors(r.dir, layer.dir).multiply(r.q);
      if (layer.twist) _c.premultiply(_t.setFromAxisAngle(layer.dir, layer.twist));
      _c.premultiply(_root);
      _b.slerp(_c, weight);
    } else {
      _axis.copy(layer.axis).applyQuaternion(_root);
      _c.setFromAxisAngle(_axis, layer.angle * weight);
      _b.premultiply(_c);
    }
    bone.quaternion.copy(_a.invert().multiply(_b));
  }
}
