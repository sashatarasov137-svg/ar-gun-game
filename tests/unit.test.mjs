import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, createMatch, startCountdown, fire, reload, advance, view } from '../src/game.js';
import { personInCrosshair } from '../src/aim.js';
import { makeCode, cleanCode, LETTERS, CODE_LENGTH } from '../src/net.js';

const playing = () => {
  const m = createMatch();
  startCountdown(m, 0);
  advance(m, 3000);
  return m;
};

test('countdown goes 3, 2, 1, play', () => {
  const m = createMatch();
  startCountdown(m, 0);
  assert.deepEqual([0, 1000, 2000].map((t) => view(m, t).count), [3, 2, 1]);
  assert.equal(fire(m, 'host', true, 100), 'ignored');
  advance(m, 2999);
  assert.equal(m.phase, 'countdown');
  advance(m, 3000);
  assert.equal(m.phase, 'playing');
});

test('five hits wins, and shots after that do nothing', () => {
  const m = playing();
  for (let i = 0; i < 5; i++) assert.equal(fire(m, 'guest', true, 4000 + i * 400), 'hit');
  assert.equal(m.phase, 'over');
  assert.equal(m.winner, 'guest');
  assert.equal(m.players.host.hp, 0);
  assert.equal(fire(m, 'host', true, 9000), 'ignored');
});

test('a miss costs ammo but no health', () => {
  const m = playing();
  assert.equal(fire(m, 'host', false, 4000), 'miss');
  assert.equal(m.players.host.ammo, 9);
  assert.equal(m.players.guest.hp, 5);
});

test('ten shots, then you must reload, and cannot fire while reloading', () => {
  const m = playing();
  for (let i = 0; i < 10; i++) assert.equal(fire(m, 'host', false, 4000 + i * 400), 'miss');
  assert.equal(fire(m, 'host', true, 9000), 'ignored');
  assert.equal(reload(m, 'host', 9000), true);
  assert.equal(reload(m, 'host', 9100), false);
  assert.equal(fire(m, 'host', true, 9500), 'ignored');
  advance(m, 9000 + RULES.reloadMs);
  assert.equal(m.players.host.ammo, 10);
  assert.equal(fire(m, 'host', true, 11000), 'hit');
});

test('cannot fire faster than the limit or reload when full', () => {
  const m = playing();
  assert.equal(reload(m, 'host', 3500), false);
  fire(m, 'host', true, 4000);
  assert.equal(fire(m, 'host', true, 4100), 'ignored');
  assert.equal(m.players.guest.hp, 4);
});

test('rematch resets everything, but not in the middle of a match', () => {
  const m = playing();
  assert.equal(startCountdown(m, 3500), false);
  for (let i = 0; i < 5; i++) fire(m, 'host', true, 4000 + i * 400);
  assert.equal(startCountdown(m, 9000), true);
  assert.equal(m.winner, null);
  assert.equal(m.players.guest.hp, 5);
  assert.equal(m.players.host.ammo, 10);
});

test('crosshair hits a person in the middle only', () => {
  const box = (x, y, w, h, at = 1000) => [{ x, y, w, h, at }];
  assert.equal(personInCrosshair([], 1000), false);
  assert.equal(personInCrosshair(box(0.3, 0.1, 0.4, 0.8), 1000), true);
  assert.equal(personInCrosshair(box(0.6, 0.1, 0.3, 0.8), 1000), false);
  assert.equal(personInCrosshair(box(0.3, 0.6, 0.4, 0.3), 1000), false);
  assert.equal(personInCrosshair(box(0.49, 0.1, 0.4, 0.8), 1000), false, 'just the edge of the box');
  assert.equal(personInCrosshair(box(0.3, 0.1, 0.4, 0.8, 100), 1000), false, 'old sighting');
});

test('room codes are easy to read and typed codes get tidied', () => {
  const code = makeCode();
  assert.equal(code.length, CODE_LENGTH);
  assert.ok([...code].every((c) => LETTERS.includes(c)));
  assert.equal(cleanCode(' ab-c 2d9 '), 'ABC2D');
});
