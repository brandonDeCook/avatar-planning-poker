import * as THREE from 'three';
import { MAX_SEATS } from '../../../shared/constants.js';
import { CLAP, CLIPS, EMOTE_CLIPS, createAvatar } from './avatarModel.js';
import { createBattleView } from './battleView.js';
import { cardFace } from './cardFace.js';
import { createCard, placeCard, setFace } from './cards.js';
import { textSprite } from './labels.js';
import { SHADOW_LAYER } from './mergeStatic.js';
import { loadModels } from './models.js';
import { buildScene } from './scenes.js';
import { TABLE, cardPlace, seatPlace } from './seats.js';
import { createReactions } from './reactions.js';
import { createStoryPaper } from './storyPaper.js';
import { THROW_RELEASE } from './gestures.js';

// The 3D room, seen through your own eyes (the user's call, 2026-12-10):
// you sit in your chair, your body below you, everyone else round the table.
// Voting puts a card in your hand, its back to the others, and a ✅ on your
// name tag (ready); at the reveal everyone lays theirs face up on the
// table, one after another round it, and it stands to face you (cards.js).
// Heads turn to whoever just did something, and wander when
// nothing's happening. Drag to look round, scroll to zoom, double-click to
// look back at the table. Watchers stand in a back corner. Third person
// (the user's call, 2026-12-10, to see yourself as others do) puts the
// camera up behind your chair, your whole avatar in view. The story is a
// sheet of paper in the middle of the table (storyPaper.js): tapping it
// calls `onStory` (the HUD opens it to read, or for the host to write), and
// it sparkles (`setMagic`) until you have. When a monster turns up
// (battleView.js), it takes over the camera and, in a fight, the avatars;
// everyone's back in their chair when it's gone.
//
// `createTableView(container, { lite, onStory, onSound })` → { setState(state), setMagic(on), emote(fromId, emote), paper(fromId, targetId), dispose() }

export const EMOJI = { wave: '👋', 'thumbs-up': '👍', laugh: '😂', facepalm: '🤦', cheer: '🎉' };

/** Seconds between one player laying their card and the next. */
const LAY_STAGGER = 0.16;
/** The reach starts this long before the card leaves the hand (yours a little longer, to see it). */
const REACH_LEAD = 0.3;
const OWN_REACH_LEAD = 0.45;
const EMOTE_SECONDS = 2.6;
/** Seconds everyone looks at whoever just acted; then they glance about every few seconds. */
const FOCUS_SECONDS = 2.5;
const GLANCE_SECONDS = [2.5, 7];
/** Third person: the camera this far behind your seat and this high, looking at a spot this far in front of it (and this high), so you sit mid-screen above the hand of cards. */
const BEHIND = { back: 2.2, y: 2.1, ahead: 1.0, at: 0.6 };
/** Your eyes, seated, in your seat's space: just in front of avatarModel's seated head (its bone at 1.18 up, 0.15 back). */
const EYE = { y: 1.28, forward: -0.07 };
/** Looking round from the chair: how far (radians) either way, and up and down. */
const LOOK = { yaw: 1.9, up: 0.5, down: 1.0 };
/** Horizontal field of view (degrees) kept on any screen shape, within the vertical limits. */
const FOV = { horizontal: 82, min: 50, max: 84 };
/** A press that moves less than this (px) is a tap, not a look round. */
const TAP_SLOP = 8;
/** On a tall screen the hand of cards covers the bottom third: look a little lower so the table sits above it. */
const PORTRAIT_TILT = -0.14;

export function createTableView(container, { lite = false, onStory = () => {}, onSound = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: !lite });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lite ? 1.5 : 2));
  // Phones keep their shadows (the user's call, 2026-12-10), on a smaller map.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const reactions = createReactions(scene, { lite });
  const storyPaper = createStoryPaper(scene, { lite });
  scene.background = new THREE.Color('#1a1410');
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
  scene.add(camera);

  const hemi = new THREE.HemisphereLight('#ffffff', '#8a7a66', 1);
  const sun = new THREE.DirectionalLight('#fff4e0', 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 40 });
  sun.shadow.bias = -0.0005;
  // The avatars' shadows are shapes only it sees (mergeStatic.js shadowShapes).
  sun.shadow.camera.layers.enable(SHADOW_LAYER);
  scene.add(hemi, sun, sun.target);

  let models = null;
  let place = null;
  let sceneId = null;
  /** The monster fight's view, once the models are in. */
  let battle = null;

  function setScene(id) {
    if (!models || id === sceneId) return;
    sceneId = id;
    if (place) {
      scene.remove(place.group);
      place.dispose?.();
    }
    place = buildScene(id, models);
    scene.add(place.group);
    battle?.setPlace(place);
    scene.background = new THREE.Color(place.sky);
    scene.fog = place.fog ? new THREE.Fog(place.fog.color, place.fog.near, place.fog.far) : null;
    sun.color.set(place.sun.color);
    sun.intensity = place.sun.intensity;
    sun.position.set(...place.sun.position);
    hemi.color.set(place.hemi.sky);
    hemi.groundColor.set(place.hemi.ground);
    hemi.intensity = place.hemi.intensity;
  }

  /** id → { avatar, self, card, tag, tagText, seat, facing, bubbles, talk, reach, voted, card label, glance } */
  const people = new Map();
  let meId = null;
  let mySeat;
  let revealed = false;
  let lastState = null;
  /** Whoever acted last, for a few seconds: everyone looks at them. */
  let focus = { id: null, until: 0 };
  let time = 0;
  let thirdPerson = false;

  function tagText(p) {
    return `${p.host ? '👑 ' : ''}${p.name}${p.connected ? '' : ' (away)'}`;
  }

  function seat(person, s) {
    const p = seatPlace(s, MAX_SEATS);
    person.avatar.group.position.set(p.x, place?.seat.lift ?? 0, p.z);
    person.avatar.group.rotation.y = p.facing;
    person.facing = p.facing;
    const c = cardPlace(s, MAX_SEATS);
    person.card.spot.set(c.x, TABLE.height, c.z);
    // The card's bottom edge toward its owner, so a laid card reads from their side.
    person.card.home = p.facing + Math.PI;
    person.seat = s;
  }

  function remove(id, person) {
    scene.remove(person.avatar.group, person.card.root);
    person.avatar.dispose();
    people.delete(id);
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
    } else if (thirdPerson) {
      const p = seatPlace(mySeat, MAX_SEATS);
      eye.set(p.x - Math.sin(p.facing) * BEHIND.back, BEHIND.y, p.z - Math.cos(p.facing) * BEHIND.back);
    } else {
      const p = seatPlace(mySeat, MAX_SEATS);
      eye.set(p.x + Math.sin(p.facing) * EYE.forward, EYE.y, p.z + Math.cos(p.facing) * EYE.forward);
    }
    camera.position.copy(eye);
    // Straight at the table's centre, a little above the cards (from behind your chair, just in front of you).
    ahead.set(0, TABLE.height + 0.15, 0);
    if (thirdPerson && mySeat !== null && mySeat !== undefined) {
      const p = seatPlace(mySeat, MAX_SEATS);
      ahead.set(p.x + Math.sin(p.facing) * BEHIND.ahead, BEHIND.at, p.z + Math.cos(p.facing) * BEHIND.ahead);
    }
    camera.lookAt(ahead);
    camera.rotation.order = 'YXZ';
    const base = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    const tilt = camera.aspect < 0.8 ? PORTRAIT_TILT : 0;
    camera.rotation.set(base.x + view.pitch + tilt, base.y + view.yaw, 0, 'YXZ');
  }

  function rebuildPeople() {
    for (const [id, person] of people) remove(id, person);
    if (lastState) setState(lastState);
  }

  function setState(state) {
    const previous = lastState;
    lastState = state;
    const wasRevealed = previous?.round.phase === 'revealed';
    const isRevealed = state.round.phase === 'revealed';
    /** A monster's here: everyone's seen whole (the camera's out of your head), and the table's things put away. */
    const monster = !!state.event;
    const monsterGone = !!previous?.event && !monster;
    if (previous?.code !== state.code || previous?.round.number !== state.round.number || previous?.deck !== state.deck
      || previous?.scene !== state.scene || (wasRevealed && !isRevealed) || (monster && !previous?.event)) reactions.clear();
    if (previous?.code === state.code && previous.round.number === state.round.number
      && !wasRevealed && isRevealed && state.round.summary?.celebrate) {
      reactions.celebrate();
      // Everyone applauds, once their card's down.
      for (const [id, person] of people) setTimeout(() => people.get(id) === person && person.avatar.act(CLAP), 900 + Math.random() * 400);
    }
    setScene(state.scene);
    if (state.you && !monster) storyPaper.set({ number: state.round.number, story: state.round.story ?? '', host: !!state.you.host });
    else storyPaper.hide();
    if (!models) return;
    meId = state.you?.id ?? null;
    const seated = state.players.filter(p => p.seat !== null);
    const ids = new Set(seated.map(p => p.id));

    for (const [id, person] of people) {
      if (!ids.has(id) || person.self !== (id === meId && !thirdPerson && !monster)) remove(id, person);
    }

    const turning = isRevealed && !revealed;
    revealed = isRevealed;
    // Laid one after another round the table, from seat 0.
    const order = seated.filter(p => p.card !== null).sort((a, b) => a.seat - b.seat).map(p => p.id);

    for (const p of seated) {
      let person = people.get(p.id);
      const mine = p.id === meId;
      /** Seen through your own eyes (first person): headless, your hand in view. */
      const self = mine && !thirdPerson && !monster;
      if (!person) {
        person = {
          avatar: createAvatar(models, p.avatar, { self }),
          self,
          card: createCard(scene),
          tag: null,
          tagText: '',
          seat: null,
          facing: 0,
          bubbles: [],
          talk: 0,
          reach: -1,
          voted: p.voted,
          glance: { id: null, until: 0 },
        };
        scene.add(person.avatar.group);
        people.set(p.id, person);
      } else {
        person.avatar.update(p.avatar);
      }
      if (person.seat !== p.seat || monsterGone) seat(person, p.seat);
      if (monsterGone) person.avatar.play(CLIPS.sit);

      // Name tags over everyone else (yours would sit in your eyes): ✅ once they've picked a card;
      // after the reveal, who's at either end of a wide spread, and what they said.
      const discussion = isRevealed ? state.round.summary?.discussion : null;
      const extreme = discussion?.low === p.id ? 'Low' : discussion?.high === p.id ? 'High' : null;
      const ready = p.voted && !isRevealed ? '✅ ' : '';
      const text = mine ? '' : `${ready}${tagText(p)}${extreme ? ` · ${extreme}: ${p.card}` : ''}`;
      if (text !== person.tagText) {
        if (person.tag) {
          person.avatar.group.remove(person.tag);
          person.tag.userData.dispose();
          person.tag = null;
        }
        if (text) {
          person.tag = textSprite(text, {
            color: p.connected ? '#2b2118' : '#8a8178',
            background: extreme ? '#ffe398' : 'rgba(255,250,240,0.92)',
            border: extreme ? '#9d6100' : '#2b2118',
          });
          person.avatar.group.add(person.tag);
        }
        person.tagText = text;
      }
      // Standing up to fight: over their standing heads.
      if (person.tag) person.tag.position.y = monster ? 2.1 : person.avatar.headTop + 0.12;

      // Someone picking up (or putting back) a card draws the table's eyes.
      if (p.voted !== person.voted && !revealed) focus = { id: p.id, until: time + FOCUS_SECONDS };
      person.voted = p.voted;

      const card = person.card;
      card.show = p.voted && !monster ? 1 : 0;
      if (p.card && card.label !== p.card && (revealed || mine)) {
        setFace(card, cardFace(p.card));
        card.label = p.card;
      }
      // Held until the reveal; then reach out and lay it down, in turn (the hold lets go as it leaves the hand: see the loop).
      if (revealed && p.card) {
        if (turning) {
          const wait = order.indexOf(p.id) * LAY_STAGGER;
          card.delay = wait + (self ? OWN_REACH_LEAD : REACH_LEAD);
          person.reach = wait;
        }
        card.layWant = 1;
      } else {
        card.layWant = 0;
        card.delay = 0;
        person.reach = -1;
      }
    }

    const me = state.players.find(p => p.id === meId);
    const s = me ? me.seat : null;
    if (s !== mySeat || monsterGone) {
      mySeat = s;
      view.yaw = view.pitch = 0;
      aimCamera();
    }
    battle?.set(state.event ?? null, state.serverNow);
    // In a fight, whoever isn't in the party (they sat down after it started) watches out of sight.
    const party = battle?.heroes ?? new Set();
    for (const [id, person] of people) person.avatar.group.visible = !party.size || party.has(id);
  }

  /** `fromId` emotes `name`: how long (s) they're busy acting it out. */
  function emote(fromId, name) {
    const person = people.get(fromId);
    if (!person || !EMOJI[name]) return 0;
    if (!person.self) {
      const bubble = textSprite(EMOJI[name], { size: 64, height: 0.34, border: null });
      bubble.position.y = person.avatar.headTop + 0.45;
      person.avatar.group.add(bubble);
      person.bubbles.push({ sprite: bubble, age: 0 });
    }
    // They act it out (a clip of its own, or a pose with something said while the bubble's up); everyone looks.
    let seconds;
    if (EMOTE_CLIPS[name]) seconds = person.avatar.act(EMOTE_CLIPS[name]);
    else {
      seconds = Math.max(person.avatar.gesture(name), EMOTE_SECONDS);
      person.talk = EMOTE_SECONDS;
      person.avatar.play(CLIPS.talk);
    }
    focus = { id: fromId, until: time + FOCUS_SECONDS };
    return seconds;
  }

  function paper(fromId, targetId) {
    const from = people.get(fromId);
    const target = people.get(targetId);
    if (!from || !target) return;
    // They throw it; it leaves the hand mid-swing, hits the target's chest and drops on the table in front of them.
    from.avatar.gesture('throw');
    const release = new THREE.Vector3();
    const end = target.avatar.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
    const rest = target.card.spot.clone().lerp(new THREE.Vector3(0, TABLE.height, 0), 0.25);
    rest.y = TABLE.height + 0.05;
    reactions.throwPaper(() => from.avatar.handPosition(release), end, rest, THROW_RELEASE);
    focus = { id: targetId, until: time + FOCUS_SECONDS };
  }

  /** Who `person` is looking at now: whoever acted last, else someone they glance at now and then (or no one). */
  function lookTarget(id, person) {
    if (focus.id && focus.id !== id && time < focus.until && people.has(focus.id)) return people.get(focus.id);
    if (time >= person.glance.until) {
      const others = [...people.keys()].filter(o => o !== id);
      // Now and then straight ahead, at the table.
      const pick = Math.random() < 0.3 || !others.length ? null : others[Math.floor(Math.random() * others.length)];
      person.glance = { id: pick, until: time + GLANCE_SECONDS[0] + Math.random() * (GLANCE_SECONDS[1] - GLANCE_SECONDS[0]) };
    }
    return person.glance.id ? people.get(person.glance.id) : null;
  }

  // Looking round: drag (mouse or finger), scroll to zoom, double-click to recentre.
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  let dragging = null;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  /** Whether the screen point under `e` is on the story paper. */
  function onPaper(e) {
    if (!storyPaper.mesh.visible) return false;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObject(storyPaper.mesh).length > 0;
  }
  canvas.addEventListener('pointerdown', (e) => {
    dragging = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    // A monster's camera isn't yours to turn.
    if (battle?.active) return;
    if (!dragging) {
      // A mouse over the paper: it lights up and the pointer says you can tap it.
      const over = e.pointerType === 'mouse' && onPaper(e);
      storyPaper.hover(over);
      canvas.style.cursor = over ? 'pointer' : '';
      return;
    }
    if (dragging.id !== e.pointerId) return;
    const speed = 0.005 / view.zoom;
    view.yaw = THREE.MathUtils.clamp(view.yaw + (e.clientX - dragging.x) * speed, -LOOK.yaw, LOOK.yaw);
    view.pitch = THREE.MathUtils.clamp(view.pitch + (e.clientY - dragging.y) * speed, -LOOK.down, LOOK.up);
    dragging.x = e.clientX;
    dragging.y = e.clientY;
    aimCamera();
  });
  const stop = () => { dragging = null; };
  canvas.addEventListener('pointerup', (e) => {
    const tap = dragging && Math.hypot(e.clientX - dragging.startX, e.clientY - dragging.startY) < TAP_SLOP;
    stop();
    if (tap && onPaper(e)) onStory();
  });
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
    battle = createBattleView({ scene, models, people, onSound });
    if (place) battle.setPlace(place);
    if (lastState) setState(lastState);
    else setScene('tavern');
  }).catch((err) => {
    console.error('[poker] models failed to load', err);
  });

  const clock = new THREE.Clock();
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let monsterCamera = false;
  const hand = new THREE.Vector3();
  const holderEye = new THREE.Vector3();
  const knuckles = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    time += dt;
    const fight = battle?.active ? battle.heroes : null;
    for (const [id, person] of people) {
      // The fight moves its party; they just animate.
      if (fight?.has(id)) {
        person.avatar.tick(dt);
        continue;
      }
      if (!person.self && !battle?.active) {
        const target = lookTarget(id, person);
        const { x, z } = person.avatar.group.position;
        const yaw = target ? Math.atan2(target.avatar.group.position.x - x, target.avatar.group.position.z - z) - person.facing : 0;
        person.avatar.lookToward(Math.atan2(Math.sin(yaw), Math.cos(yaw)));
      }
      const c = person.card;
      person.avatar.hold(c.show > 0 && (!c.layWant || c.delay > 0));
      if (person.reach >= 0) {
        person.reach -= dt;
        if (person.reach < 0) person.avatar.gesture(person.self ? 'lay-self' : 'lay');
      }
      person.avatar.tick(dt);
      if (person.talk > 0) {
        person.talk -= dt;
        if (person.talk <= 0) person.avatar.play(CLIPS.sit);
      }
      // After the bones move, so the card is in the hand where it is this frame.
      person.avatar.handPosition(hand);
      person.avatar.knucklePosition(knuckles);
      person.avatar.eyePosition(holderEye);
      placeCard(person.card, { dt, hand, knuckles, eye: holderEye, own: person.self });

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
    place?.tick(dt, time, new Set([...people.values()].map(p => p.seat).filter(s => s !== undefined && s !== null)), !!battle?.active);
    battle?.tick(dt);
    camPos.copy(camera.position);
    camera.getWorldDirection(camLook).multiplyScalar(4).add(camera.position);
    if (battle?.cameraPose(camPos, camLook, dt)) {
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      monsterCamera = true;
    } else if (monsterCamera) {
      monsterCamera = false;
      aimCamera();
    }
    reactions.tick(dt);
    storyPaper.tick(dt, camera);
    renderer.render(scene, camera);
  });

  return {
    setState,
    /** The story paper keeps sparkling (you haven't read it yet). */
    setMagic(on) {
      storyPaper.magic(on);
    },
    emote,
    paper,
    scene,
    camera,
    renderer,
    /** First person (false) or from behind your chair (true). */
    setThirdPerson(on) {
      thirdPerson = on;
      view.yaw = view.pitch = 0;
      rebuildPeople();
      aimCamera();
    },
    /** Dev: everyone at the table, by id. */
    people,
    /** Dev: swap every avatar (after a model change). */
    rebuildPeople,
    dispose() {
      battle?.dispose();
      reactions.dispose();
      storyPaper.dispose();
      observer.disconnect();
      renderer.setAnimationLoop(null);
      renderer.dispose();
      canvas.remove();
    },
  };
}
