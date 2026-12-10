// Room limits and the choices a room offers. Numbers here are in
// docs/game-design.md: change both together.

/** Seats at the table (people who vote). Draw calls and the table's size set this. */
export const MAX_SEATS = 12;
/** Watchers who don't vote (a product owner, a manager), on top of the seats. */
export const MAX_SPECTATORS = 12;
/** The longest story title. */
export const MAX_STORY = 120;
/** Votes lock during this countdown; values remain private until it ends. */
export const REVEAL_MS = 3000;
/** Distance in deck positions that invites the low and high voters to discuss. */
export const DISCUSSION_GAP = 3;
/** One paper ball per player per two seconds, without a burst. */
export const PAPER_COOLDOWN_MS = 2000;

/** The places a room can meet in (the user's picks, 2026-12-10; client/src/render/scenes.js builds them). */
export const SCENES = {
  tavern: { name: 'Tavern' },
  outside: { name: 'Outdoors' },
};
export const DEFAULT_SCENE = 'tavern';

/** Reactions anyone can send (M4 gives them animations; M0 shows a bubble). */
export const EMOTES = ['wave', 'thumbs-up', 'think', 'laugh', 'facepalm', 'cheer'];
