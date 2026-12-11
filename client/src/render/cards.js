import * as THREE from 'three';
import { CARD_SIZE, cardBack } from './cardFace.js';
import { TABLE } from './seats.js';

// A player's card and where it is (the user's call, 2026-12-10): once they
// vote it's in their right hand, its back to the table; at the reveal they
// lay it face up in front of them, one after another round the table, and
// it stays there, flat, everyone's the same size (2026-12-11: standing up
// and growing to face you made them big and off the table). You see your
// own hand holding yours, its face to you, and lay it down like everyone
// else. Who played what is in the HUD too.
//
// Each frame the card is placed between two poses, the hand and the table,
// by how far it's been laid (`lay`, eased 0 → 1).

/** How big a card is on the table (CARD_SIZE ×): a little bigger than in the hand, to read across it. */
const LAID_SCALE = 0.42;
/** Seconds a card takes to go from hand to table; yours slower, to watch it go down. */
const LAY_SECONDS = 0.45;
const OWN_LAY_SECONDS = 0.8;
/** How big a card is in the hand: a real playing card's size, everyone's the same (the user's call). */
const HELD_SCALE = 0.26;
/** Lift the card's centre toward the fingers so its lower edge clears the wrist. */
const HELD_LIFT = 0.045;
/** Turned in the hand (radians, about its face) from lying along the fingers: leaning like "/" to its holder. */
const HELD_ROLL = -0.8;

const GLOW = 0.3;
const geometry = new THREE.PlaneGeometry(CARD_SIZE.w, CARD_SIZE.h);
const smooth = x => x * x * (3 - 2 * x);

const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _e = new THREE.Euler();
const _held = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
const _table = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
const _v = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _basis = new THREE.Matrix4();

/** Shows `texture` on the card's face. */
export function setFace(card, texture) {
  const m = card.face.material;
  m.map = m.emissiveMap = texture;
  m.emissiveIntensity = GLOW;
  m.needsUpdate = true;
}

export function createCard(parent) {
  const root = new THREE.Group();
  // The face looks along +z, the back the other way.
  // A little glow of their own, so they read by candlelight at night.
  const face = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 }));
  const back = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: cardBack(), emissiveMap: cardBack(), emissive: '#ffffff', emissiveIntensity: GLOW, roughness: 0.6 }));
  back.rotation.y = Math.PI;
  face.castShadow = back.castShadow = true;
  root.add(face, back);
  root.visible = false;
  parent.add(root);
  return {
    root,
    face,
    label: null,
    /** Voted (0/1) and eased: the card appears in the hand. */
    show: 0,
    shown: 0,
    /** Laid on the table (0/1), after `delay` seconds; `laid` eased. */
    layWant: 0,
    laid: 0,
    delay: 0,
    /** Its place on the table and the way its bottom edge faces (its owner). */
    spot: new THREE.Vector3(),
    home: 0,
  };
}

/**
 * Places `card` for this frame. `hand`: the holder's palm, `knuckles` and
 * `eye` their eyes (world): the card goes where the hand is and nowhere
 * else, so looking round doesn't move yours. `own`: yours, seen in first
 * person (laid a little slower, to watch it go down).
 */
export function placeCard(card, { dt, hand, knuckles, eye, own }) {
  card.shown += (card.show - card.shown) * Math.min(1, dt * 10);
  card.root.visible = card.shown > 0.02;
  if (!card.root.visible) {
    card.laid = card.layWant = 0;
    return;
  }
  if (card.delay > 0) card.delay -= dt;
  else card.laid = card.layWant ? Math.min(1, card.laid + dt / (own ? OWN_LAY_SECONDS : LAY_SECONDS)) : 0;

  // In the hand: lying along the fingers, its face to its holder's eyes, just in front of the palm.
  _z.subVectors(eye, hand).normalize();
  _y.subVectors(knuckles, hand);
  _y.addScaledVector(_z, -_y.dot(_z)).normalize();
  _x.crossVectors(_y, _z);
  _held.quat.setFromRotationMatrix(_basis.makeBasis(_x, _y, _z)).multiply(_q.setFromAxisAngle(_z.set(0, 0, 1), HELD_ROLL));
  _held.pos.copy(hand).addScaledVector(_y, HELD_LIFT).addScaledVector(_v.subVectors(eye, hand).normalize(), 0.04);
  const heldScale = HELD_SCALE;

  // On the table: face up, flat, bottom edge to its owner.
  const k = smooth(card.laid);
  _table.quat.setFromEuler(_e.set(0, card.home, 0)).multiply(_q.setFromEuler(_e.set(-Math.PI / 2, 0, 0)));
  _table.pos.copy(card.spot);
  _table.pos.y = TABLE.height + 0.006;

  // Between the two: an arc down onto the table.
  card.root.position.lerpVectors(_held.pos, _table.pos, k);
  card.root.position.y += Math.sin(Math.PI * k) * 0.12;
  card.root.quaternion.copy(_held.quat).slerp(_r.copy(_table.quat), k);
  card.root.scale.setScalar(card.shown * THREE.MathUtils.lerp(heldScale, LAID_SCALE, k));
}
