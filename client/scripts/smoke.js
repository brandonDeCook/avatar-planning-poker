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

const health = await fetch(`${server}/health`).then(r => r.json()).catch(e => fail(`/health: ${e.message}`));
if (health.protocol !== PROTOCOL_VERSION) fail(`server protocol ${health.protocol}, client ${PROTOCOL_VERSION}`);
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
