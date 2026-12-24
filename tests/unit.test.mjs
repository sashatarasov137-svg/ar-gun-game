import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, GUNS, createMatch, startCountdown, fire, reload, advance, view, throwFlashbang, blind, damageFor } from '../src/game.js';
import { targetInCrosshair, personOnScreen, remember } from '../src/aim.js';
import { makeCode, cleanCode, LETTERS, CODE_LENGTH } from '../src/net.js';

const HIT = { hit: true }, MISS = { hit: false };
const playing = (guns) => {
  const m = createMatch();
  startCountdown(m, 0, guns);
  advance(m, 3000);
  return m;
};

test('countdown goes 3, 2, 1, play', () => {
  const m = createMatch();
  startCountdown(m, 0);
  assert.deepEqual([0, 1000, 2000].map((t) => view(m, t).count), [3, 2, 1]);
  assert.equal(fire(m, 'host', HIT, 100), 'ignored');
  advance(m, 2999);
  assert.equal(m.phase, 'countdown');
  advance(m, 3000);
  assert.equal(m.phase, 'playing');
});

test('each gun needs the promised number of hits', () => {
  const need = (gun, shot) => {
    const m = playing({ host: gun });
    let n = 0;
    for (let t = 4000; m.phase === 'playing'; t += 5000) { reload(m, 'host', t); advance(m, t + 3000); if (fire(m, 'host', shot, t + 3500) === 'hit') n++; }
    assert.equal(m.winner, 'host');
    assert.equal(m.players.guest.hp, 0);
    return n;
  };
  assert.equal(need('pistol', HIT), 5);
  assert.equal(need('rifle', HIT), 9);
  assert.equal(need('shotgun', { hit: true, size: 0.9 }), 2);
  assert.equal(need('shotgun', { hit: true, size: 0.2 }), 10);
  assert.equal(need('sniper', { hit: true, scoped: true }), 2);
  assert.equal(need('sniper', HIT), 3);
  assert.equal(damageFor('shotgun', { size: 0.5 }), 30);
});

test('a miss costs ammo but no health, and shots after the end do nothing', () => {
  const m = playing();
  assert.equal(fire(m, 'host', MISS, 4000), 'miss');
  assert.equal(m.players.host.ammo, 11);
  assert.equal(m.players.guest.hp, 100);
  for (let i = 0; i < 5; i++) fire(m, 'guest', HIT, 5000 + i * 400);
  assert.equal(m.winner, 'guest');
  assert.equal(fire(m, 'host', HIT, 9000), 'ignored');
});

test('an empty gun must be reloaded, and cannot fire while reloading', () => {
  const m = playing({ host: 'sniper' });
  for (let i = 0; i < 5; i++) assert.equal(fire(m, 'host', MISS, 4000 + i * 1500), 'miss');
  assert.equal(fire(m, 'host', HIT, 20000), 'ignored');
  assert.equal(reload(m, 'host', 20000), true);
  assert.equal(reload(m, 'host', 20100), false);
  assert.equal(fire(m, 'host', HIT, 20500), 'ignored');
  advance(m, 20000 + GUNS.sniper.reloadMs);
  assert.equal(m.players.host.ammo, 5);
  assert.equal(reload(m, 'host', 24000), false, 'already full');
});

test('cannot fire faster than the gun allows', () => {
  const m = playing({ host: 'shotgun' });
  fire(m, 'host', MISS, 4000);
  assert.equal(fire(m, 'host', MISS, 4300), 'ignored');
  assert.equal(fire(m, 'host', MISS, 4900), 'miss');
});

test('flashbang pops after the fuse, once, and there are two', () => {
  const m = playing();
  assert.equal(throwFlashbang(m, 'host', true, 4000), true);
  assert.equal(throwFlashbang(m, 'host', true, 4100), false, 'one at a time');
  assert.deepEqual(advance(m, 5499), []);
  assert.deepEqual(advance(m, 5500), [{ by: 'host', onTarget: true }]);
  assert.deepEqual(advance(m, 5600), []);
  assert.equal(throwFlashbang(m, 'host', false, 6000), true);
  assert.deepEqual(advance(m, 7500), [{ by: 'host', onTarget: false }]);
  assert.equal(throwFlashbang(m, 'host', true, 8000), false, 'none left');
});

test('blinded players cannot shoot or throw until it wears off', () => {
  const m = playing();
  blind(m, 'guest', 4000);
  assert.equal(view(m, 4000).players.guest.blind, true);
  assert.equal(fire(m, 'guest', HIT, 5000), 'ignored');
  assert.equal(throwFlashbang(m, 'guest', true, 5000), false);
  assert.equal(fire(m, 'host', HIT, 5000), 'hit');
  advance(m, 4000 + RULES.blindMs);
  assert.equal(fire(m, 'guest', HIT, 7100), 'hit');
});

test('a flashbang in the air when the match ends does nothing', () => {
  const m = playing();
  throwFlashbang(m, 'guest', true, 5900);
  for (let i = 0; i < 5; i++) fire(m, 'host', HIT, 4000 + i * 400);
  assert.deepEqual(advance(m, 9000), []);
  assert.equal(blind(m, 'host', 9000), false);
});

test('rematch resets everything and takes new guns, but not mid-match', () => {
  const m = playing();
  assert.equal(startCountdown(m, 3500), false);
  throwFlashbang(m, 'host', true, 3600);
  for (let i = 0; i < 5; i++) fire(m, 'host', HIT, 4000 + i * 400);
  assert.equal(startCountdown(m, 9000, { host: 'rifle', guest: 'shotgun' }), true);
  assert.equal(m.winner, null);
  assert.equal(m.players.guest.hp, 100);
  assert.equal(m.players.host.ammo, 30);
  assert.equal(m.players.host.flashbangs, 2);
  assert.equal(m.players.guest.gun, 'shotgun');
});

const at = 1000;
test('crosshair hits a person in the middle only', () => {
  const aim = (x, y, w, h, when = at) => Boolean(targetInCrosshair([{ x, y, w, h, at: when }], at));
  assert.equal(targetInCrosshair([], at), null);
  assert.equal(aim(0.3, 0.1, 0.4, 0.8), true);
  assert.equal(aim(0.6, 0.1, 0.3, 0.8), false);
  assert.equal(aim(0.3, 0.6, 0.4, 0.3), false);
  assert.equal(aim(0.49, 0.1, 0.4, 0.8), false, 'just the edge of the box');
  assert.equal(aim(0.3, 0.1, 0.4, 0.8, 100), false, 'old sighting');
});

test('a flashbang is only seen if the person is really on screen', () => {
  const same = { videoAspect: 0.5, screenAspect: 0.5 };
  const wide = { videoAspect: 16 / 9, screenAspect: 0.5 }; // only the middle 28% shows
  const person = (x) => [{ x, y: 0.2, w: 0.2, h: 0.6, at }];
  assert.ok(personOnScreen(person(0.05), at, same));
  assert.equal(personOnScreen(person(0.05), at, wide), null, 'cropped off the side');
  assert.ok(personOnScreen(person(0.4), at, wide));
  assert.equal(personOnScreen(person(0.05), at, { ...same, zoom: 3 }), null, 'outside the scope');
  assert.equal(personOnScreen(person(0.4), at + 600, same), null, 'looked away a while ago');
});

test('people are remembered for a moment when the spotter blinks', () => {
  const old = [{ at }];
  assert.equal(remember(old, [], at + 200).length, 1);
  assert.equal(remember(old, [], at + 300).length, 0);
  assert.deepEqual(remember(old, [{ at: 1100 }], 1100), [{ at: 1100 }]);
});

test('room codes are easy to read and typed codes get tidied', () => {
  const code = makeCode();
  assert.equal(code.length, CODE_LENGTH);
  assert.ok([...code].every((c) => LETTERS.includes(c)));
  assert.equal(cleanCode(' ab-c 2d9 '), 'ABC2D');
});
