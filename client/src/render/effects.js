import * as THREE from 'three';

// A little life in the scenes: sparks rising off a fire, candle flames,
// fireflies in the woods at dusk, moths round the lights, birds going over,
// and the night sky out of the tavern's windows. Each is one object (Points,
// a Sprite, an instanced mesh, a group) with a `userData.tick(dt, time)`;
// glows are additive, so a dimmed colour fades one out.

let glowTexture = null;
/** A soft round glow, drawn once and shared. */
function glow() {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTexture = new THREE.CanvasTexture(c);
  return glowTexture;
}

function points(count, size, color) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const material = new THREE.PointsMaterial({
    size, map: glow(), color, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(geometry, material);
  p.frustumCulled = false;
  return p;
}

/** Sparks rising off a fire at `at`, `radius` wide. */
export function sparks(at, { count = 36, radius = 0.3, rise = 1.6 } = {}) {
  const p = points(count, 0.06, '#ffb347');
  p.position.copy(at);
  const pos = p.geometry.attributes.position;
  const col = p.geometry.attributes.color;
  const life = new Float32Array(count);
  const span = new Float32Array(count);
  const speed = new Float32Array(count);
  const seed = new Float32Array(count);
  const spawn = (i) => {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * radius;
    pos.setXYZ(i, Math.cos(a) * r, 0.2, Math.sin(a) * r);
    span[i] = 0.8 + Math.random() * 1.4;
    life[i] = 0;
    speed[i] = 0.5 + Math.random() * 0.7;
    seed[i] = Math.random() * 10;
  };
  for (let i = 0; i < count; i++) {
    spawn(i);
    life[i] = Math.random() * span[i];
  }
  p.userData.tick = (dt, time) => {
    for (let i = 0; i < count; i++) {
      life[i] += dt;
      if (life[i] > span[i]) spawn(i);
      const k = life[i] / span[i];
      // Up, wandering on the heat.
      pos.setXYZ(i,
        pos.getX(i) + Math.sin(time * 3 + seed[i]) * dt * 0.25,
        pos.getY(i) + speed[i] * dt * rise * (1 - k * 0.5),
        pos.getZ(i) + Math.cos(time * 2.5 + seed[i]) * dt * 0.25);
      const fade = (1 - k) * Math.min(1, k * 6);
      col.setXYZ(i, fade, fade * 0.8, fade * 0.5);
    }
    pos.needsUpdate = col.needsUpdate = true;
  };
  return p;
}

/** A candle flame: a flickering glow at `at`. */
export function candleFlame(at, size = 0.09) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: '#ffc46b', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.position.copy(at);
  s.scale.set(size * 0.7, size, 1);
  const seed = Math.random() * 10;
  s.userData.tick = (dt, time) => {
    const f = 0.85 + Math.sin(time * 13 + seed) * 0.08 + Math.sin(time * 31 + seed * 2) * 0.07;
    s.scale.set(size * 0.7 * f, size * f, 1);
  };
  return s;
}

/** Fireflies drifting between `inner` and `outer` metres from the centre (the table), blinking. */
export function fireflies({ count = 60, inner = 5, outer = 15, seed = 3 } = {}) {
  const p = points(count, 0.09, '#d9ff7a');
  const pos = p.geometry.attributes.position;
  const col = p.geometry.attributes.color;
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const home = Array.from({ length: count }, () => {
    const a = rand() * Math.PI * 2;
    const r = inner + rand() * (outer - inner);
    return { x: Math.cos(a) * r * 1.2, y: 0.4 + rand() * 2.2, z: Math.sin(a) * r, phase: rand() * 20, speed: 0.3 + rand() * 0.5 };
  });
  p.userData.tick = (dt, time) => {
    home.forEach((f, i) => {
      const t = time * f.speed + f.phase;
      pos.setXYZ(i, f.x + Math.sin(t) * 0.8, f.y + Math.sin(t * 1.7) * 0.3, f.z + Math.cos(t * 0.8) * 0.8);
      // On for a second or two, off a while.
      const blink = Math.max(0, Math.sin(time * 0.9 + f.phase * 3)) ** 3;
      col.setXYZ(i, blink, blink, blink);
    });
    pos.needsUpdate = col.needsUpdate = true;
  };
  return p;
}

/** Moths fluttering round each light in `lights` ({ at: Vector3, count, radius }), never far from it. */
export function moths(lights) {
  // Two wings off a body along z, their tips at y = 1: the flap scales them up and down (a V seen from the side).
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0.015, -0.032, 1, -0.004, 0, 0, -0.018,
    0, 0, 0.015, 0, 0, -0.018, 0.032, 1, -0.004,
  ], 3));
  const material = new THREE.MeshBasicMaterial({ color: '#ddd2b6', side: THREE.DoubleSide });
  const all = lights.flatMap(({ at, count, radius }) => Array.from({ length: count }, () => ({
    at,
    radius: radius * (0.4 + Math.random() * 0.6),
    lift: Math.random() * radius * 0.8,
    speed: (0.8 + Math.random() * 1.4) * (Math.random() < 0.5 ? -1 : 1),
    phase: Math.random() * 50,
    flap: 18 + Math.random() * 10,
    pos: new THREE.Vector3(),
    last: new THREE.Vector3(),
  })));
  const mesh = new THREE.InstancedMesh(geometry, material, all.length);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  mesh.userData.tick = (dt, time) => {
    all.forEach((b, i) => {
      const t = time * b.speed + b.phase;
      // Round and round the flame, darting in and out and up and down.
      const r = b.radius * (0.7 + Math.sin(t * 2.3) * 0.3);
      b.last.copy(b.pos);
      b.pos.set(
        b.at.x + Math.cos(t) * r + Math.sin(t * 5.1) * 0.03,
        b.at.y + b.lift + Math.sin(t * 3.7) * 0.06,
        b.at.z + Math.sin(t) * r + Math.cos(t * 4.3) * 0.03);
      q.setFromAxisAngle(UP_AXIS, Math.atan2(b.pos.x - b.last.x, b.pos.z - b.last.z));
      sc.set(1, 0.012 + Math.sin(time * b.flap + b.phase) * 0.03, 1);
      mesh.setMatrixAt(i, m.compose(b.pos, q, sc));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Now and then (every `every` s) a few birds fly over, in a loose V,
 * flapping and gliding, above the treetops: half right over the clearing
 * (up to `spread` m to one side of the table: look up), half further off,
 * where they cross the sky over the trees as you look across the table. A
 * mid-tone, so they show against both the glow low down and the dark above.
 */
export function birds({ max = 7, every = [14, 40], height = [16, 22], spread = 10 } = {}) {
  // A thin body along z and a wing each side; the flap scales the wingtips (y = 1) up and down.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0.24, -0.05, 0, 0, 0, 0, -0.2,
    0, 0, 0.24, 0, 0, -0.2, 0.05, 0, 0,
    -0.04, 0, 0.08, -0.48, 1, -0.06, -0.04, 0, -0.08,
    0.04, 0, 0.08, 0.04, 0, -0.08, 0.48, 1, -0.06,
  ], 3));
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ color: '#2e2734', side: THREE.DoubleSide, fog: false }), max);
  mesh.frustumCulled = false;
  mesh.count = 0;
  let wait = 4 + Math.random() * 8;
  let flock = null;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const at = new THREE.Vector3();
  mesh.userData.tick = (dt, time) => {
    if (!flock) {
      wait -= dt;
      if (wait > 0) return;
      // Across the sky, from 45 m before the point nearest the table to 45 m past it.
      const heading = Math.random() * Math.PI * 2;
      const dir = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
      const side = new THREE.Vector3(dir.z, 0, -dir.x);
      const count = 1 + Math.floor(Math.random() ** 1.5 * max);
      flock = {
        dir,
        side,
        heading,
        speed: 6 + Math.random() * 3,
        travelled: 0,
        start: side.clone().multiplyScalar(Math.random() < 0.5 ? (Math.random() * 2 - 1) * spread : Math.sign(Math.random() - 0.5) * (25 + Math.random() * 20)).addScaledVector(dir, -45).setY(height[0] + Math.random() * (height[1] - height[0])),
        birds: Array.from({ length: count }, (_, i) => ({
          back: Math.ceil(i / 2) * (1 + Math.random() * 0.5),
          across: (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (0.8 + Math.random() * 0.4),
          up: (Math.random() - 0.5) * 0.8,
          phase: Math.random() * 10,
          flap: 3 + Math.random() * 1.5,
          size: 1.2 + Math.random() * 0.4,
        })),
      };
      mesh.count = count;
    }
    flock.travelled += flock.speed * dt;
    q.setFromAxisAngle(UP_AXIS, flock.heading);
    flock.birds.forEach((b, i) => {
      at.copy(flock.start).addScaledVector(flock.dir, flock.travelled - b.back).addScaledVector(flock.side, b.across);
      at.y += b.up + Math.sin(time * 0.8 + b.phase) * 0.3;
      // Flap a while, then glide with the wings held a little up.
      const gliding = Math.sin(time * 0.7 + b.phase) > 0.55;
      const lift = gliding ? 0.06 : Math.sin(time * b.flap * Math.PI * 2 + b.phase) * 0.3;
      mesh.setMatrixAt(i, m.compose(at, q, sc.set(b.size, lift * b.size, b.size)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (flock.travelled > 95) {
      flock = null;
      mesh.count = 0;
      wait = every[0] + Math.random() * (every[1] - every[0]);
    }
  };
  return mesh;
}

/**
 * The night outside the tavern's windows: stars twinkling on a dome `radius`
 * m out (from just under the horizon up), a moon low in the north, a dark
 * line of treetops and the ground under them.
 */
export function nightSky({ radius = 80, stars = 2400, moon = { x: -1, y: 11.5, z: -75, size: 5 } } = {}) {
  const group = new THREE.Group();
  const p = points(stars, 1.1, '#ffffff');
  p.material.fog = false;
  const pos = p.geometry.attributes.position;
  const col = p.geometry.attributes.color;
  const shine = new Float32Array(stars);
  const seed = new Float32Array(stars);
  for (let i = 0; i < stars; i++) {
    // More low in the sky, where the windows look (even would be the sine of the height uniform), from 2° under the horizon, behind the trees.
    const h = Math.asin(-0.035 + Math.random() ** 1.6 * 1.035);
    const a = Math.random() * Math.PI * 2;
    pos.setXYZ(i, Math.cos(h) * Math.sin(a) * radius, Math.sin(h) * radius, Math.cos(h) * Math.cos(a) * radius);
    shine[i] = 0.45 + Math.random() ** 3 * 0.55;
    seed[i] = Math.random() * 100;
  }
  pos.needsUpdate = true;
  group.add(p);

  // The moon: a pale disc with darker seas, and a soft halo round it.
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const halo = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  halo.addColorStop(0, 'rgba(190,205,255,0.45)');
  halo.addColorStop(1, 'rgba(190,205,255,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#f2efe2';
  g.beginPath();
  g.arc(64, 64, 22, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(150,150,140,0.45)';
  for (const [x, y, r] of [[57, 58, 7], [71, 66, 5], [62, 73, 4], [72, 53, 3]]) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false, depthWrite: false }));
  moonSprite.position.set(moon.x, moon.y, moon.z);
  moonSprite.scale.setScalar(moon.size * 2.9);
  group.add(moonSprite);

  // Treetops against the sky all round, drawn once on a ring: one mesh, not a forest.
  const w = document.createElement('canvas');
  w.width = 2048;
  w.height = 128;
  const t = w.getContext('2d');
  t.fillStyle = '#fff';
  t.fillRect(0, 100, 2048, 28);
  for (let x = 0; x < 2048; x += 14 + Math.random() * 26) {
    const top = 20 + Math.random() * 70;
    t.beginPath();
    if (Math.random() < 0.6) {
      // A pine.
      const half = 10 + Math.random() * 10;
      t.moveTo(x - half, 110);
      t.lineTo(x, top);
      t.lineTo(x + half, 110);
    } else {
      t.ellipse(x, top + 22, 18 + Math.random() * 14, 24, 0, 0, Math.PI * 2);
      t.rect(x - 15, top + 22, 30, 110 - top);
    }
    t.fill();
  }
  const woodsTexture = new THREE.CanvasTexture(w);
  woodsTexture.wrapS = THREE.RepeatWrapping;
  woodsTexture.repeat.x = 3;
  const woods = new THREE.Mesh(
    new THREE.CylinderGeometry(46, 46, 7, 48, 1, true),
    new THREE.MeshBasicMaterial({ color: '#05080f', alphaMap: woodsTexture, alphaTest: 0.5, side: THREE.BackSide, fog: false }),
  );
  woods.position.y = 1.6;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: '#06090f', fog: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  group.add(woods, ground);

  group.userData.tick = (dt, time) => {
    for (let i = 0; i < stars; i++) {
      const k = shine[i] * (0.75 + Math.sin(time * 1.7 + seed[i]) * 0.15 + Math.sin(time * 4.3 + seed[i] * 2) * 0.1);
      col.setXYZ(i, k, k, k * 1.05);
    }
    col.needsUpdate = true;
  };
  return group;
}
