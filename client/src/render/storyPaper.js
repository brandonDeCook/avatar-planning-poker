import * as THREE from 'three';
import { TABLE } from './seats.js';

// The story on a sheet of paper in the middle of the table (the user's calls,
// 2026-12-10): it shows the round and what we're estimating, turned so it
// reads the right way up from your chair. Tapping it opens it over the table
// (hud.js): the host writes the story there, everyone else reads it. Until
// the host has written it, the paper says so. When a story goes up, magic
// happens: a burst of gold sparkles swirls up off the paper and it glows;
// for everyone who hasn't opened it yet, the sparkles keep coming (`magic`)
// so they know to tap it and read.

/** The sheet's size on the table (m): bigger than a real page, to read and tap from across it. */
const SIZE = { w: 0.5, h: 0.64 };
/** Its own glow, so it reads by candlelight (it sits right under the tavern's chandelier, so only a little); more when you point at it, more again while magic is on it. */
const GLOW = { rest: 0.04, hover: 0.25, magic: 0.45 };
const PIXELS = { w: 512, h: 658 };
/**
 * The sparkles: how many, how long each lives (s), how fast it rises (m/s)
 * and how far round the paper it starts (m, from its middle), seconds of the
 * burst when a story goes up, and how big one is (m).
 */
const SPARKLES = { count: 120, life: [1.1, 2.2], rise: [0.25, 0.5], radius: [0.26, 0.45], burst: 3, size: 0.11 };
const GOLD = new THREE.Color('#ffd46b');
const BLUE = new THREE.Color('#9fd8ff');
const WHITE = new THREE.Color('#ffffff');

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Splits `text` into lines no wider than `width` (canvas pixels), at most `max` (the last one cut with …). */
function wrap(g, text, width, max) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    lines.length = max;
    lines[max - 1] = `${lines[max - 1].replace(/\s*\S*$/, '')}…`;
  }
  return lines;
}

function draw(canvas, { number, story, host }) {
  const g = canvas.getContext('2d');
  const { w, h } = PIXELS;
  // Parchment, darker toward the edges.
  const bg = g.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.8);
  // Darker than it looks: the lights over the table brighten it a lot.
  bg.addColorStop(0, '#d8c497');
  bg.addColorStop(1, '#b39462');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#7d6238';
  g.lineWidth = 6;
  g.strokeRect(18, 18, w - 36, h - 36);

  g.fillStyle = '#4a3720';
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.font = '600 30px Fredoka, sans-serif';
  g.fillText(`ROUND ${number}`, w / 2, 44);
  g.fillRect(w / 2 - 70, 88, 140, 3);

  g.fillStyle = story ? '#1c140c' : '#5e4a30';
  g.font = story ? '42px "Lilita One", Fredoka, sans-serif' : 'italic 36px Fredoka, sans-serif';
  const lines = story ? wrap(g, story, w - 90, 7) : wrap(g, host ? 'Write the story to start the round' : 'Waiting for the host to write the story', w - 110, 4);
  const lineHeight = story ? 54 : 46;
  const top = 120 + Math.max(0, (7 - lines.length) * lineHeight) / 2 - 10;
  lines.forEach((l, i) => g.fillText(l, w / 2, top + i * lineHeight));

  g.fillStyle = '#4a3720';
  g.font = '600 26px Fredoka, sans-serif';
  g.fillText(host ? 'Tap to write' : story ? 'Tap to read' : '', w / 2, h - 70);
}

/** A soft four-pointed star, for the sparkles. */
function sparkleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.25, 'rgba(255,255,255,0.5)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    g.beginPath();
    g.moveTo(32 - dx * 30, 32 - dy * 30);
    g.lineTo(32 + dy * 3, 32 + dx * 3);
    g.lineTo(32 + dx * 30, 32 + dy * 30);
    g.lineTo(32 - dy * 3, 32 - dx * 3);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStoryPaper(scene, { lite = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = PIXELS.w;
  canvas.height = PIXELS.h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE.w, SIZE.h),
    new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: GLOW.rest, roughness: 1 }),
  );
  mesh.receiveShadow = true;
  mesh.position.set(0, TABLE.height + 0.004, 0);
  mesh.rotation.order = 'YXZ';
  mesh.visible = false;
  scene.add(mesh);

  // The sparkles: one draw call; each fades by its colour (added on, so black is nothing).
  const count = lite ? SPARKLES.count / 2 : SPARKLES.count;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  sparkGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  const sparkMap = sparkleTexture();
  const sparks = new THREE.Points(sparkGeometry, new THREE.PointsMaterial({
    size: SPARKLES.size, map: sparkMap, vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  sparks.frustumCulled = false;
  sparks.visible = false;
  scene.add(sparks);
  const lerp = ([a, b]) => a + Math.random() * (b - a);
  const motes = Array.from({ length: count }, (_, i) => ({ age: 0, life: 0, angle: 0, radius: 0, rise: 0, spin: 0, tint: i % 3 ? GOLD : BLUE, alive: false }));

  let shown = { number: 0, story: null, host: false };
  let hovered = false;
  /** Sparkling until they've read it; the burst for a new story, until this time (performance.now, ms: a tab out of sight doesn't save it up). */
  let magic = false;
  let burstUntil = 0;
  let fullBurst = false;

  function redraw() {
    draw(canvas, shown);
    texture.needsUpdate = true;
  }
  // The fonts may still be on their way the first time: draw again once they're in.
  document.fonts?.ready.then(() => shown.story !== null && redraw());

  function spawn(m) {
    m.alive = true;
    m.age = 0;
    m.life = lerp(SPARKLES.life);
    m.angle = Math.random() * Math.PI * 2;
    m.radius = lerp(SPARKLES.radius);
    m.rise = lerp(SPARKLES.rise);
    m.spin = (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.8);
  }

  return {
    mesh,
    /** Shows round `number`'s `story` (blank: not written yet); `host` writes it. A story going up bursts into sparkles. */
    set({ number, story, host }) {
      if (number === shown.number && story === shown.story && host === shown.host) return;
      if (story && story !== shown.story && !reduced()) {
        burstUntil = performance.now() + SPARKLES.burst * 1000;
        fullBurst = true;
      }
      shown = { number, story, host };
      mesh.visible = true;
      redraw();
    },
    /** Keeps the sparkles coming (someone who hasn't read the story yet). */
    magic(on) {
      magic = on;
    },
    hide() {
      mesh.visible = false;
      sparks.visible = false;
      magic = false;
      burstUntil = 0;
    },
    hover(on) {
      hovered = on;
    },
    /** Turns it to read the right way up from `camera`, eases its glow and moves the sparkles. */
    tick(dt, camera) {
      mesh.rotation.set(-Math.PI / 2, Math.atan2(camera.position.x, camera.position.z), 0);
      const burst = performance.now() < burstUntil;
      const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 260);
      const want = magic || burst ? GLOW.magic * pulse : hovered ? GLOW.hover : GLOW.rest;
      mesh.material.emissiveIntensity += (want - mesh.material.emissiveIntensity) * Math.min(1, dt * 6);
      mesh.material.emissive.lerp(magic || burst ? GOLD : WHITE, Math.min(1, dt * 4));

      const making = mesh.visible && (burst || magic) && !reduced();
      // A burst spawns them all at once; after that, steadily, as they go out.
      const spawning = making ? (fullBurst ? count : Math.ceil(count * dt / SPARKLES.life[1])) : 0;
      fullBurst = false;
      let fresh = spawning;
      let any = false;
      for (let i = 0; i < count; i++) {
        const m = motes[i];
        if (!m.alive && fresh > 0) {
          spawn(m);
          fresh--;
        }
        if (m.alive) {
          m.age += dt;
          if (m.age >= m.life) m.alive = false;
        }
        if (!m.alive) {
          colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = 0;
          continue;
        }
        any = true;
        // Up and round the paper, drawing in a little as they rise; twinkling, in and out.
        const t = m.age / m.life;
        const a = m.angle + m.spin * m.age;
        const r = m.radius * (1 - 0.35 * t);
        positions[i * 3] = Math.sin(a) * r;
        positions[i * 3 + 1] = TABLE.height + 0.02 + m.rise * m.age;
        positions[i * 3 + 2] = Math.cos(a) * r;
        const k = Math.sin(Math.PI * t) * (0.65 + 0.35 * Math.sin(m.age * 14 + i));
        colors[i * 3] = m.tint.r * k;
        colors[i * 3 + 1] = m.tint.g * k;
        colors[i * 3 + 2] = m.tint.b * k;
      }
      sparks.visible = any;
      if (any) {
        sparkGeometry.attributes.position.needsUpdate = true;
        sparkGeometry.attributes.color.needsUpdate = true;
      }
    },
    dispose() {
      scene.remove(mesh, sparks);
      mesh.geometry.dispose();
      mesh.material.dispose();
      texture.dispose();
      sparkGeometry.dispose();
      sparks.material.dispose();
      sparkMap.dispose();
    },
  };
}
