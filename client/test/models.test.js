import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BODIES, HAIRSTYLES, OUTFITS } from '../../shared/avatar.js';
import { CLIPS, visibleParts } from '../src/render/avatarModel.js';

// The imported models (scripts/import-assets.js) against the code that uses
// them: a renamed part, a dropped clip or a missing piece fails here, not as
// an invisible avatar in someone's meeting.

const HERE = dirname(fileURLToPath(import.meta.url));
const MODELS = join(HERE, '..', 'public', 'models');
const manifest = JSON.parse(readFileSync(join(MODELS, 'manifest.json'), 'utf8'));

/** Everything the game downloads for a room (MB): the plan's budget, with room for the paid packs' extras. */
const BUDGET_MB = 12;

test('every file the manifest names is on disk', () => {
  const files = [
    ...Object.values(manifest.characters).map(c => c.file),
    manifest.anims.file,
    manifest.props.file, manifest.village.file, manifest.nature.file,
    ...Object.values(manifest.outfits).flat().map(o => o.file),
  ];
  for (const file of files) assert.ok(existsSync(join(MODELS, file)), file);
});

test('both bodies have every part any avatar can ask for', () => {
  for (const body of BODIES) {
    const meshes = manifest.characters[body]?.meshes;
    assert.ok(meshes, `no ${body} body`);
    for (const hair of HAIRSTYLES) {
      for (const outfit of OUTFITS) {
        for (const extra of [{ beard: true, hood: false }, { beard: false, hood: true }]) {
          for (const part of visibleParts({ body, hair, outfit, ...extra })) assert.ok(meshes[part], `${body} has no ${part}`);
        }
      }
    }
  }
});

test('your own avatar hides its head (the camera is in it) and keeps its body', () => {
  const parts = visibleParts({ body: 'male', hair: 'long', outfit: 'ranger', beard: true, hood: false }, { self: true });
  for (const p of ['head', 'eyes', 'hair-long', 'beard']) assert.ok(!parts.has(p), p);
  for (const p of ['ranger-body', 'ranger-arms', 'ranger-legs']) assert.ok(parts.has(p), p);
});

test('every clip the game plays was imported', () => {
  for (const clip of Object.values(CLIPS)) assert.ok(manifest.anims.clips[clip], clip);
});

test('every outfit has a colour picture', () => {
  for (const outfit of OUTFITS) assert.ok(manifest.outfits[outfit]?.length > 0, outfit);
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
