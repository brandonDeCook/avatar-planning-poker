import { EMOTES, SCENES } from '../../../shared/constants.js';
import { DECKS } from '../../../shared/decks.js';
import { EMOJI } from '../render/tableView.js';
import { h } from './dom.js';
import { inviteLink, progressText, resultText } from './format.js';

// Everything over the 3D table: the room code and invite, the story, who's in,
// your hand of cards, reveal / new round, the result, emotes and (host) the
// deck and scene. Re-rendered from each state the server sends; the story box
// keeps its text while you're typing in it.

export function createHud(root, { actions, onLeave }) {
  let state = null;
  let copied = false;
  let settingsOpen = false;

  const story = h('input.story', {
    placeholder: 'What are we estimating?',
    maxLength: 120,
    onchange: e => actions.story(e.target.value),
    onkeydown: e => e.key === 'Enter' && e.target.blur(),
  });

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
    if (document.activeElement !== story) story.value = state.round.story;

    const top = h('div.top',
      h('div.panel.room',
        h('span.label', 'Room'),
        h('strong.codeText', state.code),
        h('button.small', { type: 'button', onclick: copyInvite }, copied ? 'Copied!' : 'Invite'),
      ),
      h('div.panel.storyBox', h('span.label', `Round ${state.round.number}`), story),
      h('div.panel.menu',
        state.you?.host ? h('button.small', { type: 'button', onclick: () => { settingsOpen = !settingsOpen; render(); } }, '⚙') : null,
        h('button.small', { type: 'button', onclick: () => actions.profile({ spectator: seated }) }, seated ? 'Watch' : 'Sit down'),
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
        .map(p => h(`li${p.connected ? '' : '.away'}${p.id === me?.id ? '.me' : ''}`,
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
    ) : null;

    const controls = h('div.controls',
      h('span.progress', revealed ? '' : progressText(state.players)),
      revealed
        ? h('button.primary', { type: 'button', onclick: () => actions.reset() }, 'New round')
        : h('button.primary', { type: 'button', disabled: !anyVotes, onclick: () => actions.reveal() }, 'Reveal cards'),
      !revealed && anyVotes ? h('button.small', { type: 'button', onclick: () => actions.reset() }, 'Clear') : null,
    );

    const hand = seated ? h('div.hand', deck.cards.map(c => h(`button.card${me.card === c.label ? '.picked' : ''}`, {
      type: 'button',
      disabled: revealed,
      onclick: () => actions.vote(me.card === c.label ? null : c.label),
    }, c.label))) : h('p.panel.watching', 'You\'re watching. Sit down to vote.');

    const emotes = h('div.emotes', EMOTES.map(e => h('button.emote', { type: 'button', title: e, onclick: () => actions.emote(e) }, EMOJI[e])));

    root.replaceChildren(top, settings ?? '', people, result ?? '', h('div.bottom', controls, hand, emotes));
  }

  return {
    setState(s) {
      state = s;
      render();
    },
    show() {
      root.hidden = false;
    },
    hide() {
      root.hidden = true;
      state = null;
    },
  };
}
