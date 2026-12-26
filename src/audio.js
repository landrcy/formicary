// FORMICARY — Organic Soil Foley, Raindrop Plinks & Wooden Kalimba Web Audio Engine

export class ColonyAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.last = {};
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.25;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1.0;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.25, this.ctx.currentTime, 0.03);
    }
  }

  _ok(k, ms) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    const now = performance.now();
    if (now - (this.last[k] || 0) < ms) return false;
    this.last[k] = now;
    return true;
  }

  // Earthy crumbly loam dig sound
  playDig() {
    if (!this._ok('dig', 65) || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 680 + Math.random() * 480;
    bp.Q.value = 1.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 0.6, 0.07);
  }

  // Soft pheromone scent mist puff
  playScent(alarm = false) {
    if (!this._ok('scent', 90)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const f = alarm ? 440 : 620;
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(alarm ? 320 : 880, t + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  // Warm African thumb-piano / wooden kalimba note (G Major pentatonic)
  playKalimba(noteIdx = 0, vol = 0.12) {
    if (!this._ok('kal_' + noteIdx, 70)) return;
    const scale = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0];
    const freq = scale[((noteIdx % scale.length) + scale.length) % scale.length];
    const t = this.ctx.currentTime;
    [1, 2.95].forEach((ratio, h) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * ratio, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(h === 0 ? vol : vol * 0.25, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0008, t + (h === 0 ? 0.36 : 0.09));
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playMilestone() {
    if (!this._ok('mile', 300)) return;
    [0, 2, 3, 5].forEach((n, idx) => {
      setTimeout(() => this.playKalimba(n, 0.13), idx * 95);
    });
  }

  playBite() {
    if (!this._ok('bite', 140)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.065);
  }
}
