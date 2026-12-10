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

function swatches(label, key, colors, selected, pick) {
  return h('div.swatches', colors.map((c, i) => h(`button.swatch${i === selected ? '.on' : ''}`, {
    type: 'button',
    style: { background: c },
    'aria-label': `${label} ${i + 1}`,
    'aria-pressed': String(i === selected),
    'data-control': `${key}-${i}`,
    title: `${label} ${i + 1}`,
    onclick: () => pick(i),
  }, i === selected ? h('span', { 'aria-hidden': 'true' }, '✓') : null)));
}

function select(key, options, value, onchange) {
  return h('select', { 'data-control': key, onchange: e => onchange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
}

function toggle(label, on, flip) {
  return h('label.toggle', h('input', { type: 'checkbox', 'data-control': 'beard', checked: on, onchange: e => flip(e.target.checked) }), label);
}

export function createLookPicker() {
  const stand = h('div.preview');
  const preview = createAvatarPreview(stand);
  const previewCard = h('div.previewCard', stand, h('p.hint', 'Drag to rotate your character'));
  const choices = h('div.choices');
  const el = h('div.look', previewCard, choices);
  const tabs = ['Appearance', 'Clothes', 'Accessories'];
  let activeTab = 0;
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
    // Keep keyboard users on their control when its selection updates the preview.
    const focus = el.contains(document.activeElement) ? document.activeElement.dataset.control : null;
    const a = avatar;
    preview.show(a);
    const gear = [a.headwear, a.shoulders, a.neck].find(g => g !== 'none');
    const field = (label, list, names, key) => h('label.lookField', h('span', label),
      select(key, list.map(x => [x, names[x]]), a[key], v => set(key, v)));
    const colors = (label, key, palette) => h('fieldset.colorField', h('legend', label),
      swatches(label, key, palette, a[key], i => set(key, i)));
    const piece = (label, list, names, key, colorKey, style) => h('div.clothingPiece',
      field(label, list, names, key), colors(`${label} colour`, colorKey, outfitColors(style)));
    const panels = [
      h('div.lookFields',
        field('Body', BODIES, BODY_NAMES, 'body'),
        colors('Skin tone', 'skin', SKIN_TONES),
        field('Hairstyle', HAIRSTYLES, HAIR_NAMES, 'hair'),
        colors('Hair colour', 'hairColor', HAIR_COLORS),
        toggle('Beard', a.beard, v => set('beard', v))),
      h('div.lookFields',
        h('div.outfitPresets', h('span.fieldLabel', 'Start with an outfit'),
          h('div.styles', STYLES.map(s => h('button.small', {
            type: 'button', 'data-control': `outfit-${s}`, onclick: () => change(dressAs(a, s)),
          }, STYLE_NAMES[s])))),
        piece('Top', TOPS, TOP_NAMES, 'top', 'topColor', a.top === 'knight-cloth' ? 'knight' : a.top),
        piece('Trousers', STYLES, STYLE_NAMES, 'legs', 'legsColor', a.legs),
        piece('Boots', STYLES, STYLE_NAMES, 'feet', 'feetColor', a.feet)),
      h('div.lookFields',
        field('Headwear', HEADWEAR, HEADWEAR_NAMES, 'headwear'),
        field('Shoulders', SHOULDERS, SHOULDER_NAMES, 'shoulders'),
        field('Neck', NECKWEAR, NECK_NAMES, 'neck'),
        gear ? colors('Accessory colour', 'gearColor', outfitColors(GEAR_STYLE[gear]))
          : h('p.hint', 'Add an accessory to choose its colour.'),
        h('p.hint', 'Hoods hide hair. Helmets also hide beards.')),
    ];
    function chooseTab(index) {
      activeTab = index;
      render();
      choices.querySelector('[aria-selected="true"]').focus();
    }
    choices.replaceChildren(
      h('div.lookTabs', { role: 'tablist', 'aria-label': 'Customize your character' }, tabs.map((label, i) =>
        h('button.lookTab', {
          type: 'button', role: 'tab', id: `look-tab-${i}`, 'aria-controls': `look-panel-${i}`,
          'aria-selected': String(activeTab === i), tabIndex: activeTab === i ? 0 : -1,
          'data-control': `tab-${i}`, onclick: () => chooseTab(i),
          onkeydown: (e) => {
            const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
            if (next === undefined) return;
            e.preventDefault();
            chooseTab(next);
          },
        }, label))),
      ...panels.map((panel, i) => h('div.lookTabPanel', {
        role: 'tabpanel', id: `look-panel-${i}`, 'aria-labelledby': `look-tab-${i}`, hidden: activeTab !== i,
      }, panel)),
    );
    if (focus) choices.querySelector(`[data-control="${focus}"]`)?.focus({ preventScroll: true });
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
