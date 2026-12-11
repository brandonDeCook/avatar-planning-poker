// What the importer (import-assets.js) takes from the raw packs in art/raw/
// (docs/assets.md). Paths are relative to art/raw/. A paid tier drops more
// files into the same folders: add them here.

const UBC = 'ubc/Universal Base Characters[Standard]';
/** The full (Source) outfit kit: five styles and their gear (the user bought it, 2026-12-10). */
const OUTFITS = 'outfits-source/Modular Character Outfits - Fantasy[Source]';
const PARTS = `${OUTFITS}/Exports/glTF (Godot-Unreal)/Modular Parts`;
const HAIR = `${UBC}/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)`;

/** Where to look for a picture a model names but doesn't sit next to. */
export const TEXTURE_DIRS = [`${UBC}/Base Characters/Textures`, `${OUTFITS}/Textures`];

/** The animation library: one skeleton, every clip (no root motion). */
export const ANIMS = 'ual/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb';

/**
 * Mixamo clips the user downloaded (2026-12-10), moved onto our skeleton
 * (scripts/retarget.js), each named for the client. All seated: `from` and
 * `to` (s) cut a walk-in or a slow start and a still end; `upper` takes only the waist up, on `Sit_Idle`'s
 * legs (a standing clip, played in the chair).
 */
export const MIXAMO = {
  Sit_Idle: { file: 'mixamo/Sitting Idle.fbx' },
  Sit_Shift: { file: 'mixamo/Sitting.fbx' },
  Sit_Drink: { file: 'mixamo/Sitting Drinking.fbx', from: 4.5 },
  Sit_Clap: { file: 'mixamo/Sitting Clap.fbx' },
  Sit_Thumbs_Up: { file: 'mixamo/Sitting Thumbs Up.fbx', from: 0.4 },
  Sit_Disapprove: { file: 'mixamo/Sitting Disapproval.fbx' },
  Sit_Victory: { file: 'mixamo/Victory.fbx', from: 0.5, to: 3.6 },
  Sit_Wave: { file: 'mixamo/Waving.fbx', upper: true },
};

/**
 * The monster fight's Mixamo clips (downloaded 2026-12-11, X Bot, without
 * skin, 30 fps), all standing: each starts with its hips where the library's
 * standing idle has them, facing the same way, and stays on the spot. The
 * throw loses its long conjuring (it starts just before the throw), the drink
 * keeps the bottle going up and down, and the heals end once the spell's
 * gone. They go in their own file
 * (anims/battle.glb), loaded the first time a monster turns up. (The orc's
 * are in MONSTER_FILES: they're moved onto its own rig.)
 */
export const BATTLE_MIXAMO = {
  Battle_Idle: { file: 'mixamo/battle/Sword And Shield Idle.fbx' },
  Battle_Slash: { file: 'mixamo/battle/Sword And Shield Cross Slash.fbx' },
  Battle_Power: { file: 'mixamo/battle/Sword And Shield Power Slash.fbx' },
  Battle_Block: { file: 'mixamo/battle/Sword And Shield Block Idle.fbx' },
  Battle_Throw: { file: 'mixamo/battle/Spell Throw.fbx', from: 4.2, to: 6.4 },
  Battle_Heal: { file: 'mixamo/battle/Spell Heal.fbx', to: 1.5 },
  Battle_Wide: { file: 'mixamo/battle/Spell Wide.fbx', to: 2.9 },
  Battle_Up: { file: 'mixamo/battle/Spell Up.fbx' },
  Battle_Drink: { file: 'mixamo/battle/Drinking.fbx', from: 1.9, to: 5.4 },
  Battle_Taunt: { file: 'mixamo/battle/Taunt.fbx' },
};

/**
 * Each body: one skeleton (`skeleton`'s) and every part that fits it, each a
 * mesh named by its key. `head` is cut from a full body: the outfits cover
 * the rest (the pack's readme: "only the head of the model is required").
 */
export const BODIES = {
  male: {
    skeleton: `${PARTS}/Male_Peasant_Body.gltf`,
    head: `${UBC}/Base Characters/Godot - UE/Superhero_Male_FullBody.gltf`,
    parts: parts('Male', {
      feet: { ranger: 'Ranger_Feet_Boots', knight: 'Knight_Feet_Armor' },
      legs: { knight: 'Knight_Legs_Armor' },
      gear: {
        'shoulders-ranger': 'Ranger_Acc_Pauldron', 'shoulders-knight-round': 'Knight_Acc_Pauldron_Round', 'shoulders-knight-spike': 'Knight_Acc_Pauldron_Spike',
      },
    }),
  },
  female: {
    skeleton: `${PARTS}/Female_Peasant_Body.gltf`,
    head: `${UBC}/Base Characters/Godot - UE/Superhero_Female_FullBody.gltf`,
    parts: parts('Female', {
      gear: {
        'shoulders-ranger': 'Ranger_Acc_Pauldrons', 'shoulders-knight-round': 'Knight_Acc_Pauldrons_Round', 'shoulders-knight-spike': 'Knight_Acc_Pauldrons_Spike',
      },
    }),
  },
};

/**
 * Every part for one body, as `<style>-body|arms|legs|feet` (the knight has
 * an armoured and a cloth body) and the gear by its slot. `odd` names the
 * files that don't follow the pack's usual pattern for this body.
 */
function parts(sex, odd) {
  const file = name => `${PARTS}/${sex}_${name}.gltf`;
  const out = {};
  for (const style of ['Peasant', 'Ranger', 'Knight', 'Noble', 'Wizard']) {
    const s = style.toLowerCase();
    out[`${s}-body`] = file(style === 'Knight' ? 'Knight_Body_Armor' : `${style}_Body`);
    out[`${s}-arms`] = file(`${style}_Arms`);
    out[`${s}-legs`] = file(odd.legs?.[s] ?? `${style}_Legs`);
    out[`${s}-feet`] = file(odd.feet?.[s] ?? `${style}_Feet`);
  }
  out['knight-cloth-body'] = file('Knight_Body_Cloth');
  Object.assign(out, {
    'head-hood': file('Ranger_Head_Hood'),
    'head-armet': file('Knight_Head_Armet'),
    'head-horns': file('Knight_Head_Horns'),
    'head-crown': file('Noble_Head_Crown'),
    'shoulders-noble': file('Noble_Acc_Pauldron'),
    'shoulders-noble-lion': file('Noble_Acc_Pauldron_Lion'),
    'neck-scarf': file('Knight_Acc_Scarf'),
    'neck-gorget': file('Noble_Acc_Gorget'),
  });
  for (const [k, name] of Object.entries(odd.gear)) out[k] = file(name);
  return out;
}

/** Hairstyles fit either body (they're rigged to the head bone). */
export const HAIRSTYLES = {
  'hair-buzzed': `${HAIR}/Hair_Buzzed.gltf`,
  'hair-buzzed-f': `${HAIR}/Hair_BuzzedFemale.gltf`,
  'hair-parted': `${HAIR}/Hair_SimpleParted.gltf`,
  'hair-long': `${HAIR}/Hair_Long.gltf`,
  'hair-buns': `${HAIR}/Hair_Buns.gltf`,
  beard: `${HAIR}/Hair_Beard.gltf`,
};

/** Outfit colours: each style's three pictures, the first the one its model carries. */
export const OUTFIT_TEXTURES = Object.fromEntries(['Peasant', 'Ranger', 'Knight', 'Noble', 'Wizard'].map(style => [
  style.toLowerCase(),
  ['', '_2', '_3'].map(n => `${OUTFITS}/Textures/${style}/T_${style}${n}_BaseColor.png`),
]));

const PROPS = 'fantasy-props/Exports/glTF';
const VILLAGE = 'medieval-village/Medieval Village MegaKit[Standard]/glTF';
const NATURE = 'nature-megakit/glTF';

const pieces = (dir, names) => Object.fromEntries(names.map(n => [n, `${dir}/${n}.gltf`]));

/** Furniture and clutter, for both scenes. */
export const PROP_PIECES = pieces(PROPS, [
  'Table_Large', 'Bench', 'Chair_1', 'Stool', 'Barrel', 'Barrel_Apples', 'Barrel_Holder', 'Crate_Wooden', 'Chest_Wood',
  'Mug', 'Bottle_1', 'SmallBottles_1', 'Table_Plate', 'Chalice', 'Coin_Pile', 'Pot_1', 'Cauldron', 'Bucket_Wooden_1',
  'CandleStick', 'CandleStick_Triple', 'CandleStick_Stand', 'Candle_1', 'Chandelier', 'Lantern_Wall', 'Torch_Metal',
  'Shelf_Simple', 'Shelf_Small_Bottles', 'Bookcase_2', 'Cabinet', 'Banner_1', 'Banner_2', 'Peg_Rack', 'Shield_Wooden',
  'Sword_Bronze', 'Axe_Bronze', 'WeaponStand', 'Bag', 'Book_Stack_1', 'Scroll_1', 'FarmCrate_Apple', 'Stall_Cart_Empty', 'Rope_1',
]);

/** The tavern's shell. */
export const VILLAGE_PIECES = pieces(VILLAGE, [
  'Floor_WoodDark', 'Floor_Brick', 'Wall_Plaster_Straight', 'Wall_Plaster_WoodGrid', 'Wall_Plaster_Window_Wide_Round',
  'Wall_Plaster_Door_Round', 'Wall_UnevenBrick_Straight', 'Door_1_Round', 'Corner_Interior_Big', 'Corner_Interior_Small',
  'Prop_Support', 'Roof_Log', 'Prop_Chimney', 'Window_Wide_Round1', 'Prop_Wagon', 'Prop_WoodenFence_Single', 'Prop_Crate',
]);

/** The outdoor scene. */
export const NATURE_PIECES = pieces(NATURE, [
  'CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5', 'Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5',
  'TwistedTree_1', 'DeadTree_1', 'Bush_Common', 'Bush_Common_Flowers', 'Fern_1', 'Plant_1', 'Plant_7', 'Clover_1',
  'Grass_Common_Short', 'Grass_Common_Tall', 'Grass_Wispy_Short', 'Grass_Wispy_Tall', 'Flower_3_Group', 'Flower_4_Group',
  'Mushroom_Common', 'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Pebble_Round_1', 'Pebble_Round_2', 'Pebble_Round_3',
  'Pebble_Square_1', 'RockPath_Round_Wide', 'RockPath_Round_Small_1',
]);

/**
 * The monsters that interrupt a meeting (the user's idea, 2026-12-11; the
 * user bought both packs, docs/assets.md), one small file each. They're far
 * more detailed than the rest of the game, so the importer keeps only
 * `keep`'s meshes (the packs' middle level of detail: the orc's body and axe,
 * not its shield), simplifies to `simplify` of the triangles, takes `skin`
 * as the colour picture, and shrinks the pictures (TEXTURE_SIZE.monster,
 * the normal and glow maps half that; no metal or roughness maps). Clips are
 * renamed without the armature's prefix. The orc's rig has no clips of its
 * own: `mixamo`'s are moved onto it (`bones`: Mixamo's → its), on the spot.
 */
export const MONSTER_FILES = {
  orc: {
    file: 'orc-warrior/2_GLB/Orc_Warrior_Base.glb',
    keep: ['Orc_Body_Base_LOD1', 'Weapon_OrcAxe_LOD1'],
    skin: 'orc-warrior/3_PBR_Textures_2K/T_OrcWarrior_Green_BaseColor_2K.png',
    bones: {
      hips: 'Hips', aim: { Hips: 'Spine', Chest: 'Neck', Neck: 'Head' },
      map: {
        Hips: 'Hips', Spine: 'Spine', Spine2: 'Chest', Neck: 'Neck', Head: 'Head',
        ...Object.fromEntries(['Left', 'Right'].flatMap(s => [
          [`${s}Shoulder`, `${s}Shoulder`], [`${s}Arm`, `${s}UpperArm`], [`${s}ForeArm`, `${s}LowerArm`], [`${s}Hand`, `${s}Hand`],
          [`${s}UpLeg`, `${s}UpperLeg`], [`${s}Leg`, `${s}LowerLeg`], [`${s}Foot`, `${s}Foot`], [`${s}ToeBase`, `${s}ToeBase`],
        ])),
      },
    },
    mixamo: {
      Idle: 'mixamo/battle/Orc Idle.fbx',
      Walk: 'mixamo/battle/Orc Walk.fbx',
      Battlecry: 'mixamo/battle/Orc Battlecry.fbx',
      Swing: 'mixamo/battle/Orc Swing.fbx',
      Crush: 'mixamo/battle/Orc Crush.fbx',
      Spin: 'mixamo/battle/Orc Spin.fbx',
      Hit: 'mixamo/battle/Orc Hit.fbx',
      Death: 'mixamo/battle/Orc Death.fbx',
    },
  },
  dragon: {
    file: 'bone-dragon/NecroticBoneDragon_Rigged_7Anims.glb',
    simplify: 0.4,
  },
};
