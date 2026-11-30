// Emberfall Vale — synthesized sound effects.
// One clear job: every sound is built with WebAudio, no audio files.
'use strict';

const Sfx = {
  ctx: null,
  master: null,
  enabled: true,
  crackleTimer: 0,

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    } catch (err) {
      this.ctx = null;
    }
  },

  // A short oscillator blip with pitch glide and decay.
  blip(freqFrom, freqTo, duration, type, volume) {
    if (!this.ctx || !this.enabled) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freqFrom, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), now + duration);
      gain.gain.setValueAtTime(volume || 0.5, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch (err) {
      /* audio is best-effort */
    }
  },

  // A burst of filtered noise (chop, crackle, hit).
  noiseBurst(duration, filterFreq, volume) {
    if (!this.ctx || !this.enabled) return;
    try {
      const now = this.ctx.currentTime;
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq || 1200;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume || 0.5, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start(now);
    } catch (err) {
      /* audio is best-effort */
    }
  },

  swing() {
    this.noiseBurst(0.12, 2400, 0.25);
  },
  thock() {
    this.noiseBurst(0.09, 900, 0.6);
    this.blip(180, 90, 0.08, 'triangle', 0.4);
  },
  pickup() {
    this.blip(620, 940, 0.09, 'sine', 0.45);
  },
  craft() {
    this.blip(320, 320, 0.07, 'square', 0.25);
    setTimeout(() => this.blip(420, 420, 0.07, 'square', 0.25), 90);
    setTimeout(() => this.blip(520, 640, 0.1, 'square', 0.25), 180);
  },
  eat() {
    this.noiseBurst(0.08, 700, 0.4);
    setTimeout(() => this.noiseBurst(0.08, 600, 0.35), 110);
  },
  hurt() {
    this.blip(220, 70, 0.22, 'sawtooth', 0.5);
    this.noiseBurst(0.15, 500, 0.4);
  },
  wolfBite() {
    this.noiseBurst(0.12, 1500, 0.5);
  },
  growl() {
    this.blip(95, 60, 0.5, 'sawtooth', 0.35);
  },
  howl() {
    this.blip(420, 700, 0.9, 'sine', 0.28);
    setTimeout(() => this.blip(660, 520, 0.7, 'sine', 0.2), 850);
  },
  chime() {
    this.blip(660, 660, 0.25, 'sine', 0.3);
    setTimeout(() => this.blip(880, 880, 0.35, 'sine', 0.3), 160);
  },
  nightfall() {
    this.blip(330, 180, 0.8, 'triangle', 0.3);
  },
  denied() {
    this.blip(160, 110, 0.14, 'square', 0.3);
  },
  uiClick() {
    this.blip(500, 700, 0.06, 'sine', 0.3);
  },
  wolfDie() {
    this.blip(300, 60, 0.4, 'sawtooth', 0.4);
  },

  // Random fire pops while the player stands near a lit campfire.
  crackleTick(dt, nearFire) {
    if (!this.ctx || !this.enabled || !nearFire) return;
    this.crackleTimer -= dt;
    if (this.crackleTimer <= 0) {
      this.crackleTimer = 0.08 + Math.random() * 0.25;
      this.noiseBurst(0.05, 1800 + Math.random() * 1500, 0.12 + Math.random() * 0.12);
    }
  },
};
