// audio.js: every sound is synthesised with WebAudio — no audio files.
// Short oscillator/noise recipes cover pickups, boosts, spins, the countdown
// and the fanfare; a tiny step sequencer loops a pentatonic pluck melody
// (a nod to gamelan) over a soft bass while racing. Browsers require a user
// gesture first, so unlock() is called from the first key/pointer event and
// everything silently no-ops until then. M toggles mute.

'use strict';

(function () {
  let ctx = null;
  let master = null;
  let musicGain = null;
  let muted = false;
  let musicTimer = null;
  let step = 0;
  let engineOsc = null;
  let engineGain = null;

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.5;
    musicGain.connect(master);
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.9;
    return muted;
  }
  function isMuted() { return muted; }

  // One enveloped oscillator note — the atom every effect is built from.
  function tone(freq, dur, type, vol, slideTo, when) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.2, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  // Filtered noise burst for whooshes, bursts and tyre squeal colour.
  function noise(dur, vol, freqFrom, freqTo, when) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (when || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(freqFrom, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start(t0);
  }

  // Named effects the race layer triggers by event type.
  const sfx = {
    pickup() { tone(880, 0.12, 'triangle', 0.22); tone(1318, 0.18, 'triangle', 0.22, null, 0.07); },
    boost() { noise(0.55, 0.30, 400, 2400); tone(220, 0.5, 'sawtooth', 0.10, 660); },
    pad() { noise(0.4, 0.24, 600, 2800); },
    driftBoost() { noise(0.35, 0.22, 900, 2600); tone(523, 0.25, 'square', 0.08, 1046); },
    shieldUp() { tone(392, 0.3, 'sine', 0.22, 784); tone(1175, 0.35, 'sine', 0.12, null, 0.08); },
    peelDrop() { tone(660, 0.16, 'sine', 0.16, 330); },
    launch() { noise(0.7, 0.26, 1200, 3800); tone(440, 0.6, 'sawtooth', 0.07, 1760); },
    burst() { noise(0.45, 0.34, 1800, 220); tone(156, 0.4, 'triangle', 0.25, 60); },
    spin() { tone(740, 0.7, 'square', 0.13, 140); noise(0.5, 0.18, 1600, 300); },
    blocked() { tone(1180, 0.18, 'triangle', 0.24); tone(790, 0.24, 'triangle', 0.18, null, 0.05); },
    bump() { tone(120, 0.12, 'sine', 0.20, 70); },
    countBeep() { tone(587, 0.16, 'square', 0.16); },
    goBeep() { tone(1175, 0.5, 'square', 0.20); },
    lap() { tone(784, 0.14, 'triangle', 0.2); tone(1046, 0.22, 'triangle', 0.2, null, 0.1); },
    fanfare() {
      [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
        tone(f, 0.34, 'triangle', 0.24, null, i * 0.16));
      noise(0.8, 0.12, 3000, 5000, 0.1);
    },
  };

  // --- Music: 16-step pentatonic pluck loop + soft bass -------------------
  // Slendro-flavoured scale (roughly): C D E G A. 0 = rest.
  const MELODY = [523, 0, 587, 659, 0, 784, 659, 587,
                  523, 0, 587, 880, 784, 659, 587, 0];
  const BASS = [131, 0, 0, 196, 0, 0, 147, 0, 131, 0, 0, 196, 0, 220, 196, 0];

  function pluck(freq, dur, vol, dest) {
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(dest);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
    // A faint octave shimmer, like a metallophone's ring.
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.value = freq * 2.01;
    gain2.gain.setValueAtTime(vol * 0.35, t0);
    gain2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 1.6);
    osc2.connect(gain2); gain2.connect(dest);
    osc2.start(t0); osc2.stop(t0 + dur * 1.6 + 0.05);
  }

  function startMusic() {
    if (!ctx || musicTimer) return;
    step = 0;
    musicTimer = setInterval(() => {
      if (!ctx || muted) { step++; return; }
      const m = MELODY[step % 16];
      const b = BASS[step % 16];
      if (m) pluck(m, 0.42, 0.16, musicGain);
      if (b) pluck(b, 0.6, 0.20, musicGain);
      if (step % 4 === 2) noise(0.05, 0.03, 6000, 7000); // soft shaker tick
      step++;
    }, 215);
  }
  function stopMusic() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  // --- Engine hum: one sawtooth whose pitch follows the player's speed ----
  function setEngine(speedRatio, running) {
    if (!ctx) return;
    if (!engineOsc) {
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter); filter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
    }
    const target = running ? 0.035 + speedRatio * 0.03 : 0;
    engineGain.gain.setTargetAtTime(muted ? 0 : target, ctx.currentTime, 0.09);
    engineOsc.frequency.setTargetAtTime(
      62 + speedRatio * 165, ctx.currentTime, 0.06);
  }

  PM.audio = { unlock, toggleMute, isMuted, sfx, startMusic, stopMusic, setEngine };
})();
