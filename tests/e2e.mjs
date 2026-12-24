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

async function phone(video, { camera = true, before } = {}) {
  const browser = await chromium.launch({ args: [
    '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`,
    '--use-fake-ui-for-media-stream',
    '--disable-features=WebRtcHideLocalIpsWithMdns',
  ] });
  browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page.on('request', (r) => { if (!r.url().includes(`localhost:${PORT}`) && /^(http|ws)/.test(r.url())) outside.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text().slice(0, 300)); });
  page.on('pageerror', (e) => { console.error('PAGE ERROR', e); process.exitCode = 1; });
  await page.addInitScript((port) => { window.ZAP_PEER_OPTIONS = { host: 'localhost', port, path: '/peer', config: { iceServers: [] } }; }, PORT);
  await before?.(page);
  if (!camera) await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
  await page.goto(`http://localhost:${PORT}/`);
  return page;
}
const screen = (p, name, ms = 20000) => p.waitForFunction((n) => document.body.dataset.screen === n, name, { timeout: ms });
const text = (p, id) => p.locator(id).textContent();
const hp = async (p, id) => Number(await p.getAttribute(id, 'aria-valuenow'));
const hpIs = (p, id, n) => p.waitForFunction(([i, v]) => document.querySelector(i).ariaValueNow === String(v), [id, n], { timeout: 5000 });
const ammoIs = (p, n) => p.waitForFunction((v) => document.getElementById('ammo').textContent === String(v), n, { timeout: 5000 });
const says = (p, t) => p.waitForFunction((v) => document.getElementById('message').textContent.includes(v), t, { timeout: 5000 });
const shoot = (p) => p.touchscreen.tap(300, 150); // anywhere that isn't a button
const pick = (p, gun) => p.click(`#lobby [data-gun=${gun}]`);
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
  await a.waitForSelector('.locked #crosshair', { timeout: 10000 });
  assert.equal(await b.locator('.locked #crosshair').count(), 0);
  step('person spotted only where there is one');

  await shoot(b);
  await ammoIs(b, 11);
  assert.equal(await hp(a, '#my-hp'), 100);
  step('guest misses empty room, uses ammo');

  for (let i = 0; i < 11; i++) { await b.waitForTimeout(320); await shoot(b); }
  await ammoIs(b, 0);
  await shoot(b);
  await b.click('#reload');
  await ammoIs(b, 12);
  step('empty, then reloaded');

  await a.click('#throw');
  await says(b, 'Look away');
  assert.equal(await text(a, '#ammo'), '12', 'pressing a button must not shoot');
  await says(a, 'They looked away');
  assert.equal(await b.locator('#game.blind').count(), 0);
  step('flashbang does nothing to someone not looking');

  await b.click('#throw');
  await says(b, 'Missed');
  assert.equal(await a.locator('#game.blind').count(), 0);
  step('flashbang thrown at nobody does nothing');

  for (let i = 1; i <= 5; i++) {
    await a.waitForSelector('.locked #crosshair');
    await shoot(a);
    if (i === 2) await snap(a, 'pistol');
    await hpIs(b, '#my-hp', 100 - i * 20);
    await a.waitForTimeout(350);
  }
  await shoot(a);
  assert.equal(await text(a, '#result-text'), 'You win!');
  assert.equal(await text(b, '#result-text'), "You're out!");
  await snap(b, 'result');
  step('five hits ends the match on both phones');

  await b.click('#again');
  await Promise.all([go(a), go(b)]);
  assert.equal(await hp(b, '#my-hp'), 100);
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

// Both players face each other.
async function flashTest() {
  const a = await phone(person), b = await phone(person);
  await a.click('#create');
  await screen(a, 'lobby');
  await join(b, await text(a, '#room-code'));
  await screen(b, 'lobby');
  await pick(b, 'rifle');
  await pick(a, 'shotgun');
  await snap(b, 'lobby-friend');
  await a.waitForSelector('#start:not([disabled])');
  await a.click('#start');
  await Promise.all([go(a), go(b)]);
  await Promise.all([a, b].map((p) => p.waitForSelector('.locked #crosshair')));
  assert.equal(await text(b, '#ammo'), '30');
  assert.equal(await text(a, '#ammo'), '6');
  step('each player gets the gun they picked');

  await a.click('#throw');
  await a.waitForTimeout(500);
  await b.waitForTimeout(700);
  await snap(b, 'flashbang-coming');
  await b.waitForSelector('#game.blind', { timeout: 5000 });
  await says(a, 'blinded');
  await shoot(b);
  await b.waitForTimeout(400);
  await snap(b, 'blinded');
  assert.equal(await text(b, '#ammo'), '30');
  step('flashbang blinds someone looking, and they cannot shoot');

  await b.waitForSelector('#game:not(.blind)', { timeout: 5000 });
  await b.waitForTimeout(1200);
  await b.dispatchEvent('#game', 'pointerdown', { pointerId: 5 });
  await b.waitForTimeout(180);
  await snap(b, 'rifle');
  await b.waitForTimeout(350);
  await b.dispatchEvent('#game', 'pointerup', { pointerId: 5 });
  await b.waitForTimeout(200);
  const left = Number(await text(b, '#ammo'));
  assert.ok(left <= 28 && left >= 20, `rifle left ${left}`);
  await b.waitForTimeout(400);
  assert.equal(Number(await text(b, '#ammo')), left);
  assert.ok(await hp(a, '#my-hp') < 100);
  step('sight comes back; holding FIRE keeps the rifle going until let go');

  await b.click('#throw');
  await a.waitForSelector('#game.blind', { timeout: 5000 });
  step('guest can blind the host too');
}

async function aloneTest() {
  const a = await phone(person);
  await a.click('#practice');
  await screen(a, 'lobby');
  await snap(a, 'practice-lobby');
  await a.click('[data-target=person]');
  await pick(a, 'sniper');
  await a.click('#start');
  await go(a);
  await a.waitForSelector('.locked #crosshair');
  await snap(a, 'sniper');
  await a.click('#aim');
  await a.waitForTimeout(700);
  await snap(a, 'scope');
  await shoot(a);
  await hpIs(a, '#friend-hp', 30);
  await a.click('#throw');
  await a.waitForSelector('#game.blind', { timeout: 5000 });
  assert.equal(await a.locator('#game.scoped').count(), 0);
  await a.waitForSelector('#game:not(.blind)', { timeout: 5000 });
  await a.waitForSelector('.locked #crosshair');
  await shoot(a);
  await a.waitForSelector('#result:not([hidden])', { timeout: 5000 }).catch(async () => { await a.waitForTimeout(1500); await shoot(a); });
  await a.waitForSelector('#result:not([hidden])');
  step('practice: scoped sniper, own flashbang, win');

  await a.waitForTimeout(1000);
  await a.click('#again');
  await go(a);
  await a.setViewportSize({ width: 390, height: 844 });
  await a.waitForSelector('#turn', { state: 'visible' });
  await shoot(a);
  await a.waitForTimeout(200);
  assert.equal(await text(a, '#ammo'), '5');
  await snap(a, 'turn');
  await a.setViewportSize({ width: 844, height: 390 });
  await a.waitForSelector('#turn', { state: 'hidden' });
  await shoot(a);
  await ammoIs(a, 4);
  step('upright phone is asked to turn, sideways plays');
}

async function droneTest() {
  // Drones hit much harder here, so the test doesn't have to wait to lose.
  const a = await phone(empty, { before: async (page) => {
    await page.addInitScript(() => { DeviceOrientationEvent.requestPermission = async () => 'denied'; });
    await page.route('**/src/drones.js', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace('damage: 8', 'damage: 45') });
    });
  } });
  await a.click('#practice');
  await screen(a, 'lobby');
  await pick(a, 'sniper');
  await a.click('#start');
  await go(a);
  await says(a, 'Wave 1');
  await a.waitForSelector('.locked #crosshair', { timeout: 15000 });
  await snap(a, 'drones');
  // Sniper: 35 unscoped and drones have 40, so use the scope and shoot when one flies past.
  await a.click('#aim');
  await a.waitForFunction(() => {
    if (document.querySelector('.locked')) document.getElementById('game').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9 }));
    dispatchEvent(new PointerEvent('pointerup', { pointerId: 9 }));
    return /[1-9]\d* down/.test(document.getElementById('score').textContent);
  }, null, { timeout: 20000 });
  step('drones fly past the crosshair and can be shot down');

  // Pretends to point the phone somewhere.
  const face = (alpha) => a.evaluate((v) => {
    for (let i = 0; i < 3; i++) dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: v, beta: 0, gamma: -90 }));
  }, alpha);
  await a.waitForSelector('#result:not([hidden])', { timeout: 25000 });
  assert.match(await text(a, '#result-note'), /Wave \d+\. [1-9]\d* drones? down\. New best!/);
  await snap(a, 'drones-over');
  step('drones shoot back and the score is shown');

  // So far motion was refused. Now allow it, like tapping Allow on an iPhone.
  await a.evaluate(() => { DeviceOrientationEvent.requestPermission = async () => 'granted'; });
  await a.waitForTimeout(1000);
  await a.click('#result [data-leave]');
  await a.click('#practice');
  await screen(a, 'lobby');
  await a.click('#start');
  await a.waitForFunction(() => document.body.dataset.screen === 'game');
  await face(0);
  await go(a);
  await says(a, 'Wave 1');
  assert.match(await text(a, '#score'), /Wave 1 · 0 down/);
  await face(180);
  await a.waitForSelector('#pointer.left, #pointer.right', { timeout: 3000, state: 'attached' });
  assert.equal(await a.locator('.locked #crosshair').count(), 0);
  await snap(a, 'drones-behind');
  await face(0);
  await a.click('#throw');
  await a.waitForFunction(() => /stunned|No drones/.test(document.getElementById('message').textContent), null, { timeout: 5000 });
  step('turning leaves drones behind with an arrow, and the throwable works');
}

async function noCameraTest() {
  const d = await phone(empty, { camera: false });
  await d.click('#practice');
  await d.waitForSelector('#notice:not([hidden])');
  assert.match(await text(d, '#notice'), /needs your camera/);
  step('camera refused is explained');
}

try {
  await Promise.all([matchTest(), flashTest(), aloneTest(), droneTest(), noCameraTest()]);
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
