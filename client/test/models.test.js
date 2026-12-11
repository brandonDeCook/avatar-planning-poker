import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BODIES, DEFAULT_AVATAR, HAIRSTYLES, HEADWEAR, NECKWEAR, OUTFIT_COLORS, SHOULDERS, STYLES, TOPS } from '../../shared/avatar.js';
import { CLAP, CLIPS, EMOTE_CLIPS, visibleParts } from '../src/render/avatarModel.js';
import { MIXAMO } from '../scripts/asset-list.js';

// The imported models (scripts/import-assets.js) against the code that uses
// them: a renamed part, a dropped clip or a missing piece fails here, not as
// an invisible avatar in someone's meeting.

const HERE = dirname(fileURLToPath(import.meta.url));
const MODELS = join(HERE, '..', 'public', 'models');
const manifest = JSON.parse(readFileSync(join(MODELS, 'manifest.json'), 'utf8'));

/** Everything the game downloads for a room (MB): with the full outfit kit (both bodies carry all five styles). */
const BUDGET_MB = 18;

test('every file the manifest names is on disk', () => {
  const files = [
    ...Object.values(manifest.characters).map(c => c.file),
    manifest.anims.file, manifest.mixamo.file,
    manifest.props.file, manifest.village.file, manifest.nature.file,
    ...Object.values(manifest.outfits).flat().map(o => o.file),
  ];
  for (const file of files) assert.ok(existsSync(join(MODELS, file)), file);
});

test('both bodies have every part any avatar can ask for', () => {
  for (const body of BODIES) {
    const meshes = manifest.characters[body]?.meshes;
    assert.ok(meshes, `no ${body} body`);
    const ask = a => { for (const part of visibleParts({ ...DEFAULT_AVATAR, body, beard: true, ...a })) assert.ok(meshes[part], `${body} has no ${part}`); };
    for (const hair of HAIRSTYLES) ask({ hair });
    for (const top of TOPS) ask({ top });
    for (const style of STYLES) ask({ legs: style, feet: style });
    for (const headwear of HEADWEAR) ask({ headwear });
    for (const shoulders of SHOULDERS) ask({ shoulders });
    for (const neck of NECKWEAR) ask({ neck });
  }
});

test('your own avatar hides its head (the camera is in it) and keeps its body', () => {
  const parts = visibleParts({ ...DEFAULT_AVATAR, hair: 'long', beard: true, top: 'ranger', legs: 'ranger', headwear: 'crown', neck: 'scarf' }, { self: true });
  for (const p of ['head', 'eyes', 'hair-long', 'beard', 'head-crown', 'neck-scarf']) assert.ok(!parts.has(p), p);
  for (const p of ['ranger-body', 'ranger-arms', 'ranger-legs']) assert.ok(parts.has(p), p);
});

test('a hood hides the hair, a helmet the beard too, a crown neither', () => {
  const on = headwear => visibleParts({ ...DEFAULT_AVATAR, hair: 'long', beard: true, headwear });
  assert.ok(!on('hood').has('hair-long') && on('hood').has('beard'));
  assert.ok(!on('armet').has('hair-long') && !on('armet').has('beard'));
  assert.ok(on('crown').has('hair-long') && on('crown').has('beard'));
});

test('every clip the game plays was imported', () => {
  const clips = { ...manifest.anims.clips, ...manifest.mixamo.clips };
  const named = [...Object.values(CLIPS), ...Object.values(EMOTE_CLIPS).map(e => e.clip), CLAP.clip, 'Sit_Shift', 'Sit_Drink'];
  for (const clip of named) assert.ok(clips[clip], clip);
  // And every Mixamo clip listed is shipped, at most 1 MB of them.
  for (const clip of Object.keys(MIXAMO)) assert.ok(manifest.mixamo.clips[clip], clip);
  assert.ok(manifest.mixamo.bytes < 1e6);
});

test('every style has all its colour pictures', () => {
  for (const style of STYLES) assert.equal(manifest.outfits[style]?.length, OUTFIT_COLORS, style);
});

test('every kit piece the scenes place was imported', () => {
  const source = readFileSync(join(HERE, '..', 'src', 'render', 'scenes.js'), 'utf8');
  const used = [...source.matchAll(/put\(group, (?:kits\.)?(props|village|nature), '([A-Za-z0-9_]+)'/g)];
  assert.ok(used.length > 20, 'found the placements');
  for (const [, kit, name] of used) assert.ok(manifest[kit].pieces[name], `${kit}/${name}`);
  // Names chosen from lists in loops (trees, undergrowth, seats).
  const all = { ...manifest.props.pieces, ...manifest.village.pieces, ...manifest.nature.pieces };
  for (const [, list] of source.matchAll(/(?:const (?:trees|small) = |name: )(\[[^\]]+\]|'[A-Za-z0-9_]+')/g)) {
    for (const [, name] of list.matchAll(/'([A-Za-z0-9_]+)'/g)) assert.ok(all[name], name);
  }
});

test(`the models fit the download budget (${BUDGET_MB} MB)`, () => {
  let bytes = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name));
      else bytes += statSync(join(dir, entry.name)).size;
    }
  };
  walk(MODELS);
  assert.ok(bytes / 1e6 < BUDGET_MB, `${(bytes / 1e6).toFixed(1)} MB`);
});
