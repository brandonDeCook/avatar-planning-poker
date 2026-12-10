import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Loads what the importer made (scripts/import-assets.js → public/models/),
// once: the manifest, the two bodies, the clips, the scene kits. Outfit
// colours are separate pictures, loaded the first time someone wears them.

// (No import.meta.env outside Vite: the tests import this file under plain Node.)
const BASE = `${import.meta.env?.BASE_URL ?? '/'}models/`;
const loader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();

let loading = null;

/** Every model, loaded once: { manifest, bodies: {male, female}, clips: Map, kits: {props, village, nature} }. */
export function loadModels() {
  loading ??= (async () => {
    const manifest = await (await fetch(`${BASE}manifest.json`)).json();
    const gltf = file => loader.loadAsync(`${BASE}${file}`);
    const [male, female, anims, props, village, nature] = await Promise.all([
      gltf(manifest.characters.male.file),
      gltf(manifest.characters.female.file),
      gltf(manifest.anims.file),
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
      clips: new Map(anims.animations.map(c => [c.name, c])),
      kits: { props: kit(props), village: kit(village), nature: kit(nature) },
    };
  })();
  return loading;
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

/** A copy of a kit piece, casting and taking shadows. Shares geometry and materials. */
export function piece(kit, name) {
  const source = kit.get(name);
  if (!source) throw new Error(`No piece ${name}`);
  const copy = source.clone();
  copy.position.set(0, 0, 0);
  copy.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  return copy;
}
