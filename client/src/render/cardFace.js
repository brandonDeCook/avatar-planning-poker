import * as THREE from 'three';

// Card textures drawn on a canvas: one back shared by every card, one face per
// label (cached; a deck has at most 14).

const W = 256;
const H = 360;
const faces = new Map();
let back = null;

function canvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c;
}

function rounded(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function cardBack() {
  if (back) return back;
  const c = canvas();
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  rounded(g, 0, 0, W, H, 28);
  g.fill();
  g.fillStyle = '#3d6fd1';
  rounded(g, 14, 14, W - 28, H - 28, 20);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 6;
  for (let i = -H; i < W + H; i += 34) {
    g.beginPath();
    g.moveTo(i, 14);
    g.lineTo(i + H, H - 14);
    g.stroke();
  }
  g.fillStyle = '#ffffff';
  g.font = 'bold 96px "Lilita One", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', W / 2, H / 2);
  back = texture(c);
  return back;
}

export function cardFace(label) {
  if (faces.has(label)) return faces.get(label);
  const c = canvas();
  const g = c.getContext('2d');
  g.fillStyle = '#fffaf0';
  rounded(g, 0, 0, W, H, 28);
  g.fill();
  g.strokeStyle = '#2b2118';
  g.lineWidth = 10;
  rounded(g, 12, 12, W - 24, H - 24, 20);
  g.stroke();
  g.fillStyle = '#2b2118';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = label.length > 2 ? 110 : 170;
  g.font = `bold ${size}px "Lilita One", sans-serif`;
  g.fillText(label, W / 2, H / 2 + 8);
  g.font = 'bold 44px "Lilita One", sans-serif';
  g.fillText(label, 46, 52);
  const t = texture(c);
  faces.set(label, t);
  return t;
}

export const CARD_SIZE = { w: 0.32, h: 0.45 };
