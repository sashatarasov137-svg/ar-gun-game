// All sounds are made with code, so there are no audio files.
let ctx = null;

// Must be called from a tap: iPhones keep sound off until then.
export function unlockSound() {
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // play even on silent
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

function tone(type, from, to, length, { delay = 0, volume = 0.25 } = {}) {
  if (ctx?.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length);
}

export const sounds = {
  shot: () => tone('sawtooth', 1500, 180, 0.18),
  hit: () => { tone('square', 700, 700, 0.07); tone('square', 1050, 1050, 0.12, { delay: 0.07 }); },
  hurt: () => tone('sawtooth', 240, 50, 0.4, { volume: 0.4 }),
  empty: () => tone('square', 160, 120, 0.06),
  reload: () => { tone('triangle', 300, 600, 0.12); tone('triangle', 500, 1000, 0.15, { delay: 0.9 }); },
  beep: () => tone('sine', 520, 520, 0.15),
  go: () => tone('sine', 1040, 1040, 0.4),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.25, { delay: i * 0.13 })),
  lose: () => [440, 370, 311, 220].forEach((f, i) => tone('triangle', f, f, 0.3, { delay: i * 0.18 })),
};
