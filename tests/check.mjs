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
  }
  assert(data.slimes.length === 4, 'slice 1 has four presets');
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

const saveMod = await import('../src/save.js').catch(() => ({}));
const fake = (text) => ({ getItem: () => text, setItem(k, v) { this.last = [k, v]; } });
const ids = data.slimes.map((s) => s.id);
await check('save: missing, broken, unknown-version and odd saves all load', () => {
  const { load } = saveMod;
  const isDefault = (s) => s.v === 1 && s.lastSlime === ids[0] && s.sound === true && s.unlocked.length === 4 && s.stats.pokes === 0;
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

const walk = (d) => readdirSync(root + d).flatMap((f) => statSync(root + d + f).isDirectory() ? walk(d + f + '/') : [d + f]);
await check('sw.js: every listed file exists, every app file is listed', () => {
  const sw = read('sw.js');
  assert(/^const VERSION = '[^']+';$/m.test(sw), 'needs one VERSION line');
  const list = [...sw.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const f of list) {
    assert(f.startsWith('./'), `${f} is not relative`);
    assert(f === './' || existsSync(root + f), `${f} does not exist`);
  }
  const need = ['index.html', 'manifest.webmanifest', ...walk('src/'), ...walk('data/'), ...walk('icons/')];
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
  const bytes = ['index.html', 'manifest.webmanifest', 'sw.js', ...walk('src/'), ...walk('data/'), ...walk('icons/')]
    .reduce((t, f) => t + statSync(root + f).size, 0);
  assert(bytes < 200 * 1024, `app is ${bytes} bytes`);
  console.log(`      app size ${(bytes / 1024).toFixed(1)} KB`);
});

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
