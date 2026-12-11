import { EMOTE_GAP_MS, EMOTES, MAX_PEOPLE, PAPER_COOLDOWN_MS, SCENES } from '../../../shared/constants.js';
import { DECKS } from '../../../shared/decks.js';
import { EMOJI } from '../render/tableView.js';
import { createBattleHud } from './battleHud.js';
import { WAIT_MS, matchCard } from './cardKeys.js';
import { h } from './dom.js';
import { historyText, inviteLink, progressText, resultText } from './format.js';

// Everything over the 3D table: the room code and invite, who's in (a green
// ✔ once they've picked a card: ready), your hand of cards, emotes, the
// result and the stories estimated so far, and the host's controls. Your
// look is picked on the way in (title.js), not in the room.
//
// A round (the user's flow, 2026-12-10): the host writes the story on the
// paper in the middle of the table (storyPaper.js); it sparkles until you
// tap it and read it (`onMagic`); everyone talks it over on their call and
// picks a card; the host reveals, sees every vote here (the cards stay face
// down on the table) and picks the team's estimate, which starts the next
// round. Tapping the paper opens the story sheet here; tapping anywhere off
// it puts it down. Re-rendered from each state the server sends; the story
// sheet stays put (not re-rendered), so typing in it isn't interrupted.
// While a monster's here, the battle screen (battleHud.js) takes the
// table's place: only the top bar stays.

/** The key of the story you've read: a reworded story is news again. */
const storyKey = s => `${s.code}#${s.round.number}#${s.round.story}`;

export function createHud(root, { actions, audio, onLeave, onView, onMagic = () => {}, debug = false }) {
  let state = null;
  let copied = false;
  let historyCopied = false;
  let settingsOpen = false;
  let historyOpen = false;
  /** Seeing yourself from behind your chair. */
  let thirdPerson = false;
  let paperOpen = false;
  let paperTarget = '';
  let paperReadyAt = 0;
  let paperTimer = null;
  /** Emotes wait for the last to be acted out (EMOTE_GAP_MS): until then (performance.now() ms) the buttons are off. */
  let emoteReadyAt = 0;
  let emoteTimer = null;
  function emoteWait(ms) {
    emoteReadyAt = performance.now() + ms;
    clearTimeout(emoteTimer);
    emoteTimer = setTimeout(render, ms + 20);
    render();
  }
  let noticeTimer = null;
  let countdownTimer = null;
  let revealDeadline = 0;
  let beat = null;
  /** The story you last opened, and whether the paper's sparkling for you. */
  let readKey = null;
  let magic = false;
  const countdownNumber = h('strong.countdownNumber');
  const countdown = h('div.panel.countdown', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
    h('span', 'Cards reveal in'), countdownNumber, h('span.hint', 'Votes are locked'));
  const notice = h('p.panel.fxNotice', { role: 'status', hidden: true });
  /** The parts re-rendered with each state; the story sheet beside them stays. */
  const main = h('div.hudMain');
  const storyText = h('textarea.storyText', {
    maxLength: 120, rows: 4, placeholder: 'What are we estimating? Write the story here.', 'aria-label': 'The story',
    onkeydown: (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        closeStory();
      }
    },
  });
  const storyRound = h('span.label');
  const storyTitle = h('h2', 'The story');
  const storyDone = h('button.primary', { type: 'button', onclick: () => closeStory() }, 'Start round');
  const storyHint = h('p.hint');
  const storySheet = h('div.storySheet', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'The story' },
    storyRound, storyTitle, storyText, storyDone, storyHint);
  const storyOverlay = h('div.storyOverlay', {
    hidden: true,
    // Off the paper: put it down.
    onpointerdown: e => e.target === storyOverlay && closeStory(),
  }, storySheet);
  const battle = createBattleHud({ actions, audio });
  root.replaceChildren(main, battle.el, storyOverlay);

  /** Fills the sheet from the round: the host writes on it, everyone else reads it. */
  function fillStory() {
    const host = !!state.you?.host;
    const waiting = state.round.phase === 'waiting';
    storyRound.textContent = `Round ${state.round.number}`;
    storyTitle.textContent = host && waiting ? 'Write the story' : 'The story';
    storyText.value = state.round.story || (host ? '' : `Waiting for ${hostName()} to write the story.`);
    storyText.readOnly = !host;
    storyDone.hidden = !host;
    storyDone.textContent = waiting ? 'Start round' : 'Done';
    storyHint.textContent = host && waiting ? 'Everyone sees it on the paper when you start the round.' : 'Tap anywhere off the paper to put it down.';
    // Open with a story on it: you've read it.
    if (state.round.story) readKey = storyKey(state);
    updateMagic();
  }

  /** Picks the paper up off the table. */
  function openStory() {
    if (!state) return;
    fillStory();
    render();
    storyOverlay.hidden = false;
    if (state.you?.host) storyText.focus({ preventScroll: true });
  }
  /** Puts the paper down; the host's writing goes up if it changed (an empty sheet stays as it was). */
  function closeStory() {
    if (storyOverlay.hidden) return;
    storyOverlay.hidden = true;
    const written = storyText.value.trim();
    if (state?.you?.host && written && written !== state.round.story) actions.story(written);
    storyText.blur();
  }
  window.addEventListener('keydown', e => e.key === 'Escape' && closeStory());

  /** Your hand, if you can play a card now: the deck's labels and the one you've played. */
  function playable() {
    if (!state || state.event || !storyOverlay.hidden || root.hidden) return null;
    const me = state.players.find(p => p.id === state.you?.id);
    const seated = me?.seat !== null && me?.seat !== undefined;
    if (!seated || state.round.phase !== 'voting' || state.round.revealAt != null) return null;
    return { labels: DECKS[state.deck].cards.map(c => c.label), mine: me.card };
  }
  // The keyboard (cardKeys.js): type what's on a card to play it; Backspace
  // takes it back; the arrows move along the hand (Tab and Enter work too).
  let typed = '';
  let typedTimer = null;
  const play = (label) => {
    clearTimeout(typedTimer);
    typed = '';
    if (label && playable()?.mine !== label) actions.vote(label);
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
    const hand = playable();
    if (!hand) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const cards = [...root.querySelectorAll('button.card')];
      const at = cards.indexOf(document.activeElement);
      if (!cards.length) return;
      const next = at < 0 ? cards.findIndex(c => c.classList.contains('picked')) : at + (e.key === 'ArrowRight' ? 1 : -1);
      cards[Math.max(0, Math.min(cards.length - 1, next < 0 ? 0 : next))].focus();
      e.preventDefault();
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (hand.mine) actions.vote(null);
      e.preventDefault();
      return;
    }
    if (e.key.length !== 1 || e.key === ' ') return;
    let next = typed + e.key;
    let match = matchCard(hand.labels, next);
    // Not the start of any card: start again from this key.
    if (!match.pick && !match.wait) match = matchCard(hand.labels, next = e.key);
    if (!match.pick && !match.wait) {
      typed = '';
      return;
    }
    typed = next;
    e.preventDefault();
    clearTimeout(typedTimer);
    if (!match.wait) play(match.pick);
    else typedTimer = setTimeout(() => play(match.pick), WAIT_MS);
  });

  const hostName = () => state?.players.find(p => p.host)?.name ?? 'the host';

  /** The paper sparkles for you while there's a story you haven't opened (the host wrote it). */
  function updateMagic() {
    const on = !!state && state.round.phase === 'voting' && !state.you?.host && storyKey(state) !== readKey;
    if (on === magic) return;
    magic = on;
    onMagic(on);
  }

  function updateCountdown() {
    if (state?.round.revealAt == null) return;
    const seconds = Math.max(0, Math.ceil((revealDeadline - performance.now()) / 1000));
    if (seconds === beat) return;
    beat = seconds;
    countdownNumber.textContent = seconds ? String(seconds) : 'Revealing…';
    if (seconds) audio.play('tick');
  }

  function copy(text, done, fallback) {
    navigator.clipboard?.writeText(text).then(() => {
      done(true);
      render();
      setTimeout(() => { done(false); render(); }, 1600);
    }, () => window.prompt(fallback, text));
  }

  function render() {
    if (!state) return;
    const me = state.players.find(p => p.id === state.you?.id);
    const seated = me?.seat !== null && me?.seat !== undefined;
    const deck = DECKS[state.deck];
    const anyVotes = state.players.some(p => p.voted);
    const { phase, summary } = state.round;
    const revealed = phase === 'revealed';
    const counting = state.round.revealAt != null;
    const voting = phase === 'voting' && !counting;
    const discussion = revealed ? summary?.discussion : null;
    const host = !!state.you?.host;
    updateMagic();

    const top = h('div.top',
      h('div.panel.room',
        h('span.label', 'Room'),
        h('strong.codeText', state.code),
        h('button.small', { type: 'button', onclick: () => copy(inviteLink(window.location.href, state.code), (on) => { copied = on; }, 'Copy the invite link') }, copied ? 'Copied!' : 'Invite'),
      ),
      h('div.topGap'),
      h('div.panel.menu',
        h('button.small', {
          type: 'button', 'aria-pressed': String(audio.muted), 'aria-label': 'Mute sounds',
          title: audio.muted ? 'Turn sounds on' : 'Mute all sounds',
          onclick: () => { audio.toggle(); render(); },
        }, audio.muted ? 'Unmute' : 'Mute'),
        state.history.length ? h('button.small', {
          type: 'button', 'aria-expanded': String(historyOpen), title: 'The stories estimated so far',
          onclick: () => { historyOpen = !historyOpen; render(); },
        }, `Stories ${state.history.length}`) : null,
        host ? h('button.small', { type: 'button', title: 'Room settings', onclick: () => { settingsOpen = !settingsOpen; render(); } }, '⚙') : null,
        !debug ? null : h('button.small', { type: 'button', title: 'Debug: see yourself from behind your chair', onclick: () => { thirdPerson = !thirdPerson; onView(thirdPerson); render(); } }, thirdPerson ? '1st person' : '3rd person'),
        h('button.small', { type: 'button', disabled: counting, onclick: () => actions.profile({ spectator: seated }) }, seated ? 'Watch' : 'Sit down'),
        h('button.small', { type: 'button', onclick: onLeave }, 'Leave'),
      ),
    );

    const settings = settingsOpen && host ? h('div.panel.settings',
      h('label', 'Deck', h('select', { onchange: e => actions.settings({ deck: e.target.value }) },
        Object.entries(DECKS).map(([id, d]) => h('option', { value: id, selected: id === state.deck }, d.name)))),
      h('label', 'Scene', h('select', { onchange: e => actions.settings({ scene: e.target.value }) },
        Object.entries(SCENES).map(([id, s]) => h('option', { value: id, selected: id === state.scene }, s.name)))),
      h('p.hint', 'A new deck clears the votes.'),
      h('button.small', {
        type: 'button', disabled: !!state.event || counting, title: 'A monster turns up and the table votes to fight it',
        onclick: () => { settingsOpen = false; actions.summon(); },
      }, state.scene === 'outside' ? 'Summon the dragon' : 'Summon the orc'),
    ) : null;

    // Who's in: a green check once they've picked a card (ready); after the reveal, what they picked.
    const people = h('div.panel.people',
      h('span.label', `${state.players.length} of ${MAX_PEOPLE} here`),
      h('ul', state.players
        .slice().sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
        .map(p => h(`li${p.connected ? '' : '.away'}${p.id === me?.id ? '.me' : ''}${p.id === discussion?.low || p.id === discussion?.high ? '.discussionPlayer' : ''}`,
          p.seat === null ? h('span.status', { title: 'Watching' }, '👀')
            : revealed ? h('span.status.vote', p.card ?? '–')
              : p.voted ? h('span.status.ready', { title: 'Ready', 'aria-label': 'Ready' }, '✔')
                : h('span.status', { title: 'Thinking' }, '…'),
          `${p.host ? '👑 ' : ''}${p.name}`))),
    );

    // After the reveal: every vote (the cards stay face down on the table), and the host picks the estimate.
    const suggested = summary?.nearest ?? summary?.tally[0]?.label;
    const estimates = deck.cards.filter(c => c.label !== '?' && c.label !== '☕');
    const result = revealed && summary ? h('div.panel.result',
      h('strong', resultText(summary)),
      h('div.bars', summary.tally.map(t => h('div.bar',
        h('span.barLabel', t.label),
        h('span.barFill', { style: { width: `${(t.count / summary.votes) * 100}%` } }),
        h('span.barCount', String(t.count))))),
      summary.median !== null ? h('span.hint', `Median ${summary.median} · spread ${summary.spread}`) : null,
      h('ul.votes', state.players.filter(p => p.seat !== null && p.card !== null).sort((a, b) => a.seat - b.seat)
        .map(p => h('li', h('span', p.name), h('b', p.card)))),
      discussion ? h('div.discussion', h('strong', 'Talk it through'),
        ...[['low', 'Low'], ['high', 'High']].map(([key, label]) => {
          const player = state.players.find(p => p.id === discussion[key]);
          return h('span', player ? `${label}: ${player.name} · ${player.card ?? '–'}` : `${label}: player left`);
        }), h('p.hint', 'What led to your estimates?')) : null,
      host ? h('div.estimate',
        h('span.label', 'The team\'s estimate'),
        h('div.estimateCards', estimates.map(c => h(`button.card.small${c.label === suggested ? '.suggested' : ''}`, {
          type: 'button', title: c.label === suggested ? 'Suggested' : undefined, onclick: () => actions.estimate(c.label),
        }, c.label))),
        h('div.estimateMore',
          h('button.small', { type: 'button', onclick: () => actions.revote() }, 'Vote again'),
          h('button.link', { type: 'button', onclick: () => actions.estimate(null) }, 'Skip story')),
      ) : h('p.hint', `${hostName()} picks the team's estimate.`),
    ) : null;

    const history = historyOpen && state.history.length ? h('div.panel.history',
      h('div.historyHead', h('strong', 'Stories'), h('button.small', {
        type: 'button', title: 'Copy as text: one story a line, then its estimate',
        onclick: () => copy(historyText(state.history), (on) => { historyCopied = on; }, 'Copy the stories'),
      }, historyCopied ? 'Copied!' : 'Copy')),
      h('ol', state.history.slice().reverse().map(s => h('li', h('span', s.story), h('b', s.estimate ?? '–')))),
    ) : null;

    // Who does what next (the host runs the round).
    const progress = phase === 'waiting'
      ? (host ? 'Write the story to start the round' : `Waiting for ${hostName()} to write the story`)
      : revealed ? (host ? 'Pick the team\'s estimate' : '')
        : counting ? 'Votes locked · revealing together'
          : magic ? 'A new story! Tap the paper to read it'
            : host ? progressText(state.players) : `${progressText(state.players)} · ${hostName()} reveals`;
    const controls = h('div.controls',
      h(`span.progress${magic ? '.news' : ''}`, progress),
      host && phase === 'waiting' ? h('button.primary', { type: 'button', onclick: openStory }, 'Write the story') : null,
      host && phase === 'voting' ? h('button.primary', { type: 'button', disabled: !anyVotes || counting, onclick: () => actions.reveal() }, counting ? 'Revealing…' : 'Reveal votes') : null,
      host && counting ? h('button.small', { type: 'button', onclick: () => actions.cancel() }, 'Cancel reveal') : null,
      host && voting ? h('button.link', { type: 'button', title: 'Move on without estimating this story', onclick: () => actions.estimate(null) }, 'Skip story') : null,
    );

    const hand = seated ? h('div.hand', { title: "Type a card's value to play it (Backspace takes it back)" }, deck.cards.map(c => h(`button.card${me.card === c.label ? '.picked' : ''}`, {
      type: 'button',
      disabled: !voting,
      'aria-pressed': String(me.card === c.label),
      onclick: () => actions.vote(me.card === c.label ? null : c.label),
    }, c.label))) : h('p.panel.watching', 'You\'re watching. Sit down to vote.');

    const targets = state.players.filter(p => p.id !== me?.id && p.connected && p.seat !== null && !p.voted);
    const canThrow = seated && voting && targets.length > 0;
    if (!canThrow) paperOpen = false;
    if (!targets.some(p => p.id === paperTarget)) paperTarget = targets[0]?.id ?? '';
    const emoting = performance.now() < emoteReadyAt;
    const emotes = h('div.emotes', EMOTES.map(e => h('button.emote', {
      type: 'button', title: emoting ? 'Wait for your avatar to finish' : e, 'aria-label': e.replaceAll('-', ' '), disabled: emoting,
      // Off at once (till the room's echo says how long it takes), so a double click can't send two.
      onclick: () => { actions.emote(e); emoteWait(EMOTE_GAP_MS + 1000); },
    }, EMOJI[e])), h('button.small', {
      type: 'button', disabled: !canThrow, 'aria-expanded': String(paperOpen),
      title: 'Toss a paper ball to someone still thinking',
      onclick: () => { paperOpen = !paperOpen; render(); },
    }, 'Paper ball'));
    const paperPicker = paperOpen ? h('div.panel.paperPicker',
      h('label', 'Still thinking', h('select', { onchange: e => { paperTarget = e.target.value; } },
        targets.map(p => h('option', { value: p.id, selected: p.id === paperTarget }, p.name)))),
      h('button.small', {
        type: 'button', disabled: performance.now() < paperReadyAt,
        onclick: () => {
          actions.paper(paperTarget);
          paperReadyAt = performance.now() + PAPER_COOLDOWN_MS;
          clearTimeout(paperTimer);
          paperTimer = setTimeout(render, PAPER_COOLDOWN_MS);
          render();
        },
      }, performance.now() < paperReadyAt ? 'Wait a moment…' : 'Toss'),
      h('button.link', { type: 'button', onclick: () => { paperOpen = false; render(); } }, 'Close'),
    ) : null;

    battle.set(state);
    if (state.event) {
      main.replaceChildren(top, settings ?? '');
      return;
    }
    main.replaceChildren(top, settings ?? '', people, h('div.side', result ?? '', history ?? ''),
      h('div.bottom', controls, hand, emotes, paperPicker), counting ? countdown : '', notice);
    updateCountdown();
  }

  return {
    /** Someone emoted, taking `seconds` to act it out: if it's you, the buttons wait that long. */
    emoted(from, seconds) {
      if (from === state?.you?.id) emoteWait((seconds || EMOTE_GAP_MS / 1000) * 1000);
    },
    /** The server turned something down (only the fight's menu waits on an answer). */
    refused: () => battle.refused(),
    setState(s) {
      const changedRound = state?.code !== s.code || state?.round.number !== s.round.number;
      if (changedRound) { paperOpen = false; notice.hidden = true; }
      // A monster: put the story down.
      if (s.event && !state?.event) closeStory();
      state = s;
      // Reading the sheet as the story goes up (or changes): it shows on it as it is now. (The host's is theirs to write.)
      if (!storyOverlay.hidden && !s.you?.host) fillStory();
      clearInterval(countdownTimer);
      if (s.round.revealAt != null) {
        revealDeadline = performance.now() + Math.max(0, s.round.revealAt - s.serverNow);
        countdownTimer = setInterval(updateCountdown, 100);
      } else beat = null;
      render();
    },
    openStory,
    paper(fromId, targetId) {
      if (!state) return;
      const from = state.players.find(p => p.id === fromId);
      const target = state.players.find(p => p.id === targetId);
      if (!from || !target) return;
      notice.textContent = `${from.name} tossed a paper ball to ${target.name}`;
      notice.hidden = false;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { notice.hidden = true; }, 2200);
    },
    show() {
      root.hidden = false;
    },
    hide() {
      battle.hide();
      clearInterval(countdownTimer);
      clearTimeout(paperTimer);
      clearTimeout(noticeTimer);
      notice.hidden = true;
      storyOverlay.hidden = true;
      beat = null;
      root.hidden = true;
      state = null;
      readKey = null;
      updateMagic();
    },
  };
}
