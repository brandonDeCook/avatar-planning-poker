// The browser smoke test (M5; docs/testing.md): headless Chrome plays the
// built client against a running server, two players at one table, through
// the real buttons and keys, and fails on any page error. A round: the host
// writes the story, one plays a card by typing it, the other clicks one, the
// host reveals. Then a monster: summoned, voted on, fought. Then the host
// leaves, opens another room and fights again. All along, the page may run
// at most one more frame loop than it did at the table: the fight menu's
// (2026-12-11: the menu's loop doubled with every message, 80,000 frames a
// second by the third fight). A loop is a frame callback that asks for the
// next frame, counted per frame drawn, so a slow machine counts the same as
// a fast one (frames asked for a second, against the table's, tripped on CI
// with no leak at all: 2.4 times). A screenshot of the end is saved.
//
// Usage: npm run smoke:browser -- <client url> [screenshot.png]
// (the server it talks to must allow the client's origin; CHROME_PATH picks the browser)

import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [clientUrl, shotPath = 'browser-smoke.png'] = process.argv.slice(2);
if (!clientUrl) {
  console.error('Usage: npm run smoke:browser -- <client url> [screenshot.png]');
  process.exit(1);
}
const PORT = 9334;
/** Frame loops in a fight, at most, over the table's: the fight menu's is one (a little over, for rounding). */
const MAX_EXTRA_LOOPS = 1.5;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === 'win32') return 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try {
      return execSync(`command -v ${name}`, { encoding: 'utf8' }).trim();
    } catch {
      // Not this one.
    }
  }
  throw new Error('no Chrome found (set CHROME_PATH)');
}

const profile = mkdtempSync(join(tmpdir(), 'poker-smoke-'));
const chrome = spawn(chromePath(), [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1000,700',
  // WebGL without a GPU (CI), and no sandbox (CI runners block its namespaces).
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--no-first-run', 'about:blank',
], { stdio: 'ignore' });

let failed = false;
const fail = (message) => {
  console.error(`[browser-smoke] FAIL ${message}`);
  failed = true;
};
const log = message => console.log(`[browser-smoke] ${message}`);
const done = () => {
  chrome.kill();
  setTimeout(() => {
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // Chrome still holds it; the OS cleans tmp.
    }
    process.exit(failed ? 1 : 0);
  }, 500);
};

async function json(path, method = 'GET') {
  for (let i = 0; i < 100; i++) {
    try {
      return await (await fetch(`http://127.0.0.1:${PORT}${path}`, { method })).json();
    } catch {
      await sleep(200);
    }
  }
  throw new Error('Chrome did not start');
}

/** A tab: { evaluate, until, click, front, shot, errors }. */
async function tab(name) {
  const target = await json('/json/new?about:blank', 'PUT');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      waiting.get(msg.id)(msg);
      waiting.delete(msg.id);
    }
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
  };
  await new Promise(r => { ws.onopen = r; });
  const send = (method, params = {}) => new Promise((resolve) => {
    const n = ++id;
    waiting.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  // Frames drawn, and frames asked for from inside a frame callback: loops (the leak this test guards against).
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__frames = 0; window.__loops = 0; { const ask = window.requestAnimationFrame.bind(window); let inside = false; let last = -1; window.requestAnimationFrame = (f) => { if (inside) window.__loops++; return ask((t) => { if (t !== last) { last = t; window.__frames++; } inside = true; try { f(t); } finally { inside = false; } }); }; }' });
  const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value;
  const t = {
    errors,
    name,
    evaluate,
    go: url => send('Page.navigate', { url }),
    front: () => send('Page.bringToFront'),
    async until(what, expression, seconds = 30) {
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(250)) if (await evaluate(expression)) return true;
      throw new Error(`${name}: ${what} (within ${seconds} s)`);
    },
    /** Clicks the button that says `text` (waiting for it to turn up, enabled). */
    async click(text, seconds = 30) {
      const find = `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)} && !b.disabled)`;
      await t.until(`a "${text}" button`, `!!${find}`, seconds);
      await evaluate(`${find}.click()`);
    },
    type: (selector, value) => evaluate(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`),
    key: k => evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`),
    async shot(path) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      if (shot.result?.data) writeFileSync(path, Buffer.from(shot.result.data, 'base64'));
    },
    close: () => ws.close(),
  };
  return t;
}

/** Frame loops running, and frames drawn a second, over the next few seconds. */
async function frameLoops(t) {
  const count = () => t.evaluate('[window.__loops, window.__frames]');
  const [loops, frames] = await count();
  await sleep(3000);
  const [loopsAfter, framesAfter] = await count();
  return { loops: (loopsAfter - loops) / Math.max(1, framesAfter - frames), fps: (framesAfter - frames) / 3 };
}

// The page must be up (CI starts `vite preview` just before).
for (let i = 0; !(await fetch(clientUrl).then(r => r.ok, () => false)); i++) {
  if (i > 60) {
    fail(`${clientUrl} did not answer`);
    done();
    await sleep(10000);
  }
  await sleep(500);
}

const withParams = (extra) => {
  const url = new URL(clientUrl);
  // lite: software WebGL is slow enough without the extras.
  url.search = `?lite${extra}`;
  return url.href;
};

/** Seats `t` as `name`: hosting a new room, or joining `code`. Returns the room's code. */
async function sit(t, name, code) {
  await t.go(withParams(code ? `&room=${code}` : ''));
  await t.click(code ? 'Join' : 'Create', 120);
  await t.until('the name box', "!!document.querySelector('input.name')");
  await t.type('input.name', name);
  await t.click('Take a seat');
  await t.until('a seat at the table', "!!document.querySelector('.codeText') && !!document.querySelector('.hand')", 120);
  return t.evaluate("document.querySelector('.codeText').textContent");
}

/** The host summons the monster; everyone votes to fight; each takes a turn. */
async function fight(host, all) {
  await host.front();
  await host.click('⚙');
  await host.click('Summon the orc');
  for (const t of all) await t.click('⚔️ Fight!', 60);
  await host.until('the fight menu', "!!document.querySelector('.battleHud .commands button.command:not(:disabled)')", 90);
  await host.evaluate("document.querySelector('.battleHud .commands button.command:not(:disabled)').click()");
  await host.until('a turn played', "/Attack|Strike|Fire|Cure|Provoke/.test(document.querySelector('.battleMessage')?.textContent ?? '')", 60);
}

let host;
let guest;
try {
  host = await tab('host');
  guest = await tab('guest');
  const started = Date.now();
  const code = await sit(host, 'Ada');
  await sit(guest, 'Bob', code);
  log(`two at table ${code} in ${((Date.now() - started) / 1000).toFixed(0)} s`);

  // A round: the story, a card typed, a card clicked, the reveal.
  await host.front();
  await host.click('Write the story');
  await host.type('textarea.storyText', 'Smoke test');
  await host.key('Escape');
  await host.until('the round open', "!!document.querySelector('button.card:not(:disabled)')");
  await host.key('5');
  await host.until('a card typed', "document.querySelector('button.card.picked')?.textContent === '5'", 10);
  await guest.click('3');
  await host.click('Reveal votes');
  await host.until('the result', "!!document.querySelector('.panel.result')", 30);
  log(`round: ${await host.evaluate("document.querySelector('.panel.result').textContent")}`);

  // A monster, then another after a change of room.
  const table = await frameLoops(host);
  log(`at the table: ${table.loops.toFixed(1)} frame loops (${table.fps.toFixed(0)} frames a second)`);
  const frames = async (when) => {
    const { loops, fps } = await frameLoops(host);
    log(`${when}: ${loops.toFixed(1)} frame loops (${fps.toFixed(0)} frames a second)`);
    if (loops > table.loops + MAX_EXTRA_LOOPS) fail(`${when}, the page runs ${loops.toFixed(1)} frame loops, the table ${table.loops.toFixed(1)}: a loop that never stops`);
  };
  await fight(host, [host, guest]);
  await frames('fight 1');
  await sleep(15000);
  await frames('fight 1, 15 s on');
  await host.click('Leave');
  await sit(host, 'Ada');
  await fight(host, [host]);
  await frames('fight 2, in another room');
  await host.shot(shotPath);
  log(`screenshot: ${shotPath}`);
} catch (e) {
  fail(e.message);
}
for (const t of [host, guest].filter(Boolean)) for (const e of t.errors) fail(`${t.name}: page error: ${String(e).slice(0, 500)}`);
if (!failed) log('ok');
for (const t of [host, guest].filter(Boolean)) t.close();
done();
