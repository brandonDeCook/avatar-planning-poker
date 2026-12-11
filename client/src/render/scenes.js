import * as THREE from 'three';
import { MAX_SEATS } from '../../../shared/constants.js';
import { birds, candleFlame, fireflies, moths, nightSky, sparks } from './effects.js';
import { piece } from './models.js';
import { TABLE, seatPlace } from './seats.js';
import { mergeStatic, plainGeometry } from './mergeStatic.js';
import { createWaitress } from './waitress.js';

// The two places a room meets in (the user's picks, 2026-12-10): a tavern at
// night and a clearing in the woods at the end of the day. Each is built from
// the kits round the same table and 12 seats (seats.js), and brings its own
// light: `buildScene(id, models)` → { group, furniture, sky, fog, sunColor,
// sun, hemi, ground, seat: { piece, scale, lift }, arena, tick(dt, time,
// seats), dispose() }, `seats` being a Set of the seats taken (the waitress
// serves them). `furniture` is the table, the chairs and what's on the
// table: a monster fight (battleView.js) clears it away for room, and
// `arena` says where the fight stands and where its camera goes.
//
// Pieces are placed by their bounds (put()), not their origins, which differ
// from kit to kit.

/** Deterministic randomness, so every client grows the same woods. */
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const box = new THREE.Box3();
const centre = new THREE.Vector3();

/** A kit piece with its bounds centred on (x, z) and its bottom at y, turned `turn` radians. */
function put(parent, kit, name, { x = 0, y = 0, z = 0, turn = 0, scale = 1 } = {}) {
  const p = piece(kit, name);
  p.rotation.y = turn;
  p.scale.setScalar(scale);
  p.updateMatrixWorld(true);
  box.setFromObject(p);
  box.getCenter(centre);
  p.position.set(x - centre.x, y - box.min.y, z - centre.z);
  parent.add(p);
  return p;
}

/**
 * Many copies of kit pieces placed like put() ({ name, x, z, turn, scale }
 * each), drawn as one batch per material (a BatchedMesh: every tree whose
 * bark is the same picture in one draw call, each still skipped when it's
 * out of view): a dense forest in a dozen draws. It was an instanced mesh
 * per part of each piece in each of 8 wedges round the table, 255 draws.
 * Too far out to cast shadows on the table.
 */
function scatter(parent, kit, placements) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  /** Each piece once: its parts and where they sit in it. */
  const pieces = new Map();
  /** material → [{ geometry, matrix }]: every copy of every part drawn with it. */
  const byMaterial = new Map();
  for (const { name, x, z, turn = 0, scale = 1 } of placements) {
    if (!pieces.has(name)) {
      const p = piece(kit, name);
      p.updateMatrixWorld(true);
      const parts = [];
      p.traverse(o => o.isMesh && parts.push({ mesh: o, local: o.matrixWorld.clone() }));
      pieces.set(name, { p, parts });
    }
    const { p, parts } = pieces.get(name);
    // Where put() would stand it: its bounds' centre on (x, z), its bottom on the ground.
    p.rotation.y = turn;
    p.scale.setScalar(scale);
    p.position.set(0, 0, 0);
    p.updateMatrixWorld(true);
    box.setFromObject(p);
    box.getCenter(centre);
    m.compose(v.set(x - centre.x, -box.min.y, z - centre.z), q.setFromAxisAngle(UP, turn), _scale.setScalar(scale));
    for (const { mesh, local } of parts) {
      if (!byMaterial.has(mesh.material)) byMaterial.set(mesh.material, []);
      byMaterial.get(mesh.material).push({ geometry: mesh.geometry, matrix: new THREE.Matrix4().multiplyMatrices(m, local) });
    }
  }
  for (const [material, items] of byMaterial) {
    const shapes = [...new Set(items.map(i => i.geometry))];
    const names = ['position', 'normal', 'uv', 'color'].filter(n => shapes.every(g => g.getAttribute(n)));
    const plain = new Map(shapes.map(g => [g, plainGeometry(g, names)]));
    const vertices = [...plain.values()].reduce((n, g) => n + g.getAttribute('position').count, 0);
    const indices = [...plain.values()].reduce((n, g) => n + g.index.count, 0);
    const batch = new THREE.BatchedMesh(items.length, vertices, indices, material);
    const ids = new Map([...plain].map(([g, flat]) => [g, batch.addGeometry(flat)]));
    for (const g of plain.values()) g.dispose();
    for (const { geometry, matrix } of items) batch.setMatrixAt(batch.addInstance(ids.get(geometry)), matrix);
    batch.receiveShadow = true;
    parent.add(batch);
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const _scale = new THREE.Vector3();

/** A flame on top of candle piece `p` (at its bounds' top), added to `life` to flicker; returns where it is. */
function light(group, life, p) {
  box.setFromObject(p);
  box.getCenter(centre);
  const f = candleFlame(new THREE.Vector3(centre.x, box.max.y + 0.035, centre.z));
  group.add(f);
  life.push(f);
  return f.position;
}

/** Wood planks for the table top, drawn once. */
let planks = null;
function plankTexture() {
  if (planks) return planks;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const rand = random(7);
  const rows = 8;
  for (let i = 0; i < rows; i++) {
    const tone = 0.85 + rand() * 0.25;
    g.fillStyle = `rgb(${Math.round(112 * tone)}, ${Math.round(80 * tone)}, ${Math.round(56 * tone)})`;
    g.fillRect(0, (i * 512) / rows, 512, 512 / rows);
    g.strokeStyle = 'rgba(60, 34, 16, 0.25)';
    for (let k = 0; k < 7; k++) {
      const y = (i * 512) / rows + rand() * (512 / rows);
      g.lineWidth = 1 + rand() * 2;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(170, y + (rand() - 0.5) * 8, 340, y + (rand() - 0.5) * 8, 512, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(40, 22, 10, 0.7)';
    g.fillRect(0, (i * 512) / rows, 512, 3);
  }
  planks = new THREE.CanvasTexture(c);
  planks.colorSpace = THREE.SRGBColorSpace;
  planks.wrapS = planks.wrapT = THREE.RepeatWrapping;
  planks.anisotropy = 4;
  return planks;
}

/** The oval table everyone sits at: a plank top with a darker rim, on a thick pedestal. */
function buildTable() {
  const table = new THREE.Group();
  const top = new THREE.MeshStandardMaterial({ map: plankTexture(), roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: '#4a2c16', roughness: 0.8 });
  const slab = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.07, 72), [dark, top, dark]);
  // The cylinder's caps take the planks, its side the rim colour.
  slab.scale.set(TABLE.rx, 1, TABLE.rz);
  slab.position.y = TABLE.height - 0.035;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.04, 8, 96), dark);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(TABLE.rx, TABLE.rz, 1);
  rim.position.y = TABLE.height - 0.03;
  const legGeo = new THREE.CylinderGeometry(0.12, 0.16, TABLE.height - 0.07, 12);
  for (const [x, z] of [[-1.7, 0], [1.7, 0], [0, 0]]) {
    const leg = new THREE.Mesh(legGeo, dark);
    leg.position.set(x, (TABLE.height - 0.07) / 2, z);
    leg.castShadow = true;
    table.add(leg);
  }
  const foot = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.1, 0.5), dark);
  foot.position.y = 0.05;
  slab.castShadow = slab.receiveShadow = rim.castShadow = foot.receiveShadow = true;
  table.add(slab, rim, foot);
  return table;
}

/** A flickering flame: a few glowing cones and a warm light. */
function flame(scale = 1, power = 1) {
  const group = new THREE.Group();
  const cones = [['#ffd36b', 0.16, 0.5], ['#ff8a2a', 0.22, 0.38], ['#ff5a1f', 0.12, 0.3]].map(([color, r, h], i) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r * scale, h * scale, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    m.position.set((i - 1) * 0.08 * scale, (h * scale) / 2, (i % 2) * 0.06 * scale);
    group.add(m);
    return m;
  });
  const light = new THREE.PointLight('#ff9a3c', 25 * scale * power, 12 * scale, 1.6);
  light.position.y = 0.5 * scale;
  group.add(light);
  group.userData.tick = (time) => {
    cones.forEach((c, i) => c.scale.set(1, 0.8 + Math.sin(time * (9 + i * 3) + i) * 0.2, 1));
    light.intensity = 25 * scale * power * (0.85 + Math.sin(time * 11) * 0.08 + Math.sin(time * 23) * 0.07);
  };
  return group;
}

/** Every light in the tavern at this much (the user's call, 2026-12-10: 15 % darker). */
const TAVERN_LIGHT = 0.85;

function tavern(group, models, top) {
  const { kits } = models;
  const { props, village } = kits;
  /** Effects that move: each has userData.tick. */
  const life = [];
  const W = 8;
  const D = 6;
  // Floor: dark boards, 2 m tiles.
  for (let x = -W + 1; x < W; x += 2) for (let z = -D + 1; z < D; z += 2) put(group, village, 'Floor_WoodDark', { x, z });
  // Walls: the far (north) wall seat 0 looks at has the windows; the door is behind seat 0.
  const north = ['Wall_Plaster_WoodGrid', 'Wall_Plaster_Window_Wide_Round', 'Wall_Plaster_Straight', 'Wall_Plaster_Window_Wide_Round', 'Wall_Plaster_Window_Wide_Round', 'Wall_Plaster_Straight', 'Wall_Plaster_Window_Wide_Round', 'Wall_Plaster_WoodGrid'];
  const south = ['Wall_Plaster_WoodGrid', 'Wall_Plaster_Straight', 'Wall_Plaster_Window_Wide_Round', 'Wall_Plaster_Door_Round', 'Wall_Plaster_Straight', 'Wall_Plaster_Window_Wide_Round', 'Wall_Plaster_Straight', 'Wall_Plaster_WoodGrid'];
  const east = ['Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Straight'];
  const west = ['Wall_Plaster_Straight', 'Wall_Plaster_WoodGrid', 'Wall_Plaster_Straight', 'Wall_Plaster_Straight', 'Wall_Plaster_WoodGrid', 'Wall_Plaster_Straight'];
  north.forEach((name, i) => put(group, village, name, { x: -W + 1 + i * 2, z: -D - 0.2 }));
  south.forEach((name, i) => put(group, village, name, { x: -W + 1 + i * 2, z: D + 0.2, turn: Math.PI }));
  east.forEach((name, i) => put(group, village, name, { x: W + 0.2, z: -D + 1 + i * 2, turn: -Math.PI / 2 }));
  west.forEach((name, i) => put(group, village, name, { x: -W - 0.2, z: -D + 1 + i * 2, turn: Math.PI / 2 }));
  for (const [x, z] of [[-W, -D], [W, -D], [-W, D], [W, D]]) put(group, village, 'Corner_Interior_Big', { x: x * 0.98, z: z * 0.97 });
  put(group, village, 'Door_1_Round', { x: 1, z: D + 0.1, turn: Math.PI });

  // Ceiling and beams.
  const wood = new THREE.MeshStandardMaterial({ color: '#3b2616', roughness: 0.9 });
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 1, D * 2 + 1), wood);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.1;
  group.add(ceiling);
  const beamGeo = new THREE.BoxGeometry(0.28, 0.3, D * 2);
  for (let x = -6; x <= 6; x += 3) {
    const beam = new THREE.Mesh(beamGeo, wood);
    beam.position.set(x, 2.95, 0);
    beam.castShadow = true;
    group.add(beam);
  }

  // The hearth on the brick wall: a fire in a stone ring with the cauldron over it.
  const hearth = flame(1.4, TAVERN_LIGHT);
  hearth.position.set(W - 0.9, 0, 0);
  group.add(hearth);
  const hearthSparks = sparks(hearth.position, { count: 24, radius: 0.3, rise: 1.2 });
  group.add(hearthSparks);
  life.push(hearthSparks);
  put(group, props, 'Cauldron', { x: W - 0.9, z: 0, y: 0.35, scale: 0.7 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    put(group, kits.nature, 'Pebble_Round_1', { x: W - 0.9 + Math.cos(a) * 0.75, z: Math.sin(a) * 0.75, turn: a, scale: 1.1 });
  }

  // The bar along the west wall: barrels on their rack, bottles on shelves.
  put(group, props, 'Barrel_Holder', { x: -W + 0.6, z: -2.2, turn: Math.PI / 2 });
  put(group, props, 'Barrel_Holder', { x: -W + 0.6, z: 2.2, turn: Math.PI / 2 });
  put(group, props, 'Cabinet', { x: -W + 0.35, z: 0, turn: Math.PI / 2 });
  put(group, props, 'Shelf_Small_Bottles', { x: -W + 0.2, z: 0, y: 1.7, turn: Math.PI / 2 });
  put(group, props, 'Shelf_Small_Bottles', { x: -W + 0.2, z: -2.2, y: 1.75, turn: Math.PI / 2 });
  put(group, props, 'Bottle_1', { x: -W + 0.35, z: 0.3, y: 1 });
  put(group, props, 'Mug', { x: -W + 0.35, z: -0.3, y: 1 });

  // Corners and walls: storage, a bookcase, banners between the windows.
  put(group, props, 'Bookcase_2', { x: -W + 1.4, z: -D + 0.45 });
  put(group, props, 'Barrel', { x: W - 0.6, z: -D + 0.6 });
  put(group, props, 'Barrel_Apples', { x: W - 1.4, z: -D + 0.6 });
  put(group, props, 'Crate_Wooden', { x: W - 0.65, z: D - 0.7, turn: 0.3 });
  put(group, props, 'Crate_Wooden', { x: W - 0.7, z: D - 0.7, y: 0.93, turn: -0.2, scale: 0.7 });
  put(group, props, 'Chest_Wood', { x: -W + 1.4, z: D - 0.6, turn: Math.PI });
  put(group, props, 'WeaponStand', { x: W - 0.6, z: 3.2, turn: -Math.PI / 2 });
  put(group, props, 'Banner_1', { x: -1, z: -D + 0.12, y: 0.6 });
  put(group, props, 'Banner_2', { x: 5, z: -D + 0.12, y: 0.8 });
  put(group, props, 'Shield_Wooden', { x: W - 0.12, z: -3.2, y: 1.6, turn: -Math.PI / 2 });
  put(group, props, 'Peg_Rack', { x: -3.5, z: D - 0.1, y: 1.6, turn: Math.PI });
  put(group, props, 'Bag', { x: -2.5, z: D - 0.45 });
  // Another table by the door, for a lived-in room.
  put(group, props, 'Table_Large', { x: -4.2, z: D - 1.5 });
  put(group, props, 'Bench', { x: -4.2, z: D - 0.75, scale: 0.95 });
  put(group, props, 'Mug', { x: -4.6, z: D - 1.6, y: 0.81 });
  light(group, life, put(group, props, 'CandleStick', { x: -3.6, z: D - 1.5, y: 0.81 }));

  // On our table, low things only, off the lines between facing seats: you look across the middle.
  light(top, life, put(top, props, 'CandleStick', { x: 0.95, z: 0.45, y: TABLE.height }));
  light(top, life, put(top, props, 'CandleStick', { x: -0.95, z: -0.45, y: TABLE.height, turn: Math.PI }));
  put(top, props, 'Coin_Pile', { x: -0.4, z: 0.5, y: TABLE.height });
  put(top, props, 'Mug', { x: 0.45, z: -0.55, y: TABLE.height, turn: 2 });
  put(top, props, 'Book_Stack_1', { x: 1.7, z: -0.55, y: TABLE.height, turn: 0.4 });
  put(top, props, 'Chalice', { x: -1.7, z: 0.55, y: TABLE.height });

  // The chandelier over the table, and its light.
  put(group, props, 'Chandelier', { x: 0, z: 0, y: 3.1 - 1.46 * 0.75, scale: 0.75 });
  const over = new THREE.PointLight('#ffd2a0', 20 * TAVERN_LIGHT, 14, 1.3);
  over.position.set(0, 2.2, 0);
  const candle = new THREE.PointLight('#ffb35c', 3 * TAVERN_LIGHT, 4, 1.5);
  candle.position.set(0, TABLE.height + 0.6, 0);
  group.add(over, candle);

  // Night outside the windows (the user's call, 2026-12-10: stars), and the waitress.
  const night = nightSky();
  group.add(night);
  life.push(night);
  const waitress = createWaitress(models, { bar: { x: -W + 1.0, z: 0.75, facing: -Math.PI / 2, top: 1.0 } });
  waitress.group.userData.moves = true;
  group.add(waitress.group);

  return {
    sky: '#22325a',
    skyTop: '#060b1a',
    fog: null,
    sun: { color: '#ffe6c8', intensity: 0.8 * TAVERN_LIGHT, position: [1.5, 8, 2] },
    hemi: { sky: '#ffe2c0', ground: '#3a2a1e', intensity: 0.6 * TAVERN_LIGHT },
    seat: { name: 'Chair_1', scale: 1, lift: 0 },
    // The orc comes in at the door; the fight runs across the room, the monster by the bar, the
    // party toward the hearth, seen from the hearth's corner. While the table votes, the camera
    // looks from the far corner over the table at the door.
    arena: {
      monster: { x: -3.4, z: 0.4, y: 0 },
      party: { x: 2.3, z: 0 },
      camera: { at: [6.4, 2.6, 4.7], look: [-0.7, 1.0, -0.2] },
      watch: { at: [-2.6, 2.3, -4.7], look: [1, 1.5, 4.6] },
      door: { x: 1, z: 6.6, inside: { x: 1, z: 4.4 } },
    },
    tick(dt, time, seats, busy) {
      hearth.userData.tick(time);
      for (const l of life) l.userData.tick(dt, time);
      // While a monster's in, she keeps out of the way.
      waitress.group.visible = !busy;
      if (!busy) waitress.tick(dt, seats);
      over.intensity = (20 + Math.sin(time * 2.1) * 0.8) * TAVERN_LIGHT;
      candle.intensity = (3 + Math.sin(time * 13) * 0.4 + Math.sin(time * 29) * 0.3) * TAVERN_LIGHT;
    },
    dispose() {
      waitress.dispose();
    },
  };
}

/** The woods: how many trees between these distances (metres, stretched 1.2× along the table), and how many plants. */
const FOREST = { trees: 170, inner: 10.5, outer: 34, undergrowth: 220 };

function outside(group, models, top) {
  const { kits } = models;
  const { nature, props } = kits;
  const life = [];
  const rand = random(11);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: '#58773a', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  // A worn patch under the table.
  const dirt = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({ color: '#7a6a48', roughness: 1 }));
  dirt.rotation.x = -Math.PI / 2;
  dirt.scale.set(TABLE.rx + 1.8, TABLE.rz + 1.8, 1);
  dirt.position.y = 0.005;
  dirt.receiveShadow = true;
  group.add(dirt);

  // Thick woods all round (the user's call, 2026-12-10), a few trees in at the clearing's edge.
  const trees = ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5', 'Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5'];
  const forest = [];
  for (let i = 0; i < FOREST.trees; i++) {
    const a = rand() * Math.PI * 2;
    // Square root: as many trees per square metre far out as near.
    const r = FOREST.inner + Math.sqrt(rand()) * (FOREST.outer - FOREST.inner);
    forest.push({ name: trees[Math.floor(rand() * trees.length)], x: Math.cos(a) * r * 1.2, z: Math.sin(a) * r, turn: rand() * 6.3, scale: 0.8 + rand() * 0.6 });
  }
  put(group, nature, 'TwistedTree_1', { x: -11, z: -10, turn: 0.6, scale: 0.7 });
  put(group, nature, 'DeadTree_1', { x: 12, z: 8, turn: 2, scale: 0.8 });
  // Undergrowth between the clearing and the trees.
  const small = [['Bush_Common', 0.7], ['Bush_Common_Flowers', 0.7], ['Fern_1', 0.5], ['Plant_1', 0.6], ['Grass_Common_Tall', 0.35], ['Grass_Wispy_Tall', 0.35], ['Grass_Common_Short', 0.35], ['Grass_Wispy_Short', 0.35], ['Flower_3_Group', 0.3], ['Flower_4_Group', 0.3], ['Clover_1', 0.4], ['Mushroom_Common', 0.5]];
  for (let i = 0; i < FOREST.undergrowth; i++) {
    const a = rand() * Math.PI * 2;
    const r = 7.5 + rand() * 12;
    const [name, s] = small[Math.floor(rand() * small.length)];
    forest.push({ name, x: Math.cos(a) * r * 1.2, z: Math.sin(a) * r, turn: rand() * 6.3, scale: s * (0.8 + rand() * 0.5) });
  }
  scatter(group, nature, forest);
  for (const [x, z, turn, s] of [[-9, 3, 0.4, 0.6], [10, -4, 2.2, 0.5], [3, 11, 1.1, 0.7], [-6, -9, 4, 0.45]]) put(group, nature, 'Rock_Medium_1', { x, z, turn, scale: s });
  put(group, nature, 'Rock_Medium_2', { x: -12, z: -2, turn: 1, scale: 0.6 });
  put(group, nature, 'Rock_Medium_3', { x: 8, z: 9, turn: 3, scale: 0.5 });

  // The campfire to one side, ringed with stones, logs to sit on unused around it.
  const fire = flame(1.6);
  const fx = TABLE.rx + 3.6;
  fire.position.set(fx, 0, -1.5);
  group.add(fire);
  const fireSparks = sparks(fire.position, { count: 40, radius: 0.4, rise: 1.8 });
  const flies = fireflies({ count: 70, inner: 5.5, outer: 15 });
  group.add(fireSparks, flies);
  life.push(fireSparks, flies);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    put(group, nature, 'Pebble_Round_2', { x: fx + Math.cos(a) * 0.8, z: -1.5 + Math.sin(a) * 0.8, turn: a, scale: 1.3 });
  }
  const logMat = new THREE.MeshStandardMaterial({ color: '#5a3a1e', roughness: 1 });
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.9, 8), logMat);
    log.rotation.set(Math.PI / 2 - 0.3, (i / 4) * Math.PI * 2, 0, 'YXZ');
    log.position.set(fx, 0.15, -1.5);
    log.castShadow = true;
    group.add(log);
  }
  // A trader's cart and its goods on the other side.
  put(group, props, 'Stall_Cart_Empty', { x: -TABLE.rx - 4.5, z: -2, turn: Math.PI / 2 + 0.3 });
  put(group, props, 'Barrel', { x: -TABLE.rx - 3.6, z: 0.6 });
  put(group, props, 'Crate_Wooden', { x: -TABLE.rx - 4.4, z: 1.4, turn: 0.5 });
  put(group, props, 'FarmCrate_Apple', { x: -TABLE.rx - 3.3, z: 1.6, turn: 0.2 });
  put(group, props, 'Bucket_Wooden_1', { x: fx - 1.4, z: 0.2 });

  // Candles on the table to see the cards by (the user's call, 2026-12-10), where the tavern has them.
  const flames = [
    light(top, life, put(top, props, 'CandleStick', { x: 0.95, z: 0.45, y: TABLE.height })),
    light(top, life, put(top, props, 'CandleStick', { x: -0.95, z: -0.45, y: TABLE.height, turn: Math.PI })),
  ];
  const candle = new THREE.PointLight('#ffb35c', 5, 5, 1.5);
  candle.position.set(0, TABLE.height + 0.6, 0);
  group.add(candle);
  put(group, props, 'Mug', { x: 0.45, z: -0.55, y: TABLE.height, turn: 2 });
  put(group, props, 'FarmCrate_Apple', { x: -1.6, z: 0.5, y: TABLE.height, scale: 0.6, turn: 0.5 });
  put(group, props, 'Scroll_1', { x: 1.6, z: -0.5, y: TABLE.height, turn: 0.8 });

  // Bugs and birds (the user's call, 2026-12-10): moths round the candles and the fire, a flock going over now and then.
  const bugs = moths([
    ...flames.map(at => ({ at, count: 3, radius: 0.3 })),
    { at: new THREE.Vector3(fx, 0.9, -1.5), count: 9, radius: 1.1 },
  ]);
  const flock = birds();
  group.add(bugs, flock);
  life.push(bugs, flock);

  // Late: the sun's down, the last of it on the horizon, moonlight from above.
  return {
    sky: '#6a4058',
    skyTop: '#0e1630',
    fog: { color: '#2a2438', near: 14, far: 45 },
    sun: { color: '#9fb2ff', intensity: 0.55, position: [6, 10, 4] },
    hemi: { sky: '#40507e', ground: '#1a2012', intensity: 0.5 },
    seat: { name: 'Stool', scale: 0.85, lift: 0 },
    // The dragon circles over the clearing while the table votes (the camera at the table looking
    // up at it), then lands on the far side of the clearing to fight, the party by the fire.
    arena: {
      monster: { x: -6.8, z: 0.3, y: 0 },
      party: { x: 2.3, z: 0 },
      camera: { at: [6.2, 2.7, 5.2], look: [-1, 1.6, -0.3] },
      watch: { at: [0.6, 1.6, -4.6], look: [0, 5, 4] },
      circle: { y: 8.5, radius: 5.8, speed: 0.35 },
    },
    tick(dt, time) {
      fire.userData.tick(time);
      for (const l of life) l.userData.tick(dt, time);
      candle.intensity = 5 + Math.sin(time * 13) * 0.5 + Math.sin(time * 29) * 0.4;
    },
  };
}

/** A sky dome fading from the horizon colour up to `top`. */
function skyDome(horizon, top) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { horizon: { value: new THREE.Color(horizon) }, top: { value: new THREE.Color(top) } },
    vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 horizon; uniform vec3 top; varying float h; void main() { gl_FragColor = vec4(mix(horizon, top, smoothstep(0.0, 0.5, h)), 1.0); }',
  });
  return new THREE.Mesh(new THREE.SphereGeometry(90, 24, 12), material);
}

export function buildScene(id, models) {
  const group = new THREE.Group();
  const furniture = new THREE.Group();
  furniture.add(buildTable());
  group.add(furniture);
  const look = (id === 'outside' ? outside : tavern)(group, models, furniture);
  if (look.skyTop) group.add(skyDome(look.sky, look.skyTop));
  // A chair (or stool) at every seat, pushed back under its sitter (avatarModel's seated hips sit 0.33 m back).
  for (let s = 0; s < MAX_SEATS; s++) {
    const p = seatPlace(s, MAX_SEATS);
    const back = 0.3;
    put(furniture, models.kits.props, look.seat.name, {
      x: p.x - Math.sin(p.facing) * back,
      z: p.z - Math.cos(p.facing) * back,
      turn: p.facing,
      scale: look.seat.scale,
    });
  }
  // Only things near the table throw shadows: the sun's shadow pass drew every
  // piece in the room, half of all draw calls, for shadows nobody sees.
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh || !o.castShadow) return;
    o.getWorldPosition(_spot);
    if (Math.hypot(_spot.x / TABLE.rx, _spot.z / TABLE.rz) > SHADOW_REACH) o.castShadow = false;
  });
  // The pieces that never move, one mesh per material (mergeStatic.js): the
  // table and chairs on their own, as a fight puts them away.
  const merged = [...mergeStatic(furniture), ...mergeStatic(group, { skip: [furniture] })];
  return {
    group,
    furniture,
    ...look,
    dispose() {
      look.dispose?.();
      for (const m of merged) m.geometry.dispose();
      group.traverse(o => o.isBatchedMesh && o.dispose());
    },
  };
}

/** Pieces further out than this (in table radii) don't cast shadows. */
const SHADOW_REACH = 1.9;
const _spot = new THREE.Vector3();
