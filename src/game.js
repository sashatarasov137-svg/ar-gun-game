// The rules of the game. No screen, sound or network code in here.
export const RULES = {
  hp: 100,
  countdownMs: 3000,
  flashbangs: 2,
  fuseMs: 1500,
  blindMs: 3000,
  // Shots may arrive bunched up over the network, so allow some slack.
  gapSlack: 0.5,
};

export const GUNS = {
  pistol: { name: 'Pistol', note: 'Steady. 5 hits wins.', damage: 20, ammo: 12, gapMs: 280, reloadMs: 1300 },
  rifle: { name: 'Rifle', note: 'Hold to fire. 9 hits wins.', damage: 12, ammo: 30, gapMs: 130, reloadMs: 2100, auto: true },
  shotgun: { name: 'Shotgun', note: 'Strong up close, weak far away.', damage: 60, ammo: 6, gapMs: 900, reloadMs: 2600 },
  sniper: { name: 'Sniper', note: 'Use the scope. 2 hits wins.', damage: 70, ammo: 5, gapMs: 1500, reloadMs: 2900, scope: true },
};
export const isGun = (id) => Object.hasOwn(GUNS, id);
export const other = (who) => (who === 'host' ? 'guest' : 'host');

const newPlayer = (gun = 'pistol') => ({
  gun, hp: RULES.hp, ammo: GUNS[gun].ammo, reloadUntil: 0, lastShot: -Infinity,
  flashbangs: RULES.flashbangs, thrown: null, blindUntil: 0,
});

export function createMatch(guns = {}) {
  return { phase: 'lobby', startsAt: 0, winner: null, players: { host: newPlayer(guns.host), guest: newPlayer(guns.guest) } };
}

export function startCountdown(match, now, guns) {
  if (match.phase === 'countdown' || match.phase === 'playing') return false;
  Object.assign(match, createMatch(guns), { phase: 'countdown', startsAt: now + RULES.countdownMs });
  return true;
}

// size: how tall the target looks, 0..1 of the picture. Taller means closer.
export function damageFor(gunId, { size = 0, scoped = false } = {}) {
  const { damage } = GUNS[gunId];
  if (gunId === 'shotgun') return size >= 0.75 ? damage : size >= 0.4 ? damage / 2 : damage / 6;
  if (gunId === 'sniper') return scoped ? damage : damage / 2;
  return damage;
}

// Returns what happened ('ignored', 'miss' or 'hit').
export function fire(match, who, shot, now) {
  const me = match.players[who];
  if (match.phase !== 'playing' || me.reloadUntil || me.blindUntil || me.ammo === 0) return 'ignored';
  if (now - me.lastShot < GUNS[me.gun].gapMs * RULES.gapSlack) return 'ignored';
  me.ammo -= 1;
  me.lastShot = now;
  if (!shot.hit) return 'miss';
  hurt(match, other(who), damageFor(me.gun, shot));
  return 'hit';
}

export function hurt(match, who, damage) {
  if (match.phase !== 'playing') return;
  const target = match.players[who];
  target.hp = Math.max(0, target.hp - damage);
  if (target.hp === 0) {
    match.phase = 'over';
    match.winner = other(who);
  }
}

export function heal(match, who, amount) {
  const p = match.players[who];
  p.hp = Math.min(RULES.hp, p.hp + amount);
}

export function reload(match, who, now) {
  const me = match.players[who];
  if (match.phase !== 'playing' || me.reloadUntil || me.ammo === GUNS[me.gun].ammo) return false;
  me.reloadUntil = now + GUNS[me.gun].reloadMs;
  return true;
}

// onTarget: the thrower had a person on screen.
export function throwFlashbang(match, who, onTarget, now) {
  const me = match.players[who];
  if (match.phase !== 'playing' || me.blindUntil || me.thrown || me.flashbangs === 0) return false;
  me.flashbangs -= 1;
  me.thrown = { popsAt: now + RULES.fuseMs, onTarget };
  return true;
}

export function blind(match, who, now) {
  if (match.phase !== 'playing') return false;
  match.players[who].blindUntil = now + RULES.blindMs;
  return true;
}

// Moves timers forward. Returns the flashbangs that just went off.
export function advance(match, now) {
  const pops = [];
  if (match.phase === 'countdown' && now >= match.startsAt) match.phase = 'playing';
  for (const [who, p] of Object.entries(match.players)) {
    if (p.reloadUntil && now >= p.reloadUntil) {
      p.reloadUntil = 0;
      p.ammo = GUNS[p.gun].ammo;
    }
    if (p.blindUntil && now >= p.blindUntil) p.blindUntil = 0;
    if (p.thrown && now >= p.thrown.popsAt) {
      if (match.phase === 'playing') pops.push({ by: who, onTarget: p.thrown.onTarget });
      p.thrown = null;
    }
  }
  return pops;
}

// The version sent to both phones. No clock times, because phone clocks differ.
export function view(match, now) {
  const show = (p) => ({
    gun: p.gun, hp: p.hp, ammo: p.ammo, flashbangs: p.flashbangs,
    reloading: p.reloadUntil > 0, blind: p.blindUntil > 0,
  });
  return {
    phase: match.phase,
    count: match.phase === 'countdown' ? Math.max(1, Math.ceil((match.startsAt - now) / 1000)) : 0,
    winner: match.winner,
    players: { host: show(match.players.host), guest: show(match.players.guest) },
  };
}
