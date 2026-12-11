import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SHADOW_LAYER, joinSkinned, mergeStatic, shadowShapes } from '../src/render/mergeStatic.js';

const box = (material, x) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  m.position.x = x;
  return m;
};

test('static pieces that share a material become one mesh, where they stood', () => {
  const root = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial();
  const piece = new THREE.Group();
  piece.position.set(0, 0, 5);
  piece.add(box(wood, 3));
  root.add(box(wood, -3), piece);
  const merged = mergeStatic(root);
  assert.equal(merged.length, 1);
  assert.deepEqual(root.children, merged, 'the pieces (and the group left empty) are gone');
  merged[0].geometry.computeBoundingBox();
  const { min, max } = merged[0].geometry.boundingBox;
  assert.deepEqual([min.x, max.x, min.z, max.z], [-3.5, 3.5, -0.5, 5.5]);
});

test('what moves, is hidden, see-through, skipped or alone stays as it is; shadow settings stay apart', () => {
  const root = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial();
  const flame = new THREE.Group();
  flame.userData.tick = () => {};
  flame.add(box(wood, 0), box(wood, 1));
  const hidden = box(wood, 2);
  hidden.visible = false;
  const glass = new THREE.MeshStandardMaterial({ transparent: true });
  const furniture = new THREE.Group();
  furniture.add(box(wood, 4), box(wood, 5));
  const caster = box(wood, 6);
  caster.castShadow = true;
  root.add(flame, hidden, box(glass, 3), box(glass, 3.5), furniture, caster, box(wood, 7), box(wood, 8));
  const merged = mergeStatic(root, { skip: [furniture] });
  assert.equal(merged.length, 1, 'only the two plain boxes');
  assert.equal(flame.children.length, 2);
  assert.equal(furniture.children.length, 2);
  for (const o of [flame, hidden, furniture, caster]) assert.equal(o.parent, root);
});

test('quantized pieces (the importer\'s int16 positions) merge at the right size', () => {
  const root = new THREE.Group();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Int16Array([0, 0, 0, 32767, 0, 0, 0, 32767, 0]), 3, true));
  const material = new THREE.MeshBasicMaterial();
  for (const x of [0, 10]) {
    const m = new THREE.Mesh(g, material);
    m.position.x = x;
    m.scale.setScalar(2);
    root.add(m);
  }
  const [merged] = mergeStatic(root);
  merged.geometry.computeBoundingBox();
  assert.ok(Math.abs(merged.geometry.boundingBox.max.x - 12) < 1e-3);
  assert.ok(Math.abs(merged.geometry.boundingBox.max.y - 2) < 1e-3);
});

/** An avatar-like rig: two bones, and `parts` skinned pieces (name → material) bound to it. */
function rig(parts) {
  const bones = [new THREE.Bone(), new THREE.Bone()];
  bones[0].add(bones[1]);
  const armature = new THREE.Group();
  armature.add(bones[0]);
  const meshes = Object.entries(parts).map(([name, material]) => {
    const g = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const n = g.getAttribute('position').count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)), 4));
    const mesh = new THREE.SkinnedMesh(g, material);
    mesh.name = name;
    mesh.castShadow = true;
    armature.add(mesh);
    mesh.bind(new THREE.Skeleton(bones));
    return mesh;
  });
  return { armature, meshes };
}

test('an avatar\'s pieces that look alike join into one, the pieces hidden; others stay', () => {
  const cloth = new THREE.MeshStandardMaterial({ name: 'peasant' });
  const skin = new THREE.MeshStandardMaterial({ name: 'skin' });
  const { armature, meshes } = rig({ body: cloth, legs: cloth, head: skin });
  const joined = joinSkinned(meshes, m => m.material.name);
  assert.equal(joined.length, 1);
  assert.equal(joined[0].material, cloth);
  assert.equal(joined[0].parent, armature);
  assert.equal(joined[0].geometry.getAttribute('position').count, 48);
  assert.ok(joined[0].geometry.getAttribute('color'), 'white where there were no colours (the kit multiplies by them)');
  assert.deepEqual(meshes.map(m => m.visible), [false, false, true]);
});

test('an avatar\'s shadow is one shape, seen only by the shadow camera; the pieces stop casting', () => {
  const eyes = new THREE.MeshStandardMaterial({ name: 'eyes' });
  const { meshes } = rig({ body: new THREE.MeshStandardMaterial(), head: new THREE.MeshStandardMaterial(), eyes });
  meshes[2].castShadow = false;
  const [shape, ...rest] = shadowShapes(meshes);
  assert.equal(rest.length, 0);
  assert.equal(shape.geometry.getAttribute('position').count, 48, 'body and head, not the eyes');
  assert.equal(shape.layers.mask, 1 << SHADOW_LAYER);
  assert.ok(shape.castShadow);
  assert.ok(meshes.every(m => !m.castShadow));
});
