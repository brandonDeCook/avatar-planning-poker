import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MONSTERS, SKILLS, shownBattle } from '../../../shared/battle.js';
import { loadBattleClips, loadMonster, piece, releaseSkeletons } from './models.js';

// The monster fight in 3D (the user's idea, 2026-12-11; the rules are
// shared/battle.js, the menus ui/battleHud.js). The monster turns up (the
// orc through the tavern door, the dragon circling over the clearing) and
// the camera pulls back to watch it while the table votes. If they fight,
// the table and chairs go, the party lines up facing it and the camera
// swings round behind them, a classic JRPG battle view. Each turn in the
// server's log plays out: fighters run in and swing, spells fly, numbers
// pop up over whoever's hit, at the turn's `lands` (shared/battle.js
// STAGE), when the fight's window shows them too. Then everyone's back at
// the table.
//
// `createBattleView({ scene, models, people, onSound })` → { setPlace(place),
// set(event, serverNow), tick(dt), cameraPose(out position, out look) (false
// when the table's own camera should be used), active, heroes (ids in the
// fight), dispose() }. `people` is the table's: id → { avatar } (the avatars
// stay the table's; the fight moves them).

/** Where a hero stands in the party's lines: rows of up to five, the second row back and staggered. */
function formation(i, n, party) {
  const perRow = n > 5 ? Math.ceil(n / 2) : n;
  const row = Math.floor(i / perRow);
  const inRow = row === 0 ? Math.min(n, perRow) : n - perRow;
  const j = i - row * perRow;
  return new THREE.Vector3(party.x + row * 1.3 + j * 0.12, 0, party.z + (j - (inRow - 1) / 2) * 1.15 + row * 0.55);
}

/**
 * Each move's clip and when it lands (s into it): the Mixamo fight clips
 * (anims/battle.glb) once they're in, else the library's. A role's swing is
 * under its name. (The library's own sword and spell stances hold an arm out:
 * a T-pose from behind.)
 */
export const ACTS = {
  fighter: [['Battle_Slash', 0.8], ['Sword_Attack', 0.42]],
  tank: [['Battle_Slash', 0.8], ['Sword_Attack', 0.42]],
  mage: [['Punch_Jab', 0.42]],
  healer: [['Punch_Jab', 0.42]],
  power: [['Battle_Power', 1.3], ['Sword_Attack', 0.42]],
  fire: [['Battle_Throw', 1.1], ['Spell_Simple_Shoot', 0.38]],
  thunder: [['Battle_Up', 0.6], ['Spell_Simple_Shoot', 0.5]],
  cure: [['Battle_Heal', 0.8], ['Spell_Simple_Shoot', 0.38]],
  raise: [['Battle_Heal', 0.8], ['Spell_Simple_Shoot', 0.38]],
  cura: [['Battle_Wide', 1.5], ['Spell_Simple_Shoot', 0.38]],
  potion: [['Battle_Drink', 1.0], ['Interact', 0.38]],
  defend: [['Battle_Block', 0.2], ['Idle_Loop', 0.2]],
  wall: [['Battle_Block', 0.2], ['Idle_Loop', 0.2]],
  provoke: [['Battle_Taunt', 1.0], ['Spell_Simple_Shoot', 0.3]],
  party: [['Battle_Up', 0.6], ['Spell_Simple_Shoot', 0.5]],
};
export const CLIP = { idle: 'Idle_Loop', fight: 'Battle_Idle', jog: 'Jog_Fwd_Loop', hit: 'Hit_Chest', down: 'Death01', win: 'Dance_Loop', walk: 'Walk_Loop' };
/** Seconds: running in to swing, a fireball's flight, a monster's blow landing (without the clips' own timings). */
const TIME = { run: 0.55, fly: 0.45, monsterSwing: 0.5 };
/**
 * The Party Attack's energy blast (s; it lands at the turn's `lands`, 2.2):
 * motes leave each hero from `send`, `motes` apiece a `gap` apart, and take
 * `rise` to reach the orb; it swells till `fire`, then flies `fly` at the monster.
 */
const BLAST = { send: 0.5, motes: 4, gap: 0.16, rise: 0.55, fire: 1.75, fly: 0.45 };
/** Each role's energy, as it flies into the blast. */
const ENERGY_COLOR = { fighter: '#ff9a3d', tank: '#6fb8ff', mage: '#c08bff', healer: '#7dff9a' };
/** A turn older than this (ms, by the server's clock) when it arrives isn't played (you joined mid-fight). */
const STALE_MS = 2500;
/** How fast the camera moves to a new view (per second), and how much it drifts while it's there. */
const CAMERA = { ease: 1.6, sway: 0.12 };

/** The orc until the Bestiary brute is in (scripts/asset-list.js MONSTER_FILES): a big green man in a horned helmet with an axe. */
/**
 * Each loaded monster (scripts/import-assets.js): how big (m, standing
 * `height`, or nose to tail `length`), how near a hero runs to swing at it
 * (`reach`, m from its middle), its clips for what the fight does (a
 * missing one is skipped; a missing death topples it), when each blow
 * lands (s into its clip), and how much lighter its colours are drawn
 * (`lift`: the dragon's dark bones are lost against the night).
 */
export const LOOKS = {
  orc: {
    height: 2.8,
    reach: 2.3,
    names: { idle: 'Idle', walk: 'Walk', attack: 'Swing', attack2: 'Spin', crush: 'Crush', hit: 'Hit', death: 'Death', windup: 'Battlecry', roar: 'Battlecry' },
    lands: { Swing: 0.9, Crush: 0.8, Spin: 1.0 },
  },
  dragon: {
    // 20 % bigger than first drawn, twice (the user, 2026-12-11: "too small for a dragon").
    length: 9.36,
    reach: 5.8,
    lift: 1.8,
    names: { idle: 'Idle', walk: 'Walk', fly: 'Run', attack: 'Attack', attack2: 'Skill_Slam', hit: 'Hit', death: 'Die', windup: 'Idle', roar: 'Attack' },
    lands: { Attack: 0.55, Skill_Slam: 0.95 },
  },
};

/** Asked for less motion (the system setting): the camera cuts instead of swinging and swaying, and the screen doesn't shake. */
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One soft round glow, for every spark, burst and fireball. */
let glowTexture = null;
function glow() {
  if (!glowTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.6)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    glowTexture = new THREE.CanvasTexture(c);
  }
  return glowTexture;
}

function glowSprite(color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  s.scale.setScalar(size);
  return s;
}

/** A number (damage white, healing green) drawn with an outline, to pop up and float off. */
function numberSprite(text, color) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = 'bold 56px "Fredoka", "Lilita One", sans-serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width + 24);
  c.height = 80;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 9;
  g.strokeStyle = 'rgba(20,12,8,0.95)';
  g.strokeText(text, c.width / 2, 42);
  g.fillStyle = color;
  g.fillText(text, c.width / 2, 42);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, fog: false }));
  s.renderOrder = 12;
  s.scale.set((0.42 * c.width) / c.height, 0.42, 1);
  return s;
}

/** A ring on the floor round someone's feet (provoking: red; defending: blue). */
function ring(color) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  return m;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export function createBattleView({ scene, models, people, onSound = () => {} }) {
  const root = new THREE.Group();
  scene.add(root);
  let place = null;
  let event = null;
  /** The server's clock minus ours (ms), so turn times can be compared with now. */
  let clockOffset = 0;
  let monster = null;
  let monsterKind = null;
  let lastSeq = 0;
  let time = 0;
  /** Things to do later: { at (s, by `clock`), fn }. */
  let timers = [];
  /**
   * The clock turns play out by (s): the real one, not the frames' (they're
   * capped, so a slow device would fall behind the server's times and the
   * window's numbers). `late`: how far behind a turn is as it starts (s).
   */
  const clock = () => performance.now() / 1000;
  let late = 0;
  /** Effects alive now: { object, age, life, tick(e, k) }. */
  let effects = [];
  /** Heroes by id: { role, home, facing, busy (s), down }. */
  const heroes = new Map();
  let shake = 0;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camReady = false;
  const marks = { taunt: new Map(), defend: new Map(), chill: new Map(), target: null, wall: null };

  const later = (seconds, fn) => timers.push({ at: clock() + seconds - late, fn });
  const avatarOf = id => people.get(id)?.avatar ?? null;
  const serverNow = () => Date.now() + clockOffset;
  const fighting = () => event && (event.phase === 'battle' || (event.phase === 'over' && event.result !== 'declined'));
  /** How fast the monster moves: quicker once it's roared, enraged (shared/battle.js `enrage.pace`, its turns' times too). */
  const pace = () => (event?.battle && event.phase === 'battle' && shownBattle(event.battle, serverNow()).enraged ? MONSTERS[event.monster].enrage.pace : 1);

  function effect(object, life, tick) {
    root.add(object);
    effects.push({ object, born: clock(), age: 0, life, tick });
  }

  /** A number pops up over `at` and floats away. */
  function popNumber(at, text, color) {
    const s = numberSprite(text, color);
    s.position.copy(at);
    effect(s, 1.3, (e, k) => {
      e.object.position.y = at.y + k * 0.7;
      e.object.material.opacity = Math.min(1, (1 - k) * 3);
      e.object.scale.setScalar(1).multiply(_v.set((0.42 * e.object.material.map.image.width) / 80, 0.42, 1)).multiplyScalar(k < 0.12 ? 0.6 + k * 4 : 1);
    });
  }

  /** A flash of light at `at` that swells and fades. */
  function burst(at, color, size = 1.2, life = 0.45) {
    const s = glowSprite(color, size * 0.3);
    s.position.copy(at);
    effect(s, life, (e, k) => {
      e.object.scale.setScalar(size * (0.3 + k * 0.9));
      e.object.material.opacity = 1 - k;
    });
  }

  /** Sparkles rising round `at` (healing: green; raising: gold). */
  function sparkle(at, color) {
    for (let i = 0; i < 10; i++) {
      const s = glowSprite(color, 0.16);
      const a = Math.random() * Math.PI * 2;
      const r = 0.15 + Math.random() * 0.3;
      const start = at.clone().add(_v.set(Math.cos(a) * r, Math.random() * 0.4, Math.sin(a) * r));
      const delay = Math.random() * 0.3;
      effect(s, 1.1 + delay, (e) => {
        const t = Math.max(0, e.age - delay);
        e.object.position.copy(start).add(_v.set(0, t * 1.3, 0));
        e.object.material.opacity = t > 0 ? Math.min(1, (1.1 - t) * 2) : 0;
      });
    }
    burst(at.clone().add(_v.set(0, 0.9, 0)), color, 1.6, 0.6);
  }

  /** A move's [clip, seconds until it lands]: the best one there is. */
  function act(key) {
    return ACTS[key].find(([name]) => models.clips.has(name)) ?? ACTS[key].at(-1);
  }

  /** A role's fighting stance: sword up (Mixamo's), or the library's idle. */
  function stance(role) {
    return (role === 'fighter' || role === 'tank') && models.clips.has(CLIP.fight) ? CLIP.fight : CLIP.idle;
  }

  // —— The monster ——

  /** The monster's model, behind one face: { group, height, play(name, once), act(name), tick(dt), dispose() }. */
  async function makeMonster(kind) {
    const gltf = await loadMonster(kind);
    if (gltf) {
      // A loaded model: its own skeleton and clips.
      const look = LOOKS[kind];
      const group = new THREE.Group();
      const body = SkeletonUtils.clone(gltf.scene);
      body.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          // Skinned: its bounds are its rest pose's, not where its clips take it.
          o.frustumCulled = false;
          if (look.lift) {
            o.material = o.material.clone();
            o.material.color.multiplyScalar(look.lift);
          }
        }
      });
      // Scaled to its size (the packs' own scales differ), its feet at the group's origin.
      group.add(body);
      group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(body);
      const size = box.getSize(new THREE.Vector3());
      body.scale.setScalar(look.height ? look.height / size.y : look.length / Math.max(size.x, size.z));
      group.updateMatrixWorld(true);
      box.setFromObject(body);
      body.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
      const mixer = new THREE.AnimationMixer(body);
      const clips = new Map(gltf.animations.map(c => [c.name, c]));
      let current = null;
      let acting = null;
      let base = look.names.idle;
      /** Toppling over (no death clip): how far, 0–1. */
      let topple = null;
      const start = (name, once) => {
        const clip = clips.get(name);
        if (!clip) return null;
        const a = mixer.clipAction(clip);
        a.reset();
        a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
        a.clampWhenFinished = once;
        a.play();
        return a;
      };
      const m = {
        group,
        height: box.max.y - box.min.y,
        names: look.names,
        reach: look.reach,
        lands: name => look.lands[name] ?? TIME.monsterSwing,
        play(name, once = false) {
          base = name;
          if (name === look.names.death && !clips.has(name)) topple = 0;
          if (acting) return;
          const a = start(name, once);
          if (a && current && current !== a) current.crossFadeTo(a, 0.3, false);
          current = a ?? current;
        },
        act(name) {
          const a = start(name, true);
          if (!a) return;
          (acting?.action ?? current)?.crossFadeTo(a, 0.2, false);
          acting = { action: a, left: a.getClip().duration };
        },
        tick(dt) {
          if (acting) {
            acting.left -= dt;
            if (acting.left <= 0.25) {
              // Back to what it was doing (if it has that clip: no death clip, it holds the blow and topples).
              const back = start(base, false);
              if (back) acting.action.crossFadeTo(back, 0.25, false);
              current = back ?? acting.action;
              acting = null;
            }
          }
          mixer.update(dt);
          if (topple !== null && topple < 1) {
            topple = Math.min(1, topple + dt * 1.6);
            body.rotation.z = (topple * topple * Math.PI) / 2;
          }
        },
        dispose() {
          mixer.stopAllAction();
          releaseSkeletons(body);
          if (look.lift) body.traverse(o => o.isMesh && o.material.dispose());
        },
      };
      m.play(m.names.idle);
      return m;
    }
    // Its file didn't load: the fight goes on (the menus, the numbers) with nothing to see.
    return {
      group: new THREE.Group(),
      height: 2.5,
      reach: 2.3,
      names: LOOKS[kind].names,
      lands: () => TIME.monsterSwing,
      play() {},
      act() {},
      tick() {},
      dispose() {},
    };
  }

  /**
   * A weapon in the right fist: gripped a little up its handle (the kit's
   * weapons stand upright), the blade up out of the fist, the way Mixamo's
   * sword and axe clips hold one. Returns what's in the hand.
   */
  function holdInHand(avatar, weapon) {
    const hand = avatar.group.getObjectByName('hand_r');
    const grip = new THREE.Group();
    if (!hand) return grip;
    const box = new THREE.Box3().setFromObject(weapon);
    weapon.position.set(-(box.min.x + box.max.x) / 2, -(box.min.y + (box.max.y - box.min.y) * 0.12), -(box.min.z + box.max.z) / 2);
    grip.add(weapon);
    avatar.group.updateMatrixWorld(true);
    grip.scale.setScalar(1 / hand.getWorldScale(_v).x);
    grip.rotation.set(Math.PI / 2, 0, 0);
    hand.add(grip);
    return grip;
  }

  function monsterSpot() {
    const a = place.arena.monster;
    return _w.set(a.x, a.y, a.z);
  }

  /** Where the monster's middle is now (for spells and numbers). */
  function monsterCentre(out) {
    out.copy(monster.group.position);
    out.y += monster.height * 0.55;
    return out;
  }

  /** The monster's moves: { to (Vector3), speed (m/s), then, face (point) }. */
  let monsterMove = null;

  /** Off it goes to `to`, walking (or flying: `clip`), facing the way it goes; `then` when it's there. */
  function walkMonster(to, speed, then, clip = monster.names.walk) {
    monsterMove = { to: to.clone(), speed, then, turn: true };
    monster.play(clip);
  }

  /** Sets the monster up where it belongs for the phase it's joining in (from scratch, or as it happens). */
  let loading = null;
  async function bringMonster() {
    const kind = event.monster;
    if ((monster && monsterKind === kind) || loading === kind) return;
    clearMonster();
    loading = kind;
    const m = await makeMonster(kind);
    loading = null;
    if (!event || event.monster !== kind || monster || !place) {
      m.dispose();
      return;
    }
    monsterKind = kind;
    monster = m;
    root.add(monster.group);
    const arena = place.arena;
    if (kind === 'orc') {
      if (event.phase === 'vote') {
        // Through the door.
        monster.group.position.set(arena.door.x, 0, arena.door.z);
        monster.group.rotation.y = Math.PI;
        onSound('door');
        walkMonster(_v.set(arena.door.inside.x, 0, arena.door.inside.z), 1.6, () => monster.play(monster.names.idle));
      } else monster.group.position.copy(monsterSpot());
    } else {
      monster.group.position.set(arena.circle?.radius ?? 9, arena.circle?.y ?? 9, 0);
      if (event.phase !== 'vote') monster.group.position.copy(monsterSpot());
      else monster.play(monster.names.fly ?? monster.names.idle);
    }
    if (event.phase === 'vote') onSound('monster');
    enterPhase(true);
  }

  function clearMonster() {
    if (!monster) return;
    root.remove(monster.group);
    monster.dispose();
    monster = null;
    monsterKind = null;
    monsterMove = null;
  }

  // —— The party ——

  function placeHeroes() {
    const list = event.battle.heroes;
    list.forEach((h, i) => {
      const home = formation(i, list.length, place.arena.party);
      const spot = monsterSpot();
      const facing = Math.atan2(spot.x - home.x, spot.z - home.z);
      const had = heroes.get(h.id);
      heroes.set(h.id, { role: h.role, home, facing, busy: had?.busy ?? 0, down: h.hp <= 0, weapon: had?.weapon ?? null });
    });
  }

  /** Puts each hero on their spot in their stance (or down), with a weapon if they swing one. */
  function standHeroes() {
    for (const [id, h] of heroes) {
      const avatar = avatarOf(id);
      if (!avatar) continue;
      avatar.group.position.copy(h.home);
      avatar.group.rotation.y = h.facing;
      avatar.hold(false);
      avatar.lookToward(0);
      avatar.play(h.down ? CLIP.down : stance(h.role), { once: h.down, fade: 0.2 });
      if ((h.role === 'fighter' || h.role === 'tank') && (!h.weapon || h.weapon.userData.avatar !== avatar)) {
        h.weapon = holdInHand(avatar, piece(models.kits.props, 'Sword_Bronze'));
        h.weapon.userData.avatar = avatar;
      }
    }
  }

  function dropWeapons() {
    for (const h of heroes.values()) h.weapon?.removeFromParent();
    heroes.clear();
  }

  function heroHead(id, out) {
    const a = avatarOf(id);
    if (!a) return out.set(0, 2, 0);
    return out.copy(a.group.position).add(_v.set(0, 2.0, 0));
  }

  function heroChest(id, out) {
    const a = avatarOf(id);
    if (!a) return out.set(0, 1, 0);
    return out.copy(a.group.position).add(_v.set(0, 1.1, 0));
  }

  /** A hero moves `to` over `seconds`, jogging, turned toward `face` once there. */
  const runs = new Map();
  function run(id, to, seconds, face) {
    const avatar = avatarOf(id);
    if (!avatar) return;
    runs.set(id, { from: avatar.group.position.clone(), to: to.clone(), t: 0, seconds, face });
    avatar.play(CLIP.jog, { fade: 0.15 });
  }

  // —— Turns ——

  function hitHero(target, delay) {
    later(delay, () => {
      const h = heroes.get(target.id);
      const avatar = avatarOf(target.id);
      if (!h || !avatar) return;
      popNumber(heroHead(target.id, new THREE.Vector3()), String(target.amount), target.guarded ? '#9fd3ff' : '#ffffff');
      burst(heroChest(target.id, new THREE.Vector3()), '#ff6a3d', 0.9);
      if (target.ko) {
        h.down = true;
        avatar.play(CLIP.down, { once: true, fade: 0.15 });
      } else avatar.act({ clip: CLIP.hit });
    });
  }

  function playMonsterTurn(entry) {
    if (!monster) return;
    const move = entry.skill;
    const m = MONSTERS[event.monster];
    if (move === 'enrage') {
      monster.act(monster.names.roar ?? monster.names.hit);
      onSound('roar');
      tint(1.2);
      return;
    }
    const charge = m.moves.find(mv => mv.id === move && mv.charge);
    if (charge) {
      // Winding up: a stance and a glow; the HUD names who it's aimed at.
      monster.play(monster.names.windup);
      onSound('charge');
      return;
    }
    monster.play(monster.names.idle);
    const all = entry.targets.length > 1 || (m.moves.find(mv => mv.id === move) ?? Object.values(m.charged).find(mv => mv.id === move))?.target === 'all';
    const home = monsterSpot().clone();
    const blow = all ? monster.names.attack2 : move === 'crush' ? monster.names.crush ?? monster.names.attack : monster.names.attack;
    const lands = monster.lands(blow) / pace();
    // When it lands (s): the rules' time, so the window's numbers change with it.
    const hit = entry.lands / 1000;
    if (!all && entry.targets[0]) {
      // Lunges at its victim and back.
      const victim = avatarOf(entry.targets[0].id);
      if (victim) {
        const to = victim.group.position.clone().sub(home).setY(0);
        const reach = Math.max(0, to.length() - monster.reach);
        to.setLength(reach).add(home);
        to.y = home.y;
        monsterMove = { to, speed: reach / 0.35, then: null };
        later(Math.max(1.3, hit + 0.4), () => { monsterMove = { to: home, speed: reach / 0.5, then: null }; });
      }
      later(Math.max(0, hit - lands), () => monster?.act(blow));
      later(hit, () => onSound(move === 'crush' ? 'crush' : 'smash'));
      hitHero(entry.targets[0], hit);
      if (move === 'crush') later(hit, () => { shake = 0.5; });
    } else {
      later(Math.max(0, hit - 0.15 - lands), () => monster?.act(blow));
      const at = hit - 0.05;
      if (move === 'frost') {
        // Frost Breath: a stream of ice from its jaws to the party.
        const mouth = monster.group.position.clone().add(_v.set(0, monster.height * 0.75, 0));
        const party = place.arena.party;
        const to = new THREE.Vector3(party.x, 1.2, party.z);
        later(Math.max(0, at - 0.45), () => onSound('frost'));
        for (let i = 0; i <= 8; i++) {
          later(Math.max(0, at - 0.4) + i * 0.05, () => burst(mouth.clone().lerp(to, i / 8), i % 2 ? '#e8faff' : '#9fdcff', 1.2 + i * 0.25, 0.6));
        }
      }
      later(at, () => {
        if (move !== 'frost') onSound(move === 'gust' ? 'gust' : 'stomp');
        shake = move === 'frost' ? 0.5 : 0.4;
        // Frost over the party, or dust at their feet.
        for (const t of entry.targets) {
          const where = heroChest(t.id, new THREE.Vector3());
          if (move === 'frost') {
            burst(where, '#bfeaff', 2.2, 0.8);
            if (!t.ko) sparkle(where.setY(0.3), '#dff6ff');
          } else burst(where.setY(0.3), move === 'gust' ? '#cfe4ff' : '#b89a72', 1.6, 0.6);
        }
        if (move === 'frost') later(0.35, () => onSound('chill'));
      });
      for (const t of entry.targets) hitHero(t, at + 0.05);
    }
  }

  /**
   * A Party Attack: everyone who joined raises their hands and sends their
   * energy (motes in their role's colour) into one orb above the party,
   * which swells as each arrives, then flies at the monster: one big number
   * for the lot.
   */
  function partyAttack(entry, centre) {
    const hit = entry.lands / 1000;
    const party = place.arena.party;
    // The orb: just over the party's heads, halfway to the monster (clear of the tavern's lamp).
    const orbAt = new THREE.Vector3(party.x, 2, party.z).lerp(centre.clone().setY(2), 0.5);
    const joined = (entry.joined ?? [entry.actor]).filter(id => avatarOf(id) && !heroes.get(id)?.down);
    const total = Math.max(1, joined.length * BLAST.motes);
    let gathered = 0;
    onSound('charge');
    const orb = glowSprite('#fff4b8', 0.2);
    const halo = glowSprite('#ff8a1f', 0.3);
    orb.position.copy(orbAt);
    halo.position.copy(orbAt);
    orb.material.opacity = halo.material.opacity = 0;
    // Swells with what's gathered and pulses, then flies and is gone as it lands.
    const size = () => 0.35 + 1.5 * (gathered / total);
    effect(orb, hit, (e) => {
      const t = e.age;
      const pulse = 1 + Math.sin(t * 22) * 0.06;
      const k = Math.min(1, Math.max(0, (t - BLAST.fire) / BLAST.fly));
      e.object.position.lerpVectors(orbAt, centre, k * k);
      e.object.scale.setScalar(size() * pulse * (1 - k * 0.35));
      e.object.material.opacity = gathered ? 1 : 0;
    });
    effect(halo, hit, (e) => {
      const t = e.age;
      const k = Math.min(1, Math.max(0, (t - BLAST.fire) / BLAST.fly));
      e.object.position.copy(orb.position);
      e.object.scale.setScalar(size() * (1.9 + Math.sin(t * 9) * 0.15) * (1 - k * 0.35));
      e.object.material.opacity = gathered ? 0.8 : 0;
    });
    joined.forEach((id, i) => {
      const h = heroes.get(id);
      const color = ENERGY_COLOR[h.role] ?? '#ffffff';
      const [clip] = act('party');
      later(i * 0.05, () => avatarOf(id)?.act({ clip }));
      // A glow in their hands, then their energy rises into the orb, arcing in from where they stand.
      later(BLAST.send - 0.15, () => burst(heroChest(id, new THREE.Vector3()).add(_v.set(0, 0.5, 0)), color, 1, 0.5));
      for (let j = 0; j < BLAST.motes; j++) {
        const start = BLAST.send + j * BLAST.gap + i * 0.03;
        later(start, () => {
          const from = heroChest(id, new THREE.Vector3()).add(_v.set(0, 0.5, 0));
          const bend = new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8);
          effect(glowSprite(color, 0.32), BLAST.rise, (e, k) => {
            e.object.position.lerpVectors(from, orbAt, k * k).addScaledVector(bend, Math.sin(k * Math.PI));
            e.object.scale.setScalar(0.32 * (1 - k * 0.5));
          });
          later(BLAST.rise, () => {
            gathered++;
            burst(orbAt, color, 0.9, 0.3);
          });
        });
      }
    });
    later(BLAST.fire, () => onSound('cast'));
    later(hit, () => {
      const t = entry.targets[0];
      if (!t || !monster) return;
      popNumber(centre.clone().add(_v.set(0, monster.height * 0.45, 0)), `${t.amount}!`, '#ffd23f');
      burst(centre, '#ffffff', 4, 0.8);
      burst(centre, '#fff27a', 3.2, 0.7);
      burst(centre, '#ff9d2e', 2.2, 0.5);
      monster.act(monster.names.hit);
      onSound('power');
      later(0.08, () => onSound('smash'));
      shake = 0.6;
    });
  }

  function playHeroTurn(entry) {
    const id = entry.actor;
    const h = heroes.get(id);
    const avatar = avatarOf(id);
    if (!h || !avatar) return;
    const skill = SKILLS[entry.skill];
    const centre = monster ? monsterCentre(new THREE.Vector3()) : new THREE.Vector3();
    // When it lands (s): the rules' time, so the window's numbers change with it.
    const hit = entry.lands / 1000;
    if (skill.kind === 'party') {
      partyAttack(entry, centre);
      return;
    }
    if (skill.target === 'enemy' && skill.kind === 'physical') {
      // Run in, swing, run back (FF style).
      const to = monster ? monster.group.position.clone().setY(0) : new THREE.Vector3();
      const back = h.home.clone().sub(to).setY(0).setLength(event.monster === 'orc' ? 1.5 : 2.1);
      to.add(back);
      const face = monster ? monster.group.position.clone() : null;
      run(id, to, TIME.run, face);
      const [swing, lands] = act(entry.skill === 'power' ? 'power' : h.role);
      // Back once the swing's done (Mixamo's run longer than the library's).
      const done = Math.max(1, (models.clips.get(swing)?.duration ?? 1) - 0.3);
      const from = Math.max(TIME.run, hit - lands);
      later(from, () => avatar.act({ clip: swing }));
      later(from + Math.max(0, lands - 0.3), () => onSound('swing'));
      later(hit, () => {
        const t = entry.targets[0];
        if (!t || !monster) return;
        popNumber(centre.clone().add(_v.set(0, monster.height * 0.35, 0)), t.crit ? `${t.amount}!` : String(t.amount), t.crit ? '#ffd23f' : '#ffffff');
        burst(centre.clone().lerp(avatar.group.position.clone().setY(centre.y), 0.25), entry.skill === 'power' ? '#ffd27a' : '#ffffff', entry.skill === 'power' ? 1.8 : 1.1);
        monster.act(monster.names.hit);
        onSound(entry.skill === 'power' ? 'power' : 'hit');
        if (entry.skill === 'power' || t.crit) shake = 0.25;
      });
      later(from + done, () => run(id, h.home, TIME.run + 0.1, null));
      later(from + done + TIME.run + 0.15, () => {
        const a = avatarOf(id);
        if (!a || heroes.get(id)?.down) return;
        a.group.rotation.y = h.facing;
        a.play(stance(h.role), { fade: 0.2 });
      });
      return;
    }
    // Everything else is cast (or drunk) where they stand.
    const [clip] = act(entry.skill);
    avatar.act({ clip });
    if (entry.skill === 'fire') {
      onSound('cast');
      later(Math.max(0, hit - TIME.fly), () => {
        const ball = glowSprite('#ff8a2a', 0.55);
        const from = heroChest(id, new THREE.Vector3()).add(_v.set(0, 0.2, 0));
        effect(ball, TIME.fly, (e, k) => {
          e.object.position.lerpVectors(from, centre, k);
          e.object.position.y += Math.sin(k * Math.PI) * 0.6;
        });
        later(TIME.fly, () => landSpell(entry, centre, '#ff7a1a', 'fire'));
      });
    } else if (entry.skill === 'thunder') {
      onSound('cast');
      later(hit, () => {
        const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 9, 0.12), new THREE.MeshBasicMaterial({ color: '#fff7b0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        bolt.position.copy(centre).add(_v.set(0, 4.5, 0));
        effect(bolt, 0.35, (e, k) => {
          e.object.material.opacity = Math.random() > 0.3 ? 1 - k : 0.1;
          e.object.scale.x = e.object.scale.z = 1 + Math.random() * 2;
        });
        landSpell(entry, centre, '#fff3a0', 'thunder');
        shake = 0.3;
      });
    } else if (skill.kind === 'heal') {
      onSound(entry.skill === 'potion' ? 'potion' : 'heal');
      later(hit, () => {
        for (const t of entry.targets) {
          const at = heroChest(t.id, new THREE.Vector3()).setY(0.2);
          sparkle(at, t.raised ? '#ffe27a' : '#7dff9a');
          if (t.amount > 0) popNumber(heroHead(t.id, new THREE.Vector3()), String(t.amount), '#7dff9a');
          if (t.raised) {
            const r = heroes.get(t.id);
            const a = avatarOf(t.id);
            if (r && a) {
              r.down = false;
              a.play(stance(r.role), { fade: 0.6 });
            }
          }
        }
      });
    } else if (entry.skill === 'provoke') {
      onSound('provoke');
      later(hit, () => burst(heroChest(id, new THREE.Vector3()), '#ff3b3b', 1.6, 0.7));
    } else if (entry.skill === 'wall') {
      onSound('guard');
      later(hit, () => {
        for (const t of entry.targets) burst(heroChest(t.id, new THREE.Vector3()), '#6fb8ff', 1.4, 0.7);
      });
    } else if (entry.skill === 'defend') {
      onSound('guard');
      burst(heroChest(id, new THREE.Vector3()), '#6fb8ff', 1.2, 0.6);
    }
  }

  function landSpell(entry, centre, color, sound) {
    const t = entry.targets[0];
    burst(centre, color, 2.4, 0.6);
    onSound(sound);
    if (!t || !monster) return;
    popNumber(centre.clone().add(_v.set(0, monster.height * 0.35, 0)), String(t.amount), '#ffffff');
    monster.act(monster.names.hit);
  }

  /** The monster flushes red a moment (hurt into a rage). */
  let tintLeft = 0;
  function tint(seconds) {
    tintLeft = seconds;
  }

  // —— Phases ——

  let phaseKey = null;
  /** Plays what a phase change means: the fight starting, ending, the monster leaving. */
  function enterPhase(fresh = false) {
    const key = `${event.phase}:${event.result}`;
    if (key === phaseKey && !fresh) return;
    const was = phaseKey;
    phaseKey = key;
    if (!monster) return;
    const arena = place.arena;
    if (event.phase === 'battle') {
      place.furniture.visible = false;
      placeHeroes();
      standHeroes();
      // The monster takes its place across the room.
      if (event.monster === 'orc') walkMonster(monsterSpot(), fresh ? 99 : 1.8, () => monster.play(monster.names.idle));
      // The dragon swoops down and lands across the clearing.
      else walkMonster(monsterSpot(), fresh ? 99 : 4, () => monster.play(monster.names.idle), monster.names.fly ?? monster.names.walk);
      if (!fresh) onSound('battle');
    } else if (event.phase === 'over') {
      if (event.result === 'declined') {
        // Off it goes.
        if (event.monster === 'orc') walkMonster(_v.set(arena.door.x, 0, arena.door.z + 3), 1.6, null);
        else walkMonster(_v.set(30, 25, -30), 7, null, monster.names.fly ?? monster.names.walk);
        onSound('leave');
      } else if (event.result === 'won') {
        monster.play(monster.names.death, true);
        if (event.monster === 'dragon') walkMonster(monsterSpot().clone().setY(0), 2.5, null);
        later(1.2, () => {
          for (const [id, h] of heroes) if (!h.down) avatarOf(id)?.play(CLIP.win, { fade: 0.3 });
        });
        onSound('victory');
      } else {
        onSound('defeat');
      }
      if (was?.startsWith('battle') || fresh) placeHeroes();
    }
  }

  function updateMarks() {
    const b = event?.battle;
    const fight = fighting() && b;
    const has = { taunt: h => h.taunt > 0, defend: h => h.defending, chill: h => h.slowUntil > serverNow() };
    for (const [kind, color] of [['taunt', '#ff4a4a'], ['defend', '#6fb8ff'], ['chill', '#c8f0ff']]) {
      const map = marks[kind];
      const want = new Set(fight ? b.heroes.filter(h => h.hp > 0 && has[kind](h)).map(h => h.id) : []);
      for (const [id, m] of map) {
        if (!want.has(id)) {
          m.removeFromParent();
          map.delete(id);
        }
      }
      for (const id of want) {
        if (!map.has(id)) {
          const m = ring(color);
          if (kind === 'defend') m.scale.setScalar(0.8);
          if (kind === 'chill') m.scale.setScalar(1.2);
          root.add(m);
          map.set(id, m);
        }
      }
    }
    // The wind-up's victim: a red ! over their head.
    const target = fight && b.charging?.target;
    if (target !== marks.targetId) {
      marks.target?.removeFromParent();
      marks.target = null;
      marks.targetId = target;
      if (target) {
        marks.target = numberSprite('!', '#ff4040');
        root.add(marks.target);
      }
    }
    // The shield wall: a pale blue glow in front of the party.
    if (fight && b.wall > 0 && !marks.wall) {
      marks.wall = glowSprite('#6fb8ff', 4);
      marks.wall.material.opacity = 0.35;
      root.add(marks.wall);
    } else if (!(fight && b.wall > 0) && marks.wall) {
      marks.wall.removeFromParent();
      marks.wall = null;
    }
  }

  function clearMarks() {
    for (const map of [marks.taunt, marks.defend, marks.chill]) {
      for (const m of map.values()) m.removeFromParent();
      map.clear();
    }
    marks.target?.removeFromParent();
    marks.wall?.removeFromParent();
    marks.target = marks.wall = marks.targetId = null;
  }

  function end() {
    clearMonster();
    clearMarks();
    dropWeapons();
    for (const e of effects) e.object.removeFromParent();
    effects = [];
    timers = [];
    runs.clear();
    if (place) place.furniture.visible = true;
    phaseKey = null;
    lastSeq = 0;
    camReady = false;
  }

  const view = {
    get active() {
      return !!event;
    },
    /** The ids fighting, while there's a fight (their avatars are the fight's to move). */
    get heroes() {
      return fighting() ? new Set(event.battle.heroes.map(h => h.id)) : new Set();
    },
    setPlace(p) {
      if (place && place !== p) end();
      place = p;
      if (event && place) bringMonster();
    },
    set(next, now) {
      if (now !== undefined) clockOffset = now - Date.now();
      const had = event;
      event = next;
      if (!event) {
        if (had) end();
        return;
      }
      loadBattleClips();
      if (!place) return;
      if (!monster || monsterKind !== event.monster) {
        // Joining with turns already played: don't replay them.
        lastSeq = event.battle?.seq ?? 0;
        bringMonster();
        return;
      }
      enterPhase();
      if (fighting()) {
        // Someone new in the party (they rebuilt their avatar, or the table changed): put them in place.
        for (const h of event.battle.heroes) {
          const avatar = avatarOf(h.id);
          const known = heroes.get(h.id);
          if (avatar && known && known.weapon?.userData.avatar !== avatar && (known.role === 'fighter' || known.role === 'tank')) standHeroes();
        }
        for (const entry of event.battle.log) {
          if (entry.seq <= lastSeq) continue;
          lastSeq = entry.seq;
          if (serverNow() - entry.at > STALE_MS) continue;
          // Caught up to the server's time (a little: it arrived late), so it lands when the window says.
          late = Math.min(0.5, Math.max(0, (serverNow() - entry.at) / 1000));
          if (entry.actor === 'monster') playMonsterTurn(entry);
          else playHeroTurn(entry);
          late = 0;
        }
      }
      updateMarks();
    },
    /** Moves everything on by `dt` seconds. */
    tick(dt) {
      time += dt;
      const now = clock();
      const due = timers.filter(t => t.at <= now);
      timers = timers.filter(t => t.at > now);
      for (const t of due) t.fn();
      if (monster) {
        if (monsterMove) {
          const p = monster.group.position;
          const d = _v.subVectors(monsterMove.to, p);
          const far = d.length();
          const step = monsterMove.speed * dt;
          if (far <= step) {
            p.copy(monsterMove.to);
            const then = monsterMove.then;
            monsterMove = null;
            then?.();
          } else {
            p.addScaledVector(d, step / far);
            // Walking: it faces the way it goes. Lunging in and stepping back, it keeps its eyes on you.
            if (monsterMove.turn && Math.hypot(d.x, d.z) > 0.05) monster.group.rotation.y = Math.atan2(d.x, d.z);
          }
        }
        const fight = fighting();
        if (!monsterMove) {
          if (event?.monster === 'dragon' && event.phase === 'vote') {
            // Circling overhead.
            const c = place.arena.circle;
            const a = time * c.speed;
            monster.group.position.set(Math.cos(a) * c.radius, c.y + Math.sin(time * 0.7) * 0.6, Math.sin(a) * c.radius);
            monster.group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI;
          } else if (fight || event?.phase === 'vote') {
            // Facing the party (or the table).
            const at = fight ? place.arena.party : { x: 0, z: 0 };
            const p = monster.group.position;
            const want = Math.atan2(at.x - p.x, at.z - p.z);
            const turn = Math.atan2(Math.sin(want - monster.group.rotation.y), Math.cos(want - monster.group.rotation.y));
            monster.group.rotation.y += turn * Math.min(1, dt * 4);
            // A monster fighting in the air bobs there.
            if (place.arena.monster.y > 0 && fight && event.result !== 'won') p.y = place.arena.monster.y + Math.sin(time * 1.3) * 0.25;
          }
        }
        monster.tick(dt * pace());
        if (tintLeft > 0) tintLeft -= dt;
      }
      // Heroes running in and out.
      for (const [id, r] of runs) {
        const avatar = avatarOf(id);
        if (!avatar) {
          runs.delete(id);
          continue;
        }
        r.t += dt;
        const k = Math.min(1, r.t / r.seconds);
        avatar.group.position.lerpVectors(r.from, r.to, k);
        const d = _v.subVectors(r.to, r.from);
        if (k < 1 && d.lengthSq() > 0.001) avatar.group.rotation.y = Math.atan2(d.x, d.z);
        if (k >= 1) {
          runs.delete(id);
          if (r.face) avatar.group.rotation.y = Math.atan2(r.face.x - r.to.x, r.face.z - r.to.z);
          avatar.play(stance(heroes.get(id)?.role), { fade: 0.12 });
        }
      }
      // Rings and markers follow whoever they're on (a chill's shows once the breath lands, and thaws when it wears off: no message says so).
      const seen = marks.chill.size ? shownBattle(event.battle, serverNow()) : null;
      for (const map of [marks.taunt, marks.defend, marks.chill]) {
        for (const [id, m] of map) {
          const a = avatarOf(id);
          if (a) m.position.set(a.group.position.x, 0.03, a.group.position.z);
          m.rotation.z += dt;
          if (map === marks.chill) m.visible = !!seen?.heroes.find(h => h.id === id)?.chilled;
        }
      }
      if (marks.target && marks.targetId) {
        heroHead(marks.targetId, marks.target.position).y += 0.35 + Math.sin(time * 6) * 0.05;
      }
      if (marks.wall && place) {
        const p = place.arena.party;
        marks.wall.position.set(p.x - 1.1, 1.1, p.z);
        marks.wall.material.opacity = 0.25 + Math.sin(time * 3) * 0.08;
      }
      for (const e of effects) {
        e.age = now - e.born;
        e.tick(e, Math.min(1, e.age / e.life));
      }
      for (const e of effects.filter(x => x.age >= x.life)) {
        e.object.removeFromParent();
        if (e.object.material?.map && e.object.material.map !== glowTexture) e.object.material.map.dispose();
        e.object.material?.dispose();
        e.object.geometry?.dispose();
      }
      effects = effects.filter(e => e.age < e.life);
      shake = Math.max(0, shake - dt);
    },
    /**
     * Where the camera wants to be now: the wide shot while the table votes
     * (or watches it leave), the battle view during the fight. Eases there.
     */
    cameraPose(position, look, dt) {
      if (!event || !place) return false;
      const arena = place.arena;
      const pose = fighting() ? arena.camera : arena.watch;
      const wantPos = _v.set(...pose.at);
      const wantLook = _w.set(...pose.look);
      // Watching the dragon circle: follow it with your eyes, it in the middle (the vote's panel is at the top).
      if (!fighting() && event.monster === 'dragon' && monster && event.result !== 'declined') wantLook.copy(monster.group.position).y += monster.height * 0.8;
      const still = reduced();
      if (fighting() && !still) {
        wantPos.x += Math.sin(time * 0.23) * CAMERA.sway * 4;
        wantPos.z += Math.cos(time * 0.17) * CAMERA.sway * 3;
      }
      if (!camReady) {
        camPos.copy(position);
        camLook.copy(look);
        camReady = true;
      }
      const k = still ? 1 : 1 - Math.exp(-CAMERA.ease * dt);
      camPos.lerp(wantPos, k);
      camLook.lerp(wantLook, k);
      position.copy(camPos);
      look.copy(camLook);
      if (shake > 0 && !still) {
        position.x += (Math.random() - 0.5) * shake * 0.3;
        position.y += (Math.random() - 0.5) * shake * 0.3;
      }
      return true;
    },
    dispose() {
      end();
      scene.remove(root);
    },
  };
  return view;
}
