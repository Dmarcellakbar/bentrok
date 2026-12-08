// Synthesised sound effects (no audio files needed).
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  _noise(dur, type, freq, gain) {
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur);
  }

  _thump(f0, f1, dur, gain) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur);
  }

  play(type, heavy) {
    if (!this.ctx || this.muted) return;
    switch (type) {
      case 'hit': case 'counter': case 'throw':
        this._noise(heavy ? 0.18 : 0.1, 'bandpass', heavy ? 900 : 1500, heavy ? 1.2 : 0.8);
        this._thump(heavy ? 160 : 220, 50, heavy ? 0.22 : 0.12, heavy ? 1.0 : 0.7);
        if (type === 'counter') this._thump(900, 400, 0.15, 0.25);
        break;
      case 'block':
        this._noise(0.06, 'highpass', 2500, 0.5);
        this._thump(500, 300, 0.05, 0.3);
        break;
      case 'thud':
        this._thump(90, 35, 0.25, 0.9);
        this._noise(0.15, 'lowpass', 400, 0.6);
        break;
      case 'ko':
        this._thump(120, 30, 0.8, 1.2);
        this._noise(0.6, 'lowpass', 1200, 0.9);
        break;
      case 'shoot':
        this._noise(0.12, 'bandpass', 3000, 0.4);
        this._thump(700, 200, 0.12, 0.25);
        break;
      case 'magic':
        this._thump(300, 1200, 0.35, 0.3);
        this._noise(0.4, 'bandpass', 2000, 0.3);
        break;
      case 'ult':
        this._thump(110, 880, 0.6, 0.5);
        this._thump(220, 1760, 0.6, 0.2);
        this._noise(0.7, 'bandpass', 1500, 0.35);
        break;
      case 'boom':
        this._thump(80, 25, 0.9, 1.4);
        this._noise(0.8, 'lowpass', 900, 1.0);
        break;
      case 'bell':
        this._thump(880, 870, 0.6, 0.3);
        this._thump(1320, 1310, 0.4, 0.15);
        break;
    }
  }
}
