import { BODIES, HAIRSTYLES, HAIR_COLORS, OUTFITS, SKIN_TONES, sanitizeName } from '../../../shared/avatar.js';
import { DECKS, DEFAULT_DECK } from '../../../shared/decks.js';
import { DEFAULT_SCENE, SCENES } from '../../../shared/constants.js';
import { createAvatarPreview } from '../render/avatarPreview.js';
import { h } from './dom.js';

// The first screen: your name, your avatar (turning on its stand as you
// pick), and create a room or join one by code. A ?room= link fills the code in.

const BODY_NAMES = { male: 'Man', female: 'Woman' };
const HAIR_NAMES = { none: 'Bald', buzzed: 'Buzzed', 'buzzed-f': 'Pixie', parted: 'Parted', long: 'Long', buns: 'Buns' };
const OUTFIT_NAMES = { peasant: 'Villager', ranger: 'Ranger' };
/** Roughly each outfit picture's colours (models/textures/<outfit>-<n>.webp), for its swatch. */
const OUTFIT_SWATCHES = { peasant: ['#a8946a', '#5c4a36'], ranger: ['#3f6a2e', '#7a5a3a'] };

function swatches(colors, selected, pick) {
  const row = h('div.swatches');
  colors.forEach((c, i) => {
    row.append(h(`button.swatch${i === selected ? '.on' : ''}`, {
      type: 'button',
      style: { background: c },
      'aria-label': `Colour ${i + 1}`,
      onclick: () => pick(i),
    }));
  });
  return row;
}

function select(options, value, onchange) {
  return h('select', { onchange: e => onchange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
}

function toggle(label, on, flip) {
  return h('label.toggle', h('input', { type: 'checkbox', checked: on, onchange: e => flip(e.target.checked) }), label);
}

export function createTitle(root, { profile, code, onCreate, onJoin, onChange }) {
  // Made once and moved into each render, so the canvas (and its WebGL context) lives on.
  const stand = h('div.preview');
  const preview = createAvatarPreview(stand);
  let deck = DEFAULT_DECK;
  let scene = DEFAULT_SCENE;
  let message = '';
  let busy = false;

  function render() {
    const a = profile.avatar;
    const set = (k, v) => {
      profile.avatar = { ...a, [k]: v };
      // A new outfit starts on its first colour.
      if (k === 'outfit') profile.avatar.outfitColor = 0;
      onChange(profile);
      render();
    };
    preview.show(a);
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
      h('div.look',
        stand,
        h('div.choices',
          h('div.field', h('span', 'Body'), select(BODIES.map(b => [b, BODY_NAMES[b]]), a.body, v => set('body', v))),
          h('div.field', h('span', 'Skin'), swatches(SKIN_TONES, a.skin, i => set('skin', i))),
          h('div.field', h('span', 'Hair'), select(HAIRSTYLES.map(x => [x, HAIR_NAMES[x]]), a.hair, v => set('hair', v)), toggle('Beard', a.beard, v => set('beard', v))),
          h('div.field', h('span', ''), swatches(HAIR_COLORS, a.hairColor, i => set('hairColor', i))),
          h('div.field', h('span', 'Outfit'), select(OUTFITS.map(o => [o, OUTFIT_NAMES[o]]), a.outfit, v => set('outfit', v)), toggle('Hood', a.hood, v => set('hood', v))),
          h('div.field', h('span', ''), swatches(OUTFIT_SWATCHES[a.outfit], a.outfitColor, i => set('outfitColor', i))),
        ),
      ),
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
