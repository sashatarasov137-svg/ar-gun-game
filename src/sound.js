// All sounds are made with code, so there are no audio files.
let ctx = null;
let noise = null;

// Must be called from a tap: iPhones keep sound off until then.
export function unlockSound() {
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // play even on silent
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
}

function fade(volume, t, length) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  gain.connect(ctx.destination);
  return gain;
}

function tone(type, from, to, length, { delay = 0, volume = 0.25 } = {}) {
  if (ctx?.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  osc.connect(fade(volume, t, length));
  osc.start(t);
  osc.stop(t + length);
}

// A burst of hiss that gets duller as it fades, like a real bang.
function burst(from, to, length, { delay = 0, volume = 0.5, type = 'lowpass' } = {}) {
  if (ctx?.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  src.buffer = noise;
  filter.type = type;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + length);
  src.connect(filter).connect(fade(volume, t, length));
  src.start(t, Math.random());
  src.stop(t + length);
}
const click = (delay, pitch = 2500) => burst(pitch, pitch * 0.6, 0.05, { delay, volume: 0.35, type: 'bandpass' });

const shots = {
  pistol: () => { burst(7000, 300, 0.22, { volume: 0.6 }); tone('sine', 190, 50, 0.12, { volume: 0.5 }); },
  rifle: () => { burst(8000, 500, 0.14, { volume: 0.45 }); tone('sine', 160, 60, 0.08, { volume: 0.4 }); },
  shotgun: () => { burst(5000, 120, 0.5, { volume: 0.8 }); tone('sine', 130, 35, 0.25, { volume: 0.7 }); click(0.45, 1500); click(0.6, 2000); },
  sniper: () => { burst(9000, 150, 0.8, { volume: 0.8 }); tone('sine', 150, 30, 0.3, { volume: 0.7 }); click(0.75, 1800); click(1, 2300); },
};

export const sounds = {
  shot: (gun) => shots[gun](),
  hit: () => tone('triangle', 1900, 1500, 0.07, { volume: 0.4 }),
  hurt: () => { burst(700, 100, 0.2, { volume: 0.7 }); tone('sine', 110, 45, 0.25, { volume: 0.6 }); },
  empty: () => click(0, 3200),
  reload: (ms) => { click(0.1, 1600); click((ms / 1000) * 0.55, 1300); click(ms / 1000 - 0.15, 2400); click(ms / 1000 - 0.05, 3000); },
  thrown: () => { click(0, 3500); [0.5, 0.75, 0.9].forEach((d, i) => tone('triangle', 2600, 2200, 0.09, { delay: d, volume: 0.25 - i * 0.07 })); },
  bang: () => { burst(9000, 80, 0.9, { volume: 0.9 }); tone('sine', 120, 30, 0.4, { volume: 0.8 }); },
  ringing: () => tone('sine', 3400, 3300, 3, { volume: 0.12 }),
  droneCharge: () => tone('sawtooth', 300, 1400, 1.4, { volume: 0.05 }),
  droneShot: () => { burst(6000, 700, 0.12, { volume: 0.35 }); tone('square', 900, 200, 0.1, { volume: 0.12 }); },
  droneDown: () => { burst(3000, 90, 0.6, { volume: 0.6 }); tone('sawtooth', 500, 60, 0.7, { volume: 0.12 }); },
  beep: () => tone('sine', 520, 520, 0.15),
  go: () => tone('sine', 1040, 1040, 0.4),
  win: () => [392, 523, 659].forEach((f, i) => tone('triangle', f, f, 0.35, { delay: 0.4 + i * 0.16 })),
  lose: () => [330, 262, 196].forEach((f, i) => tone('triangle', f, f, 0.4, { delay: 0.4 + i * 0.22 })),
};
