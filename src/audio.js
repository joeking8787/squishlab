// All sound: unlocks on the first touch, synthesises squishes and pops with Web Audio.
// Every number comes from "sounds" in slimes.json. A slime may name sample files
// ("samples": { "poke": "./sounds/x.m4a" }) and those play in place of the synth.
export class Audio {
  constructor(presets, on) {
    this.presets = presets;
    this.on = on;
    this.samples = new Map();
    this.speed = 0;
    this.voices = []; // when each sounding crunch grain ends
  }

  // Call from every pointerdown and pointerup: iPad Safari may only allow sound on the lift.
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* optional */ }
      this.ctx = new Ctx();
      this.build();
      if (this.slime) this.setSlime(this.slime);
    }
    if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {});
  }

  build() {
    const c = this.ctx;
    this.out = c.createGain();
    this.out.gain.value = this.on ? 1 : 0;
    const limiter = c.createDynamicsCompressor(); // keeps many fingers from clipping
    this.out.connect(limiter).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.hiss = c.createBufferSource();
    this.hiss.buffer = this.noise;
    this.hiss.loop = true;
    this.hissBand = c.createBiquadFilter();
    this.hissBand.type = 'bandpass';
    this.hissGain = c.createGain();
    this.hissGain.gain.value = 0;
    this.hiss.connect(this.hissBand).connect(this.hissGain).connect(this.out);
    this.hiss.start();
  }

  setOn(on) {
    this.on = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.02);
  }

  setSlime(slime) {
    this.slime = slime;
    this.preset = this.presets[slime.sound];
    if (!this.ctx) return;
    this.hissBand.Q.value = this.preset.drag.q;
    for (const url of Object.values(slime.samples || {})) this.loadSample(url);
  }

  async loadSample(url) {
    if (this.samples.has(url)) return;
    this.samples.set(url, null);
    try {
      const bytes = await (await fetch(url)).arrayBuffer();
      this.samples.set(url, await this.ctx.decodeAudioData(bytes));
    } catch { /* the synth keeps playing instead */ }
  }

  ready() { return this.ctx && this.on && this.preset; }

  playSample(action, level) {
    const buffer = this.samples.get(this.slime.samples?.[action]);
    if (!buffer) return false;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    gain.gain.value = level;
    src.connect(gain).connect(this.out);
    src.start();
    return true;
  }

  poke(strength = 1) {
    if (this.ready() && !this.playSample('poke', strength)) this.squelch(this.preset.poke, strength);
  }

  squish(fingers = 2) {
    const level = 0.8 + 0.1 * Math.min(fingers, 5);
    if (this.ready() && !this.playSample('squish', level)) this.squelch(this.preset.squish, level);
  }

  // A filtered noise burst whose pitch slides, plus a low thump underneath.
  squelch(p, level) {
    const c = this.ctx, t = c.currentTime, vary = 0.88 + Math.random() * 0.24;
    const src = c.createBufferSource(), band = c.createBiquadFilter(), gain = c.createGain();
    src.buffer = this.noise;
    band.type = 'bandpass';
    band.Q.value = p.q;
    band.frequency.setValueAtTime(p.freq * vary, t);
    band.frequency.exponentialRampToValueAtTime(p.freq * vary * p.sweep, t + p.decay);
    this.fade(gain.gain, p.gain * level, p.decay, t);
    src.connect(band).connect(gain).connect(this.out);
    src.start(t, Math.random() * 1.5, p.decay + 0.1);
    this.tone(p.thump * vary, p.thump * vary * 0.5, p.thumpGain * level, Math.max(0.09, p.decay * 0.7), t);
  }

  pop() {
    if (!this.ready() || this.playSample('pop', 1)) return;
    const p = this.preset.pop, pitch = p.freq * (0.8 + Math.random() * 0.5);
    this.tone(pitch, pitch * p.sweep, p.gain, p.decay, this.ctx.currentTime);
  }

  // Beads crackling: one tiny dry noise burst per crunch, hardest first, up to the voice cap.
  crunch(events) {
    const g = this.preset?.grain;
    if (!events.length || !g || !this.ready()) return;
    const c = this.ctx, now = c.currentTime;
    this.voices = this.voices.filter((end) => end > now);
    const hardest = [...events].sort((a, b) => b.intensity - a.intensity);
    for (const e of hardest.slice(0, g.voices - this.voices.length)) this.grain(g, e, now);
  }

  grain(g, { x, intensity }, now) {
    const c = this.ctx, mix = (lo, hi, k) => lo + (hi - lo) * k;
    const t = now + Math.random() / 60; // spread over the frame, so grains never land as one click
    const decay = mix(g.decayLow, g.decayHigh, Math.random());
    const src = c.createBufferSource(), band = c.createBiquadFilter(), gain = c.createGain();
    src.buffer = this.noise;
    band.type = 'bandpass';
    band.Q.value = mix(g.qLow, g.qHigh, Math.random());
    band.frequency.value = mix(g.low, g.high, intensity * 0.75 + Math.random() * 0.25);
    this.fade(gain.gain, g.gain * (0.25 + 0.75 * intensity), decay, t, 0.001);
    let end = src.connect(band).connect(gain);
    if (c.createStereoPanner) {
      const pan = c.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, x * 2 - 1));
      end = end.connect(pan);
    }
    end.connect(this.out);
    src.start(t, Math.random() * 1.5, decay + 0.005);
    this.voices.push(t + decay + 0.005);
  }

  tone(from, to, level, decay, t) {
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + decay);
    this.fade(gain.gain, level, decay, t);
    osc.connect(gain).connect(this.out);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  }

  fade(param, level, decay, t, attack = 0.004) {
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(Math.max(level, 0.0002), t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  // Every frame: finger speed (bowl widths a second) opens the wet, sticky hiss.
  drag(speed) {
    this.speed += (Math.min(speed / 2.5, 1) - this.speed) * 0.25;
    if (!this.ready()) return;
    const p = this.preset.drag, s = this.speed, t = this.ctx.currentTime;
    const warble = 1 + 0.18 * Math.sin(t * 23) * Math.sin(t * 7.3);
    this.hissBand.frequency.setTargetAtTime((p.low + (p.high - p.low) * s) * warble, t, 0.03);
    this.hissGain.gain.setTargetAtTime(s < 0.01 ? 0 : p.gain * Math.sqrt(s), t, 0.04);
  }

  sleep() { this.speed = 0; if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {}); }
  wake() { if (this.ctx) this.ctx.resume().catch(() => {}); }
}
