import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { HAIR_COLORS, SKIN_TONES, STYLES } from '../../../shared/avatar.js';
import { GESTURES, HOLD, HOLD_SELF, applyLayers, envelope, readRest, resetPose } from './gestures.js';
import { joinSkinned, shadowShapes } from './mergeStatic.js';
import { outfitTexture, piece, releaseSkeletons } from './models.js';

// A real avatar: a copy of one body (every part on one skeleton) showing the
// parts the avatar picked, its skin and hair tinted, each piece of clothing
// in its slot's colour picture, and its own animation mixer. Seated, it
// breathes and shifts in its chair (Mixamo's seated idle, the user's
// download, 2026-12-10), and now and then fidgets: settles in the chair,
// or has a drink. Emotes with a clip of their own (`act`: waving, a thumbs
// up, cheering, shaking its head, clapping) play it and go back to sitting;
// hand-made poses lie over whatever plays (gestures.js): holding a card,
// laying it down, laughing, and the head turning to look at
// someone.
//
// Tinting: the skin and hair pictures have colour of their own (the
// manifest's `tints`), so the material colour is the tone divided by that:
// on average the picture comes out the chosen tone, with its shading kept.

/**
 * The clips the game plays (the importer ships only the library's clips
 * named in quotes in src/; the Sit_ ones are Mixamo's, scripts/asset-list.js).
 * `seat` is the library's own still sit: the Mixamo clips are seated where it is.
 */
export const CLIPS = {
  sit: 'Sit_Idle',
  seat: 'Sitting_Idle_Loop',
  talk: 'Sitting_Talking_Loop',
  stand: 'Idle_Loop',
  standTalk: 'Idle_Talking_Loop',
};
/** Clips that loop (the rest play once). */
const LOOPS = new Set([CLIPS.sit, CLIPS.seat, CLIPS.talk, CLIPS.stand, CLIPS.standTalk]);
/** Emotes acted out by a clip: which, and for how long (s; a wave repeats). The others are hand-made poses (gestures.js). */
export const EMOTE_CLIPS = {
  wave: { clip: 'Sit_Wave', seconds: 2.6 },
  'thumbs-up': { clip: 'Sit_Thumbs_Up' },
  facepalm: { clip: 'Sit_Disapprove' },
  cheer: { clip: 'Sit_Victory' },
};
/** Everyone agreed: the table applauds. */
export const CLAP = { clip: 'Sit_Clap' };
/** Fidgets while sitting idle, every so often (s): settling in the chair, or a drink (not with a card in hand: it's the same hand). */
const FIDGETS = { every: [14, 32], clips: ['Sit_Shift', 'Sit_Drink'], drink: 'Sit_Drink' };
/** Seconds to blend into a clip and back out of it. */
const BLEND = 0.4;
/** The drink's mug (the props kit's, 0.18 m tall): this much of its size, in the right hand. */
const MUG = { scale: 0.6, height: 0.18 };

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

/** `skinColor` paints the skin a colour of its own (the stand-in orc's green) instead of a skin tone. */
export function createAvatar(models, avatar, { self = false, skinColor = null } = {}) {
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
  /** A clip acted out over the sitting (an emote, a fidget): { action, left (s) }. */
  let acting = null;
  /** The mug in hand while having a drink: { mesh, size, shown (0–1) }. */
  let mug = null;
  /** Seconds to the next fidget. */
  let fidgetIn = FIDGETS.every[0] * Math.random() + FIDGETS.every[0];
  /** The head's turn from straight ahead (radians): wanted and eased. */
  let lookWant = 0;
  let look = 0;
  let materials = [];
  /** The named parts: the Armature's children that aren't bones. */
  let meshes = [];
  /** Each piece of clothing's own material (part name → [material]), to colour by its slot. */
  let clothes = new Map();
  /** The pieces that look alike drawn as one (joinSkinned), for the look it has now. */
  let joined = [];

  function unjoin() {
    for (const m of joined) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    joined = [];
  }

  function build(a) {
    if (body) {
      unjoin();
      group.remove(body);
      for (const m of materials) m.dispose();
      mixer.stopAllAction();
      releaseSkeletons(body);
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
        // Eyes and eyebrows throw no shadow anyone could see.
        o.castShadow = o.material.name !== 'eyes' && !/brow/.test(o.name);
        o.userData.shadow = o.castShadow;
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
    acting = null;
    mug = null;
    view.play(clipName, { fade: 0 });
  }

  /** A drink comes with a mug in the right hand, upright as it starts, then going wherever the hand goes (up to the mouth and back). */
  function drink(dt) {
    const drinking = acting?.name === FIDGETS.drink;
    if (drinking && !mug) {
      const hand = body.getObjectByName('hand_r');
      group.updateMatrixWorld(true);
      const mesh = piece(models.kits.props, 'Mug');
      const turn = hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(group.getWorldQuaternion(new THREE.Quaternion()));
      const base = view.handPosition(new THREE.Vector3()).add(_eye.set(0, -MUG.height * MUG.scale / 2, 0));
      hand.add(mesh);
      mesh.quaternion.copy(turn);
      mesh.position.copy(hand.worldToLocal(base));
      mug = { mesh, size: MUG.scale / hand.getWorldScale(_eye).x, shown: 0 };
    }
    if (!mug) return;
    mug.shown = THREE.MathUtils.clamp(mug.shown + (drinking ? dt : -dt) * 4, 0, 1);
    mug.mesh.scale.setScalar(Math.max(0.001, mug.shown * mug.size));
    if (!drinking && mug.shown === 0) {
      mug.mesh.removeFromParent();
      mug = null;
    }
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
        if (m.name === 'skin') m.color.copy(tint(skinColor ?? SKIN_TONES[a.skin], tints.skin));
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
      // Fewer draws (M5's budget): what's shown, alike pieces as one.
      unjoin();
      const shown = [];
      for (const part of meshes) {
        const on = parts.has(part.name);
        part.visible = on;
        part.traverse((o) => {
          if (!o.isSkinnedMesh) return;
          // Hidden by the last join (a part's own visibility is whether it's worn).
          if (o !== part) o.visible = true;
          o.castShadow = o.userData.shadow;
          if (on) shown.push(o);
        });
      }
      // Alike: the same kind of material (tinted the same) with the same picture.
      // Clothes have a material each, but the same style in the same colour is one picture.
      group.updateMatrixWorld(true);
      // The shadow first, from the pieces as they are; then the pieces that look alike as one.
      joined = [...shadowShapes(shown), ...joinSkinned(shown, o => `${o.material.name}|${o.material.map?.uuid}`)];
    },
    /**
     * Cross-fades to clip `name`, starting somewhere random in a loop so a
     * table doesn't breathe in step. `once`: play it through and hold its
     * last frame (falling down in a fight).
     */
    play(name, { fade = 0.3, once = false } = {}) {
      clipName = name;
      // Acting something out: it goes back to this when it's done.
      if (!mixer || acting) return;
      const clip = models.clips.get(name);
      if (!clip || current?.getClip() === clip) return;
      const action = mixer.clipAction(clip);
      action.reset();
      action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = once;
      if (LOOPS.has(name)) action.time = Math.random() * clip.duration;
      action.play();
      if (current) current.crossFadeTo(action, fade, false);
      current = action;
    },
    /** Acts out clip `clip` (EMOTE_CLIPS, CLAP) over `seconds` (its length; longer repeats it), then goes back to sitting (or whatever `play` last asked for). How long that takes (s). */
    act({ clip: name, seconds }) {
      const clip = models.clips.get(name);
      if (!mixer || !clip) return 0;
      const action = mixer.clipAction(clip);
      action.reset();
      action.setLoop(seconds > clip.duration ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      action.clampWhenFinished = true;
      action.play();
      const from = acting?.action ?? current;
      if (from && from !== action) from.crossFadeTo(action, BLEND, false);
      acting = { action, left: seconds ?? clip.duration, name };
      return acting.left;
    },
    /** Holds a card up in the right hand (or puts the hand back down). */
    hold(on) {
      holding = on ? 1 : 0;
    },
    /** Plays a gesture (GESTURES: an emote, or `lay`); a second of the same restarts it. How long it takes (s). */
    gesture(name) {
      if (!GESTURES[name]) return 0;
      gestures = gestures.filter(g => g.name !== name);
      gestures.push({ name, t: 0 });
      return GESTURES[name].seconds;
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
      if (acting) {
        acting.left -= dt;
        // Back to sitting (or talking) as it ends.
        if (acting.left <= BLEND) {
          const back = mixer.clipAction(models.clips.get(clipName));
          back.reset();
          back.setLoop(THREE.LoopRepeat, Infinity);
          back.clampWhenFinished = false;
          back.time = Math.random() * back.getClip().duration;
          back.play();
          acting.action.crossFadeTo(back, BLEND, false);
          current = back;
          acting = null;
        }
      } else if (!self && clipName === CLIPS.sit && !gestures.length) {
        fidgetIn -= dt;
        if (fidgetIn <= 0) {
          fidgetIn = FIDGETS.every[0] + Math.random() * (FIDGETS.every[1] - FIDGETS.every[0]);
          const choices = FIDGETS.clips.filter(c => !(holding && c === FIDGETS.drink));
          view.act({ clip: choices[Math.floor(Math.random() * choices.length)] });
        }
      }
      resetPose(rest);
      mixer.update(dt);
      // A clip's arms are its own: the card goes where its hand does.
      held += ((acting ? 0 : holding) - held) * Math.min(1, dt * 6);
      drink(dt);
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
      unjoin();
      if (body) releaseSkeletons(body);
    },
  };
  view.update(avatar);
  return view;
}
