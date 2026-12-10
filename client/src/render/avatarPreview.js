import * as THREE from 'three';
import { CLIPS, createAvatar } from './avatarModel.js';
import { loadModels } from './models.js';

// Your avatar on a slow turntable, on the title screen, changing as you pick.
// Its own small renderer, so it works before the room's scene exists.

export function createAvatarPreview(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  camera.position.set(0, 1.15, 4.1);
  camera.lookAt(0, 0.95, 0);
  const key = new THREE.DirectionalLight('#fff1dc', 2.4);
  key.position.set(2, 3, 3);
  scene.add(new THREE.HemisphereLight('#ffffff', '#7a6450', 1.3), key);

  let avatar = null;
  let wanted = null;
  let models = null;
  loadModels().then((m) => {
    models = m;
    if (wanted) show(wanted);
  });

  function show(a) {
    wanted = a;
    if (!models) return;
    if (!avatar) {
      avatar = createAvatar(models, a);
      avatar.play(CLIPS.stand, { fade: 0 });
      scene.add(avatar.group);
    } else {
      avatar.update(a);
    }
  }

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  // Drag to turn it yourself; it carries on turning slowly after.
  const spin = 0.5;
  let drag = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { drag = e.clientX; renderer.domElement.setPointerCapture(e.pointerId); });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (drag === null || !avatar) return;
    avatar.group.rotation.y += (e.clientX - drag) * 0.01;
    drag = e.clientX;
  });
  renderer.domElement.addEventListener('pointerup', () => { drag = null; });

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    if (!avatar || container.offsetParent === null) return;
    if (drag === null) avatar.group.rotation.y += dt * spin;
    avatar.tick(dt);
    renderer.render(scene, camera);
  });

  return {
    show,
    dispose() {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      renderer.dispose();
    },
  };
}
