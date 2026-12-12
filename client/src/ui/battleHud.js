import { MONSTERS, ROLES, SKILLS, gaugeLeft, shownBattle } from '../../../shared/battle.js';
import { h } from './dom.js';

// The monster fight's screen (the user's idea, 2026-12-11; the rules are
// shared/battle.js): the vote when it turns up, then a JRPG battle screen:
// the monster's health up top, what just happened under it, the party's
// window at the bottom (everyone's hit points and time gauge), and your
// commands once your gauge is full. Re-rendered from each state; the gauges
// fill smoothly between states (`frame`). Number keys pick a command. It
// shows the battle as the party sees it (`shownBattle`): a turn's numbers,
// and its line in the message box, once it lands on screen.
//
// `createBattleHud({ actions, audio })` → { el, set(state), hide() }

/** How each monster arrives. */
const ARRIVAL = {
  orc: 'An Orc Brute bursts through the door!',
  dragon: 'A Bone Dragon circles over the clearing!',
};
/** A turn's line in the message box stays this long (ms). */
const MESSAGE_MS = 2600;

/** The name of a monster's move. */
function moveName(monster, id) {
  const m = MONSTERS[monster];
  return (m.moves.find(mv => mv.id === id) ?? Object.values(m.charged).find(mv => mv.id === id))?.name ?? id;
}

/** One turn as a line of text: who did what, to whom, for how much. */
export function turnText(battle, monster, entry) {
  const name = id => battle.heroes.find(x => x.id === id)?.name ?? 'Someone';
  const boss = MONSTERS[monster].name;
  if (entry.actor === 'monster') {
    if (entry.skill === 'enrage') return `${boss} is enraged!`;
    if (entry.charging) {
      const at = entry.targets[0] ? ` at ${name(entry.targets[0].id)}` : ' at everyone';
      return `${boss} ${moveName(monster, entry.skill).toLowerCase()}… aimed${at}!`;
    }
    const hits = entry.targets.map(t => `${name(t.id)} ${t.amount}${t.ko ? ' (down!)' : ''}`).join(', ');
    const chills = Object.values(MONSTERS[monster].charged).some(mv => mv.id === entry.skill && mv.slows);
    return `${moveName(monster, entry.skill)}! ${hits}${chills ? '. Chilled: gauges at half speed!' : ''}`;
  }
  const who = name(entry.actor);
  const skill = SKILLS[entry.skill];
  const t = entry.targets[0];
  switch (entry.skill) {
    case 'provoke': return `${who} provokes ${boss}!`;
    case 'wall': return `${who} raises a Shield Wall!`;
    case 'defend': return `${who} braces.`;
    case 'raise': return `${who} casts Raise: ${name(t?.id)} is back up!`;
    // What each heal really did (2026-12-11: "+0" on someone already well, or no numbers at all, read as a spell that didn't work).
    case 'cura': {
      const healed = entry.targets.filter(x => x.amount > 0).map(x => `${name(x.id)} +${x.amount}`);
      return `${who} casts Cura: ${healed.length ? healed.join(', ') : 'everyone was already well'}`;
    }
    case 'cure': return `${who} casts Cure on ${name(t?.id)}: ${t?.amount ? `+${t.amount}` : 'already well'}`;
    case 'potion': return t?.id === entry.actor ? `${who} drinks a Potion: +${t.amount}` : `${who} gives ${name(t?.id)} a Potion: +${t?.amount ?? 0}`;
    case 'party': return `${who} calls a Party Attack! All ${entry.joined?.length ?? ''} pour their energy into one blast: ${t?.amount ?? ''}`;
    default: return `${who}: ${skill.name}! ${t?.amount ?? ''}${t?.crit ? ' Critical!' : ''}`;
  }
}

export function createBattleHud({ actions, audio }) {
  const el = h('div.battleHud');
  let state = null;
  let clockOffset = 0;
  /** A command waiting for its target: its skill. */
  let picking = null;
  /** Sent a command: the menu waits for the server's answer ('queued': it's waiting its turn). */
  let sent = false;
  /** Turns still to land when last drawn: one landing redraws. */
  let pending = 0;
  let message = { text: '', until: 0, seq: 0 };
  let raf = 0;
  /** The gauges to fill each frame: [{ bar, hero }]. */
  let gauges = [];
  let readyBefore = false;
  let menu = null;
  let resultTimer = null;

  const now = () => Date.now() + clockOffset;
  const shown = () => shownBattle(state.event.battle, now());
  const me = () => (state?.event?.battle ? shown().heroes.find(x => x.id === state.you?.id) ?? null : null);
  const landing = battle => battle.log.filter(e => e.at + (e.lands ?? 0) > now()).length;

  /** How full a hero's gauge is (0–1): full only once the server says it is. */
  function fill(hero) {
    if (hero.hp <= 0 || hero.readyAt === null) return 0;
    // At the normal pace: a chilled gauge's bar moves slower, it doesn't jump back.
    const left = gaugeLeft(hero, now());
    if (left <= 0) return 1;
    return Math.min(0.98, Math.max(0, 1 - left / (ROLES[hero.role].fill * 1000)));
  }

  // The menu's tones (the user's JRPG interface sounds): a tick as you point
  // at a command, a chime as you pick one, a lower one going back, a buzz
  // for one that's resting.
  const point = {
    onpointerenter: e => e.pointerType === 'mouse' && !e.currentTarget.disabled && audio?.play('cursor'),
    onfocus: e => e.currentTarget.matches(':focus-visible') && audio?.play('cursor'),
  };
  function back() {
    picking = null;
    audio?.play('back');
    render();
  }

  function choose(skill) {
    const s = SKILLS[skill];
    if (s.target === 'ally' || s.target === 'fallen') {
      picking = skill;
      audio?.play('confirm');
      render();
      return;
    }
    send(skill);
  }

  function send(skill, target) {
    audio?.play('confirm');
    actions.command(skill, target);
    sent = true;
    picking = null;
    render();
  }

  function commands(hero) {
    const battle = shown();
    const role = ROLES[hero.role];
    if (picking) {
      const s = SKILLS[picking];
      const options = battle.heroes.filter(x => (s.target === 'fallen' ? x.hp <= 0 : x.hp > 0));
      return h('div.panel.commands', { role: 'menu', 'aria-label': `${s.name}: who?` },
        h('span.label', `${s.name} on…`),
        options.map((x, i) => h('button.small.command', { type: 'button', role: 'menuitem', ...point, onclick: () => send(picking, x.id) },
          h('kbd', String(i + 1)), `${x.name}${x.id === hero.id ? ' (you)' : ''}`, h('span.hp', ` ${x.hp}/${x.maxHp}`))),
        h('button.link', { type: 'button', ...point, onclick: back }, 'Back'));
    }
    const anyFallen = battle.heroes.some(x => x.hp <= 0);
    return h('div.panel.commands', { role: 'menu', 'aria-label': 'Your turn' },
      h('span.label', 'Your turn'),
      role.skills.map((skill, i) => {
        const s = SKILLS[skill];
        const wait = hero.cooldowns[skill] ?? 0;
        const left = s.uses ? s.uses - (hero.used[skill] ?? 0) : null;
        const charged = skill === 'party' && battle.energy >= battle.energyMax && state.event.battle.energy >= battle.energyMax;
        const off = wait > 0 || left === 0 || (skill === 'raise' && !anyFallen) || (skill === 'party' && !charged);
        const note = wait > 0 ? ` (${wait})` : left !== null ? ` ×${left}` : '';
        return h(`button.small.command${skill === 'attack' ? '.main' : ''}${charged ? '.charged' : ''}`, {
          type: 'button', role: 'menuitem', disabled: off, title: describe(skill, hero.role), ...point,
          onclick: () => choose(skill),
        }, h('kbd', String(i + 1)), `${skill === 'party' ? '⚡ ' : ''}${s.name}${note}`);
      }));
  }

  /** What a command does, for its tooltip. */
  function describe(skill, role) {
    const s = SKILLS[skill];
    const cd = s.cooldown ? ` Then rests ${s.cooldown} turns.` : '';
    switch (skill) {
      case 'attack': return `Hit it for about ${s.power[role]}.`;
      case 'power': case 'fire': case 'thunder': return `${s.kind === 'magic' ? 'Magic' : 'A big blow'}: about ${s.power}.${cd}`;
      case 'cure': return `Heal someone ${s.heal * 100}% of their health.`;
      case 'cura': return `Heal everyone ${s.heal * 100}% of their health.${cd}`;
      case 'raise': return `Bring someone back with ${s.heal * 100}% health.${cd}`;
      case 'provoke': return 'Its next two blows at one hero hit you instead (you take a quarter less).';
      case 'wall': return `Its next blow does half to everyone.${cd}`;
      case 'defend': return 'Take half from its next blow at you, until your next turn.';
      case 'potion': return `Heal someone (or yourself) ${s.heal * 100}%. ${s.uses} a fight.`;
      case 'party': return `Everyone standing pours their energy into one blast, ${s.power}× their Attack. Needs full Energy (it fills as the monster hits the party).`;
      default: return s.name;
    }
  }

  function render() {
    gauges = [];
    menu = null;
    const ev = state?.event;
    if (!ev) {
      el.replaceChildren();
      return;
    }
    const boss = MONSTERS[ev.monster];
    const seated = state.players.find(p => p.id === state.you?.id)?.seat != null;

    if (ev.phase === 'vote') {
      const mine = ev.votes.fight.includes(state.you?.id) ? true : ev.votes.flee.includes(state.you?.id) ? false : null;
      const names = ids => ids.map(id => state.players.find(p => p.id === id)?.name ?? '?').join(', ');
      const seconds = Math.max(0, Math.ceil((ev.endsAt - now()) / 1000));
      el.replaceChildren(h('div.panel.monsterVote', { role: 'dialog', 'aria-label': 'A monster' },
        h('strong.monsterTitle', ARRIVAL[ev.monster]),
        seated ? h('p', 'Fight it? Most votes win; a tie lets it go.') : h('p', 'The table is voting…'),
        seated ? h('div.voteButtons',
          h(`button.primary${mine === true ? '.chosen' : ''}`, { type: 'button', 'aria-pressed': String(mine === true), ...point, onclick: () => { audio?.play('confirm'); actions.fight(true); } }, '⚔️ Fight!'),
          h(`button${mine === false ? '.chosen' : ''}`, { type: 'button', 'aria-pressed': String(mine === false), ...point, onclick: () => { audio?.play('back'); actions.fight(false); } }, 'Let it go')) : null,
        h('p.hint.voteTally',
          ev.votes.fight.length ? `Fight: ${names(ev.votes.fight)}. ` : '',
          ev.votes.flee.length ? `Let it go: ${names(ev.votes.flee)}. ` : '',
          h('span.voteClock', `${seconds} s`))));
      return;
    }

    if (ev.phase === 'over' && ev.result === 'declined') {
      el.replaceChildren(h('div.panel.battleResult', h('strong', `The ${boss.name} goes on its way.`), h('p.hint', 'Back to the table…')));
      return;
    }

    const battle = shownBattle(ev.battle, now());
    const hero = me();
    pending = landing(ev.battle);
    const latest = battle.log.filter(e => e.at + (e.lands ?? 0) <= now()).at(-1);
    if (latest && latest.seq !== message.seq) {
      message = { text: turnText(battle, ev.monster, latest), until: Date.now() + MESSAGE_MS, seq: latest.seq };
    }
    const intro = now() < ev.startsAt;

    const bossBar = h('div.panel.bossBar',
      h('div.bossName', h('strong', boss.name), battle.enraged ? h('span.enraged', 'Enraged') : null,
        battle.charging ? h('span.charging', 'Winding up!') : null),
      h('div.hpBar.boss', { role: 'meter', 'aria-label': `${boss.name} health`, 'aria-valuemin': '0', 'aria-valuemax': String(battle.maxHp), 'aria-valuenow': String(battle.hp) },
        h('span', { style: { width: `${(battle.hp / battle.maxHp) * 100}%` } })));
    const line = intro ? 'Get ready…' : Date.now() < message.until ? message.text : '';
    const banner = h('div.panel.battleMessage', { role: 'status', 'aria-live': 'polite', hidden: !line }, line);

    // The party's Energy (shared/battle.js ENERGY): full, anyone can call a Party Attack.
    const full = battle.energy >= battle.energyMax;
    const energy = h(`div.energyRow${full ? '.full' : ''}`, { title: 'Energy: fills as the monster hits the party. Full: ⚡ Party Attack!' },
      h('span.energyLabel', full ? '⚡ Party Attack ready!' : 'Energy'),
      h('span.energyBar', { role: 'meter', 'aria-label': 'Party energy', 'aria-valuemin': '0', 'aria-valuemax': String(battle.energyMax), 'aria-valuenow': String(battle.energy) },
        h('span', { style: { width: `${(battle.energy / battle.energyMax) * 100}%` } })));
    const party = h('div.panel.partyWindow', energy,
      battle.heroes.map((x) => {
        const bar = h('span');
        const low = x.hp > 0 && x.hp < x.maxHp * 0.3;
        const row = h(`div.partyRow${x.id === state.you?.id ? '.me' : ''}${x.hp <= 0 ? '.down' : ''}${low ? '.low' : ''}`,
          h('span.role', { title: ROLES[x.role].name }, ROLES[x.role].icon),
          h('span.heroName', x.name, h('span.chill', { title: 'Chilled: gauge at half speed', 'aria-label': 'chilled' }, ' ❄')),
          h('span.heroHp', `${x.hp}`, h('small', `/${x.maxHp}`)),
          h('span.atb', { title: 'Time gauge: act when it\'s full' }, bar));
        gauges.push({ bar, hero: x, row });
        return row;
      }));

    let bottom;
    if (ev.phase === 'over') {
      const won = ev.result === 'won';
      el.replaceChildren(bossBar, h('div.panel.battleResult', { role: 'status' },
        h('strong', won ? 'Victory!' : 'The party fainted…'),
        h('p.hint', won ? `The ${boss.name} is beaten. Back to the table…` : 'Everyone wakes up back at the table…')), party);
      startFrames();
      return;
    }
    const queued = ev.battle.queue?.find(q => q.id === hero?.id);
    if (hero && hero.hp <= 0) bottom = h('p.panel.battleNote', 'You\'re down! A healer can Raise you.');
    else if (queued) bottom = h('p.panel.battleNote', `${SKILLS[queued.skill].name}: waiting your turn…`);
    else if (hero && !intro && fill(hero) >= 1 && !sent && !ev.battle.result) bottom = commands(hero);
    else if (hero) bottom = h('p.panel.battleNote', intro ? `You're the ${ROLES[hero.role].name}.` : 'Waiting for your gauge…');
    else bottom = h('p.panel.battleNote', 'You\'re watching the fight.');
    menu = bottom;
    el.replaceChildren(bossBar, banner, h('div.battleBottom', bottom, party));
    readyBefore = !!hero && fill(hero) >= 1;
    startFrames();
  }

  /**
   * Each frame while fighting: the gauges fill, your menu opens the moment
   * yours is full, the message fades. One loop only: every frame is asked for
   * here (render() asks too), or each redraw would start another loop that
   * nothing stops.
   */
  function startFrames() {
    if (raf) return;
    raf = requestAnimationFrame(step);
  }
  function step() {
    raf = 0;
    if (!state?.event || !gauges.length) return;
    for (const { bar, hero, row } of gauges) {
      const f = fill(hero);
      bar.style.width = `${f * 100}%`;
      bar.parentElement.classList.toggle('full', f >= 1);
      row.classList.toggle('chilled', hero.hp > 0 && hero.chilled && hero.slowUntil > now());
    }
    if (landing(state.event.battle) !== pending) {
      render();
      return;
    }
    const hero = me();
    const ready = !!hero && fill(hero) >= 1 && now() >= state.event.startsAt;
    if (ready !== readyBefore && state.event.phase === 'battle') {
      readyBefore = ready;
      if (ready) {
        audio?.play('ready');
        sent = false;
      }
      render();
      return;
    }
    if (message.text && Date.now() >= message.until && el.querySelector('.battleMessage:not([hidden])')) render();
    startFrames();
  }

  window.addEventListener('keydown', (e) => {
    if (!menu || !state?.event || e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'Escape' && picking) {
      back();
      return;
    }
    const n = Number(e.key);
    if (!Number.isInteger(n) || n < 1) return;
    const buttons = [...menu.querySelectorAll('button.command')];
    const b = buttons[n - 1];
    if (b && !b.disabled) {
      e.preventDefault();
      b.click();
    } else if (b) audio?.play('error');
  });

  /** The panels go under the top bar, however many rows it wraps to on a narrow screen (--below-top). */
  function belowTop() {
    const bar = el.parentElement?.querySelector('.top');
    if (bar) el.style.setProperty('--below-top', `${Math.round(bar.getBoundingClientRect().bottom)}px`);
  }
  addEventListener('resize', () => requestAnimationFrame(belowTop));

  return {
    el,
    /** The server turned your command down (say, your Cure's target went down first): the menu again, not a gauge that never refills. */
    refused() {
      if (!sent) return;
      sent = false;
      audio?.play('error');
      render();
    },
    set(s) {
      const before = state?.event;
      state = s;
      clockOffset = s.serverNow - Date.now();
      const ev = s.event;
      // A command answered (the gauge restarted), or a new fight: the menu can open again.
      const mine = ev?.battle?.heroes.find(x => x.id === s.you?.id);
      if (!mine || mine.readyAt > now()) sent = false;
      else if (ev.battle.queue?.some(q => q.id === mine.id)) sent = 'queued';
      else if (sent === 'queued') {
        // Dropped as its turn came (its target fell first): choose again.
        sent = false;
        audio?.play('error');
      }
      if (ev?.phase !== 'battle') picking = null;
      if (!before || before.phase !== ev?.phase) {
        clearInterval(resultTimer);
        // The vote's clock ticks down by itself.
        if (ev?.phase === 'vote') {
          resultTimer = setInterval(() => {
            const clock = el.querySelector('.voteClock');
            if (clock) clock.textContent = `${Math.max(0, Math.ceil((ev.endsAt - now()) / 1000))} s`;
          }, 250);
        }
      }
      render();
      requestAnimationFrame(belowTop);
    },
    hide() {
      state = null;
      clearInterval(resultTimer);
      cancelAnimationFrame(raf);
      raf = 0;
      el.replaceChildren();
    },
  };
}
