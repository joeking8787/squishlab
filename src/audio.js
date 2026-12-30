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
    this.lastCrunch = -1;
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
    this.out = c.createGain(); this.out.gain.value = this.on ? 1 : 0;
    const limiter = c.createDynamicsCompressor(); // keeps many fingers from clipping
    this.out.connect(limiter).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.hiss = c.createBufferSource(); this.hiss.buffer = this.noise; this.hiss.loop = true;
    this.hissBand = c.createBiquadFilter(); this.hissBand.type = 'bandpass';
    this.hissGain = c.createGain(); this.hissGain.gain.value = 0;
    this.hiss.connect(this.hissBand).connect(this.hissGain).connect(this.out);
    this.dragFilter = c.createBiquadFilter(); this.dragFilter.type = 'lowpass'; this.dragFilter.frequency.value = 14000;
    this.dragLoopGain = c.createGain(); this.dragLoopGain.gain.value = 0;
    this.dragPan = c.createStereoPanner ? c.createStereoPanner() : null;
    const dg = this.dragFilter.connect(this.dragLoopGain);
    (this.dragPan ? dg.connect(this.dragPan) : dg).connect(this.out);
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
    this.stopDragLoop();
    for (const v of Object.values(slime.samples || {}))
      for (const url of Array.isArray(v) ? v : [v]) this.loadSample(url);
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

  stopDragLoop() {
    if (this.dragLoop) { try { this.dragLoop.stop(); } catch { /* stopped */ } this.dragLoop = null; }
    if (this.dragLoopGain && this.ctx) this.dragLoopGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
  }

  connectOut(node, x, width = 1) {
    if (typeof x === 'number' && this.ctx.createStereoPanner) {
      const pan = this.ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, x * 2 - 1)) * width;
      node = node.connect(pan);
    }
    node.connect(this.out);
  }

  playSample(action, level, x = 0.5, rate, jitter = 0) {
    const entry = this.slime?.samples?.[action];
    const urls = (Array.isArray(entry) ? entry : entry ? [entry] : []).filter((u) => this.samples.get(u));
    if (!urls.length) return false;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    const buf = this.samples.get(urls[(Math.random() * urls.length) | 0]);
    src.buffer = buf;
    src.playbackRate.value = (rate || 1) * (0.9 + Math.random() * 0.2);
    gain.gain.value = level;
    this.connectOut(src.connect(gain), x, 0.7);
    src.start(0, jitter && buf.duration > 0.2 ? Math.random() * Math.min(jitter, buf.duration * 0.25) : 0);
    return true;
  }

  poke(strength = 1, x = 0.5) {
    if (!this.ready()) return;
    const p = this.preset.poke;
    if (this.playSample('poke', Math.min(1.35, 0.75 + strength * 0.55), x, 0.92 + strength * 0.14, 0.06)) {
      if (!this.slime.samplesOnly) this.tone(p.thump, p.thump * 0.5, p.thumpGain * strength * 0.55, Math.max(0.08, p.decay * 0.7), this.ctx.currentTime);
    } else this.squelch(p, strength);
  }

  squish(fingers = 2, x = 0.5) {
    if (!this.ready()) return;
    const p = this.preset.squish, level = 0.85 + 0.12 * Math.min(fingers, 5);
    if (this.playSample('squish', Math.min(1.5, level), x, 0.94, 0.08)) {
      if (!this.slime.samplesOnly) this.tone(p.thump, p.thump * 0.5, p.thumpGain * level * 0.6, Math.max(0.11, p.decay * 0.6), this.ctx.currentTime);
    } else this.squelch(p, level);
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

  pop(info) {
    const sizeScale = info?.r ? Math.max(0.75, Math.min(1.35, 0.028 / info.r)) : 1;
    if (!this.ready() || this.playSample('pop', 1.1, info?.x, sizeScale)) return;
    const p = this.preset.pop, pitch = p.freq * sizeScale * (0.88 + Math.random() * 0.28);
    this.tone(pitch, pitch * p.sweep, p.gain, p.decay, this.ctx.currentTime, info?.x);
  }

  slice(x = 0.5, intensity = 1) {
    if (this.ready()) this.playSample('slice', Math.min(1.4, 0.8 + intensity * 0.45), x, 0.92 + intensity * 0.16, 0.02);
  }

  // Beads crackling: real crunch micro-clips when provided, else dry noise grains capped by voices.
  crunch(events) {
    if (!events.length || !this.ready()) return;
    const now = this.ctx.currentTime;
    if (this.slime?.samples?.crunch && now - this.lastCrunch >= 0.055) {
      const top = events.reduce((a, b) => (b.intensity > a.intensity ? b : a));
      if (this.playSample('crunch', Math.min(1, 0.35 + top.intensity * 0.65), top.x, 0.9 + top.intensity * 0.25, 0.02)) { this.lastCrunch = now; return; }
    }
    const g = this.preset?.grain;
    if (!g || this.slime?.samplesOnly) return;
    this.voices = this.voices.filter((end) => end > now);
    for (const e of [...events].sort((a, b) => b.intensity - a.intensity).slice(0, g.voices - this.voices.length)) this.grain(g, e, now);
  }

  grain(g, { x, intensity }, now) {
    const c = this.ctx, mix = (lo, hi, k) => lo + (hi - lo) * k, t = now + Math.random() / 60;
    const decay = mix(g.decayLow, g.decayHigh, Math.random());
    const src = c.createBufferSource(), band = c.createBiquadFilter(), gain = c.createGain();
    src.buffer = this.noise; band.type = 'bandpass'; band.Q.value = mix(g.qLow, g.qHigh, Math.random());
    band.frequency.value = mix(g.low, g.high, intensity * 0.75 + Math.random() * 0.25);
    this.fade(gain.gain, g.gain * (0.25 + 0.75 * intensity), decay, t, 0.001);
    this.connectOut(src.connect(band).connect(gain), x);
    src.start(t, Math.random() * 1.5, decay + 0.005);
    this.voices.push(t + decay + 0.005);
  }

  tone(from, to, level, decay, t, x) {
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + decay);
    this.fade(gain.gain, level, decay, t); this.connectOut(osc.connect(gain), x, 0.75);
    osc.start(t); osc.stop(t + decay + 0.05);
  }

  fade(param, level, decay, t, attack = 0.004) {
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(Math.max(level, 0.0002), t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  // Every frame: finger speed (bowl widths a second) opens the wet, sticky hiss.
  drag(speed, x = 0.5) {
    this.speed += (Math.min(speed / 2.2, 1) - this.speed) * 0.28;
    if (!this.ready()) return;
    const p = this.preset.drag, s = this.speed, t = this.ctx.currentTime;
    const warble = 1 + 0.18 * Math.sin(t * 23) * Math.sin(t * 7.3);
    const dragUrl = typeof this.slime?.samples?.drag === 'string' ? this.slime.samples.drag : null;
    const buf = dragUrl ? this.samples.get(dragUrl) : null;
    if (buf && !this.dragLoop) {
      const loop = this.ctx.createBufferSource();
      loop.buffer = buf; loop.loop = true; loop.connect(this.dragFilter); loop.start(t);
      this.dragLoop = loop;
    }
    if (this.dragLoop) {
      this.dragLoop.playbackRate.setTargetAtTime(0.80 + s * 0.45, t, 0.04);
      this.dragFilter.frequency.setTargetAtTime(2000 + s * 14000, t, 0.04);
      if (this.dragPan) this.dragPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, x * 2 - 1)) * 0.7, t, 0.04);
      this.dragLoopGain.gain.setTargetAtTime(s < 0.01 ? 0 : Math.min(1.25, Math.pow(s, 0.7) * 1.15), t, 0.035);
    }
    const pureSample = this.slime?.samplesOnly;
    this.hissBand.frequency.setTargetAtTime((p.low + (p.high - p.low) * s) * warble, t, 0.03);
    this.hissGain.gain.setTargetAtTime(pureSample || s < 0.01 ? 0 : p.gain * Math.sqrt(s) * (this.dragLoop ? 0.3 : 1), t, 0.04);
  }

  sleep() { this.speed = 0; this.stopDragLoop(); if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {}); }
  wake() { if (this.ctx) this.ctx.resume().catch(() => {}); }
}
