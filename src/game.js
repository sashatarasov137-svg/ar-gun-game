// The rules of the game. No screen, sound or network code in here.
export const RULES = {
  hp: 5,
  ammo: 10,
  reloadMs: 1500,
  // A little shorter than the button's own cooldown, to forgive network jitter.
  minShotGapMs: 250,
  countdownMs: 3000,
};

const other = (who) => (who === 'host' ? 'guest' : 'host');
const newPlayer = () => ({ hp: RULES.hp, ammo: RULES.ammo, reloadUntil: 0, lastShot: -Infinity });

export function createMatch() {
  return { phase: 'lobby', startsAt: 0, winner: null, players: { host: newPlayer(), guest: newPlayer() } };
}

export function startCountdown(match, now) {
  if (match.phase === 'countdown' || match.phase === 'playing') return false;
  Object.assign(match, createMatch(), { phase: 'countdown', startsAt: now + RULES.countdownMs });
  return true;
}

// Returns what happened ('ignored', 'miss' or 'hit').
export function fire(match, who, onTarget, now) {
  const me = match.players[who];
  if (match.phase !== 'playing' || me.reloadUntil || me.ammo === 0) return 'ignored';
  if (now - me.lastShot < RULES.minShotGapMs) return 'ignored';
  me.ammo -= 1;
  me.lastShot = now;
  if (!onTarget) return 'miss';
  const target = match.players[other(who)];
  target.hp -= 1;
  if (target.hp === 0) {
    match.phase = 'over';
    match.winner = who;
  }
  return 'hit';
}

export function reload(match, who, now) {
  const me = match.players[who];
  if (match.phase !== 'playing' || me.reloadUntil || me.ammo === RULES.ammo) return false;
  me.reloadUntil = now + RULES.reloadMs;
  return true;
}

// Moves timers forward.
export function advance(match, now) {
  if (match.phase === 'countdown' && now >= match.startsAt) match.phase = 'playing';
  for (const p of Object.values(match.players)) {
    if (p.reloadUntil && now >= p.reloadUntil) {
      p.reloadUntil = 0;
      p.ammo = RULES.ammo;
    }
  }
}

// The version sent to both phones. No clock times, because phone clocks differ.
export function view(match, now) {
  const show = (p) => ({ hp: p.hp, ammo: p.ammo, reloading: p.reloadUntil > 0 });
  return {
    phase: match.phase,
    count: match.phase === 'countdown' ? Math.max(1, Math.ceil((match.startsAt - now) / 1000)) : 0,
    winner: match.winner,
    players: { host: show(match.players.host), guest: show(match.players.guest) },
  };
}
