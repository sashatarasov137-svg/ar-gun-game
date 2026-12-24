import { RULES, createMatch, startCountdown, fire, reload, advance, view } from './game.js';
import { personInCrosshair } from './aim.js';
import { hostRoom, joinRoom, cleanCode, CODE_LENGTH } from './net.js';
import { loadDetector, startCamera, stopCamera, cameraIsLive, watchForPeople } from './detector.js';
import { unlockSound, sounds } from './sound.js';

const $ = (id) => document.getElementById(id);
const COOLDOWN_MS = 400;
const PROBLEMS = {
  'no-room': "Can't find that room. Check the code and try again.",
  full: 'That room already has two players.',
  network: "Couldn't connect. Check your internet on both phones and try again.",
  'camera-unsupported': "This browser can't use the camera. Open the game in Safari.",
  NotAllowedError: 'The game needs your camera to aim. Allow it for this site, then try again.',
  NotFoundError: 'No camera found on this device.',
  NotReadableError: 'Another app is using the camera. Close it and try again.',
};

// One play session, from leaving the home screen until coming back.
// role: 'host' runs the rules (also used for practice), 'guest' sends taps to the host.
let session = null;
let boxes = [];
let lastShot = 0;

const show = (screen) => { document.body.dataset.screen = screen; };
const flash = (el, frames, ms) => el.animate(frames, { duration: ms, easing: 'ease-out' });

/* ---------- starting and leaving ---------- */

async function begin(role, { practice = false, code = '' } = {}) {
  if (session) return;
  unlockSound();
  const me = { role, practice, match: createMatch(), state: null, room: null, stops: [] };
  session = me;
  $('notice').hidden = true;
  $('loading-text').textContent = 'Getting your camera and blaster ready. The first time can take a minute.';
  show('loading');
  try {
    await startCamera($('camera'));
    if (session !== me) return dropCamera();
    await loadDetector();
    if (session !== me) return;
    me.stops.push(watchForPeople($('camera'), (found) => { boxes = found; }));
    keepAwake();

    if (role === 'host') {
      const timer = setInterval(() => me.state?.phase !== 'over' && push(), 100);
      me.stops.push(() => clearInterval(timer));
    }
    if (practice) return startMatch();

    $('loading-text').textContent = 'Connecting…';
    const room = role === 'host'
      ? await hostRoom({ onJoin: friendJoined, onMessage: hostHears, onLost: friendLeft })
      : await joinRoom(code, { onMessage: (msg) => session === me && guestHears(msg), onLost: () => session === me && leave('Your friend left the game.') });
    if (session !== me) return room.close();
    me.room = room;
    if (document.body.dataset.screen === 'loading') openLobby(role === 'host' ? room.code : code);
  } catch (e) {
    console.error(e);
    if (session === me) leave(PROBLEMS[e.message] ?? PROBLEMS[e.name] ?? 'Something went wrong. Please try again.');
  }
}

function dropCamera() { if (!session) stopCamera($('camera')); }

function leave(why = '') {
  const old = session;
  session = null;
  old?.stops.forEach((stop) => stop());
  old?.room?.close();
  dropCamera();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  boxes = [];
  $('notice').textContent = why;
  $('notice').hidden = !why;
  show('home');
}

function openLobby(code) {
  const host = session.role === 'host';
  $('room-code').textContent = code;
  $('share').hidden = $('start').hidden = !host;
  $('start').disabled = true;
  $('lobby-text').textContent = host ? 'Waiting for your friend…' : "You're in! Waiting for your friend to start.";
  show('lobby');
}

/* ---------- host side ---------- */

function friendJoined() {
  session?.room?.send({ t: 'hello' });
  $('start').disabled = false;
  $('lobby-text').textContent = 'Your friend is here!';
}

function friendLeft() {
  if (!session) return;
  session.match = createMatch();
  session.state = null;
  openLobby(session.room.code);
  $('lobby-text').textContent = 'Your friend left. They can join again with this code.';
}

function hostHears(msg) {
  if (!session) return;
  if (msg.t === 'fire') hostFire('guest', msg.hit === true);
  if (msg.t === 'reload' && reload(session.match, 'guest', performance.now())) push();
  if (msg.t === 'again' && session.match.phase === 'over') startMatch();
}

function startMatch() {
  if (startCountdown(session.match, performance.now())) push();
}

function hostFire(who, onTarget) {
  const result = fire(session.match, who, onTarget, performance.now());
  if (result !== 'ignored') push(result === 'hit' ? who : null);
}

// Moves the timers on and, if anything changed, tells both phones.
function push(shooter = null) {
  const now = performance.now();
  advance(session.match, now);
  if (session.match.phase === 'lobby') return;
  const state = view(session.match, now);
  if (!shooter && JSON.stringify(state) === JSON.stringify(session.state)) return;
  session.room?.send({ t: 'state', state, shooter });
  update(state, shooter);
}

/* ---------- guest side ---------- */

function guestHears(msg) {
  if (msg.t === 'state') update(msg.state, msg.shooter);
}

/* ---------- playing ---------- */

const send = (msg, asHost) => (session.role === 'host' ? asHost() : session.room.send(msg));

function pullTrigger() {
  const mine = session?.state?.players[session.role];
  const now = performance.now();
  if (session?.state?.phase !== 'playing' || now - lastShot < COOLDOWN_MS) return;
  if (mine.reloading || mine.ammo === 0) return sounds.empty();
  lastShot = now;
  const hit = personInCrosshair(boxes, now);
  sounds.shot();
  flash($('lasers'), [{ opacity: 1 }, { opacity: 0 }], 180);
  send({ t: 'fire', hit }, () => hostFire('host', hit));
}

function pressReload() {
  if (session?.state?.phase !== 'playing') return;
  send({ t: 'reload' }, () => reload(session.match, 'host', performance.now()) && push());
}

// Draws the newest state and plays whatever just happened.
function update(state, shooter) {
  const before = session.state;
  session.state = state;
  const { role, practice } = session;
  const mine = state.players[role];
  const theirs = state.players[role === 'host' ? 'guest' : 'host'];

  show('game');
  $('friend-name').textContent = practice ? 'Target' : 'Friend';
  drawHealth($('friend-hp'), theirs.hp);
  drawHealth($('my-hp'), mine.hp);
  $('ammo').textContent = mine.ammo;
  $('reload-text').textContent = mine.reloading ? 'Loading' : 'Reload';
  $('reload').classList.toggle('empty', mine.ammo === 0);
  $('fire').classList.toggle('off', state.phase !== 'playing' || mine.reloading || mine.ammo === 0);

  const counting = state.phase === 'countdown';
  $('message').classList.toggle('count', counting);
  if (counting) {
    $('message').textContent = state.count;
    if (before?.count !== state.count) sounds.beep();
  } else if (before?.phase === 'countdown') {
    say('GO!');
    sounds.go();
  }
  if (mine.reloading && !before?.players[role].reloading) sounds.reload();

  if (shooter === role) {
    sounds.hit();
    say('Hit!');
    flash($('crosshair'), [{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], 250);
  } else if (shooter) {
    sounds.hurt();
    flash($('hurt'), [{ opacity: 0.7 }, { opacity: 0 }], 600);
  }

  const over = state.phase === 'over';
  $('result').hidden = !over;
  if (over && before?.phase !== 'over') {
    const won = state.winner === role;
    $('result-text').textContent = won ? 'You win!' : "You're out!";
    (won ? sounds.win : sounds.lose)();
  }
}

function say(text) {
  $('message').textContent = text;
  setTimeout(() => { if ($('message').textContent === text) $('message').textContent = ''; }, 600);
}

function drawHealth(el, hp) {
  if (el.children.length !== RULES.hp) el.replaceChildren(...Array.from({ length: RULES.hp }, () => document.createElement('i')));
  [...el.children].forEach((pip, i) => pip.classList.toggle('on', i < hp));
  el.classList.toggle('low', hp <= 2);
  el.setAttribute('aria-label', `${hp} of ${RULES.hp} health`);
}

setInterval(() => {
  if (session?.state) $('crosshair').classList.toggle('locked', personInCrosshair(boxes, performance.now()));
}, 60);

/* ---------- keeping the phone ready ---------- */

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* fine, the screen may just dim */ }
}

document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !session) return;
  keepAwake();
  unlockSound();
  const video = $('camera');
  if (!video.srcObject) return;
  try {
    if (cameraIsLive(video)) await video.play();
    else await startCamera(video);
  } catch (e) {
    if (session) leave(PROBLEMS[e.name] ?? 'The camera stopped. Please try again.');
  }
});

/* ---------- buttons ---------- */

$('create').addEventListener('click', () => begin('host'));
$('practice').addEventListener('click', () => begin('host', { practice: true }));
$('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = cleanCode($('code').value);
  if (code.length < CODE_LENGTH) {
    $('notice').textContent = `Type the ${CODE_LENGTH}-character code from your friend's screen.`;
    $('notice').hidden = false;
    return;
  }
  $('code').blur();
  begin('guest', { code });
});
$('start').addEventListener('click', () => { unlockSound(); startMatch(); });
$('share').addEventListener('click', async () => {
  const url = new URL(`?room=${session.room.code}`, location.href).href;
  try {
    if (navigator.share) await navigator.share({ title: 'Zap Squad', text: 'Play laser tag with me!', url });
    else { await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied!'; }
  } catch { /* they closed the share sheet */ }
});
$('fire').addEventListener('pointerdown', () => { unlockSound(); pullTrigger(); });
$('fire').addEventListener('click', (e) => { if (e.detail === 0) pullTrigger(); }); // keyboard
$('reload').addEventListener('click', pressReload);
$('again').addEventListener('click', () => { if (session) send({ t: 'again' }, startMatch); });
document.querySelectorAll('[data-leave]').forEach((b) => b.addEventListener('click', () => leave()));

$('code').value = cleanCode(new URLSearchParams(location.search).get('room') ?? '');
