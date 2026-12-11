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
/**
 * No spamming emotes (the user, 2026-12-11): one at a time, the next once
 * your avatar's done acting it out. The client waits for the whole
 * animation (2.6–3.9 s); the server refuses any closer than this, the
 * shortest (a wave, a laugh: 2.6 s) less a little for the network.
 */
export const EMOTE_GAP_MS = 2400;

/** The places a room can meet in (the user's picks, 2026-12-10; client/src/render/scenes.js builds them). */
export const SCENES = {
  tavern: { name: 'Tavern', monster: 'orc' },
  outside: { name: 'Outdoors', monster: 'dragon' },
};
export const DEFAULT_SCENE = 'tavern';

/**
 * Monster events (the user's idea, 2026-12-11; shared/battle.js fights
 * them): when the host settles an estimate, a monster turns up this
 * often (`chance`), never within `gap` rounds of the last; the host can
 * summon one any time but a reveal. The table votes to fight it for
 * `voteMs` (a majority of the votes cast fights; otherwise it leaves,
 * `leaveMs`). The party gets `introMs` to take their places; the end
 * shows `overMs`, then it's back to the table.
 */
export const EVENT = { chance: 0.12, gap: 3, voteMs: 20000, leaveMs: 5000, introMs: 4000, overMs: 8000 };

/** Reactions anyone can send (M4 gives them animations; M0 shows a bubble). */
export const EMOTES = ['wave', 'thumbs-up', 'laugh', 'facepalm', 'cheer'];
