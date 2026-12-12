// The monster fight (the user's idea, 2026-12-11): now and then a monster
// interrupts the meeting, the table votes to fight it, and the party battles
// it like a JRPG boss, with an active time battle: everyone's gauge fills at
// their role's pace, and once it's full they pick a command. The monster has
// a gauge of its own. Pure: the clock (`now`, ms) and the dice (`rand`, 0–1)
// come in, so the server runs it and the tests and balance sim
// (test/battle.test.js) can replay it.
//
// Turns play out one at a time, in the order they were chosen (the stage,
// STAGE), and each turn's results show once they land on screen
// (`shownBattle`).
//
// `startBattle({ monster, heroes: [{ id, name }], now, rand })` → battle;
// `act(battle, id, { skill, target }, now, rand)` → true (the command's in
// line, or playing) or an error reason; `advance(battle, now, rand)` →
// whether anything happened (the monster in line, a turn started).
// `battle.result` is null, 'won' or 'lost'; the fight's over once
// `battle.busyUntil` has passed too (the last turn played out).

/**
 * Roles, dealt at random (`dealRoles`): their hit points, seconds for the
 * gauge to fill, and commands; `threat` is the monster's hit points each
 * brings (about what they deal in a fight of FIGHT_SECONDS), so a party
 * of hitters and a party of healers fight about as long.
 */
export const ROLES = {
  fighter: { name: 'Fighter', icon: '⚔️', hp: 210, fill: 4.5, threat: 1700, skills: ['attack', 'power', 'defend', 'potion', 'party'] },
  healer: { name: 'Healer', icon: '✚', hp: 170, fill: 4.8, threat: 250, skills: ['attack', 'cure', 'cura', 'raise', 'defend', 'potion', 'party'] },
  mage: { name: 'Mage', icon: '🔥', hp: 160, fill: 5.2, threat: 1750, skills: ['attack', 'fire', 'thunder', 'defend', 'potion', 'party'] },
  tank: { name: 'Tank', icon: '🛡️', hp: 300, fill: 5.6, threat: 300, skills: ['attack', 'provoke', 'wall', 'defend', 'potion', 'party'] },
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
  // One a fight (the user, 2026-12-12).
  potion: { name: 'Potion', target: 'ally', kind: 'heal', heal: 0.5, uses: 1 },
  // Everyone standing pours their energy into one blast, `power` times their own Attack: anyone can call it once the
  // party's ENERGY is full.
  party: { name: 'Party Attack', target: 'enemy', kind: 'party', power: 3 },
};

/**
 * The party's Energy (a suggestion from Omori, 2026-12-11): every blow the
 * monster lands on the party adds one; full, anyone can call a Party
 * Attack, which spends it all. Full is `max` for a party of four, √(n/4)
 * times that for n (`energyMax`): a bigger party is swung at more often,
 * so it would fill sooner, and more join in. About twice a fight.
 */
export const ENERGY = { max: 12 };
export const energyMax = heroes => Math.max(4, Math.round(ENERGY.max * Math.sqrt(heroes / 4)));

/**
 * The monsters: the orc bursts into the tavern, the dragon swoops down on
 * the clearing. `toughness` times the party's threat is its hit points; seconds for its gauge to
 * fill (with four heroes; a bigger party makes it quicker, see `monsterFill`),
 * and quicker still once `enrage` of its life is gone (its gauge `fill` times as long, it moving `pace` times as fast).
 * from by weight; a `charge` move winds up a big one (`charged`) that lands
 * on its next turn: time for the tank to Provoke or raise a Shield Wall.
 */
export const MONSTERS = {
  orc: {
    name: 'Orc Brute',
    // A little more to it than the party's threat, for the Party Attack (the balance sim), then 15 % off (the user, 2026-12-11).
    toughness: 1.15 * 0.85,
    fill: 4.2,
    enrage: { at: 0.5, fill: 0.8, pace: 1.2 },
    moves: [
      { id: 'smash', name: 'Axe Chop', target: 'one', power: 62, weight: 5 },
      { id: 'stomp', name: 'Ground Stomp', target: 'all', power: 30, weight: 2 },
      { id: 'windup', name: 'Winds Up', charge: 'crush', weight: 1.4 },
    ],
    charged: { crush: { id: 'crush', name: 'Crushing Blow', target: 'one', power: 165 } },
  },
  dragon: {
    name: 'Bone Dragon',
    // Less to it: the breath's chill slows the whole party's damage, more than the Party Attack makes up (the balance sim). It breathes one move in eight (the user). Then 15 % off (the user, 2026-12-11).
    toughness: 0.85 * 0.85,
    fill: 4.4,
    enrage: { at: 0.5, fill: 0.8, pace: 1.2 },
    moves: [
      { id: 'claw', name: 'Rending Claw', target: 'one', power: 58, weight: 5 },
      { id: 'gust', name: 'Tail Slam', target: 'all', power: 26, weight: 2 },
      { id: 'inhale', name: 'Takes a Deep Breath', charge: 'frost', weight: 1 },
    ],
    // A frost bone dragon (the user, 2026-12-11): its breath hurts and chills everyone (SLOW).
    charged: { frost: { id: 'frost', name: 'Frost Breath', target: 'all', power: 50, slows: true } },
  },
};

/** Chilled by a `slows` move: your gauge fills at this pace for this long (ms), however many times it lands. */
export const SLOW = { rate: 0.5, ms: 20000 };

/** Damage rolls this much either way; a physical blow is critical this often, for this much more. */
const SPREAD = 0.1;
const CRIT = { chance: 0.12, times: 1.5 };
/** Turns of the log kept for the clients to animate (they play what's new). */
const LOG_LENGTH = 12;

/**
 * The stage (the user, 2026-12-12: the monster's blow and a hero's swing
 * played at once, and victory showed before the last blow landed). Turns
 * start in the order they were chosen (a command clicked, the monster's
 * gauge filling); what can't start yet waits in `battle.queue`. Heroes'
 * turns play together (the user: "only wait for the boss to attack and
 * multiple players can attack at a time"); the monster's turn waits for
 * theirs to play out, and theirs wait for its blow to land and the party to
 * flinch (`react`). A Party Attack (everyone's energy in one blast) plays alone. A
 * turn's `lands` is when (ms into it) its blow, spell or heal lands, so its
 * numbers show; its `ends`, when everyone's back in place. Times from the
 * clips (client/src/render/battleView.js ACTS and LOOKS, anims/battle.glb,
 * the monsters' own): `run` to run in, `home` more to run back and settle,
 * `after` to read a spell's numbers.
 */
export const STAGE = { run: 550, home: 250, after: 800, react: 500 };
/** A swing's [lands, done] (ms into its clip): a role's attack, or a Power Strike. */
const SWING = { fighter: [800, 1370], tank: [800, 1370], mage: [420, 1000], healer: [420, 1000], power: [1300, 2130] };
/**
 * When a spell, potion or stance lands (ms), cast where the hero stands. A
 * Party Attack's blast lands once everyone's energy has gathered into it
 * and it's flown (the same however many join).
 */
const CAST = { fire: 1550, thunder: 600, cure: 800, raise: 800, cura: 1500, potion: 1000, provoke: 300, wall: 300, defend: 0, party: 2200 };
/** Each monster's moves: [lands, ends] (ms), a lunge and back, or a blow at everyone. */
const BLOWS = {
  orc: { smash: [1200, 2100], stomp: [1150, 2500], crush: [1100, 2000], windup: [0, 1200], enrage: [0, 1400] },
  dragon: { claw: [850, 1800], gust: [1100, 1900], frost: [1100, 2100], inhale: [0, 1200], enrage: [0, 1400] },
};

/** How long `entry`'s turn takes to play out: { lands, ends } (ms from its start). */
export function turnTimes(battle, entry) {
  if (entry.actor === 'monster') {
    // Enraged, it moves `pace` times as fast (its roar too: it's enraged as it roars).
    const pace = battle.enraged ? MONSTERS[battle.monster].enrage.pace : 1;
    const [lands, ends] = BLOWS[battle.monster][entry.skill];
    return { lands: Math.round(lands / pace), ends: Math.round(ends / pace) };
  }
  const s = SKILLS[entry.skill];
  if (s.kind !== 'physical') return { lands: CAST[entry.skill], ends: CAST[entry.skill] + STAGE.after };
  // Run in, swing, run back.
  const [lands, done] = SWING[entry.skill === 'power' ? 'power' : battle.heroes.find(h => h.id === entry.actor)?.role] ?? SWING.fighter;
  return { lands: STAGE.run + lands, ends: 2 * STAGE.run + STAGE.home + done };
}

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

/** When `hero`'s gauge, `need` ms short of full at the normal pace, fills from `from` (slower while they're chilled). */
function readyFrom(hero, from, need) {
  const chill = Math.max(0, (hero.slowUntil ?? 0) - from);
  const slowNeed = chill * SLOW.rate;
  return need <= slowNeed ? from + need / SLOW.rate : from + chill + need - slowNeed;
}

/** How far `hero`'s gauge is from full at `now`, in ms at the normal pace (its time left, less what the chill stretches): the bar's length. */
export function gaugeLeft(hero, now) {
  if (hero.readyAt === null || hero.readyAt <= now) return 0;
  const chilled = Math.max(0, Math.min(hero.readyAt, hero.slowUntil ?? 0) - now);
  return hero.readyAt - now - chilled + chilled * SLOW.rate;
}

/** Chills `hero` from `now`: whatever's left of their gauge fills at half pace for SLOW.ms (a full one stays full). */
function chill(hero, now) {
  const need = gaugeLeft(hero, now);
  hero.slowUntil = now + SLOW.ms;
  if (need > 0) hero.readyAt = readyFrom(hero, now, need);
}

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
    energy: 0,
    energyMax: energyMax(heroes.length),
    // The stage: what's waiting its turn ({ id, skill, target }; the monster's id is 'monster'), when what's playing
    // is over, and when heroes may start again (the monster's blow landed, a Party Attack over).
    queue: [],
    busyUntil: now,
    soloUntil: now,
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
        slowUntil: 0,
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
  const e = { seq: battle.seq, at: now, ...entry };
  battle.log.push(e);
  if (battle.log.length > LOG_LENGTH) battle.log.shift();
  return e;
}

function hurtMonster(battle, amount, now, rand) {
  battle.hp = Math.max(0, battle.hp - amount);
  const m = MONSTERS[battle.monster];
  if (!battle.enraged && battle.hp > 0 && battle.hp <= battle.maxHp * m.enrage.at) {
    battle.enraged = true;
    // Its gauge speeds up from here; it roars once the blow's played out, before anything else.
    battle.readyAt = Math.min(battle.readyAt, now + gauge(monsterFill(battle.monster, battle.heroes.length, true), rand));
    battle.queue.unshift({ id: 'monster', skill: 'enrage' });
  }
  if (battle.hp === 0) battle.result = 'won';
}

/** Whether `id` can use `skill` on `target` now, or why not. */
export function check(battle, id, skill, target, now) {
  const hero = battle.heroes.find(h => h.id === id);
  if (!hero || battle.result) return 'bad-request';
  if (hero.hp <= 0 || now < hero.readyAt || battle.queue.some(q => q.id === id)) return 'not-ready';
  const s = SKILLS[skill];
  if (!s || !ROLES[hero.role].skills.includes(skill) || (hero.cooldowns[skill] ?? 0) > 0) return 'bad-request';
  if (s.uses && (hero.used[skill] ?? 0) >= s.uses) return 'bad-request';
  if (s.kind === 'party' && battle.energy < battle.energyMax) return 'bad-request';
  if (s.target === 'ally' || s.target === 'fallen') {
    const t = battle.heroes.find(h => h.id === target);
    if (!t || (s.target === 'ally' ? t.hp <= 0 : t.hp > 0)) return 'bad-request';
  }
  return true;
}

/** Hero `id` uses `skill` (on `target`, a hero's id, for Cure and Raise): it waits its turn on the stage, or plays now. */
export function act(battle, id, { skill, target } = {}, now, rand) {
  const ok = check(battle, id, skill, target, now);
  if (ok !== true) return ok;
  battle.queue.push({ id, skill, target });
  runStage(battle, now, rand);
  return true;
}

/** Hero `id`'s turn starts: what `skill` does. The log's entry. */
function heroTurn(battle, id, skill, target, now, rand) {
  const hero = battle.heroes.find(h => h.id === id);
  const s = SKILLS[skill];
  for (const k of Object.keys(hero.cooldowns)) hero.cooldowns[k] = Math.max(0, hero.cooldowns[k] - 1);
  if (s.cooldown) hero.cooldowns[skill] = s.cooldown;
  if (s.uses) hero.used[skill] = (hero.used[skill] ?? 0) + 1;
  // Defending lasts until your next turn.
  hero.defending = skill === 'defend';
  const targets = [];
  let entry;
  if (s.kind === 'party') {
    const joined = alive(battle).map(h => h.id);
    const amount = alive(battle).reduce((n, h) => n + roll(SKILLS.attack.power[h.role] * s.power, rand), 0);
    battle.energy = 0;
    targets.push({ id: 'monster', amount, crit: false });
    entry = record(battle, now, { actor: id, skill, targets, joined, hp: battle.hp });
    hurtMonster(battle, amount, now, rand);
  } else if (s.target === 'enemy') {
    const crit = s.kind === 'physical' && rand() < CRIT.chance;
    const amount = roll(typeof s.power === 'object' ? s.power[hero.role] : s.power, rand, crit);
    targets.push({ id: 'monster', amount, crit });
    entry = record(battle, now, { actor: id, skill, targets, hp: battle.hp });
    hurtMonster(battle, amount, now, rand);
  } else {
    if (s.kind === 'heal') {
      const list = s.target === 'party' ? alive(battle) : [battle.heroes.find(h => h.id === target)];
      for (const t of list) {
        const before = t.hp;
        t.hp = Math.min(t.maxHp, t.hp + Math.round(t.maxHp * s.heal));
        // Back up: the gauge starts again.
        if (before <= 0) t.readyAt = readyFrom(t, now, gauge(ROLES[t.role].fill, rand));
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
    entry = record(battle, now, { actor: id, skill, targets });
  }
  hero.readyAt = readyFrom(hero, now, gauge(ROLES[hero.role].fill, rand));
  return entry;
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
  let entry;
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
    entry = record(battle, now, { actor: 'monster', skill: move.id, charging: move.charge, targets: target ? [{ id: target }] : [] });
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
      // How they were before it, for shownBattle: until the blow lands they're still standing (and not yet chilled).
      const before = { hp: h.hp, ...(amount >= h.hp ? { ready: h.readyAt } : {}), ...(move.slows ? { slow: h.slowUntil } : {}) };
      h.hp = Math.max(0, h.hp - amount);
      if (h.hp === 0) {
        h.readyAt = null;
        h.taunt = 0;
        h.defending = false;
        h.slowUntil = 0;
      } else if (move.slows) chill(h, now);
      return { id: h.id, amount, ko: h.hp === 0, guarded: guard > 0 || h.defending, before };
    });
    entry = record(battle, now, { actor: 'monster', skill: move.id, targets });
    if (targets.length) battle.energy = Math.min(battle.energyMax, battle.energy + 1);
    if (!alive(battle).length) battle.result = 'lost';
  }
  battle.readyAt = now + gauge(monsterFill(battle.monster, battle.heroes.length, battle.enraged), rand);
  return entry;
}

/**
 * Starts whatever's next in line that can start at `now` (STAGE): the
 * monster's turns and Party Attacks once everything playing is over, a
 * hero's once the monster's blow has landed. A hero's command is checked again as it starts: if they've fallen,
 * or their Cure's target has, it's dropped (their gauge is still full: they
 * choose again). Whether a turn started.
 */
function runStage(battle, now, rand) {
  let started = false;
  while (!battle.result && battle.queue.length) {
    const next = battle.queue[0];
    const solo = next.id === 'monster' || next.skill === 'party';
    if (now < (solo ? battle.busyUntil : battle.soloUntil)) break;
    battle.queue.shift();
    const energy = battle.energy;
    let entry;
    if (next.skill === 'enrage') entry = record(battle, now, { actor: 'monster', skill: 'enrage', targets: [] });
    else if (next.id === 'monster') entry = monsterTurn(battle, now, rand);
    else if (check(battle, next.id, next.skill, next.target, now) === true) entry = heroTurn(battle, next.id, next.skill, next.target, now, rand);
    else continue;
    if (battle.energy !== energy) entry.energy = energy;
    Object.assign(entry, turnTimes(battle, entry));
    battle.busyUntil = Math.max(battle.busyUntil, now + entry.ends);
    if (solo) battle.soloUntil = now + (next.id === 'monster' ? Math.min(entry.ends, entry.lands + STAGE.react) : entry.ends);
    started = true;
  }
  // Decided: nothing else plays (what's playing plays out).
  if (battle.result) battle.queue = [];
  return started;
}

/**
 * The battle as the party should see it at `now`: each turn's results only
 * once they land on screen (its `lands`), the monster's hit points, the
 * heroes', who's down, the Energy and the rage as they were before it.
 * Chilled heroes are marked `chilled`. A copy; the rules use the battle
 * itself.
 */
export function shownBattle(battle, now) {
  const b = { ...battle, heroes: battle.heroes.map(h => ({ ...h, chilled: (h.slowUntil ?? 0) > now })) };
  // Newest first, so a stat two turns still to land on ends up as it was before the first.
  for (const e of battle.log.toReversed()) {
    if (e.at + (e.lands ?? 0) <= now) continue;
    if (e.energy !== undefined) b.energy = e.energy;
    if (e.hp !== undefined) b.hp = e.hp;
    if (e.skill === 'enrage') b.enraged = false;
    for (const t of e.targets) {
      const h = b.heroes.find(x => x.id === t.id);
      if (!h || t.amount === undefined) continue;
      if (t.before) {
        h.hp = t.before.hp;
        if ('ready' in t.before) h.readyAt = t.before.ready;
        if ('slow' in t.before) h.chilled = (t.before.slow ?? 0) > now;
      } else {
        // A heal: not yet healed (or raised).
        h.hp -= t.amount;
        if (t.raised) h.readyAt = null;
      }
    }
  }
  return b;
}

/** What a sensible hero does in their role (the balance sim's players). */
export function autoChoice(battle, id) {
  const hero = battle.heroes.find(h => h.id === id);
  const ready = skill => (hero.cooldowns[skill] ?? 0) === 0 && (hero.used[skill] ?? 0) < (SKILLS[skill].uses ?? Infinity);
  const standing = alive(battle);
  // Low, and no healer to count on: drink a potion.
  const healer = standing.some(h => h.role === 'healer' && h !== hero);
  if (hero.hp < hero.maxHp * (healer ? 0.25 : 0.4) && ready('potion')) return { skill: 'potion', target: id };
  if (battle.energy >= battle.energyMax) return { skill: 'party' };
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
 * Moves the fight on to `now`: the monster joins the line when its gauge
 * is full, and whatever's next starts once it can (STAGE). Nobody's turn is taken for them (the user, 2026-12-11: if they
 * don't click, they don't do anything). Whether anything happened.
 */
export function advance(battle, now, rand) {
  if (battle.result) return false;
  let queued = false;
  // Its gauge is full: its place in line is now.
  if (now >= battle.readyAt && !battle.queue.some(q => q.id === 'monster' && !q.skill)) {
    battle.queue.push({ id: 'monster' });
    queued = true;
  }
  return runStage(battle, now, rand) || queued;
}
