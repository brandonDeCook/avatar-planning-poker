import * as THREE from 'three';

// Text that floats in the world and always faces the camera: name tags and
// emote bubbles. Drawn once on a canvas into a sprite.

export function textSprite(text, { size = 40, color = '#2b2118', background = 'rgba(255,250,240,0.92)', border = '#2b2118', height = 0.16 } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `${size}px "Fredoka", "Lilita One", sans-serif`;
  g.font = font;
  const pad = size * 0.45;
  c.width = Math.ceil(g.measureText(text).width + pad * 2);
  c.height = Math.ceil(size * 1.5);
  g.font = font;
  g.fillStyle = background;
  g.strokeStyle = border;
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(2, 2, c.width - 4, c.height - 4, c.height / 2 - 2);
  g.fill();
  if (border) g.stroke();
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2 + size * 0.04);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true }));
  sprite.renderOrder = 10;
  sprite.scale.set((height * c.width) / c.height, height, 1);
  sprite.userData.dispose = () => {
    map.dispose();
    sprite.material.dispose();
  };
  return sprite;
}
