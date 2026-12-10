import { EMOTES, PAPER_COOLDOWN_MS, SCENES } from '../../../shared/constants.js';
import { DECKS } from '../../../shared/decks.js';
import { EMOJI } from '../render/tableView.js';
import { h } from './dom.js';
import { inviteLink, progressText, resultText } from './format.js';

// Everything over the 3D table: the room code and invite, who's in, your
// hand of cards, (host) reveal, new round, the result, emotes and (host) the
// deck and scene. Your look is picked on the way in (title.js), not in the
// room (the user's call, 2026-12-10). The story lives on a paper in the middle of the
// table (storyPaper.js): tapping it opens it here to read and write, and
// tapping anywhere off it puts it down. Re-rendered from each state the
// server sends; the story sheet stays put (not re-rendered), so typing in it
// isn't interrupted.

export function createHud(root, { actions, audio, onLeave, onView, debug = false }) {
  let state = null;
  let copied = false;
  let settingsOpen = false;
  /** Seeing yourself from behind your chair. */
  let thirdPerson = false;
  let paperOpen = false;
  let paperTarget = '';
  let paperReadyAt = 0;
  let paperTimer = null;
  let noticeTimer = null;
  let countdownTimer = null;
  let revealDeadline = 0;
  let beat = null;
  const countdownNumber = h('strong.countdownNumber');
  const countdown = h('div.panel.countdown', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
    h('span', 'Cards reveal in'), countdownNumber, h('span.hint', 'Votes are locked'));
  const notice = h('p.panel.fxNotice', { role: 'status', hidden: true });
  /** The parts re-rendered with each state; the story sheet beside them stays. */
  const main = h('div.hudMain');
  const storyText = h('textarea.storyText', {
    maxLength: 120, rows: 4, placeholder: 'What are we estimating? Write it here.', 'aria-label': 'The story',
    onkeydown: (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        closeStory();
      }
    },
  });
  const storyRound = h('span.label');
  const storySheet = h('div.storySheet', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'The story' },
    storyRound, h('h2', 'The story'), storyText, h('p.hint', 'Tap anywhere off the paper to put it down.'));
  const storyOverlay = h('div.storyOverlay', {
    hidden: true,
    // Off the paper: put it down.
    onpointerdown: e => e.target === storyOverlay && closeStory(),
  }, storySheet);
  root.replaceChildren(main, storyOverlay);

  function openStory() {
    if (!state) return;
    storyRound.textContent = `Round ${state.round.number}`;
    storyText.value = state.round.story;
    storyOverlay.hidden = false;
    storyText.focus({ preventScroll: true });
  }
  /** Puts the paper down, sending what's written on it if it changed. */
  function closeStory() {
    if (storyOverlay.hidden) return;
    storyOverlay.hidden = true;
    if (state && storyText.value.trim() !== state.round.story) actions.story(storyText.value);
    storyText.blur();
  }
  window.addEventListener('keydown', e => e.key === 'Escape' && closeStory());

  function updateCountdown() {
    if (state?.round.revealAt == null) return;
    const seconds = Math.max(0, Math.ceil((revealDeadline - performance.now()) / 1000));
    if (seconds === beat) return;
    beat = seconds;
    countdownNumber.textContent = seconds ? String(seconds) : 'Revealing…';
    if (seconds) audio.play('tick');
  }

  function copyInvite() {
    const link = inviteLink(window.location.href, state.code);
    navigator.clipboard?.writeText(link).then(() => {
      copied = true;
      render();
      setTimeout(() => { copied = false; render(); }, 1600);
    }, () => window.prompt('Copy the invite link', link));
  }

  function render() {
    if (!state) return;
    const me = state.players.find(p => p.id === state.you?.id);
    const seated = me?.seat !== null && me?.seat !== undefined;
    const deck = DECKS[state.deck];
    const anyVotes = state.players.some(p => p.voted);
    const { revealed, summary } = state.round;
    const counting = state.round.revealAt != null;
    const discussion = revealed ? summary?.discussion : null;
    const host = !!state.you?.host;
    const hostName = state.players.find(p => p.host)?.name ?? 'the host';
    storyRound.textContent = `Round ${state.round.number}`;
    if (document.activeElement !== storyText) storyText.value = state.round.story;

    const top = h('div.top',
      h('div.panel.room',
        h('span.label', 'Room'),
        h('strong.codeText', state.code),
        h('button.small', { type: 'button', onclick: copyInvite }, copied ? 'Copied!' : 'Invite'),
      ),
      h('div.topGap'),
      h('div.panel.menu',
        h('button.small', {
          type: 'button', 'aria-pressed': String(audio.muted), 'aria-label': 'Mute sounds',
          title: audio.muted ? 'Turn sounds on' : 'Mute all sounds',
          onclick: () => { audio.toggle(); render(); },
        }, audio.muted ? 'Unmute' : 'Mute'),
        state.you?.host ? h('button.small', { type: 'button', title: 'Room settings', onclick: () => { settingsOpen = !settingsOpen; render(); } }, '⚙') : null,
        !debug ? null : h('button.small', { type: 'button', title: 'Debug: see yourself from behind your chair', onclick: () => { thirdPerson = !thirdPerson; onView(thirdPerson); render(); } }, thirdPerson ? '1st person' : '3rd person'),
        h('button.small', { type: 'button', disabled: counting, onclick: () => actions.profile({ spectator: seated }) }, seated ? 'Watch' : 'Sit down'),
        h('button.small', { type: 'button', onclick: onLeave }, 'Leave'),
      ),
    );

    const settings = settingsOpen && state.you?.host ? h('div.panel.settings',
      h('label', 'Deck', h('select', { onchange: e => actions.settings({ deck: e.target.value }) },
        Object.entries(DECKS).map(([id, d]) => h('option', { value: id, selected: id === state.deck }, d.name)))),
      h('label', 'Scene', h('select', { onchange: e => actions.settings({ scene: e.target.value }) },
        Object.entries(SCENES).map(([id, s]) => h('option', { value: id, selected: id === state.scene }, s.name)))),
      h('p.hint', 'A new deck starts the round again.'),
    ) : null;

    const people = h('div.panel.people',
      h('span.label', `${state.players.length} here`),
      h('ul', state.players
        .slice().sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
        .map(p => h(`li${p.connected ? '' : '.away'}${p.id === me?.id ? '.me' : ''}${p.id === discussion?.low || p.id === discussion?.high ? '.discussionPlayer' : ''}`,
          h('span.status', p.seat === null ? '👀' : revealed ? (p.card ?? '–') : p.voted ? '✔' : '…'),
          `${p.host ? '👑 ' : ''}${p.name}`))),
    );

    const result = revealed && summary ? h('div.panel.result',
      h('strong', resultText(summary)),
      h('div.bars', summary.tally.map(t => h('div.bar',
        h('span.barLabel', t.label),
        h('span.barFill', { style: { width: `${(t.count / summary.votes) * 100}%` } }),
        h('span.barCount', String(t.count))))),
      summary.median !== null ? h('span.hint', `Median ${summary.median} · spread ${summary.spread}`) : null,
      discussion ? h('div.discussion', h('strong', 'Talk it through'),
        ...[['low', 'Low'], ['high', 'High']].map(([key, label]) => {
          const player = state.players.find(p => p.id === discussion[key]);
          return h('span', player ? `${label}: ${player.name} · ${player.card ?? '–'}` : `${label}: player left`);
        }), h('p.hint', 'What led to your estimates?')) : null,
    ) : null;

    // Only the host reveals, and calls a countdown off (the user's call, 2026-12-10).
    const progress = revealed ? '' : counting ? 'Votes locked · revealing together'
      : host ? progressText(state.players) : `${progressText(state.players)} · ${hostName} reveals`;
    const controls = h('div.controls',
      h('span.progress', progress),
      revealed
        ? h('button.primary', { type: 'button', onclick: () => actions.reset() }, 'New round')
        : host ? h('button.primary', { type: 'button', disabled: !anyVotes || counting, onclick: () => actions.reveal() }, counting ? 'Revealing…' : 'Reveal cards') : null,
      !revealed && anyVotes && (!counting || host) ? h('button.small', { type: 'button', onclick: () => actions.reset() }, counting ? 'Cancel reveal' : 'Clear') : null,
    );

    const hand = seated ? h('div.hand', deck.cards.map(c => h(`button.card${me.card === c.label ? '.picked' : ''}`, {
      type: 'button',
      disabled: revealed || counting,
      onclick: () => actions.vote(me.card === c.label ? null : c.label),
    }, c.label))) : h('p.panel.watching', 'You\'re watching. Sit down to vote.');

    const targets = state.players.filter(p => p.id !== me?.id && p.connected && p.seat !== null && !p.voted);
    const canThrow = seated && !revealed && !counting && targets.length > 0;
    if (!canThrow) paperOpen = false;
    if (!targets.some(p => p.id === paperTarget)) paperTarget = targets[0]?.id ?? '';
    const emotes = h('div.emotes', EMOTES.map(e => h('button.emote', {
      type: 'button', title: e, 'aria-label': e.replaceAll('-', ' '), onclick: () => actions.emote(e),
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

    main.replaceChildren(top, settings ?? '', people, result ?? '',
      h('div.bottom', controls, hand, emotes, paperPicker), counting ? countdown : '', notice);
    updateCountdown();
  }

  return {
    setState(s) {
      const changedRound = state?.code !== s.code || state?.round.number !== s.round.number;
      if (changedRound) { paperOpen = false; notice.hidden = true; }
      state = s;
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
      clearInterval(countdownTimer);
      clearTimeout(paperTimer);
      clearTimeout(noticeTimer);
      notice.hidden = true;
      storyOverlay.hidden = true;
      beat = null;
      root.hidden = true;
      state = null;
    },
  };
}
