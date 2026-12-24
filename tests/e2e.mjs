// Two real browser pages play a match. A fake camera shows a video file.
// Usage: node tests/e2e.mjs <person.mjpeg> <empty.mjpeg> [screenshot folder]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const [person, empty, shots] = process.argv.slice(2);
const PORT = 8099;
const server = serve(PORT);
const outside = [];
const browsers = [];

async function phone(video, { camera = true } = {}) {
  const browser = await chromium.launch({ args: [
    '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`,
    '--use-fake-ui-for-media-stream',
    '--disable-features=WebRtcHideLocalIpsWithMdns',
  ] });
  browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page.on('request', (r) => { if (!r.url().includes(`localhost:${PORT}`) && /^(http|ws)/.test(r.url())) outside.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text().slice(0, 300)); });
  page.on('pageerror', (e) => { console.error('PAGE ERROR', e); process.exitCode = 1; });
  await page.addInitScript((port) => { window.ZAP_PEER_OPTIONS = { host: 'localhost', port, path: '/peer', config: { iceServers: [] } }; }, PORT);
  if (!camera) await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
  await page.goto(`http://localhost:${PORT}/`);
  return page;
}
const screen = (p, name, ms = 20000) => p.waitForFunction((n) => document.body.dataset.screen === n, name, { timeout: ms });
const text = (p, id) => p.locator(id).textContent();
const pips = (p, id) => p.locator(`${id} .on`).count();
const go = (p) => p.waitForFunction(() => document.getElementById('message').textContent === 'GO!', null, { timeout: 20000 });
const snap = (p, name) => shots && p.screenshot({ path: `${shots}/${name}.png` });
const step = (s) => console.log('ok -', s);
const join = async (p, code) => { await p.fill('#code', code); await p.click('#join-form button'); };

async function matchTest() {
  const a = await phone(person);
  await snap(a, 'home');
  await a.click('#create');
  await screen(a, 'lobby');
  const code = await text(a, '#room-code');
  assert.match(code, /^[A-Z2-9]{5}$/);
  assert.ok(await a.locator('#start').isDisabled());
  step('room made');

  const b = await phone(empty);
  await join(b, 'ZZZZZ');
  await b.waitForSelector('#notice:not([hidden])', { timeout: 20000 });
  assert.match(await text(b, '#notice'), /Can't find that room/);
  step('wrong code explained');

  await join(b, code.toLowerCase());
  await screen(b, 'lobby');
  await a.waitForSelector('#start:not([disabled])');
  await snap(a, 'lobby');
  step('friend joined');

  const c = await phone(empty);
  await join(c, code);
  await c.waitForSelector('#notice:not([hidden])', { timeout: 20000 });
  assert.match(await text(c, '#notice'), /already has two/);
  step('third player turned away');

  await a.click('#start');
  await Promise.all([go(a), go(b)]);
  await a.waitForSelector('#crosshair.locked', { timeout: 10000 });
  assert.equal(await b.locator('#crosshair.locked').count(), 0);
  step('person spotted only where there is one');

  await b.tap('#fire');
  await b.waitForFunction(() => document.getElementById('ammo').textContent === '9');
  assert.equal(await pips(a, '#my-hp'), 5);
  step('guest misses empty room, uses ammo');

  for (let i = 0; i < 9; i++) { await b.waitForTimeout(450); await b.tap('#fire'); }
  await b.waitForFunction(() => document.getElementById('ammo').textContent === '0');
  await b.click('#reload');
  await b.waitForFunction(() => document.getElementById('ammo').textContent === '10', null, { timeout: 5000 });
  step('empty, then reloaded');

  for (let i = 1; i <= 5; i++) {
    await a.waitForSelector('#crosshair.locked');
    await a.tap('#fire');
    if (i === 2) await snap(a, 'game');
    await b.waitForFunction((n) => document.querySelectorAll('#my-hp .on').length === 5 - n, i, { timeout: 5000 });
    await a.waitForTimeout(450);
  }
  assert.equal(await text(a, '#result-text'), 'You win!');
  assert.equal(await text(b, '#result-text'), "You're out!");
  await snap(b, 'result');
  step('five hits ends the match on both phones');

  await b.click('#again');
  await Promise.all([go(a), go(b)]);
  assert.equal(await pips(b, '#my-hp'), 5);
  step('guest can start a rematch');

  await b.click('#game header [data-leave]');
  await screen(a, 'lobby', 15000);
  assert.match(await text(a, '#lobby-text'), /friend left/);
  await join(b, code);
  await screen(b, 'lobby');
  await a.waitForSelector('#start:not([disabled])');
  step('friend leaves mid-match and comes back');

  await a.click('#start');
  await go(b);
  await a.click('#game header [data-leave]');
  await screen(b, 'home', 15000);
  assert.match(await text(b, '#notice'), /friend left/);
  step('host leaving is explained');

}

async function aloneTest() {
  const a = await phone(person);
  await a.click('#practice');
  await go(a);
  await a.waitForSelector('#crosshair.locked');
  await a.tap('#fire');
  await a.waitForFunction(() => document.querySelectorAll('#friend-hp .on').length === 4);
  step('practice works alone');
}

async function noCameraTest() {
  const d = await phone(empty, { camera: false });
  await d.click('#practice');
  await d.waitForSelector('#notice:not([hidden])');
  assert.match(await text(d, '#notice'), /needs your camera/);
  step('camera refused is explained');
}

try {
  await Promise.all([matchTest(), aloneTest(), noCameraTest()]);
  assert.deepEqual(outside, []);
  step('nothing was sent to any other site');
  console.log('ALL PASSED');
} catch (e) {
  console.error('FAILED', e);
  process.exitCode = 1;
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  server.close();
  setTimeout(() => process.exit(), 200);
}
