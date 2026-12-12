import { sanitizeAvatar, sanitizeName } from '../shared/avatar.js';
import { act as battleAct, advance as battleAdvance, startBattle } from '../shared/battle.js';
import { DEFAULT_SCENE, EMOTE_GAP_MS, EVENT, MAX_HISTORY, MAX_PEOPLE, MAX_SEATS, MAX_STORY, REVEAL_MS, SCENES } from '../shared/constants.js';
import { DECKS, isCard, summarize } from '../shared/decks.js';
import { REJOIN_SECONDS } from '../shared/protocol.js';
import { allAgree, discussionPair } from '../shared/reactions.js';

// One planning-poker room: who's in it, where they sit, and the round being
// played. Pure: no sockets and no clock; `now` (ms) comes in from the lobby.
// Every method returns `true` when something changed (the server then sends
// everyone the new state), or an error reason the client is told.
//
// Rules (docs/game-design.md; the user's flow, 2026-12-10): the host runs
// each round. It waits for the host to write the story; then everyone at the
// table votes (a vote is "ready"); the host reveals, and picks the team's
// estimate, which goes in the history and starts the next round. Only the
// host writes the story, reveals or calls a countdown off, has the table vote
// again, and changes the deck or the scene. Votes stay hidden (`voted`) until
// the reveal and are locked after it. At most MAX_PEOPLE in a room.
//
// Now and then a monster interrupts (the user's idea, 2026-12-11; EVENT):
// the table votes, and fights it (shared/battle.js) or watches it leave.
// While it's here the round waits: no votes, reveals, stories or settings.
// `rand` (0–1) comes in for the dice, like `now`.

export function cleanStory(raw) {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_STORY);
}

export function createRoom({ code, deck, scene, rand = Math.random }) {
  /** id → { id, token, name, avatar, seat (null for a spectator), connected, droppedAt, card, joinedAt } */
  const players = new Map();
  let hostId = null;
  let joins = 0;
  /** phase: 'waiting' (for the story), 'voting' or 'revealed'. */
  const round = { number: 1, phase: 'waiting', story: '', revealAt: null, summary: null };
  /** The stories estimated so far, oldest first: { number, story, estimate (null: skipped), votes, average }. */
  const history = [];
  const settings = {
    deck: DECKS[deck] ? deck : 'fibonacci',
    scene: SCENES[scene] ? scene : DEFAULT_SCENE,
  };
  /** The monster, while one's here: { monster, phase, endsAt, votes: Map id → fight?, startsAt, battle, result, until }. */
  let event = null;
  /** The round the last monster left in (none for EVENT.gap rounds after). */
  let lastEvent = -Infinity;

  /** Starts a monster event: it shows up and the table votes. */
  function summon(now) {
    event = { monster: SCENES[settings.scene].monster, phase: 'vote', endsAt: now + EVENT.voteMs, votes: new Map() };
  }

  /** Everyone at the table who's connected: the ones who vote and fight. */
  const table = () => [...players.values()].filter(p => p.seat !== null && p.connected);

  /** The vote's in (or out of time): a majority of the votes cast fights, else it leaves. */
  function settleVote(now) {
    const votes = [...event.votes.entries()].filter(([id]) => players.has(id) && players.get(id).seat !== null);
    const fight = votes.filter(([, v]) => v).length;
    const heroes = table().sort((a, b) => a.seat - b.seat).map(p => ({ id: p.id, name: p.name }));
    if (fight > votes.length - fight && heroes.length) {
      event.phase = 'battle';
      event.startsAt = now + EVENT.introMs;
      event.battle = startBattle({ monster: event.monster, heroes, now: event.startsAt, rand });
    } else end('declined', now, EVENT.leaveMs);
  }

  function end(result, now, ms = EVENT.overMs) {
    event.phase = 'over';
    event.result = result;
    event.until = now + ms;
  }

  function freeSeat() {
    const taken = new Set([...players.values()].map(p => p.seat).filter(s => s !== null));
    for (let s = 0; s < MAX_SEATS; s++) if (!taken.has(s)) return s;
    return null;
  }

  function passHost() {
    const next = [...players.values()].filter(p => p.connected).sort((a, b) => a.joinedAt - b.joinedAt)[0]
      ?? [...players.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
    hostId = next?.id ?? null;
  }

  /** Clears the votes: back to voting on the story (or waiting for one). */
  function clearVotes() {
    for (const p of players.values()) p.card = null;
    round.phase = round.story ? 'voting' : 'waiting';
    round.revealAt = null;
    round.summary = null;
  }

  return {
    code,
    players,
    round,
    history,
    settings,
    get hostId() { return hostId; },
    get event() { return event; },
    get empty() { return players.size === 0; },

    /** Seats someone (or makes them a spectator if they asked). */
    join({ id, token, name, avatar, spectator = false }) {
      const clean = sanitizeName(name);
      if (!clean) return 'bad-request';
      if (players.size >= MAX_PEOPLE) return 'full';
      const seat = spectator ? null : freeSeat();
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
      if ((round.revealAt !== null || event) && spectator !== undefined) return 'bad-request';
      if (name !== undefined) {
        const clean = sanitizeName(name);
        if (!clean) return 'bad-request';
        p.name = clean;
      }
      if (avatar !== undefined) p.avatar = sanitizeAvatar(avatar);
      if (spectator === true && p.seat !== null) {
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
      if (round.phase !== 'voting' || round.revealAt !== null || event) return 'bad-request';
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
      if (id !== hostId || event) return 'bad-request';
      if (round.phase !== 'voting' || round.revealAt !== null) return false;
      if (![...players.values()].some(p => p.seat !== null && p.card !== null)) return 'bad-request';
      round.revealAt = now + REVEAL_MS;
      return true;
    },

    /** Host only: calls the countdown off; the votes stay, unlocked. */
    cancelReveal(id) {
      if (!players.has(id)) return 'no-seat';
      if (id !== hostId) return 'bad-request';
      if (round.revealAt === null) return false;
      round.revealAt = null;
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
      if (round.phase !== 'voting') return false;
      const cards = [...players.values()].filter(p => p.seat !== null && p.card !== null).map(p => p.card);
      if (cards.length === 0) return 'bad-request';
      round.phase = 'revealed';
      round.revealAt = null;
      round.summary = {
        ...summarize(settings.deck, cards),
        celebrate: allAgree([...players.values()]),
        discussion: discussionPair(settings.deck, [...players.values()]),
      };
      return true;
    },

    /** Whether `id` can emote now (EMOTE_GAP_MS since their last); if so, it counts as their last. */
    canEmote(id, now) {
      const p = players.get(id);
      if (!p || now - (p.emotedAt ?? -Infinity) < EMOTE_GAP_MS) return false;
      p.emotedAt = now;
      return true;
    },

    canThrow(id, target) {
      const from = players.get(id);
      const to = players.get(target);
      return !!(from && to && id !== target && from.connected && to.connected && from.seat !== null
        && to.seat !== null && to.card === null && round.phase === 'voting' && round.revealAt === null && !event);
    },

    /** Host only: writes the story. While the round waits for one, that starts the voting. */
    story(id, story) {
      if (!players.get(id)) return 'no-seat';
      if (id !== hostId || event) return 'bad-request';
      const clean = cleanStory(story);
      // Once there's a story, it can be reworded but not rubbed out.
      if (!clean) return round.phase === 'waiting' ? false : 'bad-request';
      if (clean === round.story) return false;
      round.story = clean;
      if (round.phase === 'waiting') round.phase = 'voting';
      return true;
    },

    /** Host only: clear the votes and vote on the same story again. */
    revote(id) {
      if (!players.get(id)) return 'no-seat';
      if (id !== hostId || round.phase === 'waiting' || event) return 'bad-request';
      clearVotes();
      return true;
    },

    /**
     * Host only: the team's estimate for the story (a card of the deck, once
     * revealed), or null to skip it (any time it's being voted on). It goes in
     * the history, and the next round waits for its story. Then, now and
     * then, a monster turns up (EVENT).
     */
    estimate(id, card, now = 0) {
      if (!players.get(id)) return 'no-seat';
      if (id !== hostId || round.phase === 'waiting' || round.revealAt !== null || event) return 'bad-request';
      if (card !== null && (round.phase !== 'revealed' || !isCard(settings.deck, card))) return 'bad-request';
      history.push({
        number: round.number,
        story: round.story,
        estimate: card,
        votes: round.summary?.votes ?? 0,
        average: round.summary?.average ?? null,
      });
      if (history.length > MAX_HISTORY) history.shift();
      round.number++;
      round.story = '';
      clearVotes();
      if (round.number - lastEvent > EVENT.gap && table().length && rand() < EVENT.chance) summon(now);
      return true;
    },

    /** Host only: a monster turns up now (not during a reveal's countdown, or while one's here). */
    summon(id, now) {
      if (!players.has(id)) return 'no-seat';
      if (id !== hostId || event || round.revealAt !== null || !table().length) return 'bad-request';
      summon(now);
      return true;
    },

    /** Your vote, at the table, while the monster's waiting: fight it or not. Everyone in: it's settled. */
    fight(id, yes, now) {
      const p = players.get(id);
      if (!p || p.seat === null) return 'no-seat';
      if (event?.phase !== 'vote') return 'bad-request';
      event.votes.set(id, yes === true);
      if (table().every(q => event.votes.has(q.id))) settleVote(now);
      return true;
    },

    /** Your command in the fight, once your gauge is full. */
    command(id, { skill, target } = {}, now) {
      if (event?.phase !== 'battle' || now < event.startsAt) return 'bad-request';
      // In line or playing; a winning blow ends the fight once it's played out (tickEvent).
      return battleAct(event.battle, id, { skill, target }, now, rand) === true ? true : 'bad-request';
    },

    /**
     * Called by the transport's timer while a monster's here: the vote runs
     * out, turns start (the monster's, ones waiting their turn), it ends once
     * the deciding turn has played out. Whether anything changed.
     */
    tickEvent(now) {
      if (!event) return false;
      if (event.phase === 'vote') {
        if (now < event.endsAt) return false;
        settleVote(now);
        return true;
      }
      if (event.phase === 'battle') {
        if (now < event.startsAt) return false;
        const changed = battleAdvance(event.battle, now, rand);
        if (event.battle.result && now >= event.battle.busyUntil) {
          end(event.battle.result, now);
          return true;
        }
        return changed;
      }
      if (now < event.until) return false;
      event = null;
      lastEvent = round.number;
      return true;
    },

    /** Host only. A new deck starts the round again (the old cards mean nothing in it). */
    configure(id, { deck, scene } = {}) {
      if (id !== hostId || event) return 'bad-request';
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
        history,
        you: me ? { id: me.id, token: me.token, host: me.id === hostId } : null,
        event: event && {
          monster: event.monster,
          phase: event.phase,
          endsAt: event.endsAt,
          votes: {
            fight: [...event.votes].filter(([, v]) => v).map(([pid]) => pid),
            flee: [...event.votes].filter(([, v]) => !v).map(([pid]) => pid),
          },
          startsAt: event.startsAt ?? null,
          battle: event.battle ?? null,
          result: event.result ?? null,
          until: event.until ?? null,
        },
        players: [...players.values()].map(p => ({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          seat: p.seat,
          connected: p.connected,
          host: p.id === hostId,
          voted: p.card !== null,
          card: round.phase === 'revealed' || p.id === viewerId ? p.card : null,
        })),
      };
    },
  };
}
