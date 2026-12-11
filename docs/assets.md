# Assets

The Quaternius models here are **CC0** (public domain): free for commercial use, no credit
required. All of it comes from itch.io (checked 2026-12-10). Every pack has a
free tier; the paid tiers add variety, and the importer (M1) takes whatever
tier is downloaded without code changes.

Raw downloads go in `art/raw/<pack>/` (git-ignored). `npm run import-assets`
(M1) turns them into the trimmed `.glb` files the game loads from
`client/public/models/`, which are committed.

## M4 sounds (2026-12-10)

The user supplied `Downloads/planning_poker_assets/400 Sounds Pack (1).zip`.
`client/scripts/import-sounds.ps1` selects 12 WAVs into `client/public/sounds/`
(under 2 MB total); pass `-Archive` to import from another location. The script
records every source filename. Card draws have three variations; reveal uses
a card fan, paper balls use paper scrunch, countdown uses a UI click, a new
story the music-box chime (added after M4), and
emotes/agreement use pops and harpsichord cues. `client/src/audio.js` maps them.
The source archive has no license/readme bundled; these audio assets are
user-provided and are not covered by the models' CC0 statement above.
The other sound archives have not been imported, apart from the backgrounds
below.

Backgrounds (the user's picks, 2026-12-10), by `client/scripts/import-ambience.ps1`
(needs ffmpeg): `ambience-outside.mp3` is "Forest Night.wav" from
`Free Fantasy SFX Pack By TomMusic (1).zip` (WAV Files/BGS Loops), 60 s;
`ambience-tavern.mp3` is 62 s from 0:30 of the user's `tavern_ambience.mp3`.
Both 128 kbps stereo, about 1 MB each. The TomMusic pack's ReadMe has no
license terms; both are user-supplied.

## Avatars: Quaternius Universal (user's pick, 2026-12-10)

The three packs share **one humanoid rig** (the same bone names), so a body,
hair, outfit pieces and every animation can be swapped at runtime on one
skeleton. That's what makes a real avatar builder possible.

| Pack | Free tier | Paid tier | Link |
|------|-----------|-----------|------|
| Universal Base Characters | 2 bodies, 5 hairstyles (about 122 MB zip) | $19.99: 6–8 bodies (Superhero, Regular, Teen; male and female), 20 hairstyles, skin and eye colour shaders | <https://quaternius.itch.io/universal-base-characters> |
| Modular Character Outfits – Fantasy | Ranger and Peasant outfits, 3 colour textures each | $20: 12 outfits made of 62 parts (mix and match tops, bottoms, shoes, hats, crowns, armour) | <https://quaternius.itch.io/modular-character-outfits-fantasy> |
| Universal Animation Library | 45 animations (FBX and GLB) | $9.99: 120+ animations incl. sitting and emotes; $14.99 adds the .blend source | <https://quaternius.itch.io/universal-animation-library> |

About 13k triangles per avatar; a full table of 12 is about 160k, well within
budget on a phone.

Notes:
- **The outfits are fantasy only** (no modern office wear exists for this rig).
  They suit the tavern and the woods, the two scenes the user chose.
- Formats: glTF/GLB and FBX. If an outfit only ships as FBX/.blend, M1
  converts it with Blender 5.2 headless.
- The animation we need most is **sitting** (idle, then fidgets), plus a few
  for reactions: wave, thumbs-up, clap/cheer, think, facepalm. M1 checks
  which of these the free 45 include; Pro has more emotes.

## What's downloaded (2026-12-10)

The user downloaded the **free (Standard) tiers** of six packs (to
`Downloads/planning_poker_assets/`), unpacked into `art/raw/`: Universal
Base Characters, Modular Character Outfits – Fantasy, Universal Animation
Library, Fantasy Props MegaKit, Medieval Village MegaKit, Stylized Nature
MegaKit. In them:

- Bodies: Superhero male and female (only their heads are used: the outfits
  cover the rest, as the outfit pack's readme says).
- Hair: buzzed, buzzed (female), simple parted, long, buns, and a beard.
- Outfits: peasant ("Villager") and ranger, male and female, each in body,
  arms (with hands), legs and feet pieces, plus the ranger's pauldrons and
  hood; two colour pictures each.
- Clips (43): sitting idle and talking, standing idle and talking, walking,
  sword and spell moves and more; no wave, clap or cheer.
- Scenes: 94 props, 176 village pieces, 68 nature pieces.

## The full outfit kit (2026-12-10)

The user bought **Modular Character Outfits – Fantasy [Source]**
(`Downloads/planning_poker_assets/`, unpacked to
`art/raw/outfits-source/`): five styles (peasant, ranger, knight, noble,
wizard; the knight with an armoured and a cloth body), male and female,
each in body, arms, legs and feet, three colour pictures per style, and
gear: hood, armet, horned helmet, crown, five kinds of shoulder piece, a
scarf and a gorget. The importer takes every part (asset-list.js `parts()`)
and every colour; both bodies carry all of them (about 4.4 MB each, 15.8 MB
for everything). Each colour's main and accent colour go in the manifest
for the picker's swatches.

## The importer

`npm run import-assets` (client/) reads `art/raw/` and writes
`client/public/models/` (scripts/asset-list.js lists what it takes):
`characters/male.glb` and `female.glb` (every part on one skeleton),
`textures/<outfit>-<n>.webp`, `anims/ual.glb` (only the clips the code
names), `anims/mixamo.glb` (below), `props.glb`, `village.glb`,
`nature.glb`, `manifest.json`. `-- --mixamo` redoes only the Mixamo clips. Some
model files name pictures that sit elsewhere in the pack, or under a
slightly different name (`_png.png`): the importer finds them by file name.

## Rooms (the user's scenes, 2026-12-10: a tavern and outdoors)

| Scene | Pack | Free tier | Link |
|-------|------|-----------|------|
| Outdoors | Quaternius Stylized Nature MegaKit | 110+ nature models (trees, rocks, grass, flowers) in a soft, Ghibli-like style; free tier is a subset | <https://quaternius.itch.io/> (Stylized Nature MegaKit) |
| Outdoors (alt.) | KayKit Forest Nature Pack | Trees, rocks, bushes in KayKit style | <https://kaylousberg.itch.io/> |
| Tavern | Quaternius Fantasy Props MegaKit | 200+ medieval props (barrels, mugs, tables, benches, candles, shelves) | <https://quaternius.itch.io/> (Fantasy Props MegaKit) |
| Tavern | Quaternius Medieval Village MegaKit | 300+ pieces incl. walls, floors, doors, windows for the room's shell | <https://quaternius.itch.io/> (Medieval Village MegaKit) |
| Tavern (alt.) | BattleRoach Low Poly Medieval Tavern Interior | CC0: bar, tables, benches, barrels, chairs | <https://battleroach.itch.io/low-poly-m> |

Both scenes (client/src/render/scenes.js) are built round the same oval
table and 10 seats: chairs in the tavern, stools outdoors. The meeting room
(KayKit Furniture Bits) was dropped by the user.

## Looked at and not picked

- **KayKit Adventurers** (<https://kaylousberg.itch.io/kaykit-adventurers>):
  matches Nightfall Keep, but it's 5–8 fixed characters with accessories, not
  a body you build. Its hats and props could still be added to the Quaternius
  rig on the head and hand bones later.
- **Kenney Animated Characters 3**: one model, 4 skins, 3 animations; too thin.
- **KayKit Space Base Bits**, **Kenney Space Station Kit**: good space
  station sets, if a fourth scene is wanted.
- Paid or unclear-license character kits (JJ Steeple modular PSX, justcreate3d
  modular fantasy, floreswa low-poly): not CC0 or not checked.

## Mixamo animations (the user's download, 2026-12-10)

Ten FBX files from [Mixamo](https://www.mixamo.com) (Adobe; free to use in
projects, royalty-free), downloaded without skin into
`Downloads/planning_poker_assets/` and copied to `art/raw/mixamo/` (not
committed, like every raw file): Sitting Idle, Sitting, Sitting Drinking,
Sitting Clap, Sitting Thumbs Up (twice, the same clip), Sitting
Disapproval, Victory (seated), Waving (standing) and Male Sitting Pose
(one still frame, not used).

`scripts/retarget.js` moves each onto our skeleton: both rest in a T-pose,
so each bone's turn from rest, in the world, is copied onto its twin (after
nudging our rest so each bone points the way Mixamo's does), and the hips'
movement is scaled from Mixamo's centimetres. `asset-list.js` (`MIXAMO`)
names each clip for the client and how it's cut: the drink loses its
walk-in (it starts at 4.5 s), Victory keeps 0.5–3.6 s, and the standing
wave keeps the waist up, on the seated idle's legs. The importer then
starts every clip with its pelvis where the library's own sitting clip has
it (on the chair), turns it to face the table, drops the finger-tip bones
(they move nothing) and stores turns as 16-bit numbers: 8 clips, about
540 kB.

## Getting the files

itch.io's free tier: **Download Now** → **No thanks, just take me to the
downloads** → download the Standard zip. Paying unlocks the bigger zip on the
same page. Put each zip, unpacked, in `art/raw/`:

```
art/raw/ubc/              Universal Base Characters
art/raw/outfits-fantasy/  Modular Character Outfits – Fantasy
art/raw/ual/              Universal Animation Library
art/raw/nature-megakit/   Stylized Nature MegaKit
art/raw/fantasy-props/    Fantasy Props MegaKit
art/raw/medieval-village/ Medieval Village MegaKit
art/raw/mixamo/           the Mixamo FBX files (above)
```
