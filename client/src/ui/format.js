// Text the HUD shows, pure so it can be tested.

/** "3 of 5 ready" (picking a card makes you ready), or who's still thinking when only a few are left. */
export function progressText(players) {
  const seated = players.filter(p => p.seat !== null && p.connected);
  const voted = seated.filter(p => p.voted);
  if (seated.length === 0) return 'No one at the table';
  if (voted.length === seated.length) return 'Everyone\'s ready';
  const waiting = seated.filter(p => !p.voted);
  if (waiting.length <= 2 && voted.length > 0) return `Waiting for ${waiting.map(p => p.name).join(' and ')}`;
  return `${voted.length} of ${seated.length} ready`;
}

/** The headline after a reveal. */
export function resultText(summary) {
  if (!summary) return '';
  if (summary.consensus) return `Everyone said ${summary.tally[0].label}!`;
  if (summary.average === null) return `Most said ${summary.tally[0].label}`;
  return `Average ${summary.average} · suggests ${summary.nearest}`;
}

/** The stories estimated so far as plain text, one a line, to paste into a tracker or chat. */
export function historyText(history) {
  return history.map(h => `${h.story}\t${h.estimate ?? 'skipped'}`).join('\n');
}

/** The invite link for a room, from the page's own address. */
export function inviteLink(href, code) {
  const url = new URL(href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', code);
  const server = new URL(href).searchParams.get('server');
  if (server) url.searchParams.set('server', server);
  return url.toString();
}

export const ERRORS = {
  'no-room': 'That room doesn\'t exist (or it closed). Check the code?',
  full: 'That room is full.',
  'bad-request': 'That didn\'t work. Check your name and try again.',
  'no-seat': 'You\'re not in a room.',
  'version': 'The server was updated. Reload the page.',
  'offline': 'Can\'t reach the server. Retrying…',
};
