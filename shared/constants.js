// Room limits and the choices a room offers. Numbers here are in
// docs/game-design.md: change both together.

/** People in a room, seated or watching (the user's call, 2026-12-10). */
export const MAX_PEOPLE = 10;
/** Seats at the table: one for everyone, so anyone can sit down. */
export const MAX_SEATS = MAX_PEOPLE;
/** The longest story title. */
export const MAX_STORY = 120;
/** Votes lock during this countdown; values remain private until it ends. */
export const REVEAL_MS = 3000;
/** Stories estimated in a room that it remembers (the oldest go first). */
export const MAX_HISTORY = 50;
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
export const EMOTES = ['wave', 'thumbs-up', 'laugh', 'facepalm', 'cheer'];
