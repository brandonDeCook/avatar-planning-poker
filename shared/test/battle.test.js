import test from 'node:test';
import assert from 'node:assert/strict';
import { MONSTERS, ROLES, SKILLS, act, advance, autoChoice, check, dealRoles, movePower, startBattle } from '../battle.js';

/** Dice that replay: a tiny seeded generator. */
function dice(seed = 1) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const heroes = n => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));

test('roles are dealt so a party of four has one of each, and ten get all four', () => {
  for (let seed = 1; seed < 20; seed++) {
    assert.deepEqual(dealRoles(4, dice(seed)).sort(), ['fighter', 'healer', 'mage', 'tank']);
    assert.deepEqual([...new Set(dealRoles(10, dice(seed)))].sort(), ['fighter', 'healer', 'mage', 'tank']);
  }
  assert.equal(dealRoles(1, dice())[0], 'fighter');
});

test('a battle starts with everyone up, the gauges part-filled, the monster at full health', () => {
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 1000, rand: dice() });
  assert.equal(b.hp, b.maxHp);
  assert.equal(b.maxHp, Object.values(ROLES).reduce((n, r) => n + r.threat, 0));
  for (const h of b.heroes) {
    assert.equal(h.hp, ROLES[h.role].hp);
    assert.ok(h.readyAt > 1000 && h.readyAt < 1000 + ROLES[h.role].fill * 1000);
  }
  assert.equal(b.result, null);
});

test('you can act only once your gauge is full, with your own role\'s commands', () => {
  const rand = dice(3);
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand });
  const fighter = b.heroes.find(h => h.role === 'fighter');
  assert.equal(act(b, fighter.id, { skill: 'attack' }, fighter.readyAt - 1, rand), 'not-ready');
  assert.equal(check(b, fighter.id, 'fire', null, fighter.readyAt), 'bad-request');
  assert.equal(act(b, 'nobody', { skill: 'attack' }, 99999, rand), 'bad-request');
  const at = fighter.readyAt;
  assert.equal(act(b, fighter.id, { skill: 'attack' }, at, rand), true);
  assert.ok(b.hp < b.maxHp);
  assert.ok(fighter.readyAt > at, 'the gauge starts again');
  assert.equal(b.log.at(-1).actor, fighter.id);
  assert.equal(b.log.at(-1).targets[0].id, 'monster');
});

test('a skill on cooldown waits that many of your turns; a potion runs out', () => {
  const rand = dice(5);
  const b = startBattle({ monster: 'orc', heroes: heroes(1), now: 0, rand });
  const me = b.heroes[0];
  const turn = () => me.readyAt;
  assert.equal(act(b, me.id, { skill: 'power' }, turn(), rand), true);
  assert.equal(check(b, me.id, 'power', null, turn()), 'bad-request');
  act(b, me.id, { skill: 'attack' }, turn(), rand);
  assert.equal(check(b, me.id, 'power', null, turn()), 'bad-request');
  act(b, me.id, { skill: 'attack' }, turn(), rand);
  assert.equal(check(b, me.id, 'power', null, turn()), true);
  me.hp = 10;
  assert.equal(act(b, me.id, { skill: 'potion', target: me.id }, turn(), rand), true);
  assert.equal(me.hp, 10 + Math.round(me.maxHp * SKILLS.potion.heal));
  act(b, me.id, { skill: 'potion', target: me.id }, turn(), rand);
  assert.equal(check(b, me.id, 'potion', me.id, turn()), 'bad-request');
});

test('a healer raises the fallen, who start their gauge again', () => {
  const rand = dice(7);
  const b = startBattle({ monster: 'dragon', heroes: heroes(4), now: 0, rand });
  const healer = b.heroes.find(h => h.role === 'healer');
  const down = b.heroes.find(h => h.role === 'mage');
  down.hp = 0;
  down.readyAt = null;
  const at = healer.readyAt;
  assert.equal(check(b, healer.id, 'cure', down.id, at), 'bad-request', 'Cure can\'t lift the fallen');
  assert.equal(act(b, healer.id, { skill: 'raise', target: down.id }, at, rand), true);
  assert.equal(down.hp, Math.round(down.maxHp * SKILLS.raise.heal));
  assert.ok(down.readyAt > at);
  assert.equal(b.log.at(-1).targets[0].raised, true);
});

test('the monster takes its turn when its gauge fills; a wind-up lands next turn on the marked hero', () => {
  // Dice that always pick the wind-up (the last move by weight).
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand: dice() });
  for (const h of b.heroes) h.readyAt = 1e9;
  assert.equal(advance(b, b.readyAt - 1, () => 0.99), false);
  assert.equal(advance(b, b.readyAt, () => 0.99), true);
  assert.equal(b.charging.move, 'crush');
  const marked = b.charging.target;
  assert.ok(marked);
  assert.equal(b.log.at(-1).charging, 'crush');
  const before = b.heroes.find(h => h.id === marked).hp;
  advance(b, b.readyAt, () => 0.5);
  const hit = b.log.at(-1);
  assert.equal(hit.skill, 'crush');
  assert.equal(hit.targets[0].id, marked);
  assert.ok(b.heroes.find(h => h.id === marked).hp < before);
  assert.equal(b.charging, null);
});

test('a provoking tank takes the marked blow, armoured; a shield wall halves the next one', () => {
  const rand = dice(11);
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand });
  const tank = b.heroes.find(h => h.role === 'tank');
  const other = b.heroes.find(h => h.role === 'mage');
  b.charging = { move: 'crush', target: other.id };
  act(b, tank.id, { skill: 'provoke' }, tank.readyAt, rand);
  for (const h of b.heroes) h.readyAt = 1e9;
  advance(b, b.readyAt, () => 0.5);
  const crush = MONSTERS.orc.charged.crush;
  assert.equal(b.log.at(-1).targets[0].id, tank.id);
  assert.equal(b.log.at(-1).targets[0].amount, Math.round(movePower(crush, 4) * 0.75));
  assert.equal(tank.taunt, SKILLS.provoke.taunt - 1);

  tank.readyAt = 0;
  tank.cooldowns = {};
  act(b, tank.id, { skill: 'wall' }, b.readyAt, rand);
  tank.taunt = 0;
  b.charging = { move: 'crush', target: other.id };
  for (const h of b.heroes) h.readyAt = 1e9;
  advance(b, b.readyAt, () => 0.5);
  assert.equal(b.log.at(-1).targets[0].amount, Math.round(movePower(crush, 4) * 0.5));
  assert.equal(b.wall, 0, 'the wall takes one blow');
});

test('defending halves the next blow at you, until your next turn', () => {
  const rand = dice(13);
  const b = startBattle({ monster: 'dragon', heroes: heroes(4), now: 0, rand });
  const mage = b.heroes.find(h => h.role === 'mage');
  act(b, mage.id, { skill: 'defend' }, mage.readyAt, rand);
  assert.equal(mage.defending, true);
  b.charging = { move: 'inferno', target: null };
  for (const h of b.heroes) h.readyAt = 1e9;
  advance(b, b.readyAt, () => 0.5);
  const full = Math.round(movePower(MONSTERS.dragon.charged.inferno, 4));
  assert.equal(b.log.at(-1).targets.find(t => t.id === mage.id).amount, Math.round(full * 0.5));
});

test('half its life gone, the monster enrages; at none the party wins; everyone down, it wins', () => {
  const rand = dice(17);
  const b = startBattle({ monster: 'orc', heroes: heroes(2), now: 0, rand });
  b.hp = Math.floor(b.maxHp / 2) + 1;
  const f = b.heroes.find(h => h.role === 'fighter');
  act(b, f.id, { skill: 'attack' }, f.readyAt, rand);
  assert.equal(b.enraged, true);
  assert.ok(b.log.some(e => e.skill === 'enrage'));
  b.hp = 1;
  act(b, f.id, { skill: 'attack' }, f.readyAt, rand);
  assert.equal(b.result, 'won');
  assert.equal(check(b, f.id, 'attack', null, 1e9), 'bad-request', 'nothing more once it\'s over');

  const c = startBattle({ monster: 'orc', heroes: heroes(2), now: 0, rand });
  for (const h of c.heroes) {
    h.hp = 1;
    h.readyAt = 1e9;
  }
  advance(c, c.readyAt, () => 0.5);
  advance(c, c.readyAt, () => 0.5);
  advance(c, c.readyAt, () => 0.5);
  assert.equal(c.result, 'lost');
});

test('a full gauge waits as long as it takes: nobody takes your turn for you', () => {
  const rand = dice(19);
  const b = startBattle({ monster: 'orc', heroes: heroes(2), now: 0, rand });
  b.readyAt = 1e12;
  const at = Math.max(...b.heroes.map(h => h.readyAt)) + 60 * 60 * 1000;
  assert.equal(advance(b, at, rand), false);
  assert.equal(b.log.length, 0);
});

test('the stand-in choice heals the hurt and braces for the big one', () => {
  const rand = dice(23);
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand });
  const healer = b.heroes.find(h => h.role === 'healer');
  const mage = b.heroes.find(h => h.role === 'mage');
  mage.hp = 20;
  assert.deepEqual(autoChoice(b, healer.id), { skill: 'cure', target: mage.id });
  mage.hp = 0;
  assert.deepEqual(autoChoice(b, healer.id), { skill: 'raise', target: mage.id });
  const fighter = b.heroes.find(h => h.role === 'fighter');
  b.charging = { move: 'crush', target: fighter.id };
  assert.deepEqual(autoChoice(b, fighter.id), { skill: 'defend' });
});

// The balance sim: parties of every size, everyone deciding in 0.8–3.3 s,
// playing the stand-in choice. A fight should take about two minutes (the
// user's call, 2026-12-11: 2–3 minutes with real people deciding), and a
// party that plays sensibly should usually win.
test('balance: about two minutes, and a sensible party usually wins', () => {
  const rand = dice(29);
  const RUNS = 40;
  for (const monster of Object.keys(MONSTERS)) {
    for (let n = 1; n <= 10; n++) {
      let wins = 0;
      const times = [];
      for (let r = 0; r < RUNS; r++) {
        const b = startBattle({ monster, heroes: heroes(n), now: 0, rand });
        const think = new Map(b.heroes.map(h => [h.id, 800 + rand() * 2500]));
        let t = 0;
        while (!b.result && t < 600000) {
          t += 100;
          for (const h of b.heroes) {
            if (h.hp > 0 && t >= h.readyAt + think.get(h.id)) act(b, h.id, autoChoice(b, h.id), t, rand);
          }
          advance(b, t, rand);
        }
        if (b.result === 'won') {
          wins++;
          times.push(t / 1000);
        }
      }
      times.sort((x, y) => x - y);
      const median = times[times.length >> 1];
      assert.ok(wins / RUNS >= 0.7, `${monster} with ${n}: won ${wins} of ${RUNS}`);
      assert.ok(median >= 100 && median <= 170, `${monster} with ${n}: median ${median} s`);
    }
  }
});
