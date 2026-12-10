import { sanitizeAvatar, sanitizeName } from '../shared/avatar.js';
import { DEFAULT_SCENE, MAX_SEATS, MAX_SPECTATORS, MAX_STORY, REVEAL_MS, SCENES } from '../shared/constants.js';
import { DECKS, isCard, summarize } from '../shared/decks.js';
import { REJOIN_SECONDS } from '../shared/protocol.js';
import { allAgree, discussionPair } from '../shared/reactions.js';

// One planning-poker room: who's in it, where they sit, and the round being
// played. Pure: no sockets and no clock; `now` (ms) comes in from the lobby.
// Every method returns `true` when something changed (the server then sends
// everyone the new state), or an error reason the client is told.
//
// Rules (docs/game-design.md): anyone at the table can vote, start a new
// round and rename the story; only the host reveals (the user's call,
// 2026-12-10), cancels a reveal, and changes the deck or the scene. Votes stay hidden (`voted`) until the reveal and are locked after it.

export function cleanStory(raw) {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_STORY);
}

export function createRoom({ code, deck, scene }) {
  /** id → { id, token, name, avatar, seat (null for a spectator), connected, droppedAt, card, joinedAt } */
  const players = new Map();
  let hostId = null;
  let joins = 0;
  const round = { number: 1, story: '', revealed: false, revealAt: null, summary: null };
  const settings = {
    deck: DECKS[deck] ? deck : 'fibonacci',
    scene: SCENES[scene] ? scene : DEFAULT_SCENE,
  };

  function freeSeat() {
    const taken = new Set([...players.values()].map(p => p.seat).filter(s => s !== null));
    for (let s = 0; s < MAX_SEATS; s++) if (!taken.has(s)) return s;
    return null;
  }

  const spectators = () => [...players.values()].filter(p => p.seat === null).length;

  function passHost() {
    const next = [...players.values()].filter(p => p.connected).sort((a, b) => a.joinedAt - b.joinedAt)[0]
      ?? [...players.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
    hostId = next?.id ?? null;
  }

  function clearVotes() {
    for (const p of players.values()) p.card = null;
    round.revealed = false;
    round.revealAt = null;
    round.summary = null;
  }

  return {
    code,
    players,
    round,
    settings,
    get hostId() { return hostId; },
    get empty() { return players.size === 0; },

    /** Seats someone (or makes them a spectator if they asked, or the seats are full). */
    join({ id, token, name, avatar, spectator = false }) {
      const clean = sanitizeName(name);
      if (!clean) return 'bad-request';
      const seat = spectator ? null : freeSeat();
      if (seat === null && spectators() >= MAX_SPECTATORS) return 'full';
      players.set(id, { id, token, name: clean, avatar: sanitizeAvatar(avatar), seat, connected: true, droppedAt: null, card: null, joinedAt: joins++ });
      if (hostId === null) hostId = id;
      return true;
    },

    leave(id) {
      if (!players.delete(id)) return false;
      if (hostId === id) passHost();
      return true;
    },

    /** The connection dropped: the seat is kept REJOIN_SECONDS (expire). */
    drop(id, now) {
      const p = players.get(id);
      if (!p || !p.connected) return false;
      p.connected = false;
      p.droppedAt = now;
      return true;
    },

    rejoin(id) {
      const p = players.get(id);
      if (!p) return false;
      p.connected = true;
      p.droppedAt = null;
      return true;
    },

    /** Frees the seats of anyone dropped longer than REJOIN_SECONDS; the ids that went. */
    expire(now) {
      const gone = [...players.values()].filter(p => !p.connected && now - p.droppedAt >= REJOIN_SECONDS * 1000).map(p => p.id);
      for (const id of gone) this.leave(id);
      return gone;
    },

    profile(id, { name, avatar, spectator } = {}) {
      const p = players.get(id);
      if (!p) return 'no-seat';
      if (round.revealAt !== null && spectator !== undefined) return 'bad-request';
      if (name !== undefined) {
        const clean = sanitizeName(name);
        if (!clean) return 'bad-request';
        p.name = clean;
      }
      if (avatar !== undefined) p.avatar = sanitizeAvatar(avatar);
      if (spectator === true && p.seat !== null) {
        if (spectators() >= MAX_SPECTATORS) return 'full';
        p.seat = null;
        p.card = null;
      } else if (spectator === false && p.seat === null) {
        const seat = freeSeat();
        if (seat === null) return 'full';
        p.seat = seat;
      }
      return true;
    },

    vote(id, card) {
      const p = players.get(id);
      if (!p || p.seat === null) return 'no-seat';
      if (round.revealed || round.revealAt !== null) return 'bad-request';
      if (card === null) {
        if (p.card === null) return false;
        p.card = null;
        return true;
      }
      if (!isCard(settings.deck, card)) return 'bad-request';
      if (p.card === card) return false;
      p.card = card;
      return true;
    },

    requestReveal(id, now) {
      if (!players.has(id)) return 'no-seat';
      if (id !== hostId) return 'bad-request';
      if (round.revealed || round.revealAt !== null) return false;
      if (![...players.values()].some(p => p.seat !== null && p.card !== null)) return 'bad-request';
      round.revealAt = now + REVEAL_MS;
      return true;
    },

    /** Called by the transport's timer; a cancelled countdown cannot reveal a new round. */
    finishReveal(now) {
      if (round.revealAt === null || now < round.revealAt) return false;
      round.revealAt = null;
      const voter = [...players.values()].find(p => p.seat !== null && p.card !== null);
      if (voter) this.reveal(voter.id);
      return true;
    },

    reveal(id) {
      if (!players.get(id)) return 'no-seat';
      if (round.revealed) return false;
      const cards = [...players.values()].filter(p => p.seat !== null && p.card !== null).map(p => p.card);
      if (cards.length === 0) return 'bad-request';
      round.revealed = true;
      round.revealAt = null;
      round.summary = {
        ...summarize(settings.deck, cards),
        celebrate: allAgree([...players.values()]),
        discussion: discussionPair(settings.deck, [...players.values()]),
      };
      return true;
    },

    canThrow(id, target) {
      const from = players.get(id);
      const to = players.get(target);
      return !!(from && to && id !== target && from.connected && to.connected && from.seat !== null
        && to.seat !== null && to.card === null && !round.revealed && round.revealAt === null);
    },

    reset(id, story) {
      if (!players.get(id)) return 'no-seat';
      // A countdown is the host's: only they call it off.
      if (round.revealAt !== null && id !== hostId) return 'bad-request';
      clearVotes();
      round.number++;
      if (story !== undefined) round.story = cleanStory(story);
      return true;
    },

    story(id, story) {
      if (!players.get(id)) return 'no-seat';
      const clean = cleanStory(story);
      if (clean === round.story) return false;
      round.story = clean;
      return true;
    },

    /** Host only. A new deck starts the round again (the old cards mean nothing in it). */
    configure(id, { deck, scene } = {}) {
      if (id !== hostId) return 'bad-request';
      let changed = false;
      if (deck !== undefined && deck !== settings.deck) {
        if (!DECKS[deck]) return 'bad-request';
        settings.deck = deck;
        clearVotes();
        changed = true;
      }
      if (scene !== undefined && scene !== settings.scene) {
        if (!SCENES[scene]) return 'bad-request';
        settings.scene = scene;
        changed = true;
      }
      return changed;
    },

    /** The room as `viewerId` sees it: others' cards only once revealed. */
    view(viewerId) {
      const me = players.get(viewerId);
      return {
        code,
        deck: settings.deck,
        scene: settings.scene,
        round: { ...round },
        you: me ? { id: me.id, token: me.token, host: me.id === hostId } : null,
        players: [...players.values()].map(p => ({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          seat: p.seat,
          connected: p.connected,
          host: p.id === hostId,
          voted: p.card !== null,
          card: round.revealed || p.id === viewerId ? p.card : null,
        })),
      };
    },
  };
}
