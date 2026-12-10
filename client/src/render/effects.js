import * as THREE from 'three';

// A little life in the scenes: sparks rising off a fire, candle flames, and
// fireflies in the woods at dusk. Each is one Points or Sprite object with a
// `userData.tick(dt, time)`; additive glow, so a dimmed colour fades it out.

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
