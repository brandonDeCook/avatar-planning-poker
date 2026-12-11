// Imports the models the game uses (scripts/asset-list.js) from the raw packs
// in art/raw/ into public/models/, ready for Three.js:
//
//   characters/<body>.glb   one skeleton and every part that fits it, each a
//                           mesh named by its key (head, hair-long, ranger-body, ...)
//   textures/<outfit>-<n>.webp   the outfits' other colours
//   anims/ual.glb           the clips the client names, on a bare skeleton
//   anims/mixamo.glb        the user's Mixamo clips, moved onto that skeleton (retarget.js)
//   anims/battle.glb        the monster fight's Mixamo clips, the same way
//   props.glb, village.glb, nature.glb   static pieces, each a root node named by its key
//   manifest.json           keys, sizes, clips; the client and tests read it
//
// Every part keeps its own bind matrices but moves the body's shared bones,
// so a hairstyle made on one skeleton sits on the other's head. Clips keep
// rotations only (plus the pelvis's height), so the animation library's
// mannequin doesn't stretch our bodies to its proportions. Normal and
// roughness maps are dropped (the look is soft and flat; a third of the
// download), colour pictures shrunk and stored as WebP, meshes quantized.
// The output is committed, so builds need nothing outside git.
//
// Usage: npm run import-assets [-- <art/raw folder>] [--mixamo] [--monsters]
// (--mixamo, --monsters: only those again, into the models already there)

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, mergeDocuments, prune, quantize, resample, simplify, textureCompress, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { retarget } from './retarget.js';
import { ANIMS, BATTLE_MIXAMO, BODIES, MIXAMO, MONSTER_FILES, HAIRSTYLES, NATURE_PIECES, OUTFIT_TEXTURES, PROP_PIECES, VILLAGE_PIECES } from './asset-list.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const ARGS = process.argv.slice(2);
const RAW = resolve(ARGS.find(a => !a.startsWith('--')) ?? join(REPO, 'art', 'raw'));
const ONLY_MIXAMO = ARGS.includes('--mixamo');
const ONLY_MONSTERS = ARGS.includes('--monsters');
const OUT = resolve(HERE, '..', 'public', 'models');
const SRC = resolve(HERE, '..', 'src');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** Bones whose skin is the head: the rest of a full body is cut away. */
const HEAD_BONES = new Set(['Head', 'neck_01']);
/** Pixels a side, at most. */
const TEXTURE_SIZE = { character: 1024, hair: 512, scene: 512, monster: 1024 };

const round = v => Math.round(v * 100) / 100;
const size = ({ min, max }) => [0, 1, 2].map(i => round(max[i] - min[i]));
// A 1×1 grey picture for one a model names that the pack doesn't have.
const BLANK = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#808080' } }).png().toBuffer();

/** Every picture in a pack (its first folder under art/raw/), by file name. */
const pictures = new Map();
function findPicture(pack, name) {
  if (!pictures.has(pack)) {
    const found = new Map();
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.png$/i.test(entry.name) && !found.has(entry.name)) found.set(entry.name, path);
      }
    };
    walk(join(RAW, pack));
    pictures.set(pack, found);
  }
  const found = pictures.get(pack);
  return found.get(name) ?? found.get(name.replace(/_png\.png$/, '.png'));
}

/**
 * A .gltf with only its colour pictures. Some files name pictures that sit
 * elsewhere in the pack, or under a slightly different name (`_png.png`).
 */
async function load(rel) {
  const file = join(RAW, rel);
  if (!existsSync(file)) throw new Error(`Missing ${rel}: download the packs into ${RAW} (docs/assets.md)`);
  if (file.endsWith('.glb')) return io.read(file);
  const dir = dirname(file);
  const json = JSON.parse(readFileSync(file, 'utf8'));
  for (const m of json.materials ?? []) {
    delete m.normalTexture;
    delete m.occlusionTexture;
    delete m.emissiveTexture;
    if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.metallicRoughnessTexture;
    if (m.extensions) delete m.extensions.KHR_materials_specular;
  }
  const used = new Set((json.materials ?? []).map(m => m.pbrMetallicRoughness?.baseColorTexture?.index).filter(i => i !== undefined).map(i => json.textures[i].source));
  const resources = {};
  for (const b of json.buffers) resources[b.uri] = new Uint8Array(readFileSync(join(dir, decodeURIComponent(b.uri))));
  (json.images ?? []).forEach((image, i) => {
    const name = decodeURIComponent(image.uri);
    const path = existsSync(join(dir, name)) ? join(dir, name) : used.has(i) ? findPicture(rel.split('/')[0], basename(name)) : null;
    if (!path && used.has(i)) console.warn(`  ${rel}: no picture ${name}`);
    resources[image.uri] = path ? new Uint8Array(readFileSync(path)) : BLANK;
  });
  const doc = await io.readJSON({ json, resources });
  for (const m of doc.getRoot().listMaterials()) m.setMetallicFactor(0).setRoughnessFactor(1);
  await doc.transform(prune());
  return doc;
}

async function write(doc, file, { whole = false } = {}) {
  await doc.transform(quantize({ quantizationVolume: whole ? 'scene' : 'mesh', quantizePosition: 16, quantizeTexcoord: 16 }));
  const bytes = await io.writeBinary(doc);
  mkdirSync(dirname(join(OUT, file)), { recursive: true });
  writeFileSync(join(OUT, file), bytes);
  return bytes.byteLength;
}

async function shrink(doc, px) {
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [px, px], quality: 82 }));
}

/** Drops every triangle of `primitive` not wholly skinned to HEAD_BONES. */
function keepHead(primitive, joints) {
  const J = primitive.getAttribute('JOINTS_0');
  const W = primitive.getAttribute('WEIGHTS_0');
  const indices = primitive.getIndices();
  const head = [];
  const j = [];
  const w = [];
  for (let v = 0; v < J.getCount(); v++) {
    J.getElement(v, j);
    W.getElement(v, w);
    const top = w.indexOf(Math.max(...w));
    head[v] = HEAD_BONES.has(joints[j[top]].getName());
  }
  const kept = [];
  const tri = indices.getArray();
  for (let i = 0; i < tri.length; i += 3) {
    if (head[tri[i]] && head[tri[i + 1]] && head[tri[i + 2]]) kept.push(tri[i], tri[i + 1], tri[i + 2]);
  }
  indices.setArray(new Uint32Array(kept));
  compactPrimitive(primitive);
}

/** Material names the client looks for: skin is tinted, hair is tinted, outfits swap pictures. */
function materialName(name) {
  if (/Superhero|Regular_(Male|Female)/i.test(name)) return 'skin';
  if (/Hair/i.test(name)) return 'hair';
  if (/Eye/i.test(name)) return 'eyes';
  const style = /Peasant|Ranger|Knight|Noble|Wizard/i.exec(name);
  return style ? style[0].toLowerCase() : name;
}

/** A picture's main colour (its mean) and its accent (the mean of its most saturated tenth), as hex. */
async function swatchColours(path) {
  const { data, info } = await sharp(path).resize(96, 96).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = [];
  for (let i = 0; i < info.width * info.height * 3; i += 3) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    px.push({ rgb: [r, g, b], sat: max ? (max - min) / max : 0, bright: max });
  }
  const mean = list => list.reduce((s, p) => s.map((v, c) => v + p.rgb[c]), [0, 0, 0]).map(v => v / list.length);
  const hex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const vivid = px.filter(p => p.bright > 60).sort((a, b) => b.sat - a.sat).slice(0, Math.ceil(px.length / 10));
  return [hex(mean(px)), hex(mean(vivid))];
}

/** The mean colour of a picture's opaque, mid-bright pixels: the tint maths' base (avatarModel.js). */
async function meanColour(path) {
  const { data, info } = await sharp(path).resize(128, 128).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < info.width * info.height * 4; i += 4) {
    const l = (data[i] + data[i + 1] + data[i + 2]) / 3;
    if (data[i + 3] < 200 || l < 50 || l > 245) continue;
    for (let c = 0; c < 3; c++) sum[c] += data[i + c];
    n++;
  }
  return sum.map(s => round(s / n / 255));
}

/**
 * One body: the skeleton's file (its meshes dropped), then every part
 * merged in, its mesh moved under the Armature and its skin pointed at the
 * same bones (keeping its own bind matrices).
 */
async function buildBody(key, entry) {
  // Load with the joints still on their own copies; repoint them, then drop the copies.
  const doc = await load(entry.skeleton);
  const root = doc.getRoot();
  const armature = root.listScenes()[0].listChildren()[0];
  for (const node of armature.listChildren()) if (node.getMesh()) node.dispose();
  const bones = new Map();
  armature.traverse(n => !n.getMesh() && bones.set(n.getName(), n));
  const meshes = {};

  async function add(rel, pick) {
    const part = await load(rel);
    const source = part.getRoot().listScenes()[0];
    const scene = mergeDocuments(doc, part).get(source);
    const theirs = scene.listChildren()[0];
    for (const node of theirs.listChildren()) {
      if (!node.getMesh()) continue;
      const name = pick(node);
      if (!name) continue;
      if (name === 'head') for (const p of node.getMesh().listPrimitives()) keepHead(p, node.getSkin().listJoints());
      const skin = node.getSkin();
      const joints = skin.listJoints();
      for (const joint of joints) skin.removeJoint(joint);
      for (const joint of joints) {
        const bone = bones.get(joint.getName());
        if (!bone) throw new Error(`${rel}: bone ${joint.getName()} isn't on the ${key} skeleton`);
        skin.addJoint(bone);
      }
      skin.setSkeleton(null);
      node.setName(name);
      node.getMesh().setName(name);
      for (const p of node.getMesh().listPrimitives()) {
        const m = p.getMaterial();
        if (m) m.setName(materialName(m.getName()));
      }
      theirs.removeChild(node);
      armature.addChild(node);
      meshes[name] = { triangles: node.getMesh().listPrimitives().reduce((n, p) => n + p.getIndices().getCount() / 3, 0) };
    }
    const extra = [];
    scene.traverse(node => extra.push(node));
    for (const node of extra) node.dispose();
    scene.dispose();
  }

  await add(entry.head, (node) => {
    const material = node.getMesh().listPrimitives()[0].getMaterial()?.getName() ?? '';
    if (/Eye/i.test(material)) return 'eyes';
    if (/Hair/i.test(material)) return 'eyebrows';
    return 'head';
  });
  for (const [name, rel] of Object.entries(entry.parts)) await add(rel, () => name);
  for (const [name, rel] of Object.entries(HAIRSTYLES)) await add(rel, () => name);

  await doc.transform(prune({ keepLeaves: true }), dedup(), unpartition());
  await shrink(doc, TEXTURE_SIZE.character);
  const [w, h, d] = size(getBounds(root.listScenes()[0]));
  const bytes = await write(doc, `characters/${key}.glb`, { whole: true });
  return { file: `characters/${key}.glb`, height: h, width: w, depth: d, meshes, bytes };
}

/** Every name in quotes in the client's code: a clip named nowhere is never played, so isn't shipped. */
function clipsInUse() {
  const names = new Set();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (path.endsWith('.js')) for (const [, name] of readFileSync(path, 'utf8').matchAll(/["'`]([A-Za-z0-9_-]+)["'`]/g)) names.add(name);
    }
  };
  walk(SRC);
  return names;
}

/** The clips on a bare skeleton: rotations only, and the pelvis's position (sitting lowers it). */
async function importAnims(rel) {
  const doc = await load(rel);
  const root = doc.getRoot();
  for (const node of root.listNodes()) node.setMesh(null).setSkin(null);
  const used = clipsInUse();
  for (const clip of root.listAnimations()) {
    if (!used.has(clip.getName())) {
      // Its samplers too, or their keyframes stay behind (prune keeps anything still pointed at).
      for (const sampler of clip.listSamplers()) sampler.dispose();
      clip.dispose();
      continue;
    }
    for (const channel of clip.listChannels()) {
      const path = channel.getTargetPath();
      const bone = channel.getTargetNode()?.getName();
      if (path === 'rotation' || (path === 'translation' && bone === 'pelvis')) continue;
      channel.getSampler().dispose();
      channel.dispose();
    }
  }
  for (const skin of root.listSkins()) skin.dispose();
  await doc.transform(prune({ keepLeaves: true }), resample(), dedup(), unpartition());
  const clips = {};
  for (const clip of root.listAnimations()) {
    const times = clip.listSamplers().map(s => s.getInput().getMax([])[0]);
    clips[clip.getName()] = { seconds: round(Math.max(...times)) };
  }
  const bytes = await write(doc, 'anims/ual.glb');
  return { file: 'anims/ual.glb', clips, bytes };
}

/** The bones a seated body's legs hang from: a standing clip (`upper`) gets these from Sit_Idle. */
const LOWER = /^(pelvis|thigh|calf|foot|ball)/;
/** Bones at the tips: nothing hangs off them, so their turns move nothing. */
const LEAF = /_leaf_/;
const arrayBuffer = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

/** `clip` from `from` seconds to `to`, starting at 0. */
function trim(clip, from = 0, to = clip.duration) {
  for (const track of clip.tracks) {
    const size = track.getValueSize();
    const first = Math.max(0, track.times.findIndex(t => t >= from));
    const end = track.times.findLastIndex(t => t <= to) + 1;
    track.times = track.times.slice(first, end).map(t => t - from);
    track.values = track.values.slice(first * size, end * size);
  }
  clip.duration = Math.min(to, clip.duration) - from;
  return clip;
}

/**
 * The user's Mixamo clips (asset-list.js MIXAMO) on our skeleton, into
 * anims/`out`.glb. Each starts with its pelvis where our own sitting clip has
 * it (Mixamo's chairs differ a little in height, and don't push the hips back
 * onto the seat), and moves from there. `standing`: where (and facing the way)
 * the library's standing idle has it instead.
 */
async function importMixamo(list, { out = 'mixamo', standing = false } = {}) {
  const ual = await new Promise((done, fail) => new GLTFLoader().parse(arrayBuffer(readFileSync(join(OUT, 'anims/ual.glb'))), '', done, fail));
  const target = ual.scene;
  const base = ual.animations.find(c => c.name === (standing ? 'Idle_Loop' : 'Sitting_Idle_Loop'));
  const seat = base.tracks.find(t => t.name === 'pelvis.position').values.slice(0, 3);
  const made = new Map();
  /** The clip each one turns to face the way of. */
  const facing = () => (standing ? base : made.get('Sit_Idle'));
  for (const [name, { file, from, to, upper = false }] of Object.entries(list)) {
    const path = join(RAW, file);
    if (!existsSync(path)) throw new Error(`Missing ${file}: put the Mixamo downloads in ${join(RAW, 'mixamo')} (docs/assets.md)`);
    const source = new FBXLoader().parse(arrayBuffer(readFileSync(path)), '');
    const clip = trim(retarget({ source, clip: source.animations[0], target, name }), from, to);
    const track = n => clip.tracks.find(t => t.name === n);
    clip.tracks = clip.tracks.filter(t => !LEAF.test(t.name));
    const moved = track('pelvis.position').values;
    const shift = [0, 1, 2].map(i => seat[i] - moved[i]);
    for (let i = 0; i < moved.length; i++) moved[i] += shift[i % 3];
    // Standing, they fight on the spot: the hips keep their height, not the steps forward (a lunge would snap back as the clip ends).
    if (standing) for (let i = 0; i < moved.length; i++) if (i % 3 < 2) moved[i] = seat[i % 3];
    // Facing the table, as Sit_Idle does: the drink walks in and turns round to sit down. (Up is the pelvis's parent's z.)
    const idle = facing();
    if (idle) {
      const turns = track('pelvis.quaternion').values;
      const want = new THREE.Quaternion().fromArray(idle.tracks.find(t => t.name === 'pelvis.quaternion').values);
      const off = want.multiply(new THREE.Quaternion().fromArray(turns).invert());
      const yaw = new THREE.Quaternion(0, 0, off.z, off.w).normalize();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const at = new THREE.Vector3().fromArray(seat);
      for (let k = 0; k < turns.length / 4; k++) {
        yaw.clone().multiply(q.fromArray(turns, k * 4)).toArray(turns, k * 4);
        p.fromArray(moved, k * 3).sub(at).applyQuaternion(yaw).add(at).toArray(moved, k * 3);
      }
    }
    if (upper) {
      // Waist up from the clip, upright as it stands; the legs (and the hips' tilt) from sitting.
      const base = made.get('Sit_Idle');
      const sitting = new THREE.Quaternion().fromArray(base.tracks.find(t => t.name === 'pelvis.quaternion').values);
      const pelvis = track('pelvis.quaternion');
      const spine = track('spine_01.quaternion');
      const q = new THREE.Quaternion();
      for (let k = 0; k < spine.times.length; k++) {
        q.fromArray(pelvis.values, k * 4).multiply(new THREE.Quaternion().fromArray(spine.values, k * 4));
        sitting.clone().invert().multiply(q).toArray(spine.values, k * 4);
      }
      clip.tracks = clip.tracks.filter(t => !LOWER.test(t.name));
      for (const still of base.tracks.filter(t => LOWER.test(t.name))) {
        const size = still.getValueSize();
        clip.tracks.push(new still.constructor(still.name, [0, clip.duration], [...still.values.slice(0, size), ...still.values.slice(0, size)]));
      }
    }
    made.set(name, clip);
  }

  // A bare node per bone, and each clip's tracks on them.
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('mixamo');
  doc.getRoot().setDefaultScene(scene);
  const nodes = new Map();
  const node = (bone) => {
    if (!nodes.has(bone)) {
      nodes.set(bone, doc.createNode(bone));
      scene.addChild(nodes.get(bone));
    }
    return nodes.get(bone);
  };
  for (const clip of made.values()) {
    const animation = doc.createAnimation(clip.name);
    for (const t of clip.tracks) {
      const [bone, property] = t.name.split('.');
      const turn = property === 'quaternion';
      // Turns as normalized 16-bit numbers (glTF allows it for rotations): half the size, and no one can see the difference.
      const output = doc.createAccessor().setType(turn ? 'VEC4' : 'VEC3').setBuffer(buffer)
        .setArray(turn ? Int16Array.from(t.values, v => Math.round(Math.max(-1, Math.min(1, v)) * 32767)) : new Float32Array(t.values))
        .setNormalized(turn);
      const sampler = doc.createAnimationSampler()
        .setInput(doc.createAccessor().setType('SCALAR').setArray(new Float32Array(t.times)).setBuffer(buffer))
        .setOutput(output)
        .setInterpolation('LINEAR');
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel()
        .setTargetNode(node(bone)).setTargetPath(property === 'quaternion' ? 'rotation' : 'translation').setSampler(sampler));
    }
  }
  await doc.transform(resample(), dedup(), prune({ keepLeaves: true }));
  const bytes = await io.writeBinary(doc);
  writeFileSync(join(OUT, `anims/${out}.glb`), bytes);
  const clips = Object.fromEntries([...made.values()].map(c => [c.name, { seconds: round(c.duration) }]));
  return { file: `anims/${out}.glb`, clips, bytes: bytes.byteLength };
}

/** Many static pieces in one .glb, each a root node named by its key. */
async function importGroup(name, list) {
  const group = new Document();
  group.createBuffer();
  const scene = group.createScene(name);
  group.getRoot().setDefaultScene(scene);
  const pieces = {};
  for (const [key, rel] of Object.entries(list)) {
    const doc = await load(rel);
    const source = doc.getRoot().listScenes()[0];
    pieces[key] = { size: size(getBounds(source)) };
    const copy = mergeDocuments(group, doc).get(source);
    const node = group.createNode(key);
    for (const child of copy.listChildren()) node.addChild(child);
    scene.addChild(node);
    copy.dispose();
  }
  await group.transform(unpartition(), dedup(), prune({ keepLeaves: true }));
  await shrink(group, TEXTURE_SIZE.scene);
  const bytes = await write(group, `${name}.glb`);
  return { file: `${name}.glb`, pieces, bytes };
}

/** Each monster as it comes (it has its own skeleton and clips), its clips' armature prefix dropped. */
/**
 * The monsters (asset-list.js MONSTER_FILES), each cut down to one small file:
 * see there for what's kept. A Mixamo clip that isn't downloaded yet is left
 * out (the client makes do without it), with a warning.
 */
async function importMonsters(list) {
  const out = {};
  mkdirSync(join(OUT, 'monsters'), { recursive: true });
  for (const [key, entry] of Object.entries(list)) {
    const doc = await load(entry.file);
    const root = doc.getRoot();
    if (entry.keep) {
      for (const node of root.listNodes()) {
        const mesh = node.getMesh();
        if (mesh && !entry.keep.includes(node.getName())) {
          node.dispose();
          mesh.dispose();
        }
      }
    }
    if (entry.mixamo) await addMixamoClips(doc, entry);
    for (const clip of root.listAnimations()) clip.setName(clip.getName().replace(/^.*\|/, ''));
    for (const material of root.listMaterials()) {
      // Flat colours for what the maps did: matte, not metal.
      material.getMetallicRoughnessTexture()?.dispose();
      material.getOcclusionTexture()?.dispose();
      material.setMetallicFactor(0).setRoughnessFactor(0.8);
      if (entry.skin) material.getBaseColorTexture().setImage(readFileSync(join(RAW, entry.skin))).setMimeType('image/png');
    }
    const size = TEXTURE_SIZE.monster;
    await doc.transform(
      prune(),
      ...(entry.simplify ? [weld(), simplify({ simplifier: MeshoptSimplifier, ratio: entry.simplify, error: 0.01 })] : []),
      // Keys a big, slow monster's swing doesn't miss.
      resample({ tolerance: 0.002 }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, slots: /^baseColor/, resize: [size, size] }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, slots: /^(normal|emissive)/, resize: [size / 2, size / 2] }),
      dedup(),
      prune(),
      quantize(),
    );
    const clips = Object.fromEntries(root.listAnimations().map(clip => [clip.getName(), round(Math.max(...clip.listSamplers().map(s => s.getInput().getMax([])[0])))]));
    const triangles = root.listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    const bytes = await io.writeBinary(doc);
    writeFileSync(join(OUT, `monsters/${key}.glb`), bytes);
    out[key] = { file: `monsters/${key}.glb`, clips, triangles, bytes: bytes.byteLength };
  }
  return out;
}

/**
 * Lifts (or lowers) a clip moved onto another rig so its feet start on the
 * floor where the rig's own rest pose has them: Mixamo's hips sit lower for
 * its legs than the orc's do for his, which sank his feet into the floor.
 * The whole clip moves together, so a fall still ends on the floor.
 */
function plantFeet(scene, clip, hipsName, name) {
  const rig = scene.clone(true);
  const feet = [];
  rig.traverse((o) => {
    if (/Foot|Toe/.test(o.name) && o.isBone) feet.push(o);
  });
  const lowest = () => {
    rig.updateMatrixWorld(true);
    return Math.min(...feet.map(f => f.getWorldPosition(new THREE.Vector3()).y));
  };
  const rest = lowest();
  const mixer = new THREE.AnimationMixer(rig);
  mixer.clipAction(clip).play();
  mixer.setTime(0);
  const lift = rest - lowest();
  const track = clip.tracks.find(t => t.name === `${hipsName}.position`);
  const hips = rig.getObjectByName(hipsName);
  // The lift is straight up in the world; the track is in the hips' parent's space.
  const up = new THREE.Vector3(0, lift, 0);
  const parentScale = hips.parent.getWorldScale(new THREE.Vector3());
  up.applyQuaternion(hips.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).divide(parentScale);
  for (let i = 0; i < track.values.length; i += 3) {
    track.values[i] += up.x;
    track.values[i + 1] += up.y;
    track.values[i + 2] += up.z;
  }
  console.log(`  ${name}: feet ${lift >= 0 ? 'up' : 'down'} ${Math.abs(lift * 100).toFixed(1)} cm`);
}

/** `entry.mixamo`'s clips moved onto the monster's own rig (`entry.bones`), added to `doc` as animations of its bones. */
async function addMixamoClips(doc, entry) {
  // The rig, for three.js to pose: the file without its pictures (Node can't decode them).
  const bare = await load(entry.file);
  for (const texture of bare.getRoot().listTextures()) texture.dispose();
  const bytes = Buffer.from(await io.writeBinary(bare));
  const gltf = await new Promise((done, fail) => new GLTFLoader().parse(arrayBuffer(bytes), '', done, fail));
  const { hips, aim, map } = entry.bones;
  const nodes = new Map(doc.getRoot().listNodes().map(n => [n.getName(), n]));
  const buffer = doc.getRoot().listBuffers()[0];
  for (const [name, file] of Object.entries(entry.mixamo)) {
    const path = join(RAW, file);
    if (!existsSync(path)) {
      console.warn(`  (no ${file}: ${name} left out)`);
      continue;
    }
    const source = new FBXLoader().parse(arrayBuffer(readFileSync(path)), '');
    const clip = retarget({ source, clip: source.animations[0], target: gltf.scene, name, map, aim, hips, inPlace: true });
    plantFeet(gltf.scene, clip, hips, name);
    const animation = doc.createAnimation(name);
    for (const t of clip.tracks.filter(t => !LEAF.test(t.name))) {
      const [bone, property] = t.name.split('.');
      const turn = property === 'quaternion';
      const sampler = doc.createAnimationSampler()
        .setInput(doc.createAccessor().setType('SCALAR').setArray(new Float32Array(t.times)).setBuffer(buffer))
        .setOutput(doc.createAccessor().setType(turn ? 'VEC4' : 'VEC3').setArray(new Float32Array(t.values)).setBuffer(buffer))
        .setInterpolation('LINEAR');
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel()
        .setTargetNode(nodes.get(bone)).setTargetPath(turn ? 'rotation' : 'translation').setSampler(sampler));
    }
  }
}

async function importOutfitTextures() {
  const out = {};
  mkdirSync(join(OUT, 'textures'), { recursive: true });
  for (const [outfit, files] of Object.entries(OUTFIT_TEXTURES)) {
    out[outfit] = [];
    for (const [i, rel] of files.entries()) {
      const file = `textures/${outfit}-${i}.webp`;
      const bytes = await sharp(join(RAW, rel)).resize(TEXTURE_SIZE.character, TEXTURE_SIZE.character).webp({ quality: 82 }).toBuffer();
      writeFileSync(join(OUT, file), bytes);
      // Its main colour and its accent, for its swatch in the avatar picker.
      const swatch = await swatchColours(join(RAW, rel));
      out[outfit].push({ file, swatch, bytes: bytes.byteLength });
    }
  }
  return out;
}

if (!existsSync(RAW)) throw new Error(`No ${RAW}: download the packs there (docs/assets.md)`);
if (ONLY_MONSTERS) {
  const manifest = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'));
  manifest.monsters = await importMonsters(MONSTER_FILES);
  writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`monsters: ${Object.keys(manifest.monsters).join(', ')}`);
  process.exit(0);
}
if (ONLY_MIXAMO) {
  const manifest = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'));
  manifest.mixamo = await importMixamo(MIXAMO);
  manifest.battle = await importMixamo(BATTLE_MIXAMO, { out: 'battle', standing: true });
  console.log(`battle: ${Object.keys(manifest.battle.clips).length} clips, ${(manifest.battle.bytes / 1e3).toFixed(0)} kB`);
  writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`mixamo: ${Object.keys(manifest.mixamo.clips).length} clips, ${(manifest.mixamo.bytes / 1e3).toFixed(0)} kB`);
  process.exit(0);
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const manifest = { characters: {}, outfits: {}, tints: {} };
for (const [key, entry] of Object.entries(BODIES)) {
  console.log(`body ${key}`);
  manifest.characters[key] = await buildBody(key, entry);
}
manifest.outfits = await importOutfitTextures();
// The pictures' own colours, which the client divides out before tinting (render/avatarModel.js).
manifest.tints = {
  skin: await meanColour(findPicture(BODIES.male.head.split('/')[0], 'T_Superhero_Male_Dark.png')),
  hair: await meanColour(findPicture(BODIES.male.head.split('/')[0], 'T_Hair_1_BaseColor.png')),
};
console.log('anims');
manifest.anims = await importAnims(ANIMS);
console.log('mixamo');
manifest.mixamo = await importMixamo(MIXAMO);
manifest.battle = await importMixamo(BATTLE_MIXAMO, { out: 'battle', standing: true });
for (const [name, list] of Object.entries({ props: PROP_PIECES, village: VILLAGE_PIECES, nature: NATURE_PIECES })) {
  console.log(name);
  manifest[name] = await importGroup(name, list);
}
console.log('monsters');
manifest.monsters = await importMonsters(MONSTER_FILES);
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const total = (o) => Object.values(o).reduce((n, v) => n + (typeof v === 'object' && v ? (v.bytes ?? total(v)) : 0), 0);
console.log(`models: ${(total(manifest) / 1e6).toFixed(2)} MB`);
