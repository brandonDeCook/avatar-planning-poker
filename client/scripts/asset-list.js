// What the importer (import-assets.js) takes from the raw packs in art/raw/
// (docs/assets.md). Paths are relative to art/raw/. A paid tier drops more
// files into the same folders: add them here.

const UBC = 'ubc/Universal Base Characters[Standard]';
const OUTFITS = 'outfits-fantasy/Modular Character Outfits - Fantasy[Standard]';
const PARTS = `${OUTFITS}/Exports/glTF (Godot-Unreal)/Modular Parts`;
const HAIR = `${UBC}/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)`;

/** Where to look for a picture a model names but doesn't sit next to. */
export const TEXTURE_DIRS = [`${UBC}/Base Characters/Textures`, `${OUTFITS}/Textures`];

/** The animation library: one skeleton, every clip (no root motion). */
export const ANIMS = 'ual/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb';

/**
 * Each body: one skeleton (`skeleton`'s) and every part that fits it, each a
 * mesh named by its key. `head` is cut from a full body: the outfits cover
 * the rest (the pack's readme: "only the head of the model is required").
 */
export const BODIES = {
  male: {
    skeleton: `${PARTS}/Male_Peasant_Body.gltf`,
    head: `${UBC}/Base Characters/Godot - UE/Superhero_Male_FullBody.gltf`,
    parts: {
      'peasant-body': `${PARTS}/Male_Peasant_Body.gltf`,
      'peasant-arms': `${PARTS}/Male_Peasant_Arms.gltf`,
      'peasant-legs': `${PARTS}/Male_Peasant_Legs.gltf`,
      'peasant-feet': `${PARTS}/Male_Peasant_Feet.gltf`,
      'ranger-body': `${PARTS}/Male_Ranger_Body.gltf`,
      'ranger-arms': `${PARTS}/Male_Ranger_Arms.gltf`,
      'ranger-legs': `${PARTS}/Male_Ranger_Legs.gltf`,
      'ranger-feet': `${PARTS}/Male_Ranger_Feet_Boots.gltf`,
      'ranger-pauldrons': `${PARTS}/Male_Ranger_Acc_Pauldron.gltf`,
      hood: `${PARTS}/Male_Ranger_Head_Hood.gltf`,
    },
  },
  female: {
    skeleton: `${PARTS}/Female_Peasant_Body.gltf`,
    head: `${UBC}/Base Characters/Godot - UE/Superhero_Female_FullBody.gltf`,
    parts: {
      'peasant-body': `${PARTS}/Female_Peasant_Body.gltf`,
      'peasant-arms': `${PARTS}/Female_Peasant_Arms.gltf`,
      'peasant-legs': `${PARTS}/Female_Peasant_Legs.gltf`,
      'peasant-feet': `${PARTS}/Female_Peasant_Feet.gltf`,
      'ranger-body': `${PARTS}/Female_Ranger_Body.gltf`,
      'ranger-arms': `${PARTS}/Female_Ranger_Arms.gltf`,
      'ranger-legs': `${PARTS}/Female_Ranger_Legs.gltf`,
      'ranger-feet': `${PARTS}/Female_Ranger_Feet.gltf`,
      'ranger-pauldrons': `${PARTS}/Female_Ranger_Acc_Pauldrons.gltf`,
      hood: `${PARTS}/Female_Ranger_Head_Hood.gltf`,
    },
  },
};

/** Hairstyles fit either body (they're rigged to the head bone). */
export const HAIRSTYLES = {
  'hair-buzzed': `${HAIR}/Hair_Buzzed.gltf`,
  'hair-buzzed-f': `${HAIR}/Hair_BuzzedFemale.gltf`,
  'hair-parted': `${HAIR}/Hair_SimpleParted.gltf`,
  'hair-long': `${HAIR}/Hair_Long.gltf`,
  'hair-buns': `${HAIR}/Hair_Buns.gltf`,
  beard: `${HAIR}/Hair_Beard.gltf`,
};

/** Outfit colours: each outfit's pictures, the first the one its model carries. */
export const OUTFIT_TEXTURES = {
  peasant: [`${OUTFITS}/Textures/Peasant/T_Peasant_BaseColor.png`, `${OUTFITS}/Textures/Peasant/T_Peasant_2_BaseColor.png`],
  ranger: [`${OUTFITS}/Textures/Ranger/T_Ranger_BaseColor.png`, `${OUTFITS}/Textures/Ranger/T_Ranger_3_BaseColor.png`],
};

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
