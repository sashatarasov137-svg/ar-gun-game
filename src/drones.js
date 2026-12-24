// Drone practice rules. No screen or sound code in here.
// Directions are in degrees: az is left/right (0 = where you faced at the start), el is up/down.
export const DRONES = {
  hp: 40, damage: 8, chargeMs: 1400, stunMs: 4000, restMs: 2500, healPerWave: 20, most: 6, fallMs: 900,
  radius: 0.35, // meters
};
const RAD = Math.PI / 180;

export const direction = ({ az, el }) => [
  Math.cos(el * RAD) * Math.sin(az * RAD), Math.sin(el * RAD), -Math.cos(el * RAD) * Math.cos(az * RAD),
];
const angleBetween = (a, b) => {
  const [p, q] = [direction(a), direction(b)];
  return Math.acos(Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) / RAD;
};
export const alive = (d) => d.hp > 0;

// still: the phone has no motion sensors, so drones must fly past the crosshair by themselves.
export function createSwarm({ still = false, random = Math.random } = {}) {
  return { still, random, wave: 0, kills: 0, drones: [], restMs: 600, nextId: 1 };
}

function newDrone(s) {
  const between = (a, b) => a + s.random() * (b - a);
  const spread = Math.min(100, 20 + s.wave * 12);
  const d = {
    id: s.nextId++, hp: DRONES.hp, dist: between(3, 6.5), age: between(0, 9000), charge: 0, stun: 0, fallen: 0,
    midAz: s.still ? between(-5, 5) : between(-spread, spread), midEl: s.still ? between(-1, 1) : between(-4, 20),
    swingAz: s.still ? between(10, 16) : between(3, 9), swingEl: s.still ? 1.5 : between(1, 4),
    pace: between(0.6, 1.1), wait: between(2500, 5500), az: 0, el: 0,
  };
  hover(d);
  return d;
}

function hover(d) {
  const t = (d.age / 1000) * d.pace;
  d.az = d.midAz + Math.sin(t) * d.swingAz;
  d.el = d.midEl + Math.sin(t * 1.7) * d.swingEl;
}

// Moves everything on by `ms`. Returns what happened: wave, charge or shot.
export function stepSwarm(s, ms) {
  const events = [];
  for (const d of s.drones) {
    if (!alive(d)) { d.fallen += ms; continue; }
    if (d.stun > 0) { d.stun -= ms; continue; }
    d.age += ms;
    hover(d);
    if (d.charge > 0) {
      d.charge -= ms;
      if (d.charge <= 0) {
        d.charge = 0;
        d.wait = Math.max(1800, 3000 + s.random() * 3000 - s.wave * 150);
        events.push({ t: 'shot', id: d.id });
      }
    } else if ((d.wait -= ms) <= 0) {
      d.charge = DRONES.chargeMs;
      events.push({ t: 'charge', id: d.id });
    }
  }
  s.drones = s.drones.filter((d) => d.fallen < DRONES.fallMs);
  if (!s.drones.some(alive) && (s.restMs -= ms) <= 0) {
    s.wave += 1;
    s.restMs = DRONES.restMs;
    s.drones.push(...Array.from({ length: Math.min(DRONES.most, s.wave + 1) }, () => newDrone(s)));
    events.push({ t: 'wave', wave: s.wave });
  }
  return events;
}

// The drone under the crosshair (the closest one), or null. wide: a shotgun forgives more.
export function droneInSights(s, aim, wide = 1) {
  const near = s.drones.filter((d) => {
    const size = Math.max(2.5, Math.atan(DRONES.radius / d.dist) / RAD) * wide;
    return alive(d) && angleBetween(aim, d) <= size;
  });
  return near.sort((a, b) => a.dist - b.dist)[0] ?? null;
}

// How big a person would look at that distance, so the shotgun weakens the same way.
export const sizeAt = (dist) => (dist < 4 ? 0.9 : dist < 5.5 ? 0.5 : 0.2);

// Returns true if that shot brought it down.
export function hitDrone(s, drone, damage) {
  drone.hp = Math.max(0, drone.hp - damage);
  if (alive(drone)) return false;
  drone.charge = 0;
  s.kills += 1;
  return true;
}

export function stunDrones(drones) {
  for (const d of drones) { d.stun = DRONES.stunMs; d.charge = 0; }
}
