import * as THREE from 'three';
import { TABLE } from './seats.js';

// The story on a sheet of paper in the middle of the table (the user's call,
// 2026-12-10): it shows the round and what we're estimating, turned so it
// reads the right way up from your chair. Tapping it opens it to read (and
// write) over the table (hud.js); a new story makes it glow for a moment so
// people know to look.

/** The sheet's size on the table (m): bigger than a real page, to read and tap from across it. */
const SIZE = { w: 0.5, h: 0.64 };
/** Its own glow, so it reads by candlelight (it sits right under the tavern's chandelier, so only a little); more when you point at it or the story changes. */
const GLOW = { rest: 0.04, hover: 0.25, news: 0.4 };
const PIXELS = { w: 512, h: 658 };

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

function draw(canvas, number, story) {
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
  const lines = story ? wrap(g, story, w - 90, 7) : ['No story yet'];
  const lineHeight = story ? 54 : 44;
  const top = 120 + Math.max(0, (7 - lines.length) * lineHeight) / 2 - 10;
  lines.forEach((l, i) => g.fillText(l, w / 2, top + i * lineHeight));

  g.fillStyle = '#4a3720';
  g.font = '600 26px Fredoka, sans-serif';
  g.fillText('Tap to read', w / 2, h - 70);
}

export function createStoryPaper(scene) {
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

  let shown = { number: 0, story: null };
  let hovered = false;
  /** Glowing for a new story: seconds left. */
  let news = 0;

  function redraw() {
    draw(canvas, shown.number, shown.story);
    texture.needsUpdate = true;
  }
  // The fonts may still be on their way the first time: draw again once they're in.
  document.fonts?.ready.then(() => shown.story !== null && redraw());

  return {
    mesh,
    /** Shows round `number`'s `story`; a changed story (not a new round's blank) glows. */
    set(number, story) {
      if (number === shown.number && story === shown.story) return;
      if (story && story !== shown.story) news = 2.5;
      shown = { number, story };
      mesh.visible = true;
      redraw();
    },
    hide() {
      mesh.visible = false;
    },
    hover(on) {
      hovered = on;
    },
    /** Turns it to read the right way up from `camera`, and eases its glow. */
    tick(dt, camera) {
      mesh.rotation.set(-Math.PI / 2, Math.atan2(camera.position.x, camera.position.z), 0);
      news = Math.max(0, news - dt);
      const pulse = news > 0 ? GLOW.news * (0.6 + 0.4 * Math.sin(news * 8)) * Math.min(1, news) : 0;
      const want = Math.max(hovered ? GLOW.hover : GLOW.rest, pulse);
      mesh.material.emissiveIntensity += (want - mesh.material.emissiveIntensity) * Math.min(1, dt * 10);
    },
    dispose() {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      texture.dispose();
    },
  };
}
