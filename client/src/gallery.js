import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BODIES, DEFAULT_AVATAR, HAIRSTYLES, HAIR_COLORS, HEADWEAR, NECKWEAR, SHOULDERS, STYLES, TOPS, OUTFIT_COLORS, SKIN_TONES } from '../../shared/avatar.js';
import { createAvatar } from './render/avatarModel.js';
import { GESTURES } from './render/gestures.js';
import { loadModels, piece } from './render/models.js';
import { h } from './ui/dom.js';

// ?gallery: every imported model, to check by eye (docs/testing.md). An
// avatar with every choice and every clip the game ships, and every scene
// piece in rows by kit, each with its name.

export async function startGallery(container, panel) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c9d3dc');
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
  camera.position.set(0, 1.4, 3.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.9, 0);
  const sun = new THREE.DirectionalLight('#fff4e0', 2);
  sun.position.set(3, 6, 4);
  sun.castShadow = true;
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a7a66', 1.4), sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#9a9488' }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const labels = h('div.gallery-labels');
  document.body.append(labels);
  const models = await loadModels();
  const avatar = { ...DEFAULT_AVATAR };
  const view = createAvatar(models, avatar);
  scene.add(view.group);
  let clip = 'Idle_Loop';
  view.play(clip);

  // The kits in rows behind the avatar, each piece over its name.
  let z = -3;
  for (const [kitName, kit] of Object.entries(models.kits)) {
    let x = -6;
    let depth = 0;
    for (const name of kit.keys()) {
      const p = piece(kit, name);
      const box = new THREE.Box3().setFromObject(p);
      const w = box.max.x - box.min.x;
      p.position.set(x + w / 2 - (box.min.x + box.max.x) / 2, 0, z - (box.min.z + box.max.z) / 2);
      scene.add(p);
      const label = h('div.gallery-label', `${kitName}/${name}`);
      label.dataset.x = String(x + w / 2);
      label.dataset.z = String(z + 0.6);
      labels.append(label);
      x += Math.max(w, 0.6) + 0.5;
      depth = Math.max(depth, box.max.z - box.min.z);
    }
    z -= Math.max(depth, 1) + 2;
  }

  function choose(label, list, key, names = list) {
    return h('label', label, h('select', { onchange: (e) => { avatar[key] = list[e.target.selectedIndex]; view.update({ ...avatar }); } },
      list.map((v, i) => h('option', { selected: avatar[key] === v }, String(names[i])))));
  }
  const indexes = n => [...Array(n).keys()];
  panel.replaceChildren(h('div.panel.gallery',
    h('h2', 'Gallery'),
    choose('Body', BODIES, 'body'),
    choose('Hair', HAIRSTYLES, 'hair'),
    choose('Hair colour', indexes(HAIR_COLORS.length), 'hairColor', HAIR_COLORS),
    choose('Skin', indexes(SKIN_TONES.length), 'skin', SKIN_TONES),
    choose('Top', TOPS, 'top'),
    choose('Top colour', indexes(OUTFIT_COLORS), 'topColor'),
    choose('Trousers', STYLES, 'legs'),
    choose('Trousers colour', indexes(OUTFIT_COLORS), 'legsColor'),
    choose('Boots', STYLES, 'feet'),
    choose('Boots colour', indexes(OUTFIT_COLORS), 'feetColor'),
    choose('Headwear', HEADWEAR, 'headwear'),
    choose('Shoulders', SHOULDERS, 'shoulders'),
    choose('Neck', NECKWEAR, 'neck'),
    choose('Gear colour', indexes(OUTFIT_COLORS), 'gearColor'),
    choose('Beard', [false, true], 'beard'),
    h('label', 'Clip', h('select', { onchange: (e) => { clip = e.target.value; view.play(clip); } },
      [...models.clips.keys()].sort().map(n => h('option', { selected: n === clip }, n)))),
    h('label', 'Gesture', h('select', { onchange: (e) => { view.gesture(e.target.value); e.target.value = ''; } },
      [h('option', { value: '' }, 'play one…'), ...Object.keys(GESTURES).map(n => h('option', { value: n }, n))])),
    h('label', 'Act out', h('select', { onchange: (e) => { view.act({ clip: e.target.value }); e.target.value = ''; } },
      [h('option', { value: '' }, 'play one…'), ...Object.keys(models.manifest.mixamo.clips).map(n => h('option', { value: n }, n))])),
    h('label.toggle', h('input', { type: 'checkbox', onchange: e => view.hold(e.target.checked) }), 'Hold a card'),
    h('p', `${(Object.values(models.manifest).reduce((n, v) => n + (v.bytes ?? 0), 0) / 1e6).toFixed(1)} MB in kits/anims; drag to turn, scroll to zoom`),
  ));

  function resize() {
    renderer.setSize(container.clientWidth, container.clientHeight, false);
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();
  const clock = new THREE.Clock();
  const v = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    view.tick(clock.getDelta());
    controls.update();
    renderer.render(scene, camera);
    for (const label of labels.children) {
      v.set(Number(label.dataset.x), 0, Number(label.dataset.z)).project(camera);
      label.hidden = v.z > 1 || Math.abs(v.x) > 1.1 || camera.position.distanceTo(controls.target) > 25;
      label.style.transform = `translate(${((v.x + 1) / 2) * container.clientWidth}px, ${((1 - v.y) / 2) * container.clientHeight}px) translate(-50%, 0)`;
    }
  });
  if (import.meta.env.DEV) window.gallery = { models, view, scene, camera, controls };
}
