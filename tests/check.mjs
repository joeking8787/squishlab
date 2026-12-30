// node tests/check.mjs - data, simulation, save and offline-list checks. No packages.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok    ' + name); }
  catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); }
}
function assert(ok, msg) { if (!ok) throw new Error(msg); }
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

const data = JSON.parse(read('data/slimes.json'));
const typeOf = (s) => ({ ...data.types[s.type], ...s });
const HEX = /^#[0-9a-f]{6}$/i;
const TYPE_RANGES = {
  gloss: [0, 1], clarity: [0, 1], metal: [0, 1], stiffness: [0.001, 1], damping: [0.5, 0.99],
  spread: [0, 0.3], recover: [0.0005, 0.2], dent: [0.01, 1], grip: [0, 1],
  maxStretch: [0.02, 0.4], bulge: [0, 0.3], streak: [0, 1],
};
const SOUND_RANGES = {
  freq: [20, 12000], sweep: [0.05, 4], q: [0.1, 30], decay: [0.01, 2], gain: [0, 2],
  thump: [20, 500], thumpGain: [0, 2], low: [20, 12000], high: [20, 12000],
};
const SOUND_KEYS = {
  poke: ['freq', 'sweep', 'q', 'decay', 'gain', 'thump', 'thumpGain'], drag: ['low', 'high', 'q', 'gain'],
  squish: ['freq', 'sweep', 'q', 'decay', 'gain', 'thump', 'thumpGain'], pop: ['freq', 'sweep', 'decay', 'gain'],
};
const BEAD_RANGES = { count: [1, 300], radius: [0.005, 0.05], stiffness: [0.05, 1] };
const GRAIN_RANGES = { low: [1800, 5200], high: [1800, 5200], qLow: [5, 11], qHigh: [5, 11], decayLow: [0.01, 0.03], decayHigh: [0.01, 0.03], gain: [0, 4], voices: [1, 12] };
function checkBeads(s) {
  const b = s.beads;
  assert(typeof b.enabled === 'boolean', `${s.id}: beads.enabled must be true or false`);
  for (const k in BEAD_RANGES) inRange(b[k], BEAD_RANGES[k], `${s.id}.beads.${k}`);
  assert(Number.isInteger(b.count), `${s.id}: beads.count must be whole`);
  assert(HEX.test(b.color) && HEX.test(b.color2), `${s.id}: bead colours`);
  const g = data.sounds[typeOf(s).sound].grain;
  for (const k in GRAIN_RANGES) inRange(g?.[k], GRAIN_RANGES[k], `${s.id}: grain.${k}`);
}
const inRange = (v, [lo, hi], what) =>
  assert(Number.isFinite(v) && v >= lo && v <= hi, `${what} = ${v}, expected ${lo}..${hi}`);

await check('slimes.json: types, colours, sounds and ranges', () => {
  assert(data.schema === 1, 'schema must be 1');
  for (const [k, v] of Object.entries(data.scene)) assert(HEX.test(v), `scene.${k} is not a hex colour`);
  for (const [id, t] of Object.entries(data.types)) {
    for (const k in TYPE_RANGES) inRange(t[k], TYPE_RANGES[k], `types.${id}.${k}`);
    assert(data.sounds[t.sound], `types.${id}.sound "${t.sound}" does not exist`);
  }
  for (const [id, s] of Object.entries(data.sounds))
    for (const part in SOUND_KEYS)
      for (const k of SOUND_KEYS[part]) inRange(s[part]?.[k], SOUND_RANGES[k], `sounds.${id}.${part}.${k}`);
  const ids = new Set();
  for (const s of data.slimes) {
    assert(s.id && !ids.has(s.id), `missing or repeated id ${s.id}`); ids.add(s.id);
    assert(s.name && data.types[s.type], `${s.id}: needs a name and an existing type`);
    assert(HEX.test(s.color) && HEX.test(s.color2), `${s.id}: bad colour`);
    const full = typeOf(s);
    for (const k in TYPE_RANGES) inRange(full[k], TYPE_RANGES[k], `${s.id}.${k}`);
    if (s.glitter) { inRange(s.glitter.density, [0, 1], `${s.id}.glitter`); assert(HEX.test(s.glitter.color), `${s.id}: glitter colour`); }
    if (full.foam !== undefined) inRange(full.foam, [0, 1], `${s.id}.foam`);
    if (s.rainbow) {
      assert(Array.isArray(s.rainbow) && s.rainbow.length === 6 && s.rainbow.every((c) => HEX.test(c)), `${s.id}: rainbow needs 6 hex colours`);
    }
    if (s.samples) {
      for (const [k, v] of Object.entries(s.samples)) {
        for (const u of Array.isArray(v) ? v : [v]) {
          assert(typeof u === 'string' && u.startsWith('./sounds/') && existsSync(root + u), `${s.id}: missing sample ${k}=${u}`);
        }
      }
    }
    assert(s.samplesOnly === true && s.samples?.poke && s.samples?.squish && s.samples?.drag && s.samples?.pop, `${s.id}: needs samplesOnly real audio`);
    if (s.beads) checkBeads(s);
  }
  assert(data.slimes.length >= 5, 'expected at least five presets');
  assert(data.slimes.filter((s) => s.beads?.enabled).length === 1, 'expected one crunchy preset');
});

const { Sim, N } = await import('../src/sim.js').catch(() => ({}));
const peak = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const at = (x, y) => Math.floor(y * N) * N + Math.floor(x * N);

for (const s of data.slimes) {
  await check(`sim ${s.id}: 600 random steps, no NaN, settles after 5 s`, () => {
    const r = rng(42), sim = new Sim(typeOf(s), r);
    for (let i = 0; i < 600; i++) {
      if (i % 7 === 0) sim.poke(r(), r(), r());
      if (i % 2 === 0) sim.drag(r(), r(), (r() - 0.5) * 0.3, (r() - 0.5) * 0.3);
      if (i % 50 === 0) sim.squish([{ x: r(), y: r() }, { x: r(), y: r() }]);
      if (i % 20 === 0) sim.bubble(r(), r());
      sim.step();
    }
    for (const a of [sim.h, sim.ox, sim.oy, sim.mix]) assert(a.every(Number.isFinite), 'non-finite value in grid');
    assert(peak(sim.h) > 0.02, 'nothing moved');
    for (let i = 0; i < 300; i++) sim.step();
    assert(peak(sim.h) < 0.03, `height still ${peak(sim.h).toFixed(4)}`);
    assert(Math.max(peak(sim.ox), peak(sim.oy)) < 0.015, `offset still ${peak(sim.ox).toFixed(4)}, ${peak(sim.oy).toFixed(4)}`);
    assert(sim.mix.every((m) => m >= 0 && m <= 1), 'mix left 0..1');
    assert(sim.bubbles.length === 0, 'bubbles never popped');
  });
}

await check('sim: poke dents, jiggly rebounds past rest, milky does not wobble', () => {
  const run = (id) => {
    const sim = new Sim(typeOf(data.slimes.find((s) => s.id === id)), rng(1));
    sim.poke(0.5, 0.5, 1);
    let lo = 0, hi = 0;
    for (let i = 0; i < 120; i++) { sim.step(); const v = sim.h[at(0.5, 0.5)]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return { lo, hi };
  };
  const milk = run('bubblegum'), jelly = run('lemon');
  assert(milk.lo < -0.2 && jelly.lo < -0.2, `dent too shallow: ${milk.lo}, ${jelly.lo}`);
  assert(jelly.hi > 0.1 && milk.hi < jelly.hi / 2, `wobble: milky ${milk.hi}, jiggly ${jelly.hi}`);
});

await check('sim: drag carries colour with the finger; squish is bigger than poke', () => {
  const sim = new Sim(typeOf(data.slimes[0]), rng(1));
  sim.mix.fill(0); sim.mixRest.fill(0);
  for (let y = 0; y < N; y++) for (let x = 36; x < 44; x++) sim.mix[y * N + x] = 1;
  const before = sim.mix[at(0.52, 0.55)];
  for (let i = 0; i < 12; i++) { sim.drag(0.42 + i * 0.012, 0.5, 0.012, 0); sim.step(); }
  assert(sim.ox[at(0.52, 0.5)] > 0.02, 'surface was not pulled along');
  assert(sim.mix[at(0.52, 0.55)] > before + 0.25, 'colour was not carried');
  const volume = (act) => { const q = new Sim(typeOf(data.slimes[0]), rng(1)); act(q); for (let i = 0; i < 6; i++) q.step(); return q.h.reduce((t, v) => t + Math.abs(v), 0); };
  assert(volume((q) => q.squish([{ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }])) > 3 * volume((q) => q.poke(0.5, 0.5, 1)), 'squish too small');
});

await check('sim: dragging over plain slime leaves a streak of the second colour', () => {
  for (const s of data.slimes) {
    const sim = new Sim(typeOf(s), rng(1));
    sim.mix.fill(0); sim.mixRest.fill(0);
    for (let i = 0; i < 30; i++) { sim.drag(0.3 + i * 0.012, 0.5, 0.012, 0); sim.step(); }
    for (let i = 0; i < 30; i++) sim.step();
    let top = 0; for (let y = 40; y < 56; y++) top = Math.max(top, sim.mix[y * N + 50]);
    assert(top > 0.45, `${s.id}: streak only ${top.toFixed(2)}`);
  }
});

await check('sim: a bubble rises, pops once and reports where', () => {
  const sim = new Sim(typeOf(data.slimes[0]), rng(3));
  sim.bubble(0.4, 0.6);
  let pops = [];
  for (let i = 0; i < 200; i++) { sim.step(); pops = pops.concat(sim.takePops()); }
  assert(pops.length === 1 && Math.abs(pops[0].x - 0.4) < 0.1, `pops: ${JSON.stringify(pops)}`);
});

const crunchy = data.slimes.find((s) => s.beads);
const newCrunchy = (seed = 1, beads = {}) => new Sim({ ...typeOf(crunchy), beads: { ...crunchy?.beads, ...beads } }, rng(seed));
const near = (sim, x, y, reach) => { const d = sim.getBeads().data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.hypot(d[i] - x, d[i + 1] - y) < reach) n++; return n; };
const rest = (sim, steps) => { for (let i = 0; i < steps; i++) sim.step(); sim.takeCrunches(); };

await check('beads: 600 random steps, no NaN, every bead stays in the bowl', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const r = rng(seed * 77), sim = newCrunchy(seed), beads = sim.getBeads();
    assert(beads.count === crunchy.beads.count && beads.data.length === beads.count * 4, 'wrong bead count');
    for (let i = 0; i < 600; i++) {
      if (i % 7 === 0) sim.poke(r(), r(), r());
      if (i % 2 === 0) sim.drag(r(), r(), (r() - 0.5) * 0.5, (r() - 0.5) * 0.5);
      if (i % 30 === 0) sim.squish([{ x: r(), y: r() }, { x: r(), y: r() }, { x: r(), y: r() }]);
      sim.step();
      for (let b = 0; b < beads.data.length; b += 4) {
        const [x, y, rad] = beads.data.subarray(b, b + 3);
        assert(Math.hypot(x - 0.5, y - 0.5) <= 0.46 - rad, `bead ${b / 4} escaped or is NaN at step ${i}: ${x}, ${y}`);
      }
      for (const c of sim.takeCrunches())
        assert(c.x >= 0 && c.x <= 1 && c.y >= 0 && c.y <= 1 && c.intensity > 0 && c.intensity <= 1, `bad crunch ${JSON.stringify(c)}`);
    }
  }
});

await check('beads: switching slimes clears and rebuilds them', () => {
  const sim = newCrunchy();
  sim.poke(0.5, 0.5); sim.step();
  sim.setType(typeOf(data.slimes[0]));
  assert(sim.getBeads() === null && sim.takeCrunches().length === 0, 'plain slime kept beads or crunches');
  sim.poke(0.5, 0.5); sim.step();
  assert(sim.takeCrunches().length === 0, 'plain slime crunched');
  sim.setType(typeOf(crunchy));
  assert(sim.getBeads().count === crunchy.beads.count, 'beads were not rebuilt');
  sim.setType({ ...typeOf(crunchy), beads: { ...crunchy.beads, enabled: false } });
  assert(sim.getBeads() === null, 'enabled: false still made beads');
});

await check('beads: a poke dents, recovers in 0.8 to 2 s and pulls beads in', () => {
  const sim = newCrunchy(); let low = 0, lowAt = 0, back = 0;
  sim.poke(0.5, 0.5, 1);
  for (let i = 1; i < 300 && !back; i++) {
    sim.step(); const v = sim.h[at(0.5, 0.5)];
    if (v < low) { low = v; lowAt = i; } else if (v > low * 0.1) back = i;
  }
  assert(low < -0.2, `dent only ${low}`);
  assert(back >= 48 && back <= 120, `recovered after ${(back / 60).toFixed(2)} s (deepest at ${lowAt})`);
  let before = 0, after = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const q = newCrunchy(seed); rest(q, 60);
    before += near(q, 0.5, 0.5, 0.075); q.squish([{ x: 0.45, y: 0.5 }, { x: 0.55, y: 0.5 }]); rest(q, 30); after += near(q, 0.5, 0.5, 0.075);
  }
  assert(after > before * 1.15, `beads near a squish: ${before} before, ${after} after`);
});

await check('beads: a drag bunches beads up ahead of the finger', () => {
  let ahead = 0, aheadWas = 0, behind = 0, behindWas = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const sim = newCrunchy(seed); rest(sim, 60);
    aheadWas += near(sim, 0.67, 0.5, 0.07); behindWas += near(sim, 0.5, 0.5, 0.05);
    for (let i = 0; i < 30; i++) { sim.drag(0.3 + i * 0.01, 0.5, 0.01, 0); sim.step(); }
    ahead += near(sim, 0.67, 0.5, 0.07); behind += near(sim, 0.5, 0.5, 0.05);
  }
  assert(ahead > aheadWas * 1.2, `ahead ${aheadWas} -> ${ahead}`);
  assert(behind < behindWas * 0.6, `behind ${behindWas} -> ${behind}`);
});

await check('beads: pokes, drags and squishes crunch; idle and holding still are quiet', () => {
  const sim = newCrunchy(); rest(sim, 120);
  const crunches = (steps, act) => { let n = 0; for (let i = 0; i < steps; i++) { act(i); sim.step(); n += sim.takeCrunches().length; } return n; };
  assert(crunches(300, () => {}) === 0, 'crunches while idle');
  const poke = crunches(20, (i) => i || sim.poke(0.5, 0.5, 1));
  const squish = crunches(20, (i) => i || sim.squish([{ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }]));
  const drag = crunches(30, (i) => sim.drag(0.3 + i * 0.012, 0.4, 0.012, 0));
  assert(poke >= 2 && drag >= 10 && squish > poke * 2, `poke ${poke}, drag ${drag}, squish ${squish}`);
  sim.poke(0.5, 0.5, 1); crunches(60, () => sim.poke(0.5, 0.5, 0.07));
  const held = crunches(120, () => sim.poke(0.5, 0.5, 0.07));
  assert(held <= 2, `${held} crunches while holding still`);
});

await check('beads: one bead crunches at most once per 18 ms', () => {
  const sim = newCrunchy(1, { count: 1 }); let last = -9, n = 0;
  for (let i = 0; i < 100; i++) {
    const [x, y] = sim.getBeads().data; sim.poke(x, y, 1); sim.step();
    const got = sim.takeCrunches().length; assert(got <= 1, 'two at once');
    if (got) { assert((i - last) * 1000 / 60 >= 18, `only ${i - last} step apart`); last = i; n++; }
  }
  assert(n > 20, `only ${n} crunches`);
});

await check('audio: crunch grains stay in range, cap at 12 voices, stop when muted', async () => {
  const { Audio } = await import('../src/audio.js');
  const param = () => ({ value: 0, setValueAtTime(v) { this.value ||= v; }, exponentialRampToValueAtTime(v) { this.top = Math.max(this.top || 0, v); }, setTargetAtTime() {} });
  const made = [];
  const node = (extra) => ({ connect: (n) => n, ...extra });
  const ctx = {
    currentTime: 1, createGain: () => node({ gain: param() }), createStereoPanner: () => node({ pan: param() }),
    createBiquadFilter: () => { const f = node({ frequency: param(), Q: param() }); made.push(f); return f; },
    createBufferSource: () => node({ start(t, offset, length) { made.at(-1).length = length; } }),
  };
  const audio = new Audio(data.sounds, true), full = { ...typeOf(crunchy), samplesOnly: false, samples: undefined }, g = data.sounds[full.sound].grain;
  const many = Array.from({ length: 40 }, (_, i) => ({ x: i / 40, y: 0.5, intensity: (i + 1) / 40 }));
  audio.slime = full; audio.preset = data.sounds[full.sound];
  audio.crunch(many); assert(made.length === 0, 'played before unlock');
  audio.ctx = ctx; audio.out = node();
  audio.crunch(many); assert(made.length === g.voices, `${made.length} voices at once`);
  audio.crunch(many); assert(made.length === g.voices, 'cap ignored on the next frame');
  for (const f of made) { inRange(f.frequency.value, [1800, 5200], 'grain pitch'); inRange(f.Q.value, [5, 11], 'grain q'); }
  ctx.currentTime = 1.2; made.length = 0;
  audio.crunch([many[0]]); ctx.currentTime = 1.4; audio.crunch([many[39]]);
  assert(made.length === 2 && made[1].frequency.value > made[0].frequency.value, 'harder crunches should sound brighter');
  ctx.currentTime = 1.6; made.length = 0; audio.on = false; audio.crunch(many); assert(made.length === 0, 'grains while muted');
  audio.on = true; audio.preset = data.sounds.squelch; audio.crunch(many); assert(made.length === 0, 'grains without a recipe');
});

await check('foam: emits crunches on poke/drag and stays quiet while idle', () => {
  const foam = data.slimes.find((s) => s.id === 'rainbow-foam');
  assert(foam, 'missing rainbow-foam preset');
  const sim = new Sim(typeOf(foam), rng(5));
  for (let i = 0; i < 60; i++) sim.step();
  assert(sim.takeCrunches().length === 0, 'foam crunched while idle');
  sim.poke(0.5, 0.5, 1);
  assert(sim.takeCrunches().length >= 2, 'foam poke did not emit crunches');
  for (let i = 0; i < 10; i++) { sim.drag(0.3 + i * 0.02, 0.5, 0.02, 0); sim.step(); }
  assert(sim.takeCrunches().length >= 2, 'foam drag did not emit crunches');
});

await check('audio: bubble pop scales pitch by radius and pans by x', async () => {
  const { Audio } = await import('../src/audio.js');
  const made = [];
  const param = () => ({ value: 0, setValueAtTime(v) { this.value ||= v; }, exponentialRampToValueAtTime(v) { this.to = v; }, setTargetAtTime() {} });
  const node = (extra) => ({ connect: (n) => n, ...extra });
  const ctx = {
    currentTime: 0,
    createGain: () => node({ gain: param() }),
    createStereoPanner: () => { const p = node({ pan: param() }); made.push(p); return p; },
    createOscillator: () => { const o = node({ frequency: param(), start() {}, stop() {} }); made.push(o); return o; },
  };
  const audio = new Audio(data.sounds, true);
  audio.ctx = ctx; audio.out = node();
  audio.slime = typeOf(data.slimes.find((s) => s.id === 'rainbow-foam'));
  audio.preset = data.sounds[audio.slime.sound];
  audio.pop({ x: 0.1, r: 0.036 });
  audio.pop({ x: 0.9, r: 0.018 });
  const oscs = made.filter((n) => n.frequency), pans = made.filter((n) => n.pan);
  assert(oscs.length === 2 && pans.length === 2, 'expected 2 panned pops');
  assert(oscs[0].frequency.to > oscs[0].frequency.value, 'foam bubble pop should sweep upward');
  assert(pans[0].pan.value < 0 && pans[1].pan.value > 0, 'pops should pan left/right');
});

await check('audio: samplesOnly suppresses synth grains, thumps and hiss', async () => {
  const { Audio } = await import('../src/audio.js');
  let oscs = 0, grains = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(v) { this.value = v; } });
  const node = (extra) => ({ connect: (n) => n, ...extra });
  const ctx = {
    currentTime: 0,
    createGain: () => node({ gain: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createOscillator: () => { oscs++; return node({ frequency: param(), start() {}, stop() {} }); },
    createBufferSource: () => { grains++; return node({ playbackRate: param(), start() {}, stop() {} }); },
  };
  const audio = new Audio(data.sounds, true);
  audio.ctx = ctx; audio.out = node();
  audio.hissBand = { frequency: param() }; audio.hissGain = { gain: param() };
  audio.dragFilter = node({ frequency: param() }); audio.dragLoopGain = { gain: param() };
  const foam = typeOf(data.slimes.find((s) => s.id === 'rainbow-foam'));
  audio.slime = foam; audio.preset = data.sounds[foam.sound];
  for (const v of Object.values(foam.samples))
    for (const u of Array.isArray(v) ? v : [v]) audio.samples.set(u, { duration: 1 });
  audio.crunch([{ x: 0.5, y: 0.5, intensity: 1 }]);
  assert(grains === 0, 'samplesOnly emitted synth grains');
  audio.poke(1, 0.5); audio.squish(2, 0.5); audio.pop({ x: 0.5, r: 0.025 });
  assert(oscs === 0, 'samplesOnly emitted synth oscillators');
  audio.drag(1.5, 0.8);
  assert(audio.dragLoop && audio.hissGain.gain.value === 0, 'samplesOnly should use dragLoop with muted synth hiss');
});

await check('audio: crackle plays real crunch samples with cooldown and no synth grains', async () => {
  const { Audio } = await import('../src/audio.js');
  let srcs = 0, bands = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  const node = (extra) => ({ connect: (n) => n, ...extra });
  const ctx = {
    currentTime: 1,
    createGain: () => node({ gain: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createBiquadFilter: () => { bands++; return node({ frequency: param(), Q: param() }); },
    createBufferSource: () => { srcs++; return node({ playbackRate: param(), start() {}, stop() {} }); },
  };
  const audio = new Audio(data.sounds, true);
  audio.ctx = ctx; audio.out = node();
  const berry = typeOf(data.slimes.find((s) => s.id === 'crackle'));
  audio.slime = berry; audio.preset = data.sounds[berry.sound];
  for (const u of berry.samples.crunch) audio.samples.set(u, { duration: 0.14 });
  audio.crunch([{ x: 0.2, y: 0.5, intensity: 0.9 }, { x: 0.8, y: 0.5, intensity: 0.4 }]);
  audio.crunch([{ x: 0.5, y: 0.5, intensity: 0.8 }]); // within 55ms cooldown
  assert(srcs === 1 && bands === 0, `expected 1 sample crunch and 0 synth filters, got ${srcs}/${bands}`);
  ctx.currentTime = 1.1;
  audio.crunch([{ x: 0.6, y: 0.5, intensity: 0.7 }]);
  assert(srcs === 2 && bands === 0, `expected 2nd sample crunch after cooldown, got ${srcs}/${bands}`);
});

await check('cake: slices into solid pieces, moves, merges when moulded, and reforms', async () => {
  const { CakeSim } = await import('../src/cake.js');
  const cake = new CakeSim(rng(7));
  assert(cake.pieces.length === 1 && cake.whole, 'starts whole');
  const cut = cake.slice(0.1, 0.5, 0.9, 0.5);
  assert(cut && cut.count === 1 && cake.pieces.length === 2 && !cake.whole, 'horizontal cut should split cake in 2');
  cake.setMode('move');
  const first = cake.pieces[0];
  assert(cake.grab(first.x, first.y), 'should grab top piece');
  cake.dragPiece(0.05, 0);
  cake.release();
  cake.setMode('mould');
  const a = cake.pieces[0], b = cake.pieces[1];
  cake.grab(a.x, a.y);
  const res = cake.dragPiece(b.x - a.x, b.y - a.y);
  assert(res?.merged && cake.pieces.length === 1, 'mould drag should fuse pieces together');
  cake.slice(0.5, 0.1, 0.5, 0.9);
  assert(cake.pieces.length === 2 && cake.mouldAll(), 'mouldAll should start reforming');
  let reformed = false;
  for (let i = 0; i < 60 && !reformed; i++) reformed = !!cake.step()?.reformed;
  assert(reformed && cake.pieces.length === 1 && cake.whole, 'cake should reform whole');
  // Single swipe cuts multiple pieces at once, and allows tiny slivers (> 18 pieces)
  cake.slice(0.5, 0.05, 0.5, 0.95);
  // Partial cut stopping inside the left half (x=0.48) leaves a slit on left ONLY and does not touch right half
  const slitLeft = cake.slice(0.05, 0.5, 0.48, 0.5);
  assert(slitLeft?.slits === 1 && slitLeft.count === 0 && cake.pieces.length === 2, `expected partial slit on left half, got ${JSON.stringify(slitLeft)} / ${cake.pieces.length}`);
  assert(cake.pieces.filter((p) => p.slits.length === 1).length === 1 && cake.pieces.filter((p) => p.slits.length === 0).length === 1, 'slit should be on left half only');
  // Ghost-cut guard: cut stopping in the seam gap (x=0.50) finishes left half ONLY (3 pieces) and MUST NOT cut right half (>=0.506)
  const onlyLeft = cake.slice(0.05, 0.5, 0.50, 0.5);
  assert(onlyLeft?.count === 1 && cake.pieces.length === 3, `expected only left half cut (3 pieces), got ${cake.pieces.length}`);
  // Real-cake partial-slit wedge cut: edge->center then intersecting edge->center yields quarter wedge + concave 3/4 cake
  cake.reset();
  const fullArea = cake.pieces[0].area;
  const s1 = cake.slice(0.5, 0.05, 0.5, 0.5);
  assert(s1?.slits === 1 && s1.count === 0 && cake.pieces.length === 1 && cake.pieces[0].slits.length === 1, `first half-cut should leave 1 slit, got ${JSON.stringify(s1)}`);
  const s2 = cake.slice(0.95, 0.5, 0.5, 0.5);
  const sumArea = cake.pieces.reduce((t, p) => t + p.area, 0);
  assert(s2?.count === 1 && cake.pieces.length === 2 && Math.abs(sumArea - fullArea) < 0.002, `intersecting cut should split wedge + 3/4 cake (area ${sumArea.toFixed(4)} vs ${fullArea.toFixed(4)})`);
  const areas = cake.pieces.map((p) => p.area).sort((u, v) => u - v);
  assert(areas[0] > fullArea * 0.22 && areas[0] < fullArea * 0.28 && areas[1] > fullArea * 0.72, `expected ~25%/75% split, got ${areas.map((v) => (v / fullArea).toFixed(2))}`);
  cake.reset();
  cake.slice(0.5, 0.05, 0.5, 0.95);
  const cross = cake.slice(0.05, 0.5, 0.95, 0.5);
  assert(cross?.count === 2 && cake.pieces.length === 4, `one swipe should cut both halves into 4, got ${cake.pieces.length}`);
  for (let k = 0; k < 5; k++) cake.slice(0.2 + k * 0.14, 0.05, 0.2 + k * 0.14, 0.95);
  for (let k = 0; k < 3; k++) cake.slice(0.05, 0.25 + k * 0.2, 0.95, 0.25 + k * 0.2);
  assert(cake.pieces.length > 18 && cake.pieces.some((p) => p.area < 0.008), `expected >18 pieces including tiny slivers, got ${cake.pieces.length}`);
});

await check('playdough: resists, scrunches with ridges, stretches longer, and rolls back', async () => {
  const { DoughSim } = await import('../src/dough.js');
  const d = new DoughSim(rng(11));
  const w0 = d.nodes[12].w, len0 = d.nodes.at(-1).x - d.nodes[0].x;
  const sc = d.applyHands([{ x: 0.42, y: 0.5, dx: 0.03, dy: 0 }, { x: 0.58, y: 0.5, dx: -0.03, dy: 0 }]);
  assert(sc?.kind === 'scrunch' && d.nodes[12].w < w0 && d.nodes[12].ridge > 0, 'pinch should scrunch bar and form ridges');
  const st = d.applyHands([{ x: 0.35, y: 0.5, dx: -0.06, dy: 0 }, { x: 0.65, y: 0.5, dx: 0.06, dy: 0 }]);
  assert(st?.kind === 'stretch' && d.nodes.at(-1).x - d.nodes[0].x > len0 && d.tension > 0, 'pull should stretch bar and build tension');
  d.rollBack();
  let back = false;
  for (let i = 0; i < 60 && !back; i++) back = !!d.step()?.reformed;
  assert(back && Math.abs((d.nodes.at(-1).x - d.nodes[0].x) - len0) < 0.02, 'rollBack should restore bar shape');
});

const saveMod = await import('../src/save.js').catch(() => ({}));
const fake = (text) => ({ getItem: () => text, setItem(k, v) { this.last = [k, v]; } });
const ids = data.slimes.map((s) => s.id);
await check('save: missing, broken, unknown-version and odd saves all load', () => {
  const { load } = saveMod;
  const isDefault = (s) => s.v === 1 && s.lastSlime === ids[0] && s.sound === true && s.unlocked.length === ids.length && s.stats.pokes === 0;
  for (const t of [null, '', '{oops', 'null', '7', '[]', '{"v":99,"sound":false}', '{"v":"x"}', '{}'])
    assert(isDefault(load(fake(t), ids)), `not the default save for ${t}`);
  assert(isDefault(load({ getItem() { throw new Error('blocked'); } }, ids)), 'blocked storage');
  assert(isDefault(load(undefined, ids)), 'no storage');
  const odd = load(fake('{"v":1,"lastSlime":"gone","sound":"yes","stats":{"pokes":-3,"pops":5},"custom":7}'), ids);
  assert(odd.lastSlime === ids[0] && odd.sound === true && odd.stats.pokes === 0 && odd.stats.pops === 5 && Array.isArray(odd.custom), JSON.stringify(odd));
});
await check('save: round trip, throttled to one write per 5 s, flush writes now', () => {
  const st = fake(null), store = saveMod.createStore(st, ids);
  store.data.lastSlime = 'lemon'; store.data.sound = false;
  store.touch(); store.tick(4); assert(!st.last, 'wrote too early');
  store.tick(1.1); assert(st.last?.[0] === 'squishlab.save', 'did not write');
  const again = saveMod.load(fake(st.last[1]), ids);
  assert(again.lastSlime === 'lemon' && again.sound === false, 'lost data');
  st.last = null; store.tick(60); assert(!st.last, 'wrote with nothing changed');
  store.touch(); store.flush(); assert(st.last, 'flush did not write');
  st.setItem = () => { throw new Error('full'); }; store.touch(); store.flush();
});

// A stand-in browser: just enough events to follow a new service worker taking over.
async function updateWorld(controller) {
  const { autoUpdate } = await import('../src/update.js');
  const w = { reloads: 0, checks: 0, doc: Object.assign(new EventTarget(), { hidden: false }) };
  w.sw = Object.assign(new EventTarget(), { controller });
  w.sw.register = async () => ({ update: async () => { w.checks++; throw new Error('offline'); } });
  w.takeOver = () => w.sw.dispatchEvent(new Event('controllerchange'));
  w.hide = (hidden) => { w.doc.hidden = hidden; w.doc.dispatchEvent(new Event('visibilitychange')); };
  await autoUpdate({ sw: w.sw, doc: w.doc, reload: () => w.reloads++ });
  return w;
}
await check('update: a new version reloads the app exactly once', async () => {
  const w = await updateWorld({});
  assert(w.reloads === 0, 'reloaded with nothing new');
  w.takeOver(); w.takeOver();
  assert(w.reloads === 1, `${w.reloads} reloads`);
});
await check('update: the first install never reloads', async () => {
  const w = await updateWorld(null); w.takeOver();
  assert(w.reloads === 0, 'first install reloaded');
});
await check('update: looks for a new version at launch and on coming back, even offline', async () => {
  const w = await updateWorld({}); assert(w.checks === 1, `${w.checks} checks at launch`);
  w.hide(true); assert(w.checks === 1, 'checked while hidden');
  w.hide(false); await 0; assert(w.checks === 2, `${w.checks} checks after coming back`);
});

const walk = (d) => readdirSync(root + d).flatMap((f) => statSync(root + d + f).isDirectory() ? walk(d + f + '/') : [d + f]);
await check('sw.js: every listed file exists, every app file is listed', () => {
  const sw = read('sw.js');
  assert(/^const VERSION = '[^']+';$/m.test(sw), 'needs one VERSION line');
  const list = [...sw.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const f of list) {
    assert(f.startsWith('./'), `${f} is not relative`);
    assert(f === './' || existsSync(root + f), `${f} does not exist`);
  }
  const sounds = existsSync(root + 'sounds/') ? walk('sounds/').filter((f) => f.endsWith('.m4a')) : [];
  const need = ['index.html', 'manifest.webmanifest', ...walk('src/'), ...walk('data/'), ...walk('icons/'), ...sounds];
  for (const f of need) assert(list.includes('./' + f), `${f} is not in the cache list`);
});
await check('hard rules: paths, no outside URLs, no colours in JS, file size', () => {
  const man = JSON.parse(read('manifest.webmanifest'));
  assert(man.start_url === './' && man.scope === './' && man.display === 'standalone', 'manifest fields');
  for (const f of ['index.html', 'sw.js', ...walk('src/')]) {
    const text = read(f);
    assert(!/https?:\/\/(?!www\.w3\.org)/.test(text), `${f} has an outside URL`);
    assert(!/(src|href)="\/|from '\/|fetch\('\//.test(text), `${f} has an absolute path`);
    if (f.startsWith('src/')) {
      assert(!/#[0-9a-f]{6}\b/i.test(text), `${f} hard-codes a colour`);
      assert(text.split('\n').length <= 210, `${f} is over 200 lines`);
    }
  }
  assert(!/\b(document|window|navigator|AudioContext)\b/.test(read('src/sim.js')), 'sim.js is not pure');
  const sounds = existsSync(root + 'sounds/') ? walk('sounds/').filter((f) => f.endsWith('.m4a')) : [];
  const bytes = ['index.html', 'manifest.webmanifest', 'sw.js', ...walk('src/'), ...walk('data/'), ...walk('icons/'), ...sounds]
    .reduce((t, f) => t + statSync(root + f).size, 0);
  assert(bytes < 500 * 1024, `app is ${bytes} bytes`);
  console.log(`      app size ${(bytes / 1024).toFixed(1)} KB`);
});

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
