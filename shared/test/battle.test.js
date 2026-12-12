import test from 'node:test';
import assert from 'node:assert/strict';
import { ENERGY, MONSTERS, energyMax, ROLES, SKILLS, SLOW, STAGE, act, advance, autoChoice, check, dealRoles, gaugeLeft, movePower, shownBattle, startBattle, turnTimes } from '../battle.js';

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
  // The party's threat times the monster's toughness, to 10.
  assert.equal(b.maxHp, Math.round(MONSTERS.orc.toughness * Object.values(ROLES).reduce((n, r) => n + r.threat, 0) / 10) * 10);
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

test('a skill on cooldown waits that many of your turns; a potion runs out (one a fight)', () => {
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
  assert.equal(check(b, me.id, 'potion', me.id, turn()), 'bad-request');
});

test('Cure heals one ally 45 % of their health, never past full, the healer too', () => {
  const rand = dice(11);
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand });
  const healer = b.heroes.find(h => h.role === 'healer');
  const tank = b.heroes.find(h => h.role === 'tank');
  tank.hp = 50;
  assert.equal(act(b, healer.id, { skill: 'cure', target: tank.id }, healer.readyAt, rand), true);
  assert.equal(tank.hp, 50 + Math.round(tank.maxHp * SKILLS.cure.heal), '50 + 135');
  assert.deepEqual(b.log.at(-1).targets, [{ id: tank.id, amount: 135, raised: false }]);
  // Nearly full: up to full, and the log says how much it really healed.
  tank.hp = tank.maxHp - 10;
  act(b, healer.id, { skill: 'cure', target: tank.id }, healer.readyAt, rand);
  assert.equal(tank.hp, tank.maxHp);
  assert.equal(b.log.at(-1).targets[0].amount, 10);
  healer.hp = 20;
  assert.equal(act(b, healer.id, { skill: 'cure', target: healer.id }, healer.readyAt, rand), true);
  assert.equal(healer.hp, 20 + Math.round(healer.maxHp * SKILLS.cure.heal));
  assert.equal(check(b, healer.id, 'cure', 'nobody', healer.readyAt), 'bad-request');
  assert.equal(check(b, healer.id, 'cure', undefined, healer.readyAt), 'bad-request', 'Cure needs someone to heal');
});

test('Cura heals everyone standing 25 % of their own health, not the fallen, then rests two turns', () => {
  const rand = dice(13);
  const b = startBattle({ monster: 'dragon', heroes: heroes(4), now: 0, rand });
  const healer = b.heroes.find(h => h.role === 'healer');
  const down = b.heroes.find(h => h.role === 'mage');
  for (const h of b.heroes) h.hp = 10;
  down.hp = 0;
  down.readyAt = null;
  assert.equal(act(b, healer.id, { skill: 'cura' }, healer.readyAt, rand), true);
  for (const h of b.heroes) {
    if (h === down) assert.equal(h.hp, 0, "Cura doesn't lift the fallen");
    else assert.equal(h.hp, 10 + Math.round(h.maxHp * SKILLS.cura.heal), h.role);
  }
  assert.deepEqual(b.log.at(-1).targets.map(t => t.id).sort(), b.heroes.filter(h => h !== down).map(h => h.id).sort());
  assert.equal(check(b, healer.id, 'cura', null, healer.readyAt), 'bad-request', 'resting');
  act(b, healer.id, { skill: 'attack' }, healer.readyAt, rand);
  act(b, healer.id, { skill: 'attack' }, healer.readyAt, rand);
  assert.equal(check(b, healer.id, 'cura', null, healer.readyAt), true);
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

/** When the monster can next swing: its gauge full and the stage free. */
const free = b => Math.max(b.readyAt, b.busyUntil);

test('the stage: heroes act together; the monster waits for their turns, they for its blow; all in the order chosen', () => {
  const rand = dice(41);
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand });
  const [a, c, d] = b.heroes;
  const t = 10000;
  for (const h of b.heroes) h.readyAt = t;
  b.readyAt = 1e9;
  // Two at once: both play now.
  act(b, a.id, { skill: 'defend' }, t, rand);
  act(b, c.id, { skill: 'attack' }, t, rand);
  assert.deepEqual(b.log.slice(-2).map(e => [e.actor, e.at]), [[a.id, t], [c.id, t]]);
  const swing = b.log.at(-1);
  assert.equal(b.busyUntil, t + swing.ends);
  // The monster's gauge fills while the swing plays: it waits for it to play out.
  b.readyAt = t + 500;
  advance(b, t + 500, rand);
  assert.deepEqual(b.queue, [{ id: 'monster' }]);
  // Chosen after it filled: waits behind it.
  act(b, d.id, { skill: 'attack' }, t + 600, rand);
  assert.deepEqual(b.queue.map(q => q.id), ['monster', d.id]);
  assert.equal(advance(b, t + swing.ends - 1, rand), false);
  advance(b, t + swing.ends, rand);
  const blow = b.log.at(-1);
  assert.equal(blow.actor, 'monster');
  assert.equal(blow.at, t + swing.ends);
  // Then once its blow's landed and the party's flinched.
  const after = blow.at + Math.min(blow.ends, blow.lands + STAGE.react);
  advance(b, after - 1, rand);
  assert.deepEqual(b.queue.map(q => q.id), [d.id]);
  advance(b, after, rand);
  assert.deepEqual([b.log.at(-1).actor, b.log.at(-1).at], [d.id, after]);
  assert.equal(b.queue.length, 0);
});

test("a Party Attack's blast takes as long however many join", () => {
  const b = startBattle({ monster: 'orc', heroes: heroes(10), now: 0, rand: dice(53) });
  const ids = b.heroes.map(h => h.id);
  const one = turnTimes(b, { actor: ids[0], skill: 'party', joined: ids.slice(0, 1) });
  assert.deepEqual(turnTimes(b, { actor: ids[0], skill: 'party', joined: ids }), one);
  assert.equal(one.ends, one.lands + STAGE.after);
});

test('enraged, the monster moves faster: its turns play out sooner', () => {
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand: dice(47) });
  const pace = MONSTERS.orc.enrage.pace;
  for (const skill of ['smash', 'stomp', 'crush', 'windup', 'enrage']) {
    b.enraged = false;
    const calm = turnTimes(b, { actor: 'monster', skill });
    b.enraged = true;
    assert.deepEqual(turnTimes(b, { actor: 'monster', skill }), { lands: Math.round(calm.lands / pace), ends: Math.round(calm.ends / pace) }, skill);
  }
});

test("a turn's results show once they land; a command whose target fell before its turn is dropped, to choose again", () => {
  const rand = dice(43);
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand });
  const fighter = b.heroes.find(h => h.role === 'fighter');
  const healer = b.heroes.find(h => h.role === 'healer');
  const mage = b.heroes.find(h => h.role === 'mage');
  const t = 10000;
  for (const h of b.heroes) h.readyAt = 1e9;
  b.readyAt = 1e9;
  fighter.readyAt = t;
  const hp = b.hp;
  act(b, fighter.id, { skill: 'attack' }, t, rand);
  const swing = b.log.at(-1);
  assert.ok(b.hp < hp);
  assert.equal(shownBattle(b, t + swing.lands - 1).hp, hp, 'not until the blow lands');
  assert.equal(shownBattle(b, t + swing.lands).hp, b.hp);

  // The monster's gauge fills meanwhile, marked for the mage; then the healer Cures the mage: both wait their turn.
  mage.hp = 1;
  b.readyAt = t + 100;
  b.charging = { move: 'crush', target: mage.id };
  advance(b, t + 100, rand);
  healer.readyAt = t;
  assert.equal(act(b, healer.id, { skill: 'cure', target: mage.id }, t + 200, rand), true);
  assert.deepEqual(b.queue.map(q => q.id), ['monster', healer.id]);
  assert.equal(check(b, healer.id, 'attack', null, t + 300), 'not-ready', 'one command at a time');
  advance(b, b.busyUntil, rand);
  const blow = b.log.at(-1);
  assert.equal(blow.skill, 'crush');
  assert.equal(mage.hp, 0);
  const seen = at => shownBattle(b, at).heroes.find(h => h.id === mage.id);
  assert.deepEqual([seen(blow.at + blow.lands - 1).hp, seen(blow.at + blow.lands - 1).readyAt], [1, 1e9], 'standing until it lands');
  assert.equal(shownBattle(b, blow.at + blow.lands - 1).energy, 0);
  assert.equal(seen(blow.at + blow.lands).hp, 0);
  assert.equal(shownBattle(b, blow.at + blow.lands).energy, 1);
  const after = blow.at + blow.lands + STAGE.react;
  advance(b, after, rand);
  assert.equal(b.queue.length, 0, 'the Cure is dropped');
  assert.equal(b.log.at(-1), blow);
  assert.equal(check(b, healer.id, 'raise', mage.id, after), true, 'and the healer chooses again');
});

test('a provoking tank takes the marked blow, armoured; a shield wall halves the next one', () => {
  const rand = dice(11);
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand });
  const tank = b.heroes.find(h => h.role === 'tank');
  const other = b.heroes.find(h => h.role === 'mage');
  b.charging = { move: 'crush', target: other.id };
  act(b, tank.id, { skill: 'provoke' }, tank.readyAt, rand);
  for (const h of b.heroes) h.readyAt = 1e9;
  advance(b, free(b), () => 0.5);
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
  advance(b, free(b), () => 0.5);
  assert.equal(b.log.at(-1).targets[0].amount, Math.round(movePower(crush, 4) * 0.5));
  assert.equal(b.wall, 0, 'the wall takes one blow');
});

test('defending halves the next blow at you, until your next turn', () => {
  const rand = dice(13);
  const b = startBattle({ monster: 'dragon', heroes: heroes(4), now: 0, rand });
  const mage = b.heroes.find(h => h.role === 'mage');
  act(b, mage.id, { skill: 'defend' }, mage.readyAt, rand);
  assert.equal(mage.defending, true);
  b.charging = { move: 'frost', target: null };
  for (const h of b.heroes) h.readyAt = 1e9;
  advance(b, b.readyAt, () => 0.5);
  const full = Math.round(movePower(MONSTERS.dragon.charged.frost, 4));
  assert.equal(b.log.at(-1).targets.find(t => t.id === mage.id).amount, Math.round(full * 0.5));
});

test('Frost Breath hurts everyone and chills them: gauges fill at half pace for 20 s', () => {
  const rand = dice(19);
  const b = startBattle({ monster: 'dragon', heroes: heroes(4), now: 0, rand });
  const [a, c, d, e] = b.heroes;
  const now = 10000;
  a.readyAt = now + 4000; // 4 s to go: 20 s chilled covers it, at half pace 8 s
  c.readyAt = now; // full, waiting for a command: stays full
  d.hp = 1; // goes down: nothing to chill
  e.readyAt = now + 15000; // 10 s of it fill in the 20 s chilled, then 5 s at the normal pace
  b.readyAt = now;
  b.charging = { move: 'frost', target: null };
  advance(b, now, () => 0.5);
  const breath = b.log.at(-1);
  assert.equal(breath.skill, 'frost');
  assert.equal(breath.targets.length, 4, 'everyone');
  assert.ok(breath.targets.every(t => t.amount > 0));
  assert.equal(a.readyAt, now + 8000);
  assert.equal(c.readyAt, now);
  assert.equal(d.hp, 0);
  assert.equal(d.slowUntil, 0);
  assert.equal(e.readyAt, now + 20000 + 5000);
  for (const h of [a, c, e]) assert.equal(h.slowUntil, now + SLOW.ms);
  assert.equal(gaugeLeft(a, now), 4000, 'the bar is as long as before: it just moves slower');
  assert.equal(gaugeLeft(a, now + 4000), 2000);
  // Your next turn while chilled, once the breath has landed (18 s of it left): a whole gauge (dice in the middle:
  // exactly its role's), all of it at half pace.
  const middle = () => 0.5;
  act(b, c.id, { skill: 'defend' }, now + 2000, middle);
  assert.equal(c.readyAt, now + 2000 + 2 * ROLES[c.role].fill * 1000);
  // Once it wears off, gauges fill at the normal pace again.
  const after = now + SLOW.ms + 1;
  act(b, a.id, { skill: 'defend' }, after, middle);
  assert.equal(a.readyAt, after + ROLES[a.role].fill * 1000);
});

test('each blow on the party adds Energy; full, anyone can call a Party Attack: everyone standing strikes, 3x', () => {
  const rand = dice(31);
  const b = startBattle({ monster: 'orc', heroes: heroes(4), now: 0, rand });
  const [first, , , down] = b.heroes;
  assert.equal(b.energy, 0);
  assert.equal(check(b, first.id, 'party', null, first.readyAt), 'bad-request', 'no Energy yet');
  for (const h of b.heroes) h.readyAt = 1e9;
  assert.equal(b.energyMax, ENERGY.max, 'a party of four: max');
  assert.ok(energyMax(1) < ENERGY.max && energyMax(10) > ENERGY.max, 'fewer for a small party, more for a big one');
  for (let i = 0; i < ENERGY.max + 3; i++) {
    b.charging = null;
    advance(b, b.readyAt, () => 0.1); // a plain blow every time (the first move by weight)
    for (const h of b.heroes) h.hp = h.maxHp;
  }
  assert.equal(b.energy, ENERGY.max, 'it stops at full');
  down.hp = 0;
  down.readyAt = null;
  first.readyAt = 2e9;
  const before = b.hp;
  assert.equal(act(b, first.id, { skill: 'party' }, first.readyAt, () => 0.5), true);
  const standing = b.heroes.filter(h => h.hp > 0);
  const want = standing.reduce((n, h) => n + SKILLS.attack.power[h.role] * 3, 0);
  assert.equal(before - b.hp, want, "three times each one's Attack, the fallen left out");
  assert.deepEqual(b.log.at(-1).joined, standing.map(h => h.id));
  assert.equal(b.energy, 0, 'spent');
  assert.equal(check(b, first.id, 'party', null, first.readyAt), 'bad-request');
});

test('half its life gone, the monster enrages; at none the party wins; everyone down, it wins', () => {
  const rand = dice(17);
  const b = startBattle({ monster: 'orc', heroes: heroes(2), now: 0, rand });
  b.hp = Math.floor(b.maxHp / 2) + 1;
  b.readyAt = 1e9;
  const f = b.heroes.find(h => h.role === 'fighter');
  act(b, f.id, { skill: 'attack' }, f.readyAt, rand);
  assert.equal(b.enraged, true);
  // It roars once the blow's played out.
  assert.ok(!b.log.some(e => e.skill === 'enrage'));
  advance(b, b.busyUntil, rand);
  assert.equal(b.log.at(-1).skill, 'enrage');
  b.hp = 1;
  const last = f.readyAt;
  act(b, f.id, { skill: 'attack' }, last, rand);
  assert.equal(b.result, 'won');
  assert.equal(b.busyUntil, last + b.log.at(-1).ends, 'decided, but the fight\'s over once the last blow has played out');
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
// user's call, 2026-12-11: 2–3 minutes with real people deciding; then both
// monsters 15 % less health, so a minute and a half to two here), and a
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
      assert.ok(median >= 80 && median <= 170, `${monster} with ${n}: median ${median} s`);
    }
  }
});
