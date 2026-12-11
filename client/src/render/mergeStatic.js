import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A room is built from a few hundred kit pieces, each its own draw call (and
// another in the sun's shadow pass): 350 with ten at the table, the budget
// being 150 (docs/roadmap.md, M5). The kits share a handful of texture
// sheets, so the pieces that never move are merged into one mesh per
// material (and shadow setting): the same picture in a few dozen draws.
//
// `mergeStatic(root, { skip })` → the merged meshes (added to `root`, theirs
// to dispose). Left alone, and everything under them: `skip` (a group merged
// on its own, say, to hide it whole), anything with `userData.tick` or
// `userData.moves` (flames, the waitress, birds), anything hidden, skinned,
// instanced or see-through meshes, lights, and a mesh with things under it
// (taking it out would take them too). Merged pieces lose their own frustum
// culling, which costs little in a room this size.

/** Whether `o` (and what's under it) has to stay as it is. */
function keep(o) {
  return !!(o.userData.tick || o.userData.moves || !o.visible || o.isLight || o.isSkinnedMesh || o.isInstancedMesh || o.isBatchedMesh || o.isPoints || o.isSprite);
}

function mergeable(o) {
  const m = o.material;
  return o.isMesh && o.children.length === 0 && !Array.isArray(m) && !m.transparent && !o.geometry.morphAttributes.position;
}

/** `attribute` as plain floats: the importer's quantized ones (int16, normalized) can't take a transform. */
function floats(attribute) {
  const out = new Float32Array(attribute.count * attribute.itemSize);
  for (let i = 0; i < attribute.count; i++) {
    for (let k = 0; k < attribute.itemSize; k++) out[i * attribute.itemSize + k] = attribute.getComponent(i, k);
  }
  return new THREE.BufferAttribute(out, attribute.itemSize);
}

/** `source` with only attributes `names`, as plain floats, always indexed (for merging, or a BatchedMesh). */
export function plainGeometry(source, names) {
  const g = new THREE.BufferGeometry();
  for (const name of names) g.setAttribute(name, floats(source.getAttribute(name)));
  const count = source.getAttribute('position').count;
  g.setIndex(source.index ? [...source.index.array] : [...Array(count).keys()]);
  return g;
}

/** `mesh`'s geometry in `root`'s space: positions, normals, uvs and colours only, always indexed. */
function placed(mesh, toRoot, names) {
  return plainGeometry(mesh.geometry, names).applyMatrix4(toRoot);
}

export function mergeStatic(root, { skip = [] } = {}) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const visit = (o) => {
    if (keep(o) || skip.includes(o)) return;
    if (mergeable(o)) {
      const names = ['position', 'normal', 'uv', 'color'].filter(n => o.geometry.getAttribute(n));
      const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${names.join(',')}`;
      if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, receive: o.receiveShadow, names, meshes: [] });
      buckets.get(key).meshes.push(o);
    }
    for (const child of o.children) visit(child);
  };
  for (const child of root.children) visit(child);

  const merged = [];
  const m = new THREE.Matrix4();
  for (const { material, cast, receive, names, meshes } of buckets.values()) {
    if (meshes.length < 2) continue;
    const geometry = mergeGeometries(meshes.map(mesh => placed(mesh, m.multiplyMatrices(toRoot, mesh.matrixWorld), names)));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.name = `merged ${material.name || material.type}`;
    for (const piece of meshes) piece.removeFromParent();
    root.add(mesh);
    merged.push(mesh);
  }
  // Groups left with nothing in them.
  const empty = [];
  root.traverse(o => o !== root && o.type === 'Group' && !keep(o) && !skip.includes(o) && o.children.length === 0 && empty.push(o));
  for (const g of empty) g.removeFromParent();
  return merged;
}

/** Matrices equal but for rounding (the kit's parts were bound a hair apart). */
const near = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-4);

/** Whether two skinned meshes bend with the same bones in the same way, from the same place (so one can be drawn as part of the other). */
function sameRig(a, b) {
  const sa = a.skeleton;
  const sb = b.skeleton;
  return sa.bones.length === sb.bones.length && sa.bones.every((bone, i) => bone === sb.bones[i])
    && sa.boneInverses.every((m, i) => near(m, sb.boneInverses[i]))
    && near(a.bindMatrix, b.bindMatrix) && near(a.matrixWorld, b.matrixWorld);
}

/**
 * `mesh`'s skinned geometry, in plain arrays every piece agrees on (colours
 * RGBA; white where it had none: the kit's materials multiply by them).
 * `shape`: only where it is and how it bends (a shadow needs no more).
 */
function skinned(mesh, shape = false) {
  const source = mesh.geometry;
  const g = new THREE.BufferGeometry();
  for (const name of shape ? ['position', 'skinWeight'] : ['position', 'normal', 'uv', 'skinWeight']) g.setAttribute(name, floats(source.getAttribute(name)));
  const colour = source.getAttribute('color');
  const count = source.getAttribute('position').count;
  if (!shape) g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => {
    const k = i % 4;
    if (!colour) return 1;
    return k < colour.itemSize ? colour.getComponent(Math.floor(i / 4), k) : 1;
  }), 4));
  const index = source.getAttribute('skinIndex');
  g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint16Array.from({ length: index.count * 4 }, (_, i) => index.getComponent(Math.floor(i / 4), i % 4)), 4));
  g.setIndex(source.index ? [...source.index.array] : [...Array(count).keys()]);
  return g;
}

/**
 * An avatar's skinned pieces that look alike (`key(mesh)`: one material,
 * one picture) and share its rig, drawn as one skinned mesh each: nine
 * draws an avatar become about four. The pieces are hidden, not removed
 * (a change of look joins them again); the joined meshes are added next to
 * them, and are the caller's to dispose.
 */
export function joinSkinned(meshes, key) {
  meshes[0]?.parent?.updateWorldMatrix(true, true);
  const buckets = [];
  for (const mesh of meshes) {
    if (!mesh.geometry.getAttribute('uv')) continue;
    const k = key(mesh);
    let bucket = buckets.find(b => b.key === k && sameRig(b.meshes[0], mesh));
    if (!bucket) buckets.push(bucket = { key: k, meshes: [] });
    bucket.meshes.push(mesh);
  }
  const joined = [];
  for (const { meshes: list } of buckets) {
    if (list.length < 2) continue;
    const [first] = list;
    const mesh = new THREE.SkinnedMesh(mergeGeometries(list.map(m => skinned(m))), first.material);
    mesh.name = `joined ${list.map(m => m.name).join('+')}`;
    first.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.castShadow = list.some(m => m.castShadow);
    mesh.receiveShadow = first.receiveShadow;
    mesh.frustumCulled = first.frustumCulled;
    first.parent.add(mesh);
    mesh.bind(first.skeleton, first.bindMatrix);
    for (const m of list) m.visible = false;
    joined.push(mesh);
  }
  return joined;
}

/**
 * The layer only the sun's shadow camera sees (tableView.js): a shadow is
 * just a shape, so it needn't be drawn piece by piece in its pictures.
 */
export const SHADOW_LAYER = 1;

/**
 * One shape for all of an avatar's pieces that throw shadows (any
 * material, sharing its rig), seen only by the sun's shadow camera
 * (SHADOW_LAYER): an avatar's shadow in one draw, not seven. The pieces
 * stop throwing their own. Added next to them; the caller's to dispose.
 */
export function shadowShapes(meshes) {
  meshes[0]?.parent?.updateWorldMatrix(true, true);
  const groups = [];
  for (const mesh of meshes) {
    if (!mesh.castShadow) continue;
    let group = groups.find(g => sameRig(g[0], mesh));
    if (!group) groups.push(group = []);
    group.push(mesh);
  }
  return groups.map((list) => {
    const [first] = list;
    const mesh = new THREE.SkinnedMesh(mergeGeometries(list.map(m => skinned(m, true))), shadowMaterial);
    mesh.name = 'shadow';
    first.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.set(SHADOW_LAYER);
    first.parent.add(mesh);
    mesh.bind(first.skeleton, first.bindMatrix);
    // The renderer poses a skeleton only for what the main camera draws, and this one's piece may be hidden (joined).
    mesh.onBeforeShadow = (renderer) => {
      const frame = renderer.info.render.frame;
      if (mesh.skeleton.frame !== frame) {
        mesh.skeleton.update();
        mesh.skeleton.frame = frame;
      }
    };
    for (const m of list) m.castShadow = false;
    return mesh;
  });
}
const shadowMaterial = new THREE.MeshBasicMaterial();
