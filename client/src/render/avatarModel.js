import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { HAIR_COLORS, SKIN_TONES } from '../../../shared/avatar.js';
import { outfitTexture } from './models.js';

// A real avatar: a copy of one body (every part on one skeleton) showing the
// parts the avatar picked, its skin and hair tinted, its outfit's colour
// picture, and its own animation mixer. Same interface the stand-in had:
// `group`, `headTop`, `update(avatar)`, `dispose()`, plus `play(clip)` and `tick(dt)`.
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
const HEAD_PARTS = ['head', 'eyes', 'eyebrows', 'hood', 'beard', 'hair-buzzed', 'hair-buzzed-f', 'hair-parted', 'hair-long', 'hair-buns'];

function tint(hex, base) {
  const want = new THREE.Color(hex);
  const have = new THREE.Color().setRGB(base[0], base[1], base[2], THREE.SRGBColorSpace);
  return new THREE.Color(want.r / have.r, want.g / have.g, want.b / have.b);
}

/** Which named meshes an avatar shows. */
export function visibleParts(a, { self = false } = {}) {
  const parts = new Set(['head', 'eyes', 'eyebrows', `${a.outfit}-body`, `${a.outfit}-arms`, `${a.outfit}-legs`, `${a.outfit}-feet`]);
  if (a.outfit === 'ranger') parts.add('ranger-pauldrons');
  if (a.hood) parts.add('hood');
  // Under a hood, hair would poke through it.
  else if (a.hair !== 'none') parts.add(`hair-${a.hair}`);
  if (a.beard) parts.add('beard');
  if (self) for (const p of HEAD_PARTS) parts.delete(p);
  return parts;
}

export function createAvatar(models, avatar, { self = false } = {}) {
  const group = new THREE.Group();
  let body = null;
  let mixer = null;
  let current = null;
  let shown = null;
  let materials = [];
  /** The named parts: the Armature's children that aren't bones. */
  let meshes = [];

  function build(a) {
    if (body) {
      group.remove(body);
      for (const m of materials) m.dispose();
      mixer.stopAllAction();
    }
    body = SkeletonUtils.clone(models.bodies[a.body] ?? models.bodies.male);
    // Each avatar its own copies of the materials it tints or repaints.
    const copies = new Map();
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      // Seated, the skinned meshes sit outside the bounds they were measured in.
      o.frustumCulled = false;
      const name = o.material.name;
      if (['skin', 'hair', 'peasant', 'ranger'].includes(name)) {
        if (!copies.has(o.material)) copies.set(o.material, o.material.clone());
        o.material = copies.get(o.material);
      }
    });
    materials = [...copies.values()];
    meshes = body.children[0].children.filter(c => !c.isBone);
    group.add(body);
    mixer = new THREE.AnimationMixer(body);
    current = null;
    shown = null;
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
        else {
          const map = outfitTexture(models.manifest, m.name, a.outfitColor);
          if (map && m.map !== map) {
            m.map = map;
            m.needsUpdate = true;
          }
        }
      }
      if (shown === null) view.play(CLIPS.sit);
      shown = parts;
    },
    /** Cross-fades to clip `name`, starting somewhere random in a loop so a table doesn't breathe in step. */
    play(name, { fade = 0.3 } = {}) {
      const clip = models.clips.get(name);
      if (!clip || current?.getClip() === clip) return;
      const action = mixer.clipAction(clip);
      action.reset();
      if (/Loop/.test(name)) action.time = Math.random() * clip.duration;
      action.play();
      if (current) current.crossFadeTo(action, fade, false);
      current = action;
    },
    tick(dt) {
      mixer?.update(dt);
    },
    dispose() {
      mixer?.stopAllAction();
      for (const m of materials) m.dispose();
    },
  };
  view.update(avatar);
  return view;
}
