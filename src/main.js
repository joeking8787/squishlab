// Boot, game loop and screen router. Switches between WebGL slimes, Cake, and Playdough bar.
import { Sim } from './sim.js';
import { Renderer } from './render.js';
import { CakeSim } from './cake.js';
import { CakeRenderer } from './cakerender.js';
import { DoughSim } from './dough.js';
import { DoughRenderer } from './doughrender.js';
import { bindCake, bindDough } from './tools.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { createStore } from './save.js';
import { buildUI } from './ui.js';
import { autoUpdate } from './update.js';

const STEP = 1 / 60;
const el = (id) => document.getElementById(id);

async function boot() {
  const data = await (await fetch('./data/slimes.json')).json();
  const slimes = data.slimes.map((s) => ({ ...data.types[s.type], ...s }));
  const find = (id) => slimes.find((s) => s.id === id) || slimes[0];
  let storage;
  try { storage = window.localStorage; } catch { /* blocked: play without saving */ }
  const store = createStore(storage, slimes.map((s) => s.id));
  const save = store.data;
  const canvas = el('slime'), cakeCanvas = el('cake'), cakeTools = el('cake-tools');
  const doughCanvas = el('dough'), doughTools = el('dough-tools');
  const renderer = new Renderer(canvas, data.scene);
  const cakeRenderer = new CakeRenderer(cakeCanvas, data.scene);
  const doughRenderer = new DoughRenderer(doughCanvas, data.scene);
  const sim = new Sim(find(save.lastSlime));
  const cakeSim = new CakeSim(), doughSim = new DoughSim();
  const audio = new Audio(data.sounds, save.sound);
  let active = null, dragX = 0.5;

  const input = new Input(canvas, () => renderer.box, {
    poke(x, y, s) { sim.poke(x, y, s); audio.poke(s, x); save.stats.pokes++; store.touch(); },
    drag(x, y, dx, dy) { dragX = x; sim.drag(x, y, dx, dy); },
    squish(points, s) { sim.squish(points, s); audio.squish(points.length, points.reduce((a, p) => a + p.x, 0) / points.length); },
    bubble(x, y) { for (let i = 0; i < 3; i++) sim.bubble(x + (Math.random() - 0.5) * 0.16, y + (Math.random() - 0.5) * 0.16); },
    hold(points, many) { if (many) sim.squish(points, 0.035); else sim.poke(points[0].x, points[0].y, 0.07); },
  });
  const cakeCtrl = bindCake({
    canvas: cakeCanvas, tools: cakeTools, sim: cakeSim, renderer: cakeRenderer, audio,
    onCut() { save.stats.pokes++; store.touch(); },
  });
  const doughCtrl = bindDough({ canvas: doughCanvas, tools: doughTools, sim: doughSim, renderer: doughRenderer, audio });

  function pick(id) {
    const slime = find(id), isCake = !!slime.cake, isDough = !!slime.dough;
    active = slime; input.releaseAll(); cakeCtrl.reset(); doughCtrl.reset();
    canvas.hidden = isCake || isDough;
    cakeCanvas.hidden = !isCake; cakeTools.hidden = !isCake;
    doughCanvas.hidden = !isDough; doughTools.hidden = !isDough;
    audio.setSlime(slime);
    if (isCake) { cakeRenderer.setSlime(slime); cakeSim.poke(0.5, 0.5, 0.8); }
    else if (isDough) { doughRenderer.setSlime(slime); doughSim.poke(0.5, 0.5, 0.7); }
    else { sim.setType(slime); renderer.setSlime(slime); sim.squish([{ x: 0.5, y: 0.5 }], 0.7); }
    if (save.lastSlime !== slime.id) { save.lastSlime = slime.id; store.touch(); }
  }

  let debt = 0, clock = 0;
  function frame(dt) {
    clock += dt; debt = Math.min(debt + dt, STEP * 5);
    let speed = 0, steps = 0;
    if (active?.cake) {
      for (; debt >= STEP; debt -= STEP, steps++) if (cakeSim.step()?.reformed) audio.pop({ x: 0.5, r: 0.022 });
      if (steps) { const f = cakeCtrl.frame(); audio.drag(f.speed, f.x); }
      cakeRenderer.draw(cakeSim, clock);
      return;
    }
    if (active?.dough) {
      for (; debt >= STEP; debt -= STEP, steps++) if (doughSim.step()?.reformed) audio.pop({ x: 0.5, r: 0.026 });
      if (steps) { const f = doughCtrl.frame(); audio.drag(f.speed, f.x); }
      doughRenderer.draw(doughSim, clock);
      return;
    }
    for (; debt >= STEP; debt -= STEP, steps++) { speed = Math.max(speed, input.step()); sim.step(); }
    if (steps) audio.drag(speed, dragX);
    audio.crunch(sim.takeCrunches());
    for (const p of sim.takePops()) { audio.pop(p); save.stats.pops++; store.touch(); }
    renderer.draw(sim, clock);
  }

  buildUI({
    picker: el('picker'), sound: el('sound'), slimes, current: save.lastSlime, soundOn: save.sound,
    onPick(id) { pick(id); const s = find(id); if (s.cake || s.dough) audio.poke(0.8); else audio.squish(2); },
    onSound(on) { save.sound = on; audio.setOn(on); store.touch(); if (on) audio.poke(1); },
  });

  const resize = () => {
    const bot = innerHeight - el('picker').getBoundingClientRect().top;
    renderer.resize(innerWidth, innerHeight, bot);
    cakeRenderer.resize(innerWidth, innerHeight, bot);
    doughRenderer.resize(innerWidth, innerHeight, bot);
  };
  addEventListener('resize', resize); resize();
  for (const type of ['pointerdown', 'pointerup']) addEventListener(type, () => audio.unlock(), { capture: true });
  for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart'])
    document.addEventListener(type, (e) => e.preventDefault());

  const debug = new URLSearchParams(location.search).get('debug') === '1' ? el('debug') : null;
  if (debug) debug.hidden = false;
  let last = 0, average = 16.7, handle = 0;
  function loop(now) {
    handle = requestAnimationFrame(loop);
    const dt = last ? (now - last) / 1000 : STEP; last = now;
    const start = performance.now();
    frame(Math.min(dt, 0.1));
    save.stats.playSeconds += Math.min(dt, 0.1); store.touch(); store.tick(dt);
    if (debug) {
      average += (dt * 1000 - average) * 0.05;
      debug.textContent = `${average.toFixed(1)} ms · ${Math.round(1000 / average)} fps · js ${(performance.now() - start).toFixed(1)} ms`;
    }
  }
  function visibility() {
    cancelAnimationFrame(handle);
    if (document.hidden) { input.releaseAll(); cakeCtrl.reset(); doughCtrl.reset(); audio.sleep(); store.flush(); }
    else { last = 0; audio.wake(); handle = requestAnimationFrame(loop); }
  }
  document.addEventListener('visibilitychange', visibility);
  addEventListener('pagehide', () => store.flush());
  pick(save.lastSlime); visibility();
  navigator.storage?.persist?.().catch(() => {});
}

boot().catch((e) => { console.error(e); el('oops').hidden = false; });
autoUpdate();
