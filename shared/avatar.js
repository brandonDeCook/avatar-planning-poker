// An avatar is a small, plain object every client can rebuild the same way:
// which body, hairstyle and outfit, and their colours. The parts are the
// imported models' meshes (client/public/models/manifest.json, docs/assets.md);
// the lists below are the choices the builder offers.
//
// The server only checks the shape (sanitizeAvatar): a client that doesn't
// have a part (an older or newer catalog) draws the default instead.

export const BODIES = ['male', 'female'];
export const HAIRSTYLES = ['none', 'buzzed', 'buzzed-f', 'parted', 'long', 'buns'];
export const OUTFITS = ['peasant', 'ranger'];
/** Colour pictures per outfit (models/textures/<outfit>-<n>.webp); a paid pack adds more. */
export const OUTFIT_COLORS = 8;
export const SKIN_TONES = ['#f6d7c3', '#eac0a0', '#d7a079', '#b97c50', '#8d5a3b', '#5e3b26'];
export const HAIR_COLORS = ['#1f1a17', '#4a2f1e', '#8a5a33', '#c89a5b', '#e8d29a', '#b8432f', '#9aa3ad', '#f2f2f2', '#3d6fd1', '#d14fa3'];

export const DEFAULT_AVATAR = Object.freeze({
  body: 'male',
  skin: 2,
  hair: 'parted',
  hairColor: 1,
  beard: false,
  outfit: 'peasant',
  outfitColor: 0,
  hood: false,
});

function index(value, length, fallback) {
  return Number.isInteger(value) && value >= 0 && value < length ? value : fallback;
}

function oneOf(value, list, fallback) {
  return list.includes(value) ? value : fallback;
}

/** A well-formed avatar from anything a client sent (missing or bad fields take the default). */
export function sanitizeAvatar(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  return {
    body: oneOf(a.body, BODIES, DEFAULT_AVATAR.body),
    skin: index(a.skin, SKIN_TONES.length, DEFAULT_AVATAR.skin),
    hair: oneOf(a.hair, HAIRSTYLES, DEFAULT_AVATAR.hair),
    hairColor: index(a.hairColor, HAIR_COLORS.length, DEFAULT_AVATAR.hairColor),
    beard: typeof a.beard === 'boolean' ? a.beard : DEFAULT_AVATAR.beard,
    outfit: oneOf(a.outfit, OUTFITS, DEFAULT_AVATAR.outfit),
    outfitColor: index(a.outfitColor, OUTFIT_COLORS, DEFAULT_AVATAR.outfitColor),
    hood: typeof a.hood === 'boolean' ? a.hood : DEFAULT_AVATAR.hood,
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
