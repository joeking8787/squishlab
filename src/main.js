// Boot, game loop and screen router. Stays tiny: each screen has enter, exit and frame(dt).
import { Sim } from './sim.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { createStore } from './save.js';
import { buildUI } from './ui.js';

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
  const canvas = el('slime');
  const renderer = new Renderer(canvas, data.scene);
  const sim = new Sim(find(save.lastSlime));
  const audio = new Audio(data.sounds, save.sound);

  const input = new Input(canvas, () => renderer.box, {
    poke(x, y, s) { sim.poke(x, y, s); audio.poke(s); save.stats.pokes++; store.touch(); },
    drag(x, y, dx, dy) { sim.drag(x, y, dx, dy); },
    squish(points, s) { sim.squish(points, s); audio.squish(points.length); },
    bubble(x, y) { for (let i = 0; i < 3; i++) sim.bubble(x + (Math.random() - 0.5) * 0.16, y + (Math.random() - 0.5) * 0.16); },
    hold(points, many) { if (many) sim.squish(points, 0.035); else sim.poke(points[0].x, points[0].y, 0.07); },
  });

  function pick(id) {
    const slime = find(id);
    sim.setType(slime);
    renderer.setSlime(slime);
    audio.setSlime(slime);
    if (save.lastSlime !== slime.id) { save.lastSlime = slime.id; store.touch(); }
    sim.squish([{ x: 0.5, y: 0.5 }], 0.7); // a hello wobble
  }

  let debt = 0, clock = 0;
  const squish = {
    enter() { pick(save.lastSlime); },
    exit() { input.releaseAll(); },
    frame(dt) {
      clock += dt;
      debt = Math.min(debt + dt, STEP * 5);
      let speed = 0, steps = 0;
      for (; debt >= STEP; debt -= STEP, steps++) { speed = Math.max(speed, input.step()); sim.step(); }
      if (steps) audio.drag(speed);
      audio.crunch(sim.takeCrunches());
      for (const p of sim.takePops()) { audio.pop(p); save.stats.pops++; store.touch(); }
      renderer.draw(sim, clock);
    },
  };
  const screens = { squish };
  const screen = screens.squish;

  buildUI({
    picker: el('picker'), sound: el('sound'), slimes, current: save.lastSlime, soundOn: save.sound,
    onPick(id) { pick(id); audio.squish(2); },
    onSound(on) { save.sound = on; audio.setOn(on); store.touch(); if (on) audio.poke(1); },
  });

  const resize = () => renderer.resize(innerWidth, innerHeight, innerHeight - el('picker').getBoundingClientRect().top);
  addEventListener('resize', resize);
  resize();
  for (const type of ['pointerdown', 'pointerup'])
    addEventListener(type, () => audio.unlock(), { capture: true });
  for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart'])
    document.addEventListener(type, (e) => e.preventDefault());

  const debug = new URLSearchParams(location.search).get('debug') === '1' ? el('debug') : null;
  if (debug) debug.hidden = false;
  let last = 0, average = 16.7, handle = 0;
  function loop(now) {
    handle = requestAnimationFrame(loop);
    const dt = last ? (now - last) / 1000 : STEP;
    last = now;
    const start = performance.now();
    screen.frame(Math.min(dt, 0.1));
    save.stats.playSeconds += Math.min(dt, 0.1);
    store.touch();
    store.tick(dt);
    if (debug) {
      average += (dt * 1000 - average) * 0.05;
      debug.textContent = `${average.toFixed(1)} ms · ${Math.round(1000 / average)} fps · js ${(performance.now() - start).toFixed(1)} ms`;
    }
  }
  function visibility() {
    cancelAnimationFrame(handle);
    if (document.hidden) { input.releaseAll(); audio.sleep(); store.flush(); }
    else { last = 0; audio.wake(); handle = requestAnimationFrame(loop); }
  }
  document.addEventListener('visibilitychange', visibility);
  addEventListener('pagehide', () => store.flush());
  screen.enter();
  visibility();
  navigator.storage?.persist?.().catch(() => {});
}

boot().catch((e) => { console.error(e); el('oops').hidden = false; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
