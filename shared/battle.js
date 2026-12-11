// The monster fight (the user's idea, 2026-12-11): now and then a monster
// interrupts the meeting, the table votes to fight it, and the party battles
// it like a JRPG boss, with an active time battle: everyone's gauge fills at
// their role's pace, and once it's full they pick a command. The monster has
// a gauge of its own. Pure: the clock (`now`, ms) and the dice (`rand`, 0–1)
// come in, so the server runs it and the tests and balance sim
// (test/battle.test.js) can replay it.
//
// `startBattle({ monster, heroes: [{ id, name }], now, rand })` → battle;
// `act(battle, id, { skill, target }, now, rand)` → true or an error reason;
// `advance(battle, now, rand, { away })` → whether anything happened (the
// monster's turn, someone's turn taken for them). `battle.result` is null,
// 'won' or 'lost'.

/**
 * Roles, dealt at random (`dealRoles`): their hit points, seconds for the
 * gauge to fill, and commands; `threat` is the monster's hit points each
 * brings (about what they deal in a fight of FIGHT_SECONDS), so a party
 * of hitters and a party of healers fight about as long.
 */
export const ROLES = {
  fighter: { name: 'Fighter', icon: '⚔️', hp: 210, fill: 4.5, threat: 1700, skills: ['attack', 'power', 'defend', 'potion'] },
  healer: { name: 'Healer', icon: '✚', hp: 170, fill: 4.8, threat: 250, skills: ['attack', 'cure', 'cura', 'raise', 'defend', 'potion'] },
  mage: { name: 'Mage', icon: '🔥', hp: 160, fill: 5.2, threat: 1750, skills: ['attack', 'fire', 'thunder', 'defend', 'potion'] },
  tank: { name: 'Tank', icon: '🛡️', hp: 300, fill: 5.6, threat: 300, skills: ['attack', 'provoke', 'wall', 'defend', 'potion'] },
};
/** The order roles are dealt in, so any party has the useful ones first: a party of 4 has one of each. */
const DEAL = ['fighter', 'healer', 'mage', 'tank', 'fighter', 'healer', 'mage', 'tank', 'fighter', 'mage'];
/** A tank takes this much less of every blow. */
const TANK_ARMOUR = 0.25;

/**
 * The commands. `target`: 'enemy' (the monster), 'ally' (a hero standing),
 * 'fallen' (a hero down), 'party' or 'self'. `power` is damage (by role
 * for a plain attack), `heal` a share of the target's hit points;
 * `cooldown` is how many of your own turns before you can use it again,
 * `uses` how many times a fight (an item).
 */
export const SKILLS = {
  attack: { name: 'Attack', target: 'enemy', kind: 'physical', power: { fighter: 62, tank: 42, mage: 24, healer: 24 } },
  power: { name: 'Power Strike', target: 'enemy', kind: 'physical', power: 145, cooldown: 2 },
  fire: { name: 'Fire', target: 'enemy', kind: 'magic', power: 82 },
  thunder: { name: 'Thunder', target: 'enemy', kind: 'magic', power: 175, cooldown: 2 },
  cure: { name: 'Cure', target: 'ally', kind: 'heal', heal: 0.45 },
  cura: { name: 'Cura', target: 'party', kind: 'heal', heal: 0.25, cooldown: 2 },
  raise: { name: 'Raise', target: 'fallen', kind: 'heal', heal: 0.4, cooldown: 3 },
  provoke: { name: 'Provoke', target: 'self', kind: 'buff', taunt: 2 },
  wall: { name: 'Shield Wall', target: 'party', kind: 'buff', guard: 0.5, cooldown: 3 },
  defend: { name: 'Defend', target: 'self', kind: 'buff', guard: 0.5 },
  potion: { name: 'Potion', target: 'ally', kind: 'heal', heal: 0.5, uses: 2 },
};

/**
 * The monsters: the orc bursts into the tavern, the dragon swoops down on
 * the clearing. `toughness` times the party's threat is its hit points; seconds for its gauge to
 * fill (with four heroes; a bigger party makes it quicker, see `monsterFill`),
 * and quicker still once `enrage` of its life is gone. `moves` it picks
 * from by weight; a `charge` move winds up a big one (`charged`) that lands
 * on its next turn: time for the tank to Provoke or raise a Shield Wall.
 */
export const MONSTERS = {
  orc: {
    name: 'Orc Brute',
    toughness: 1,
    fill: 4.2,
    enrage: { at: 0.5, fill: 0.8 },
    moves: [
      { id: 'smash', name: 'Axe Chop', target: 'one', power: 62, weight: 5 },
      { id: 'stomp', name: 'Ground Stomp', target: 'all', power: 30, weight: 2 },
      { id: 'windup', name: 'Winds Up', charge: 'crush', weight: 1.4 },
    ],
    charged: { crush: { id: 'crush', name: 'Crushing Blow', target: 'one', power: 165 } },
  },
  dragon: {
    name: 'Bone Dragon',
    toughness: 1,
    fill: 4.4,
    enrage: { at: 0.5, fill: 0.8 },
    moves: [
      { id: 'claw', name: 'Rending Claw', target: 'one', power: 58, weight: 5 },
      { id: 'gust', name: 'Tail Slam', target: 'all', power: 26, weight: 2 },
      { id: 'inhale', name: 'Takes a Deep Breath', charge: 'inferno', weight: 1.4 },
    ],
    charged: { inferno: { id: 'inferno', name: 'Soulfire', target: 'all', power: 80 } },
  },
};

/** Damage rolls this much either way; a physical blow is critical this often, for this much more. */
const SPREAD = 0.1;
const CRIT = { chance: 0.12, times: 1.5 };
/** Turns of the log kept for the clients to animate (they play what's new). */
const LOG_LENGTH = 12;

/** Roles for `count` heroes: the first `count` of the deal, shuffled between them. */
export function dealRoles(count, rand) {
  const roles = DEAL.slice(0, Math.min(count, DEAL.length));
  while (roles.length < count) roles.push(DEAL[roles.length % DEAL.length]);
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  return roles;
}

/**
 * The monster's seconds per turn: a bigger party is more to swing at (and
 * a small one less). It turns √(n/4) times as often, so to hurt each hero
 * about as much whatever the party's size, its blows at one hero hit
 * √(n/4) times as hard and its blows at everyone √(4/n) times (`movePower`).
 * A small party has fewer roles to cover each other (no tank, one
 * healer), so it hits them a little softer (PRESSURE, by party size).
 */
export function monsterFill(monster, heroes, enraged) {
  const m = MONSTERS[monster];
  return m.fill * Math.sqrt(4 / Math.max(1, heroes)) * (enraged ? m.enrage.fill : 1);
}

export function movePower(move, heroes) {
  const pressure = PRESSURE[Math.min(heroes, PRESSURE.length) - 1];
  return move.power * pressure * Math.sqrt(move.target === 'all' ? 4 / heroes : heroes / 4);
}
const PRESSURE = [0.5, 0.8, 0.8, 1, 1, 1, 1.05, 1.1, 1.1, 1.15];

const gauge = (seconds, rand) => seconds * 1000 * (0.92 + rand() * 0.16);

export function startBattle({ monster, heroes, now, rand }) {
  const roles = dealRoles(heroes.length, rand);
  const m = MONSTERS[monster];
  const maxHp = Math.round(m.toughness * roles.reduce((n, r) => n + ROLES[r].threat, 0) / 10) * 10;
  return {
    monster,
    hp: maxHp,
    maxHp,
    enraged: false,
    // Everyone starts part-filled, the monster last.
    readyAt: now + gauge(monsterFill(monster, heroes.length, false), rand),
    charging: null,
    wall: 0,
    heroes: heroes.map(({ id, name }, i) => {
      const role = ROLES[roles[i]];
      return {
        id,
        name,
        role: roles[i],
        hp: role.hp,
        maxHp: role.hp,
        readyAt: now + gauge(role.fill, rand) * (0.2 + rand() * 0.6),
        cooldowns: {},
        used: {},
        taunt: 0,
        defending: false,
      };
    }),
    log: [],
    seq: 0,
    result: null,
  };
}

const alive = battle => battle.heroes.filter(h => h.hp > 0);

function roll(power, rand, crit = false) {
  return Math.max(1, Math.round(power * (1 - SPREAD + rand() * SPREAD * 2) * (crit ? CRIT.times : 1)));
}

function record(battle, now, entry) {
  battle.seq++;
  battle.log.push({ seq: battle.seq, at: now, ...entry });
  if (battle.log.length > LOG_LENGTH) battle.log.shift();
}

function hurtMonster(battle, amount, now, rand) {
  battle.hp = Math.max(0, battle.hp - amount);
  const m = MONSTERS[battle.monster];
  if (!battle.enraged && battle.hp > 0 && battle.hp <= battle.maxHp * m.enrage.at) {
    battle.enraged = true;
    // Its gauge speeds up from here.
    battle.readyAt = Math.min(battle.readyAt, now + gauge(monsterFill(battle.monster, battle.heroes.length, true), rand));
    record(battle, now, { actor: 'monster', skill: 'enrage', targets: [] });
  }
  if (battle.hp === 0) battle.result = 'won';
}

/** Whether `id` can use `skill` on `target` now, or why not. */
export function check(battle, id, skill, target, now) {
  const hero = battle.heroes.find(h => h.id === id);
  if (!hero || battle.result) return 'bad-request';
  if (hero.hp <= 0 || now < hero.readyAt) return 'not-ready';
  const s = SKILLS[skill];
  if (!s || !ROLES[hero.role].skills.includes(skill) || (hero.cooldowns[skill] ?? 0) > 0) return 'bad-request';
  if (s.uses && (hero.used[skill] ?? 0) >= s.uses) return 'bad-request';
  if (s.target === 'ally' || s.target === 'fallen') {
    const t = battle.heroes.find(h => h.id === target);
    if (!t || (s.target === 'ally' ? t.hp <= 0 : t.hp > 0)) return 'bad-request';
  }
  return true;
}

/** Hero `id` uses `skill` (on `target`, a hero's id, for Cure and Raise). */
export function act(battle, id, { skill, target } = {}, now, rand) {
  const ok = check(battle, id, skill, target, now);
  if (ok !== true) return ok;
  const hero = battle.heroes.find(h => h.id === id);
  const s = SKILLS[skill];
  for (const k of Object.keys(hero.cooldowns)) hero.cooldowns[k] = Math.max(0, hero.cooldowns[k] - 1);
  if (s.cooldown) hero.cooldowns[skill] = s.cooldown;
  if (s.uses) hero.used[skill] = (hero.used[skill] ?? 0) + 1;
  // Defending lasts until your next turn.
  hero.defending = skill === 'defend';
  const targets = [];
  if (s.target === 'enemy') {
    const crit = s.kind === 'physical' && rand() < CRIT.chance;
    const amount = roll(typeof s.power === 'object' ? s.power[hero.role] : s.power, rand, crit);
    targets.push({ id: 'monster', amount, crit });
    record(battle, now, { actor: id, skill, targets });
    hurtMonster(battle, amount, now, rand);
  } else {
    if (s.kind === 'heal') {
      const list = s.target === 'party' ? alive(battle) : [battle.heroes.find(h => h.id === target)];
      for (const t of list) {
        const before = t.hp;
        t.hp = Math.min(t.maxHp, t.hp + Math.round(t.maxHp * s.heal));
        // Back up: the gauge starts again.
        if (before <= 0) t.readyAt = now + gauge(ROLES[t.role].fill, rand);
        targets.push({ id: t.id, amount: t.hp - before, raised: before <= 0 });
      }
    } else if (skill === 'defend') {
      targets.push({ id });
    } else if (skill === 'provoke') {
      hero.taunt = s.taunt;
      targets.push({ id });
    } else if (skill === 'wall') {
      battle.wall = s.guard;
      for (const t of alive(battle)) targets.push({ id: t.id });
    }
    record(battle, now, { actor: id, skill, targets });
  }
  hero.readyAt = now + gauge(ROLES[hero.role].fill, rand);
  return true;
}

/** Who the monster swings at: a provoking tank, else anyone standing. */
function pickTarget(battle, rand) {
  const standing = alive(battle);
  const taunting = standing.filter(h => h.taunt > 0);
  const from = taunting.length ? taunting : standing;
  return from[Math.floor(rand() * from.length)];
}

function monsterTurn(battle, now, rand) {
  const m = MONSTERS[battle.monster];
  let move;
  if (battle.charging) {
    move = m.charged[battle.charging.move];
  } else {
    const total = m.moves.reduce((n, mv) => n + mv.weight, 0);
    let r = rand() * total;
    move = m.moves.find(mv => (r -= mv.weight) < 0) ?? m.moves[0];
  }
  if (move.charge) {
    // A wind-up: it marks its victim (a single-target blow) and lands next turn.
    const charged = m.charged[move.charge];
    const target = charged.target === 'one' ? pickTarget(battle, rand)?.id ?? null : null;
    battle.charging = { move: move.charge, target };
    record(battle, now, { actor: 'monster', skill: move.id, charging: move.charge, targets: target ? [{ id: target }] : [] });
  } else {
    let victims;
    if (move.target === 'all') victims = alive(battle);
    else {
      // A provoking tank takes the blow, even one aimed at someone else.
      const taunting = alive(battle).find(h => h.taunt > 0);
      const marked = battle.charging?.target && battle.heroes.find(h => h.id === battle.charging.target && h.hp > 0);
      victims = [taunting ?? marked ?? pickTarget(battle, rand)].filter(Boolean);
      if (taunting) taunting.taunt--;
    }
    const guard = battle.wall;
    battle.wall = 0;
    battle.charging = null;
    const targets = victims.map((h) => {
      const amount = roll(movePower(move, battle.heroes.length) * (1 - guard) * (h.defending ? 1 - SKILLS.defend.guard : 1) * (h.role === 'tank' ? 1 - TANK_ARMOUR : 1), rand);
      h.hp = Math.max(0, h.hp - amount);
      if (h.hp === 0) {
        h.readyAt = null;
        h.taunt = 0;
        h.defending = false;
      }
      return { id: h.id, amount, ko: h.hp === 0, guarded: guard > 0 || h.defending };
    });
    record(battle, now, { actor: 'monster', skill: move.id, targets });
    if (!alive(battle).length) battle.result = 'lost';
  }
  battle.readyAt = now + gauge(monsterFill(battle.monster, battle.heroes.length, battle.enraged), rand);
}

/** What a sensible hero does in their role (the balance sim's players). */
export function autoChoice(battle, id) {
  const hero = battle.heroes.find(h => h.id === id);
  const ready = skill => (hero.cooldowns[skill] ?? 0) === 0 && (hero.used[skill] ?? 0) < (SKILLS[skill].uses ?? Infinity);
  const standing = alive(battle);
  // Low, and no healer to count on: drink a potion.
  const healer = standing.some(h => h.role === 'healer' && h !== hero);
  if (hero.hp < hero.maxHp * (healer ? 0.25 : 0.4) && ready('potion')) return { skill: 'potion', target: id };
  // Marked for the big one (or it hits everyone) and no Shield Wall up: brace.
  const marked = battle.charging && (battle.charging.target === id || battle.charging.target === null);
  if (marked && !battle.wall && hero.role !== 'tank' && !standing.some(h => h.taunt > 0)) return { skill: 'defend' };
  if (hero.role === 'healer') {
    const fallen = battle.heroes.find(h => h.hp <= 0);
    if (fallen && ready('raise')) return { skill: 'raise', target: fallen.id };
    const hurt = standing.filter(h => h.hp < h.maxHp * 0.7);
    if (hurt.length >= 3 && ready('cura')) return { skill: 'cura' };
    const worst = standing.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (worst && worst.hp < worst.maxHp * 0.5) return { skill: 'cure', target: worst.id };
    return { skill: 'attack' };
  }
  if (hero.role === 'tank') {
    if (battle.charging && ready('wall')) return { skill: 'wall' };
    if (hero.taunt === 0 && hero.hp > hero.maxHp * 0.4) return { skill: 'provoke' };
    return { skill: 'attack' };
  }
  if (hero.role === 'fighter') return { skill: ready('power') ? 'power' : 'attack' };
  return { skill: ready('thunder') ? 'thunder' : 'fire' };
}

/**
 * Moves the fight on to `now`: the monster takes its turn when its gauge
 * is full. Nobody's turn is taken for them (the user, 2026-12-11: if they
 * don't click, they don't do anything). Whether anything happened.
 */
export function advance(battle, now, rand) {
  if (battle.result || now < battle.readyAt) return false;
  monsterTurn(battle, now, rand);
  return true;
}
