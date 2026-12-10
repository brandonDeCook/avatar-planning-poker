// Socket.IO event names, shared so the server (server/app.js) and the client
// (client/src/net/connection.js) can't drift apart. Bump PROTOCOL_VERSION
// whenever a payload changes shape; the client refuses a server that differs.

export const PROTOCOL_VERSION = 4;

export const EVENTS = {
  /** server → client on connect: `{ protocol }` */
  HELLO: 'server:hello',

  // Rooms (server/room.js, server/lobby.js). Each answers with STATE or ERROR.
  /** client → server: `{ name, avatar, deck, scene }`, a new room; you're its host */
  CREATE: 'room:create',
  /** client → server: `{ code, name, avatar, spectator }` */
  JOIN: 'room:join',
  /** client → server: `{ token }`, take back your seat after a dropped connection (within REJOIN_SECONDS) */
  REJOIN: 'room:rejoin',
  /** client → server: `{}` */
  LEAVE: 'room:leave',
  /** client → server: `{ name?, avatar?, spectator? }`, change yourself mid-session */
  PROFILE: 'room:profile',
  /** server → client: room view plus serverNow (ms); round.revealAt is null or the countdown deadline. */
  STATE: 'room:state',
  /** server → client: `{ reason: 'no-room' | 'full' | 'bad-request' | 'no-seat' }` */
  ERROR: 'room:error',

  // Rounds.
  /** client → server: `{ card }` (a card of the room's deck), or `{ card: null }` to take your vote back */
  VOTE: 'round:vote',
  /** client → server: `{}`, turn every card over */
  REVEAL: 'round:reveal',
  /** client → server: `{ story? }`, clear the votes for a new round (optionally naming its story) */
  RESET: 'round:reset',
  /** client → server: `{ story }`, rename the story being estimated */
  STORY: 'round:story',
  /** client → server (host): `{ deck?, scene? }`, between rounds only for the deck */
  SETTINGS: 'room:settings',

  // Reactions: passed straight on to everyone in the room, never stored.
  /** client → server: `{ emote }` (EMOTES); server → client: `{ from, emote }` */
  EMOTE: 'fx:emote',
  /** client → server: `{ target }`; server → room: `{ from, target }`. Cosmetic only. */
  PAPER: 'fx:paper',
};

/** A dropped player keeps their seat this long (s). */
export const REJOIN_SECONDS = 120;
/** An empty room is closed after this long (s). */
export const EMPTY_ROOM_SECONDS = 15 * 60;
