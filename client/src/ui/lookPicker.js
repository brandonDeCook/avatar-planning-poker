import {
  BODIES, HAIRSTYLES, HAIR_COLORS, HEADWEAR, NECKWEAR, OUTFIT_COLORS, SHOULDERS, SKIN_TONES, STYLES, TOPS, dressAs,
} from '../../../shared/avatar.js';
import { createAvatarPreview } from '../render/avatarPreview.js';
import { loadModels } from '../render/models.js';
import { h } from './dom.js';

// Your avatar on its turntable beside the choices: body, skin, hair and its
// colour, beard; then what you wear: a whole outfit at a tap, or top,
// trousers and boots from any style each in its own colour, and headwear,
// shoulders and neck in the gear's colour. One picker for the whole page
// (one preview renderer): the title screen shows it, and so does the room's
// "Look" panel, moving the same element between them.
//
// `createLookPicker()` → { el, edit(avatar, onChange) }

const BODY_NAMES = { male: 'Man', female: 'Woman' };
const HAIR_NAMES = { none: 'Bald', buzzed: 'Buzzed', 'buzzed-f': 'Pixie', parted: 'Parted', long: 'Long', buns: 'Buns' };
const STYLE_NAMES = { peasant: 'Villager', ranger: 'Ranger', knight: 'Knight', noble: 'Noble', wizard: 'Wizard' };
const TOP_NAMES = { ...STYLE_NAMES, knight: 'Knight armour', 'knight-cloth': 'Knight tunic' };
const HEADWEAR_NAMES = { none: 'None', hood: 'Hood', armet: 'Helmet', horns: 'Horned helmet', crown: 'Crown' };
const SHOULDER_NAMES = { none: 'None', ranger: 'Ranger', 'knight-round': 'Knight', 'knight-spike': 'Spiked', noble: 'Noble', 'noble-lion': 'Lion' };
const NECK_NAMES = { none: 'None', scarf: 'Scarf', gorget: 'Gorget' };
/** Which style's pictures each piece of gear wears (its colour swatches). */
const GEAR_STYLE = { hood: 'ranger', armet: 'knight', horns: 'knight', crown: 'noble', ranger: 'ranger', 'knight-round': 'knight', 'knight-spike': 'knight', noble: 'noble', 'noble-lion': 'noble', scarf: 'knight', gorget: 'noble' };

function swatches(colors, selected, pick) {
  return h('div.swatches', colors.map((c, i) => h(`button.swatch${i === selected ? '.on' : ''}`, {
    type: 'button',
    style: { background: c },
    'aria-label': `Colour ${i + 1}`,
    onclick: () => pick(i),
  })));
}

function select(options, value, onchange) {
  return h('select', { onchange: e => onchange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
}

function toggle(label, on, flip) {
  return h('label.toggle', h('input', { type: 'checkbox', checked: on, onchange: e => flip(e.target.checked) }), label);
}

export function createLookPicker() {
  const stand = h('div.preview');
  const preview = createAvatarPreview(stand);
  const el = h('div.look');
  let avatar = null;
  let onChange = () => {};
  /** Each style's colour pictures' main and accent colours (the manifest), once loaded. */
  let outfits = null;
  loadModels().then((m) => {
    outfits = m.manifest.outfits;
    if (avatar) render();
  }).catch(() => {});

  /** A style's colour swatches: its main colour with its accent across the corner. */
  function outfitColors(style) {
    return [...Array(OUTFIT_COLORS).keys()].map((i) => {
      const [main, accent] = outfits?.[style]?.[i]?.swatch ?? ['#8a7a66', '#8a7a66'];
      return `linear-gradient(135deg, ${main} 55%, ${accent} 55%)`;
    });
  }

  function change(next) {
    avatar = next;
    onChange(avatar);
    render();
  }
  const set = (k, v) => change({ ...avatar, [k]: v });

  function render() {
    const a = avatar;
    preview.show(a);
    const gear = [a.headwear, a.shoulders, a.neck].find(g => g !== 'none');
    const piece = (label, list, names, key, colorKey, style) => [
      h('div.field', h('span', label), select(list.map(x => [x, names[x]]), a[key], v => set(key, v))),
      h('div.field', h('span', ''), swatches(outfitColors(style), a[colorKey], i => set(colorKey, i))),
    ];
    el.replaceChildren(stand, h('div.choices',
      h('div.field', h('span', 'Body'), select(BODIES.map(b => [b, BODY_NAMES[b]]), a.body, v => set('body', v))),
      h('div.field', h('span', 'Skin'), swatches(SKIN_TONES, a.skin, i => set('skin', i))),
      h('div.field', h('span', 'Hair'), select(HAIRSTYLES.map(x => [x, HAIR_NAMES[x]]), a.hair, v => set('hair', v)), toggle('Beard', a.beard, v => set('beard', v))),
      h('div.field', h('span', ''), swatches(HAIR_COLORS, a.hairColor, i => set('hairColor', i))),
      h('div.field', h('span', 'Outfit'), h('div.styles', STYLES.map(s => h('button.small', { type: 'button', onclick: () => change(dressAs(a, s)) }, STYLE_NAMES[s])))),
      ...piece('Top', TOPS, TOP_NAMES, 'top', 'topColor', a.top === 'knight-cloth' ? 'knight' : a.top),
      ...piece('Trousers', STYLES, STYLE_NAMES, 'legs', 'legsColor', a.legs),
      ...piece('Boots', STYLES, STYLE_NAMES, 'feet', 'feetColor', a.feet),
      h('div.field', h('span', 'Head'), select(HEADWEAR.map(x => [x, HEADWEAR_NAMES[x]]), a.headwear, v => set('headwear', v))),
      h('div.field', h('span', 'Shoulders'), select(SHOULDERS.map(x => [x, SHOULDER_NAMES[x]]), a.shoulders, v => set('shoulders', v))),
      h('div.field', h('span', 'Neck'), select(NECKWEAR.map(x => [x, NECK_NAMES[x]]), a.neck, v => set('neck', v))),
      gear ? h('div.field', h('span', ''), swatches(outfitColors(GEAR_STYLE[gear]), a.gearColor, i => set('gearColor', i))) : null,
    ));
  }

  return {
    el,
    /** Shows `a` for editing; `change(avatar)` hears every pick. */
    edit(a, onPick) {
      avatar = { ...a };
      onChange = onPick;
      render();
    },
  };
}
