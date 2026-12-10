import * as THREE from 'three';
import { MAX_SEATS } from '../../../shared/constants.js';
import { CLIPS, createAvatar } from './avatarModel.js';
import { CARD_SIZE, cardBack, cardFace } from './cardFace.js';
import { textSprite } from './labels.js';
import { loadModels } from './models.js';
import { buildScene } from './scenes.js';
import { TABLE, cardPlace, seatPlace } from './seats.js';

// The 3D room, seen through your own eyes (the user's call, 2026-12-10):
// you sit in your chair, your body below you, everyone else round the table
// with their cards in front of them, face down once they've voted. At the
// reveal the cards turn over one after another round the table, then stand
// up and turn to face you so you can read them from across the room. Drag to
// look round, scroll to zoom, double-click to look back at the table.
// Watchers stand in a back corner.
//
// `createTableView(container)` → { setState(state), emote(fromId, emote), dispose() }

export const EMOJI = { wave: '👋', 'thumbs-up': '👍', think: '🤔', laugh: '😂', facepalm: '🤦', cheer: '🎉' };

/** Seconds between one card turning over and the next. */
const FLIP_STAGGER = 0.09;
const FLIP_SPEED = 9;
const EMOTE_SECONDS = 2.6;
/** A revealed card stands this far up from flat (radians) and grows this much, to read from across the table. */
const STAND_ANGLE = 1.25;
const STAND_SCALE = 1.5;
/** Your eyes, seated, in your seat's space (avatarModel's seated head, a little forward). */
const EYE = { y: 1.3, forward: 0.02 };
/** Looking round from the chair: how far (radians) either way, and up and down. */
const LOOK = { yaw: 1.9, up: 0.5, down: 1.0 };
/** Horizontal field of view (degrees) kept on any screen shape, within the vertical limits. */
const FOV = { horizontal: 82, min: 50, max: 84 };
/** On a tall screen the hand of cards covers the bottom third: look a little lower so the table sits above it. */
const PORTRAIT_TILT = -0.14;

export function createTableView(container, { lite = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: !lite });
  renderer.setPixelRatio(lite ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1a1410');
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
  scene.add(camera);

  const hemi = new THREE.HemisphereLight('#ffffff', '#8a7a66', 1);
  const sun = new THREE.DirectionalLight('#fff4e0', 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lite ? 512 : 2048, lite ? 512 : 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 40 });
  sun.shadow.bias = -0.0005;
  scene.add(hemi, sun, sun.target);

  let models = null;
  let place = null;
  let sceneId = null;

  function setScene(id) {
    if (!models || id === sceneId) return;
    sceneId = id;
    if (place) scene.remove(place.group);
    place = buildScene(id, models);
    scene.add(place.group);
    scene.background = new THREE.Color(place.sky);
    scene.fog = place.fog ? new THREE.Fog(place.fog.color, place.fog.near, place.fog.far) : null;
    sun.color.set(place.sun.color);
    sun.intensity = place.sun.intensity;
    sun.position.set(...place.sun.position);
    hemi.color.set(place.hemi.sky);
    hemi.groundColor.set(place.hemi.ground);
    hemi.intensity = place.hemi.intensity;
  }

  // Cards: a face (up) and a back (down) on a pivot that turns over, on a
  // lift that stands the card up, on a yaw that turns it.
  const cardGeo = new THREE.PlaneGeometry(CARD_SIZE.w, CARD_SIZE.h);
  function createCard() {
    const yaw = new THREE.Group();
    const lift = new THREE.Group();
    const pivot = new THREE.Group();
    const face = new THREE.Mesh(cardGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }));
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.002;
    const back = new THREE.Mesh(cardGeo, new THREE.MeshStandardMaterial({ map: cardBack(), roughness: 0.6 }));
    back.rotation.x = Math.PI / 2;
    back.position.y = -0.002;
    face.castShadow = back.castShadow = true;
    pivot.add(face, back);
    lift.add(pivot);
    yaw.add(lift);
    scene.add(yaw);
    return { yaw, lift, pivot, face, label: null, flip: Math.PI, target: Math.PI, delay: 0, shown: 0, show: 0, stand: 0, home: 0 };
  }

  /** id → { avatar, tag, tagText, card, seat, bubbles, talk } */
  const people = new Map();
  let meId = null;
  let mySeat;
  let revealed = false;
  let lastState = null;

  function tagText(p) {
    return `${p.host ? '👑 ' : ''}${p.name}${p.connected ? '' : ' (away)'}`;
  }

  function seat(person, s) {
    const p = seatPlace(s, MAX_SEATS);
    person.avatar.group.position.set(p.x, place?.seat.lift ?? 0, p.z);
    person.avatar.group.rotation.y = p.facing;
    const c = cardPlace(s, MAX_SEATS);
    person.card.yaw.position.set(c.x, TABLE.height + 0.01, c.z);
    // The card's bottom edge toward its owner, so a revealed card reads from their side.
    person.card.home = p.facing + Math.PI;
    person.seat = s;
  }

  // First person: the camera sits at your eyes, looking at the table's
  // centre, turned by however far you've dragged.
  const view = { yaw: 0, pitch: 0, zoom: 1 };
  const eye = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  function aimCamera() {
    if (mySeat === null || mySeat === undefined) {
      // Watching: standing in the back corner, looking over the table between the seats.
      eye.set(-(TABLE.rx + 1.4), 1.75, -(TABLE.rz + 1.6));
    } else {
      const p = seatPlace(mySeat, MAX_SEATS);
      eye.set(p.x + Math.sin(p.facing) * EYE.forward, EYE.y, p.z + Math.cos(p.facing) * EYE.forward);
    }
    camera.position.copy(eye);
    // Straight at the table's centre, a little above the cards.
    ahead.set(0, TABLE.height + 0.15, 0);
    camera.lookAt(ahead);
    camera.rotation.order = 'YXZ';
    const base = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    const tilt = camera.aspect < 0.8 ? PORTRAIT_TILT : 0;
    camera.rotation.set(base.x + view.pitch + tilt, base.y + view.yaw, 0, 'YXZ');
  }

  function rebuildPeople() {
    for (const person of people.values()) {
      scene.remove(person.avatar.group, person.card.yaw);
      person.avatar.dispose();
    }
    people.clear();
    if (lastState) setState(lastState);
  }

  function setState(state) {
    lastState = state;
    setScene(state.scene);
    if (!models) return;
    meId = state.you?.id ?? null;
    const seated = state.players.filter(p => p.seat !== null);
    const ids = new Set(seated.map(p => p.id));

    for (const [id, person] of people) {
      if (ids.has(id) && person.self === (id === meId)) continue;
      scene.remove(person.avatar.group, person.card.yaw);
      person.avatar.dispose();
      people.delete(id);
    }

    const turning = state.round.revealed && !revealed;
    revealed = state.round.revealed;
    // Turned over one after another round the table, from seat 0.
    const order = seated.filter(p => p.card !== null).sort((a, b) => a.seat - b.seat).map(p => p.id);

    for (const p of seated) {
      let person = people.get(p.id);
      const self = p.id === meId;
      if (!person) {
        person = { avatar: createAvatar(models, p.avatar, { self }), self, card: createCard(), tag: null, tagText: '', seat: null, bubbles: [], talk: 0 };
        scene.add(person.avatar.group);
        people.set(p.id, person);
      } else {
        person.avatar.update(p.avatar);
      }
      if (person.seat !== p.seat) seat(person, p.seat);

      // Name tags over everyone else (yours would sit in your eyes).
      const text = self ? '' : tagText(p);
      if (text !== person.tagText) {
        if (person.tag) {
          person.avatar.group.remove(person.tag);
          person.tag.userData.dispose();
          person.tag = null;
        }
        if (text) {
          person.tag = textSprite(text, { color: p.connected ? '#2b2118' : '#8a8178' });
          person.tag.position.y = person.avatar.headTop + 0.12;
          person.avatar.group.add(person.tag);
        }
        person.tagText = text;
      }

      const card = person.card;
      card.show = p.voted ? 1 : 0;
      if (p.card && card.label !== p.card && (revealed || self)) {
        card.face.material.map = cardFace(p.card);
        card.face.material.needsUpdate = true;
        card.label = p.card;
      }
      if (revealed && p.card) {
        card.target = 0;
        if (turning) card.delay = order.indexOf(p.id) * FLIP_STAGGER;
      } else {
        card.target = Math.PI;
        card.delay = 0;
      }
    }

    const me = state.players.find(p => p.id === meId);
    const s = me ? me.seat : null;
    if (s !== mySeat) {
      mySeat = s;
      view.yaw = view.pitch = 0;
      aimCamera();
    }
  }

  function emote(fromId, name) {
    const person = people.get(fromId);
    if (!person || !EMOJI[name]) return;
    if (!person.self) {
      const bubble = textSprite(EMOJI[name], { size: 64, height: 0.34, border: null });
      bubble.position.y = person.avatar.headTop + 0.45;
      person.avatar.group.add(bubble);
      person.bubbles.push({ sprite: bubble, age: 0 });
    }
    // They say something while the bubble's up.
    person.talk = EMOTE_SECONDS;
    person.avatar.play(CLIPS.talk);
  }

  // Looking round: drag (mouse or finger), scroll to zoom, double-click to recentre.
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  let dragging = null;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || dragging.id !== e.pointerId) return;
    const speed = 0.005 / view.zoom;
    view.yaw = THREE.MathUtils.clamp(view.yaw + (e.clientX - dragging.x) * speed, -LOOK.yaw, LOOK.yaw);
    view.pitch = THREE.MathUtils.clamp(view.pitch + (e.clientY - dragging.y) * speed, -LOOK.down, LOOK.up);
    dragging.x = e.clientX;
    dragging.y = e.clientY;
    aimCamera();
  });
  const stop = () => { dragging = null; };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('dblclick', () => {
    view.yaw = view.pitch = 0;
    view.zoom = 1;
    resize();
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.zoom = THREE.MathUtils.clamp(view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 1, 2.5);
    resize();
  }, { passive: false });

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the table's width on screen: a tall phone gets a taller view, not a narrower one.
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV.horizontal / 2)) / camera.aspect;
    const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(tan)), FOV.min, FOV.max);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) / view.zoom));
    camera.updateProjectionMatrix();
    aimCamera();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  aimCamera();

  loadModels().then((m) => {
    models = m;
    if (lastState) setState(lastState);
    else setScene('tavern');
  }).catch((err) => {
    console.error('[poker] models failed to load', err);
  });

  const clock = new THREE.Clock();
  let time = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    time += dt;
    for (const person of people.values()) {
      person.avatar.tick(dt);
      if (person.talk > 0) {
        person.talk -= dt;
        if (person.talk <= 0) person.avatar.play(CLIPS.sit);
      }
      const c = person.card;
      // Appear / disappear: drop onto the table.
      c.shown += (c.show - c.shown) * Math.min(1, dt * 12);
      c.yaw.visible = c.shown > 0.02;
      if (c.delay > 0) {
        c.delay -= dt;
      } else {
        c.flip += (c.target - c.flip) * Math.min(1, dt * FLIP_SPEED);
      }
      c.pivot.rotation.z = c.flip;
      // Lifted mid-turn so it doesn't cut through the table.
      c.pivot.position.y = Math.sin(c.flip) * CARD_SIZE.w * 0.6;
      // Once face up, stand up and turn to you (your own stays put: it's right in front of you).
      const standing = c.target === 0 && c.flip < 0.2 && !person.self ? 1 : 0;
      c.stand += (standing - c.stand) * Math.min(1, dt * 6);
      const toYou = Math.atan2(camera.position.x - c.yaw.position.x, camera.position.z - c.yaw.position.z);
      let turn = toYou - c.home;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      c.yaw.rotation.y = c.home + turn * c.stand;
      c.lift.rotation.x = STAND_ANGLE * c.stand;
      // Grown with distance: across the table it needs to be bigger to read; beside you it doesn't.
      const far = THREE.MathUtils.clamp((camera.position.distanceTo(c.yaw.position) - 1.2) / 2.5, 0, 1);
      const grow = 1 + (STAND_SCALE - 1) * far * c.stand;
      c.yaw.scale.setScalar(c.shown * grow);
      c.lift.position.y = Math.sin(STAND_ANGLE * c.stand) * CARD_SIZE.h * 0.5;

      for (const b of person.bubbles) {
        b.age += dt;
        b.sprite.position.y = person.avatar.headTop + 0.45 + b.age * 0.18;
        b.sprite.material.opacity = Math.min(1, (EMOTE_SECONDS - b.age) * 2);
      }
      for (const b of person.bubbles.filter(b => b.age >= EMOTE_SECONDS)) {
        person.avatar.group.remove(b.sprite);
        b.sprite.userData.dispose();
      }
      person.bubbles = person.bubbles.filter(b => b.age < EMOTE_SECONDS);
    }
    place?.tick(dt, time);
    renderer.render(scene, camera);
  });

  return {
    setState,
    emote,
    scene,
    camera,
    /** Dev: swap every avatar (after a model change). */
    rebuildPeople,
    dispose() {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      renderer.dispose();
      canvas.remove();
    },
  };
}
