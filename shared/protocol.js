// Socket.IO event names, shared so the server (server/app.js) and the client
// (client/src/net/connection.js) can't drift apart. Bump PROTOCOL_VERSION
// whenever a payload changes shape; the client refuses a server that differs.

export const PROTOCOL_VERSION = 8;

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
  /**
   * server → client: room view plus serverNow (ms). round.phase is 'waiting'
   * (for the host's story), 'voting' or 'revealed'; round.revealAt is null or
   * the countdown deadline; history lists the stories estimated so far.
   * event is null or a monster: { monster, phase ('vote', 'battle', 'over'),
   * endsAt (the vote's deadline), votes: { fight: [ids], flee: [ids] },
   * startsAt (the battle's gauges start), battle (shared/battle.js), result
   * ('declined', 'won', 'lost'), until (back to the table) }.
   */
  STATE: 'room:state',
  /** server → client: `{ reason: 'no-room' | 'full' | 'bad-request' | 'no-seat' }` */
  ERROR: 'room:error',

  // Rounds (the host runs them: docs/game-design.md, "A round").
  /** client → server (host): `{ story }`, write the story; while waiting, that starts the voting */
  STORY: 'round:story',
  /** client → server: `{ card }` (a card of the room's deck), or `{ card: null }` to take your vote back */
  VOTE: 'round:vote',
  /** client → server (host): `{}`, count down and turn every card over */
  REVEAL: 'round:reveal',
  /** client → server (host): `{}`, call the countdown off (the votes stay) */
  CANCEL: 'round:cancel',
  /** client → server (host): `{}`, clear the votes and vote on the same story again */
  REVOTE: 'round:revote',
  /** client → server (host): `{ card }`, the team's estimate (a deck card, or null to skip the story); the next round waits for its story */
  ESTIMATE: 'round:estimate',
  /** client → server (host): `{ deck?, scene? }`, between rounds only for the deck */
  SETTINGS: 'room:settings',

  // Monster events (shared/battle.js; docs/game-design.md, "Monsters").
  /** client → server (host): `{}`, a monster turns up now */
  SUMMON: 'event:summon',
  /** client → server: `{ fight }` (true or false), your vote while it's up */
  FIGHT: 'event:vote',
  /** client → server: `{ skill, target? }`, your command once your gauge is full (target: a hero's id, for Cure, Raise, Potion) */
  COMMAND: 'battle:act',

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
