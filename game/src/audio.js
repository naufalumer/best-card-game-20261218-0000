// audio.js — every sound Lanternfall makes, synthesised with WebAudio.
// No audio files, no network: a card snap is a filtered noise tick, the
// clash is a low drum under a struck bell, and the win is a small arpeggio
// over the same pad that hums under the table.

let ctx = null;
let master = null;
let muted = false;
let padNodes = null;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() { return muted; }

function tone(freq, { type = 'sine', dur = 0.25, gain = 0.2, slideTo = null, delay = 0 } = {}) {
  if (!ensure() || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseTick({ dur = 0.07, gain = 0.16, freq = 2400, delay = 0 } = {}) {
  if (!ensure() || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  deal() { noiseTick({ freq: 1800, gain: 0.1 }); },
  select() { tone(660, { type: 'triangle', dur: 0.09, gain: 0.08 }); },
  play() { noiseTick({ freq: 2600, gain: 0.2 }); tone(220, { type: 'triangle', dur: 0.16, gain: 0.12, slideTo: 330 }); },
  aiPlay() { noiseTick({ freq: 1400, gain: 0.16 }); tone(164, { type: 'triangle', dur: 0.18, gain: 0.1, slideTo: 196 }); },
  burn() { noiseTick({ freq: 900, dur: 0.22, gain: 0.14 }); tone(392, { type: 'sine', dur: 0.3, gain: 0.1, slideTo: 784 }); },
  clash(win) {
    tone(72, { type: 'sine', dur: 0.5, gain: 0.42, slideTo: 44 });
    noiseTick({ freq: 700, dur: 0.18, gain: 0.2 });
    tone(win ? 880 : 311, { type: 'triangle', dur: 0.4, gain: 0.14, delay: 0.05 });
  },
  hurt() { tone(196, { type: 'sawtooth', dur: 0.28, gain: 0.1, slideTo: 98 }); },
  shield() { tone(1046, { type: 'sine', dur: 0.22, gain: 0.1 }); tone(1568, { type: 'sine', dur: 0.3, gain: 0.07, delay: 0.06 }); },
  draw() { noiseTick({ freq: 2000, gain: 0.09 }); noiseTick({ freq: 2400, gain: 0.07, delay: 0.07 }); },
  turn() { tone(523, { type: 'triangle', dur: 0.14, gain: 0.09 }); },
  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) =>
      tone(f, { type: 'triangle', dur: 0.55, gain: 0.16, delay: i * 0.13 }));
    tone(261, { type: 'sine', dur: 1.4, gain: 0.14, delay: 0.1 });
  },
  lose() {
    [392, 349, 311, 261].forEach((f, i) =>
      tone(f, { type: 'triangle', dur: 0.6, gain: 0.14, delay: i * 0.2 }));
  },
};

/** A quiet two-oscillator pad under the table; starts on first interaction. */
export function startPad() {
  if (!ensure() || padNodes) return;
  const g = ctx.createGain();
  g.gain.value = 0.028;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 620;
  const a = ctx.createOscillator(); a.type = 'triangle'; a.frequency.value = 130.81;
  const b = ctx.createOscillator(); b.type = 'sine'; b.frequency.value = 196.0;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 160;
  lfo.connect(lfoGain).connect(filter.frequency);
  a.connect(filter); b.connect(filter);
  filter.connect(g).connect(master);
  a.start(); b.start(); lfo.start();
  padNodes = { a, b, lfo, g };
}
