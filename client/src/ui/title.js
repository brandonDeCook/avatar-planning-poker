import { sanitizeName } from '../../../shared/avatar.js';
import { DECKS, DEFAULT_DECK } from '../../../shared/decks.js';
import { DEFAULT_SCENE, SCENES } from '../../../shared/constants.js';
import { h } from './dom.js';

// The first screen: your name, your avatar (lookPicker.js: turning on its
// stand as you pick), and create a room or join one by code. A ?room= link
// fills the code in.

function select(options, value, onchange) {
  return h('select', { onchange: e => onchange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
}

export function createTitle(root, { profile, code, picker, onCreate, onJoin, onChange }) {
  let deck = DEFAULT_DECK;
  let scene = DEFAULT_SCENE;
  let message = '';
  let busy = false;

  function render() {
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
    const codeInput = h('input.code', { placeholder: 'ROOM CODE', maxLength: 5, value: code, autocapitalize: 'characters' });
    const ready = () => {
      if (!sanitizeName(profile.name)) {
        message = 'Pick a name first.';
        render();
        root.querySelector('input.name')?.focus();
        return false;
      }
      return true;
    };
    const join = (spectator = false) => {
      if (!ready()) return;
      code = codeInput.value.trim().toUpperCase();
      if (!code) {
        message = 'Type the room code you were given.';
        render();
        return;
      }
      busy = true;
      onJoin(code, { spectator });
      render();
    };

    root.replaceChildren(h('div.panel.title',
      h('h1', 'Planning Poker'),
      h('p.lead', 'Build your avatar, take a seat, and estimate together.'),
      h('label', 'Name', name),
      picker.el,
      h('div.split',
        h('div.box',
          h('h2', 'Join a room'),
          codeInput,
          h('button.primary', { type: 'button', disabled: busy, onclick: () => join() }, 'Join'),
          h('button.link', { type: 'button', disabled: busy, onclick: () => join(true) }, 'Join to watch'),
        ),
        h('div.box',
          h('h2', 'New room'),
          select(Object.entries(DECKS).map(([id, d]) => [id, d.name]), deck, (v) => { deck = v; }),
          select(Object.entries(SCENES).map(([id, s]) => [id, s.name]), scene, (v) => { scene = v; }),
          h('button.primary', { type: 'button', disabled: busy, onclick: () => { if (!ready()) return; busy = true; onCreate({ deck, scene }); render(); } }, 'Create'),
        ),
      ),
      message ? h('p.message', message) : null,
    ));
    codeInput.addEventListener('keydown', e => e.key === 'Enter' && join());
  }

  render();
  return {
    show(text = '') {
      message = text;
      busy = false;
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
