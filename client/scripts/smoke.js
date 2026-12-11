// After a deploy (cd.yml) or by hand: `npm run smoke -- <server url> <client url>`.
// Checks /health, that the client page loads, and that a real socket can open
// a room, write its story and vote on it.
import { io } from 'socket.io-client';
import { EVENTS, PROTOCOL_VERSION } from '../../shared/protocol.js';

const [server = 'http://localhost:5200', client = 'http://localhost:3200'] = process.argv.slice(2);

function fail(message) {
  console.error(`[smoke] FAIL: ${message}`);
  process.exit(1);
}

/** How long a just-deployed server may keep answering as the old one while App Service swaps it in (s). */
const SWAP_SECONDS = 180;

let health;
for (const until = Date.now() + SWAP_SECONDS * 1000; ;) {
  health = await fetch(`${server}/health`).then(r => r.json()).catch(e => ({ error: e.message }));
  if (health.protocol === PROTOCOL_VERSION) break;
  if (Date.now() > until) fail(health.error ? `/health: ${health.error}` : `server protocol ${health.protocol}, client ${PROTOCOL_VERSION}`);
  console.log(`[smoke] waiting for the new server (${health.error ?? `protocol ${health.protocol}`})`);
  await new Promise(r => setTimeout(r, 10_000));
}
console.log(`[smoke] /health ok (${health.rooms} rooms, ${health.players} players)`);

const page = await fetch(client).catch(e => fail(`client: ${e.message}`));
if (!page.ok || !(await page.text()).includes('<div id="world">')) fail(`client page answered ${page.status}`);
console.log('[smoke] client page ok');

const socket = io(server, { transports: ['websocket'], extraHeaders: { origin: client } });
const timer = setTimeout(() => fail('no room state within 10 s'), 10_000);
socket.on(EVENTS.ERROR, ({ reason }) => fail(`room error ${reason}`));
socket.on(EVENTS.STATE, (state) => {
  if (state.round.phase === 'waiting') {
    socket.emit(EVENTS.STORY, { story: 'Smoke test' });
    return;
  }
  if (!state.players[0]?.voted) {
    socket.emit(EVENTS.VOTE, { card: '5' });
    return;
  }
  if (state.players[0]?.card !== '5') fail('the vote did not come back');
  console.log(`[smoke] room ${state.code}: created and voted`);
  clearTimeout(timer);
  socket.emit(EVENTS.LEAVE, {});
  socket.close();
});
socket.on(EVENTS.HELLO, () => socket.emit(EVENTS.CREATE, { name: 'Smoke test' }));
