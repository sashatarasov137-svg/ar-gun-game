import {
  RULES, GUNS, isGun, other, createMatch, startCountdown, fire, reload, throwFlashbang, blind, hurt, heal, damageFor, advance, view,
} from './game.js';
import { targetInCrosshair, personOnScreen, remember } from './aim.js';
import { createGunView, gunPictures } from './guns3d.js';
import { DRONES, alive, createSwarm, stepSwarm, droneInSights, hitDrone, sizeAt, stunDrones } from './drones.js';
import { createDroneView } from './drones3d.js';
import { askForMotion, hasMotion, centerMotion, phoneRotation, aimOf } from './motion.js';
import { hostRoom, joinRoom, cleanCode, CODE_LENGTH } from './net.js';
import { loadDetector, startCamera, stopCamera, cameraIsLive, watchForPeople } from './detector.js';
import { unlockSound, sounds } from './sound.js';

const $ = (id) => document.getElementById(id);
const ZOOM = 3;
// Red and muzzle flashes stay under 3 a second, for people sensitive to flashing.
const FLASH_GAP_MS = 400;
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
let lastHurt = 0;
let lastMuzzle = 0;
let holding = null; // timer while a finger stays down
let finger = null; // the touch doing the shooting
let scoped = false;
let myGun = 'pistol';
try { if (isGun(localStorage.gun)) myGun = localStorage.gun; } catch { /* private mode */ }
let gunView = null;
let droneView = null;
let practiceTarget = 'drones';

const show = (screen) => { document.body.dataset.screen = screen; };
const flash = (el, frames, ms) => el.animate(frames, { duration: ms, easing: 'ease-out' });

/* ---------- starting and leaving ---------- */

async function begin(role, { practice = false, code = '' } = {}) {
  if (session) return;
  unlockSound();
  const me = { role, practice, match: createMatch(), state: null, room: null, stops: [], friendGun: 'pistol', waitingFor: null, swarm: null };
  session = me;
  $('notice').hidden = true;
  $('loading-text').textContent = 'Getting your camera ready. The first time can take a minute.';
  show('loading');
  try {
    await startCamera($('camera'));
    if (session !== me) return dropCamera();
    await loadDetector();
    if (session !== me) return;
    me.stops.push(watchForPeople($('camera'), (found) => { boxes = remember(boxes, found, performance.now()); }, () => Boolean(me.swarm)));
    keepAwake();

    if (role === 'host') {
      const timer = setInterval(() => me.state?.phase !== 'over' && push(), 100);
      me.stops.push(() => clearInterval(timer));
    }
    if (practice) return openLobby('');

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
  releaseTrigger();
  setScope(false);
  $('game').classList.remove('blind');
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
  const { role, practice } = session;
  const host = role === 'host';
  releaseTrigger();
  $('room').hidden = practice;
  $('targets').hidden = !practice;
  $('room-code').textContent = code;
  $('share').hidden = !host || practice;
  $('start').hidden = !host;
  $('start').disabled = !practice;
  $('lobby-text').textContent = practice ? practiceTip()
    : host ? 'Waiting for your friend…' : "You're in! Waiting for your friend to start.";
  if (!host) session.room.send({ t: 'gun', gun: myGun });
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
  session.waitingFor = null;
  openLobby(session.room.code);
  $('lobby-text').textContent = 'Your friend left. They can join again with this code.';
}

function hostHears(msg) {
  if (!session) return;
  if (msg.t === 'gun' && isGun(msg.gun)) session.friendGun = msg.gun;
  if (msg.t === 'fire') hostFire('guest', { hit: msg.hit === true, size: Number(msg.size) || 0, scoped: msg.scoped === true });
  if (msg.t === 'throw') hostThrow('guest', msg.onTarget === true);
  if (msg.t === 'saw' && session.waitingFor === 'guest') finishFlashbang('guest', msg.saw === true);
  if (msg.t === 'reload' && reload(session.match, 'guest', performance.now())) push();
  if (msg.t === 'again' && session.match.phase === 'over') startMatch();
}

function startMatch() {
  if (session.practice && session.match.phase !== 'countdown' && session.match.phase !== 'playing') {
    session.swarm = practiceTarget === 'drones' ? createSwarm() : null;
    if (session.swarm) flyDrones(session);
  }
  if (startCountdown(session.match, performance.now(), { host: myGun, guest: session.friendGun })) push();
}

function hostFire(who, shot) {
  if (session.swarm) return fireAtDrones(shot);
  const result = fire(session.match, who, shot, performance.now());
  if (result !== 'ignored') push(result === 'hit' ? who : null);
}

/* A flashbang compares both screens: the thrower had a person on theirs, and when it
   pops the other phone says whether a person is on its own. */
function hostThrow(who, onTarget) {
  if (!throwFlashbang(session.match, who, onTarget, performance.now())) return;
  push();
  tellBoth({ t: 'thrown', by: who, onTarget });
}

function popFlashbang({ by, onTarget }) {
  if (session.swarm) return flashDrones();
  // Practising alone, it can blind you, so you can try looking away.
  const victim = session.practice ? by : other(by);
  session.waitingFor = onTarget ? victim : null;
  tellBoth({ t: 'pop', victim, onTarget });
}

function finishFlashbang(victim, saw) {
  session.waitingFor = null;
  if (saw && blind(session.match, victim, performance.now())) push();
  tellBoth({ t: 'flashed', victim, saw });
}

function tellBoth(msg) {
  session.room?.send(msg);
  hear(msg);
}

// Moves the timers on and, if anything changed, tells both phones.
function push(shooter = null) {
  const now = performance.now();
  const pops = advance(session.match, now);
  pops.forEach(popFlashbang);
  if (session.match.phase === 'lobby') return;
  const state = view(session.match, now);
  if (!shooter && JSON.stringify(state) === JSON.stringify(session.state)) return;
  session.room?.send({ t: 'state', state, shooter });
  update(state, shooter);
}

/* ---------- guest side ---------- */

function guestHears(msg) {
  if (msg.t === 'state') update(msg.state, msg.shooter);
  else if (session.state) hear(msg);
}

/* ---------- flashbangs, on both phones ---------- */

function screenShape() {
  const video = $('camera');
  return { videoAspect: video.videoWidth / video.videoHeight || 1, screenAspect: innerWidth / innerHeight, zoom: scoped ? ZOOM : 1 };
}
const personSeen = () => personOnScreen(boxes, performance.now(), screenShape());

function hear(msg) {
  const { role, practice } = session;
  if (msg.t === 'thrown') {
    sounds.thrown();
    if (session.swarm) return flyCan(false, null);
    if (msg.by === role) flyCan(false, practice ? null : personSeen());
    if (msg.by !== role || practice) {
      const thrower = personSeen();
      if (thrower && msg.onTarget) flyCan(true, thrower);
      say('Flashbang! Look away!', RULES.fuseMs);
    }
  } else if (msg.t === 'pop') {
    sounds.bang();
    if (!msg.onTarget) {
      if (msg.victim !== role || practice) say('Missed. Get them on your screen first.', 1500);
    } else if (msg.victim === role) {
      const saw = Boolean(personSeen());
      send({ t: 'saw', saw }, () => finishFlashbang('host', saw));
    }
  } else if (msg.t === 'flashed') {
    if (msg.victim === role) say(msg.saw ? '' : 'You looked away in time!', 1200);
    else say(msg.saw ? "They're blinded!" : 'They looked away!', 1500);
  }
}

// Draws the can flying towards you from the thrower, or away from you.
function flyCan(incoming, person) {
  const spot = (x, y, size, turn) => `translate(${x * innerWidth - 20}px, ${y * innerHeight - 40}px) rotate(${turn}deg) scale(${size})`;
  const far = person ? spot(person.x + person.w / 2, person.y + person.h * 0.4, 0.25, 0) : spot(0.5, 0.45, 0.25, 0);
  const near = incoming ? spot(0.5, 0.6, 2.6, 900) : spot(0.2, 1.05, 2.6, 900);
  const path = [{ transform: far, opacity: 1 }, { transform: near, opacity: 1 }];
  $('can').animate(incoming ? path : path.reverse(), {
    duration: incoming ? RULES.fuseMs : 700, easing: incoming ? 'ease-in' : 'ease-out',
  });
}

/* ---------- drone practice ---------- */

const aimNow = () => aimOf(phoneRotation());
const sideways = matchMedia('(orientation: landscape)');

function flyDrones(me) {
  const swarm = me.swarm;
  let last = performance.now();
  let started = false;
  const frame = (now) => {
    if (session !== me || me.swarm !== swarm || me.match.phase === 'over') return;
    const ms = sideways.matches ? Math.min(100, now - last) : 0; // paused while upright
    last = now;
    if (me.match.phase === 'playing') {
      if (!started) {
        started = true;
        swarm.still = !hasMotion();
        centerMotion();
      }
      for (const event of stepSwarm(swarm, ms)) droneEvent(me, swarm, event);
    }
    droneView.draw(swarm.drones, phoneRotation(), scoped ? ZOOM : 1, ms);
    pointToDrone(swarm);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function droneEvent({ match }, swarm, event) {
  if (event.t === 'wave') {
    if (event.wave > 1) heal(match, 'host', DRONES.healPerWave);
    push();
    drawScore();
    say(`Wave ${event.wave}`, 1400);
  } else if (event.t === 'charge') sounds.droneCharge();
  else if (match.phase === 'playing') {
    droneView.shotFrom(swarm.drones.find((d) => d.id === event.id));
    sounds.droneShot();
    hurt(match, 'host', DRONES.damage);
    push('guest');
  }
}

function fireAtDrones(shot) {
  const { match, swarm } = session;
  if (fire(match, 'host', { hit: false }, performance.now()) === 'ignored') return;
  push();
  const { gun } = match.players.host;
  const drone = droneInSights(swarm, aimNow(), gun === 'shotgun' ? 1.7 : 1);
  if (!drone) return;
  markHit();
  if (hitDrone(swarm, drone, damageFor(gun, { size: sizeAt(drone.dist), scoped: shot.scoped }))) {
    sounds.droneDown();
    drawScore();
  }
}

function flashDrones() {
  sounds.bang();
  const seen = session.swarm.drones.filter((d) => alive(d) && droneView.spot(d));
  stunDrones(seen);
  say(seen.length ? `${seen.length} stunned!` : 'No drones on screen', 1300);
}

// If no drone is in view, an arrow shows the shortest way to turn.
function pointToDrone(swarm) {
  const up = swarm.drones.filter(alive);
  const turn = (d) => ((d.az - aimNow().az + 540) % 360) - 180;
  const next = up.some((d) => droneView.spot(d)) ? null : up.sort((a, b) => Math.abs(turn(a)) - Math.abs(turn(b)))[0];
  $('pointer').setAttribute('class', !next ? '' : turn(next) < 0 ? 'left' : 'right');
}

function drawScore() {
  $('score').textContent = `Wave ${Math.max(1, session.swarm.wave)} · ${session.swarm.kills} down`;
}

function bestScore(kills) {
  let best = 0;
  try {
    best = Number(localStorage.bestDrones) || 0;
    if (kills > best) localStorage.bestDrones = kills;
  } catch { /* private mode */ }
  return kills > best ? 'New best!' : `Your best is ${best}.`;
}

const practiceTip = () => (practiceTarget === 'drones'
  ? 'Practice: shoot the drones before their red light fires.' : 'Practice: aim at a person who said yes.');

/* ---------- playing ---------- */

const send = (msg, asHost) => (session.role === 'host' ? asHost() : session.room.send(msg));

function pressTrigger() {
  if (holding) return;
  pullTrigger(true);
  if (GUNS[session?.state?.players[session.role].gun]?.auto) holding = setInterval(pullTrigger, 20);
}

function releaseTrigger() {
  clearInterval(holding);
  holding = finger = null;
}

function pullTrigger(first = false) {
  const mine = session?.state?.players[session.role];
  const now = performance.now();
  if (session?.state?.phase !== 'playing' || mine.blind) return;
  if (now - lastShot < GUNS[mine.gun].gapMs) return;
  if (mine.reloading || mine.ammo === 0) {
    if (first === true) sounds.empty();
    return;
  }
  lastShot = now;
  const target = targetInCrosshair(boxes, now);
  const shot = { hit: Boolean(target), size: target?.h ?? 0, scoped };
  sounds.shot(mine.gun);
  const muzzle = now - lastMuzzle > FLASH_GAP_MS;
  if (muzzle) lastMuzzle = now;
  gunView.shoot(muzzle);
  send({ t: 'fire', ...shot }, () => hostFire('host', shot));
}

function pressReload() {
  if (session?.state?.phase !== 'playing') return;
  send({ t: 'reload' }, () => reload(session.match, 'host', performance.now()) && push());
}

function pressThrow() {
  if (session?.state?.phase !== 'playing') return;
  const onTarget = Boolean(session.swarm) || Boolean(personSeen());
  send({ t: 'throw', onTarget }, () => hostThrow('host', onTarget));
}

function setScope(on) {
  scoped = on;
  $('game').classList.toggle('scoped', on);
  $('aim').setAttribute('aria-pressed', on);
  $('camera').style.transform = on ? `scale(${ZOOM})` : '';
}

// Draws the newest state and plays whatever just happened.
function update(state, shooter) {
  const before = session.state;
  session.state = state;
  const { role, practice } = session;
  const mine = state.players[role];
  const theirs = state.players[role === 'host' ? 'guest' : 'host'];

  show('game');
  $('friend').hidden = Boolean(session.swarm);
  $('score').hidden = $('drones').hidden = !session.swarm;
  if (session.swarm) { if (before?.phase !== state.phase) drawScore(); } else $('pointer').setAttribute('class', '');
  $('friend-name').textContent = practice ? 'Target' : 'Friend';
  drawHealth($('friend-hp'), theirs.hp);
  drawHealth($('my-hp'), mine.hp);
  const gun = GUNS[mine.gun];
  const wasReloading = before?.players[role].reloading;
  const live = state.phase === 'playing' && !mine.blind;
  gunView.setGun(mine.gun);
  $('game').classList.toggle('has-scope', Boolean(gun.scope));
  $('aim').hidden = !gun.scope;
  if (scoped && (!gun.scope || mine.reloading || mine.blind || state.phase !== 'playing')) setScope(false);
  $('ammo').textContent = mine.ammo;
  $('ammo').classList.toggle('empty', mine.ammo === 0);
  $('ammo-max').textContent = gun.ammo;
  $('reload').textContent = mine.reloading ? 'Loading…' : 'Reload';
  $('flash-count').textContent = mine.flashbangs;
  $('throw').classList.toggle('off', !live || mine.flashbangs === 0);
  $('game').classList.toggle('blind', mine.blind);
  if (mine.blind && !before?.players[role].blind) sounds.ringing();

  const counting = state.phase === 'countdown';
  $('message').classList.toggle('count', counting);
  if (counting) {
    $('message').textContent = state.count;
    if (before?.count !== state.count) sounds.beep();
  } else if (before?.phase === 'countdown') {
    say('GO!');
    sounds.go();
  }
  if (mine.reloading && !wasReloading) { sounds.reload(gun.reloadMs); gunView.reload(gun.reloadMs); }

  if (shooter === role) {
    markHit();
  } else if (shooter) {
    sounds.hurt();
    if (performance.now() - lastHurt > FLASH_GAP_MS) {
      lastHurt = performance.now();
      flash($('hurt'), [{ opacity: 1 }, { opacity: 0 }], 600);
    }
  }

  const over = state.phase === 'over';
  $('result').hidden = !over;
  if (over && before?.phase !== 'over') {
    releaseTrigger();
    // You were just tapping to shoot, so don't let a stray tap press these buttons.
    $('result').inert = true;
    setTimeout(() => { $('result').inert = false; }, 900);
    const won = state.winner === role;
    $('result-text').textContent = won ? 'You win!' : "You're out!";
    $('result-note').hidden = !session.swarm;
    if (session.swarm) {
      const { wave, kills } = session.swarm;
      $('result-note').textContent = `Wave ${wave}. ${kills} ${kills === 1 ? 'drone' : 'drones'} down. ${bestScore(kills)}`;
      $('pointer').setAttribute('class', '');
    }
    (won ? sounds.win : sounds.lose)();
  }
}

function markHit() {
  sounds.hit();
  flash($('hitmark'), [{ opacity: 1 }, { opacity: 0 }], 260);
}

let sayTimer = 0;
function say(text, ms = 600) {
  clearTimeout(sayTimer);
  $('message').textContent = text;
  sayTimer = setTimeout(() => { if (session?.state?.phase !== 'countdown') $('message').textContent = ''; }, ms);
}

function drawHealth(el, hp) {
  el.firstElementChild.style.width = `${hp}%`;
  el.classList.toggle('low', hp <= 35);
  el.setAttribute('aria-valuenow', hp);
}

setInterval(() => {
  if (!session?.state) return;
  const target = session.swarm ? droneInSights(session.swarm, aimNow()) : targetInCrosshair(boxes, performance.now());
  $('game').classList.toggle('locked', Boolean(target));
}, 60);

/* ---------- picking a gun ---------- */

function pickGun(id) {
  myGun = id;
  try { localStorage.gun = id; } catch { /* private mode */ }
  document.querySelectorAll('.guns button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.gun === id));
  if (session?.role === 'guest') session.room?.send({ t: 'gun', gun: id });
}

function setUpGuns() {
  const pictures = gunPictures();
  for (const list of document.querySelectorAll('.guns')) {
    for (const [id, gun] of Object.entries(GUNS)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.gun = id;
      const img = Object.assign(new Image(), { src: pictures[id], alt: '' });
      const name = Object.assign(document.createElement('span'), { textContent: gun.name });
      const note = Object.assign(document.createElement('small'), { textContent: gun.note });
      button.append(img, name, note);
      button.addEventListener('click', () => pickGun(id));
      list.append(button);
    }
  }
  gunView = createGunView($('gun'));
  droneView = createDroneView($('drones'));
  pickGun(myGun);
}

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
$('start').addEventListener('click', async () => {
  unlockSound();
  const me = session;
  if (me.practice && practiceTarget === 'drones') await askForMotion();
  if (session === me) startMatch();
});
document.querySelectorAll('#targets button').forEach((b) => b.addEventListener('click', () => {
  practiceTarget = b.dataset.target;
  document.querySelectorAll('#targets button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  $('lobby-text').textContent = practiceTip();
}));
$('share').addEventListener('click', async () => {
  const url = new URL(`?room=${session.room.code}`, location.href).href;
  try {
    if (navigator.share) await navigator.share({ title: 'Zap Squad', text: 'Play Zap Squad with me!', url });
    else { await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied!'; }
  } catch { /* they closed the share sheet */ }
});
// The whole screen is the trigger, apart from the buttons.
$('game').addEventListener('pointerdown', (e) => {
  if (e.target.closest('button, #result, #turn')) return;
  unlockSound();
  if (finger !== null) return;
  pressTrigger();
  finger = e.pointerId;
});
for (const end of ['pointerup', 'pointercancel']) addEventListener(end, (e) => { if (e.pointerId === finger) releaseTrigger(); });
addEventListener('blur', releaseTrigger);
matchMedia('(orientation: portrait)').addEventListener('change', releaseTrigger);
$('game').addEventListener('contextmenu', (e) => e.preventDefault());
$('throw').addEventListener('click', pressThrow);
$('aim').addEventListener('click', () => { if (session?.state?.phase === 'playing' && !session.state.players[session.role].reloading) setScope(!scoped); });
$('reload').addEventListener('click', pressReload);
$('again').addEventListener('click', () => { if (session) send({ t: 'again' }, startMatch); });
document.querySelectorAll('[data-leave]').forEach((b) => b.addEventListener('click', () => leave()));

$('code').value = cleanCode(new URLSearchParams(location.search).get('room') ?? '');
setUpGuns();
