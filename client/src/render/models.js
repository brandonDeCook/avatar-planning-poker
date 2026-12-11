import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// Loads what the importer made (scripts/import-assets.js → public/models/),
// once: the manifest, the two bodies, the clips, the scene kits. Outfit
// colours are separate pictures, loaded the first time someone wears them.

// (No import.meta.env outside Vite: the tests import this file under plain Node.)
const BASE = `${import.meta.env?.BASE_URL ?? '/'}models/`;
const loader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();

let loading = null;
/** How far each file has come: file → { loaded, total (0 when the server doesn't say), done }. */
const files = new Map();
const listeners = new Set();

/** Hears how far the first load has come (0–1), for the loading screen. */
export function onLoadProgress(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function report() {
  const all = [...files.values()];
  // By bytes once every file has said how big it is; until then, file by file.
  const sized = all.every(f => f.total > 0);
  const fraction = sized
    ? all.reduce((n, f) => n + (f.done ? f.total : f.loaded), 0) / all.reduce((n, f) => n + f.total, 0)
    : all.reduce((n, f) => n + (f.done ? 1 : f.total ? f.loaded / f.total : 0), 0) / all.length;
  for (const listener of listeners) listener(Math.min(1, fraction));
}

/** Every model, loaded once: { manifest, bodies: {male, female}, clips: Map, kits: {props, village, nature} }. */
export function loadModels() {
  loading ??= (async () => {
    const manifest = await (await fetch(`${BASE}manifest.json`)).json();
    const gltf = (file) => {
      files.set(file, { loaded: 0, total: 0, done: false });
      return loader.loadAsync(`${BASE}${file}`, (e) => {
        files.set(file, { loaded: e.loaded, total: e.lengthComputable ? e.total : 0, done: false });
        report();
      }).then((g) => {
        files.get(file).done = true;
        report();
        return g;
      });
    };
    const [male, female, anims, mixamo, props, village, nature] = await Promise.all([
      gltf(manifest.characters.male.file),
      gltf(manifest.characters.female.file),
      gltf(manifest.anims.file),
      gltf(manifest.mixamo.file),
      gltf(manifest.props.file),
      gltf(manifest.village.file),
      gltf(manifest.nature.file),
    ]);
    const kit = (g) => {
      const pieces = new Map();
      for (const node of g.scene.children) pieces.set(node.name, node);
      return pieces;
    };
    return {
      manifest,
      bodies: { male: male.scene, female: female.scene },
      clips: new Map([...anims.animations, ...mixamo.animations].map(c => [c.name, c])),
      kits: { props: kit(props), village: kit(village), nature: kit(nature) },
    };
  })();
  return loading;
}

let battleClips = null;

/**
 * The monster fight's clips (anims/battle.glb), added to the models' `clips`
 * the first time a monster turns up. Until they're in (or if they never come),
 * the fight plays the library's own.
 */
export function loadBattleClips() {
  battleClips ??= (async () => {
    const models = await loadModels();
    if (!models.manifest.battle) return;
    const gltf = await loader.loadAsync(`${BASE}${models.manifest.battle.file}`);
    for (const clip of gltf.animations) models.clips.set(clip.name, clip);
  })().catch(() => {});
  return battleClips;
}

const monsters = new Map();

/**
 * A monster's model (scripts/import-assets.js, MONSTER_FILES), loaded the
 * first time one turns up: { scene, animations }, or null if the build
 * hasn't got it (the client then makes a stand-in).
 */
export function loadMonster(key) {
  if (!monsters.has(key)) {
    monsters.set(key, (async () => {
      const { manifest } = await loadModels();
      const entry = manifest.monsters?.[key];
      return entry ? loader.loadAsync(`${BASE}${entry.file}`) : null;
    })().catch(() => null));
  }
  return monsters.get(key);
}

const textures = new Map();

/** An outfit's colour picture `n` (wrapping round the ones there are), set up like a glTF's. */
export function outfitTexture(manifest, outfit, n) {
  const list = manifest.outfits[outfit];
  if (!list?.length) return null;
  const { file } = list[n % list.length];
  if (!textures.has(file)) {
    const t = textureLoader.load(`${BASE}${file}`);
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    textures.set(file, t);
  }
  return textures.get(file);
}

/**
 * A copy of a kit piece, casting and taking shadows. Shares geometry and
 * materials. A rigged piece (the chest: its lid has bones) gets bones of its
 * own, or it would be drawn where the kit's originals are: the room's middle.
 */
/**
 * Frees the GPU copies of the skeletons in a rigged clone that's done with
 * (each keeps its pose in a texture of its own, which outlives the model
 * unless it's let go: every avatar rebuilt and monster gone would leave one).
 */
export function releaseSkeletons(root) {
  const skeletons = new Set();
  root.traverse((o) => {
    if (o.isSkinnedMesh) skeletons.add(o.skeleton);
  });
  for (const s of skeletons) s.dispose();
}

export function piece(kit, name) {
  const source = kit.get(name);
  if (!source) throw new Error(`No piece ${name}`);
  let rigged = false;
  source.traverse((o) => { rigged ||= o.isSkinnedMesh; });
  const copy = rigged ? SkeletonUtils.clone(source) : source.clone();
  copy.position.set(0, 0, 0);
  copy.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  return copy;
}
