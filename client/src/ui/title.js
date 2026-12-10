import { sanitizeName } from '../../../shared/avatar.js';
import { DECKS, DEFAULT_DECK } from '../../../shared/decks.js';
import { DEFAULT_SCENE, SCENES } from '../../../shared/constants.js';
import { h } from './dom.js';

// The first screens, one step at a time (the user's call, 2026-12-10):
// first join a table by code or host a new one; then your name and avatar
// (lookPicker.js: turning on its stand as you pick, remembered in this
// browser); then into the room. A ?room= link fills the code in. If the
// server turns you away (no such room, full), you're back at the first step
// with why.

function select(options, value, onchange) {
  return h('select', { onchange: e => onchange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
}

export function createTitle(root, { profile, code, picker, onCreate, onJoin, onChange }) {
  let deck = DEFAULT_DECK;
  let scene = DEFAULT_SCENE;
  let message = '';
  let busy = false;
  /** 'start' (join or host), then 'look' (who you are) with what you chose: { kind: 'create' } or { kind: 'join', code, spectator }. */
  let step = 'start';
  let plan = null;

  function start() {
    const codeInput = h('input.code', { placeholder: 'ABCDE', maxLength: 5, value: code, autocapitalize: 'characters',
      'aria-label': 'Room code', oninput: e => { code = e.target.value; },
    });
    const join = (spectator = false) => {
      code = codeInput.value.trim().toUpperCase();
      if (!code) {
        message = 'Type the room code you were given.';
        render();
        root.querySelector('input.code')?.focus();
        return;
      }
      plan = { kind: 'join', code, spectator };
      step = 'look';
      message = '';
      render();
    };
    codeInput.addEventListener('keydown', e => e.key === 'Enter' && join());
    return h('div.panel.title.titleStart',
      h('header.titleHeader', h('h1', 'Planning Poker'),
        h('p.lead', 'Take a seat at the table and estimate together.')),
      h('div.roomActions',
        h('section.box', { 'aria-labelledby': 'join-heading' },
          h('h2', { id: 'join-heading' }, 'Join a table'),
          h('label', 'Room code', codeInput),
          h('button.primary', { type: 'button', onclick: () => join() }, 'Join'),
          h('button.link', { type: 'button', onclick: () => join(true) }, 'Join to watch'),
        ),
        h('section.box', { 'aria-labelledby': 'host-heading' },
          h('h2', { id: 'host-heading' }, 'Host a new table'),
          h('label', 'Card deck', select(Object.entries(DECKS).map(([id, d]) => [id, d.name]), deck, (v) => { deck = v; })),
          h('label', 'Location', select(Object.entries(SCENES).map(([id, s]) => [id, s.name]), scene, (v) => { scene = v; })),
          h('button.primary', { type: 'button', onclick: () => { plan = { kind: 'create' }; step = 'look'; message = ''; render(); } }, 'Create'),
        ),
      ),
      message ? h('p.message', { role: 'alert' }, message) : null,
    );
  }

  function look() {
    picker.edit(profile.avatar, (a) => {
      profile.avatar = a;
      onChange(profile);
    });
    const name = h('input.name', {
      placeholder: 'Your name', maxLength: 24, value: profile.name, autocomplete: 'nickname',
      oninput: (e) => {
        profile.name = e.target.value;
        onChange(profile);
      },
    });
    const enter = () => {
      if (!sanitizeName(profile.name)) {
        message = 'Pick a name first.';
        render();
        root.querySelector('input.name')?.focus();
        return;
      }
      busy = true;
      message = '';
      if (plan.kind === 'create') onCreate({ deck, scene });
      else onJoin(plan.code, { spectator: plan.spectator });
      render();
    };
    name.addEventListener('keydown', e => e.key === 'Enter' && enter());
    const where = plan.kind === 'create'
      ? `Hosting a new table: ${SCENES[scene].name}, ${DECKS[deck].name} cards`
      : `${plan.spectator ? 'Watching' : 'Joining'} table ${plan.code}`;
    return h('div.panel.title.titleLook',
      h('header.characterHeading',
        h('h1', 'Your character'),
        h('p.lead', where),
        h('p.hint', 'Your look is remembered in this browser for next time.')),
      h('label.nameField', 'Your name', name),
      picker.el,
      h('div.titleNav',
        h('button.small', { type: 'button', disabled: busy, onclick: () => { step = 'start'; message = ''; render(); } }, 'Back'),
        message ? h('p.message', { role: 'alert' }, message) : h('span'),
        h('button.primary', { type: 'button', disabled: busy, onclick: enter },
          busy ? 'Taking your seat…' : plan.spectator ? 'Watch' : 'Take a seat'),
      ),
    );
  }

  function render() {
    root.replaceChildren(step === 'look' ? look() : start());
  }

  render();
  return {
    /** Back to the first step (`text`: why, if the server turned you away). */
    show(text = '') {
      message = text;
      busy = false;
      step = 'start';
      root.hidden = false;
      render();
    },
    hide() {
      root.hidden = true;
    },
    setCode(c) {
      code = c;
    },
  };
}
