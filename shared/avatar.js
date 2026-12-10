// An avatar is a small, plain object every client can rebuild the same way:
// which body and hairstyle, what they wear (top, trousers and boots each from
// any of the five styles, in its own colour; headwear, shoulders, neck), and
// the colours. The parts are the
// imported models' meshes (client/public/models/manifest.json, docs/assets.md);
// the lists below are the choices the builder offers.
//
// The server only checks the shape (sanitizeAvatar): a client that doesn't
// have a part (an older or newer catalog) draws the default instead.

export const BODIES = ['male', 'female'];
export const HAIRSTYLES = ['none', 'buzzed', 'buzzed-f', 'parted', 'long', 'buns'];
/** The outfit styles (the full Modular Character Outfits kit). */
export const STYLES = ['peasant', 'ranger', 'knight', 'noble', 'wizard'];
/** Tops: every style's body and sleeves, and the knight's cloth tunic. */
export const TOPS = ['peasant', 'ranger', 'knight', 'knight-cloth', 'noble', 'wizard'];
export const HEADWEAR = ['none', 'hood', 'armet', 'horns', 'crown'];
export const SHOULDERS = ['none', 'ranger', 'knight-round', 'knight-spike', 'noble', 'noble-lion'];
export const NECKWEAR = ['none', 'scarf', 'gorget'];
/** Colour pictures per style (models/textures/<style>-<n>.webp). */
export const OUTFIT_COLORS = 3;
export const SKIN_TONES = ['#f6d7c3', '#eac0a0', '#d7a079', '#b97c50', '#8d5a3b', '#5e3b26'];
export const HAIR_COLORS = ['#1f1a17', '#4a2f1e', '#8a5a33', '#c89a5b', '#e8d29a', '#b8432f', '#9aa3ad', '#f2f2f2', '#3d6fd1', '#d14fa3'];

export const DEFAULT_AVATAR = Object.freeze({
  body: 'male',
  skin: 2,
  hair: 'parted',
  hairColor: 1,
  beard: false,
  top: 'peasant',
  topColor: 0,
  legs: 'peasant',
  legsColor: 0,
  feet: 'peasant',
  feetColor: 0,
  headwear: 'none',
  shoulders: 'none',
  neck: 'none',
  gearColor: 0,
});

/** The same outfit head to toe in one colour (the picker's Outfit preset). */
export function dressAs(avatar, style, color = 0) {
  return {
    ...avatar,
    top: style, topColor: color, legs: style, legsColor: color, feet: style, feetColor: color,
    headwear: 'none', shoulders: style === 'ranger' ? 'ranger' : 'none', neck: 'none', gearColor: color,
  };
}

function index(value, length, fallback) {
  return Number.isInteger(value) && value >= 0 && value < length ? value : fallback;
}

function oneOf(value, list, fallback) {
  return list.includes(value) ? value : fallback;
}

/** A well-formed avatar from anything a client sent (missing or bad fields take the default). */
export function sanitizeAvatar(raw) {
  let a = raw && typeof raw === 'object' ? raw : {};
  // Saved before the full kit: one outfit, one colour, a hood.
  if (a.top === undefined && STYLES.includes(a.outfit)) {
    a = { ...dressAs(a, a.outfit, index(a.outfitColor, OUTFIT_COLORS, 0)), headwear: a.hood ? 'hood' : 'none' };
  }
  return {
    body: oneOf(a.body, BODIES, DEFAULT_AVATAR.body),
    skin: index(a.skin, SKIN_TONES.length, DEFAULT_AVATAR.skin),
    hair: oneOf(a.hair, HAIRSTYLES, DEFAULT_AVATAR.hair),
    hairColor: index(a.hairColor, HAIR_COLORS.length, DEFAULT_AVATAR.hairColor),
    beard: typeof a.beard === 'boolean' ? a.beard : DEFAULT_AVATAR.beard,
    top: oneOf(a.top, TOPS, DEFAULT_AVATAR.top),
    topColor: index(a.topColor, OUTFIT_COLORS, 0),
    legs: oneOf(a.legs, STYLES, DEFAULT_AVATAR.legs),
    legsColor: index(a.legsColor, OUTFIT_COLORS, 0),
    feet: oneOf(a.feet, STYLES, DEFAULT_AVATAR.feet),
    feetColor: index(a.feetColor, OUTFIT_COLORS, 0),
    headwear: oneOf(a.headwear, HEADWEAR, 'none'),
    shoulders: oneOf(a.shoulders, SHOULDERS, 'none'),
    neck: oneOf(a.neck, NECKWEAR, 'none'),
    gearColor: index(a.gearColor, OUTFIT_COLORS, 0),
  };
}

export const MAX_NAME = 24;

/** A display name: trimmed, single-spaced, at most MAX_NAME characters; null if nothing is left. */
export function sanitizeName(raw) {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return name || null;
}
