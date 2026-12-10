import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { HAIR_COLORS, SKIN_TONES, STYLES } from '../../../shared/avatar.js';
import { GESTURES, HOLD, HOLD_SELF, applyLayers, envelope, readRest, resetPose } from './gestures.js';
import { outfitTexture } from './models.js';

// A real avatar: a copy of one body (every part on one skeleton) showing the
// parts the avatar picked, its skin and hair tinted, each piece of clothing
// in its slot's colour picture, and its own animation mixer, with hand-made poses laid over the
// clip (gestures.js): holding a card, laying it down, the emotes, and the
// head turning to look at someone.
//
// Tinting: the skin and hair pictures have colour of their own (the
// manifest's `tints`), so the material colour is the tone divided by that:
// on average the picture comes out the chosen tone, with its shading kept.

/** The clips the game plays (the importer ships only names written in quotes in src/). */
export const CLIPS = {
  sit: 'Sitting_Idle_Loop',
  talk: 'Sitting_Talking_Loop',
  stand: 'Idle_Loop',
  standTalk: 'Idle_Talking_Loop',
};

/** Meshes hidden on your own avatar (first person: the camera is in your head). */
const HEAD_PARTS = ['head', 'eyes', 'eyebrows', 'beard', 'hair-buzzed', 'hair-buzzed-f', 'hair-parted', 'hair-long', 'hair-buns',
  'head-hood', 'head-armet', 'head-horns', 'head-crown', 'neck-scarf', 'neck-gorget'];
/** Headwear that covers the hair (and, for the helmets, the beard). */
const COVERS = { hood: ['hair'], armet: ['hair', 'beard'], horns: ['hair', 'beard'], crown: [] };

/** Which colour a piece of clothing takes: its slot's. */
function slotColor(part, a) {
  if (/-(body|arms)$/.test(part)) return a.topColor;
  if (part.endsWith('-legs')) return a.legsColor;
  if (part.endsWith('-feet')) return a.feetColor;
  return a.gearColor;
}

const _eye = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function tint(hex, base) {
  const want = new THREE.Color(hex);
  const have = new THREE.Color().setRGB(base[0], base[1], base[2], THREE.SRGBColorSpace);
  return new THREE.Color(want.r / have.r, want.g / have.g, want.b / have.b);
}

/** Which named meshes an avatar shows. */
export function visibleParts(a, { self = false } = {}) {
  // The knight's cloth tunic has the knight's sleeves.
  const sleeves = a.top === 'knight-cloth' ? 'knight' : a.top;
  const parts = new Set(['head', 'eyes', 'eyebrows', `${a.top}-body`, `${sleeves}-arms`, `${a.legs}-legs`, `${a.feet}-feet`]);
  for (const [slot, value] of [['head', a.headwear], ['shoulders', a.shoulders], ['neck', a.neck]]) {
    if (value !== 'none') parts.add(`${slot}-${value}`);
  }
  // Hair would poke through a hood or a helmet.
  const covered = COVERS[a.headwear] ?? [];
  if (a.hair !== 'none' && !covered.includes('hair')) parts.add(`hair-${a.hair}`);
  if (a.beard && !covered.includes('beard')) parts.add('beard');
  if (self) for (const p of HEAD_PARTS) parts.delete(p);
  return parts;
}

export function createAvatar(models, avatar, { self = false } = {}) {
  const group = new THREE.Group();
  let body = null;
  let mixer = null;
  let current = null;
  /** The clip playing (kept across a change of body). */
  let clipName = CLIPS.sit;
  let rest = null;
  /** Holding a card: wanted (0/1) and eased. */
  let holding = 0;
  let held = 0;
  /** Gestures playing: { name, t }. */
  let gestures = [];
  /** The head's turn from straight ahead (radians): wanted and eased. */
  let lookWant = 0;
  let look = 0;
  let materials = [];
  /** The named parts: the Armature's children that aren't bones. */
  let meshes = [];
  /** Each piece of clothing's own material (part name → [material]), to colour by its slot. */
  let clothes = new Map();

  function build(a) {
    if (body) {
      group.remove(body);
      for (const m of materials) m.dispose();
      mixer.stopAllAction();
    }
    body = SkeletonUtils.clone(models.bodies[a.body] ?? models.bodies.male);
    rest = readRest(body);
    // Each avatar its own copies of the materials it tints, and each piece of clothing its own to repaint.
    const copies = new Map();
    clothes = new Map();
    meshes = body.children[0].children.filter(c => !c.isBone);
    for (const part of meshes) {
      part.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        // Seated, the skinned meshes sit outside the bounds they were measured in.
        o.frustumCulled = false;
        const name = o.material.name;
        if (name === 'skin' || name === 'hair') {
          if (!copies.has(o.material)) copies.set(o.material, o.material.clone());
          o.material = copies.get(o.material);
        } else if (STYLES.includes(name)) {
          o.material = o.material.clone();
          clothes.set(part.name, [...(clothes.get(part.name) ?? []), o.material]);
        }
      });
    }
    materials = [...copies.values(), ...[...clothes.values()].flat()];
    group.add(body);
    mixer = new THREE.AnimationMixer(body);
    current = null;
    view.play(clipName, { fade: 0 });
  }

  const view = {
    group,
    /** Where the name tag and emote bubbles go, in the group's space (seated). */
    headTop: 1.45,
    avatar: null,
    update(a) {
      if (!body || a.body !== view.avatar?.body) build(a);
      view.avatar = a;
      const parts = visibleParts(a, { self });
      for (const part of meshes) part.visible = parts.has(part.name);
      const { tints } = models.manifest;
      for (const m of materials) {
        if (m.name === 'skin') m.color.copy(tint(SKIN_TONES[a.skin], tints.skin));
        else if (m.name === 'hair') m.color.copy(tint(HAIR_COLORS[a.hairColor], tints.hair));
      }
      for (const [part, list] of clothes) {
        if (!parts.has(part)) continue;
        for (const m of list) {
          const map = outfitTexture(models.manifest, m.name, slotColor(part, a));
          if (map && m.map !== map) {
            m.map = map;
            m.needsUpdate = true;
          }
        }
      }
    },
    /** Cross-fades to clip `name`, starting somewhere random in a loop so a table doesn't breathe in step. */
    play(name, { fade = 0.3 } = {}) {
      clipName = name;
      if (!mixer) return;
      const clip = models.clips.get(name);
      if (!clip || current?.getClip() === clip) return;
      const action = mixer.clipAction(clip);
      action.reset();
      if (/Loop/.test(name)) action.time = Math.random() * clip.duration;
      action.play();
      if (current) current.crossFadeTo(action, fade, false);
      current = action;
    },
    /** Holds a card up in the right hand (or puts the hand back down). */
    hold(on) {
      holding = on ? 1 : 0;
    },
    /** Plays a gesture (GESTURES: an emote, or `lay`); a second of the same restarts it. */
    gesture(name) {
      if (!GESTURES[name]) return;
      gestures = gestures.filter(g => g.name !== name);
      gestures.push({ name, t: 0 });
    },
    /** Turns the head toward `yaw` radians from straight ahead (left is +). */
    lookToward(yaw) {
      lookWant = THREE.MathUtils.clamp(yaw, -1.3, 1.3);
    },
    /** Where a held card sits: the right hand's knuckles, in world space. */
    /** The middle of the right palm (world): between the wrist and the knuckles. */
    handPosition(out) {
      if (!body) return group.getWorldPosition(out);
      body.getObjectByName('hand_r').getWorldPosition(out);
      return out.lerp(body.getObjectByName('middle_01_r').getWorldPosition(_eye), 0.6);
    },
    /** The right hand's middle knuckle (world): the way the fingers point from the palm. */
    knucklePosition(out) {
      return (body?.getObjectByName('middle_01_r') ?? group).getWorldPosition(out);
    },
    /** Between the eyes (world), roughly. */
    eyePosition(out) {
      if (!body) return group.getWorldPosition(out);
      return body.getObjectByName('Head').getWorldPosition(out).add(_eye.set(0, 0.09, 0));
    },
    tick(dt) {
      if (!mixer) return;
      resetPose(rest);
      mixer.update(dt);
      held += (holding - held) * Math.min(1, dt * 6);
      look += (lookWant - look) * Math.min(1, dt * 4);
      applyLayers(rest, group, [{ bone: 'neck_01', axis: UP, angle: look * 0.4 }, { bone: 'Head', axis: UP, angle: look * 0.6 }], 1);
      applyLayers(rest, group, self ? HOLD_SELF : HOLD, held);
      for (const g of gestures) {
        g.t += dt;
        const { seconds, layers } = GESTURES[g.name];
        applyLayers(rest, group, layers(g.t), envelope(g.t, seconds));
      }
      gestures = gestures.filter(g => g.t < GESTURES[g.name].seconds);
    },
    dispose() {
      mixer?.stopAllAction();
      for (const m of materials) m.dispose();
    },
  };
  view.update(avatar);
  return view;
}
