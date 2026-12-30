// Input bindings for Cake and Playdough interactive modes.
const toNorm = (e, box) => ({ x: (e.clientX - box.x) / (box.rx || box.radius) / 2 + 0.5, y: (e.clientY - box.y) / box.radius / 2 + 0.5 });

export function bindCake({ canvas, tools, sim, renderer, audio, onCut }) {
  let drag = null, speed = 0, lastX = 0.5;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* lifted */ }
    const p = toNorm(e, renderer.box); lastX = p.x;
    if (sim.mode === 'cut') {
      drag = { id: e.pointerId, startX: p.x, startY: p.y, x: p.x, y: p.y, moved: false };
      sim.cutGuide = { x1: p.x, y1: p.y, x2: p.x, y2: p.y }; sim.addTrail(p.x, p.y);
    } else if (sim.grab(p.x, p.y)) { drag = { id: e.pointerId, x: p.x, y: p.y }; sim.poke(p.x, p.y, 0.7); audio.poke(0.7, p.x); }
    else if (sim.poke(p.x, p.y, 1)) audio.poke(1, p.x);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const p = toNorm(e, renderer.box), dx = p.x - drag.x, dy = p.y - drag.y;
    drag.x = p.x; drag.y = p.y; lastX = p.x;
    if (sim.mode === 'cut') {
      if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > 0.018) drag.moved = true;
      sim.cutGuide = { x1: drag.startX, y1: drag.startY, x2: p.x, y2: p.y }; sim.addTrail(p.x, p.y);
    } else {
      const res = sim.dragPiece(dx, dy);
      speed = Math.max(speed, Math.hypot(dx, dy) * 60);
      if (res?.merged) { audio.squish(3, res.x); audio.pop({ x: res.x, r: 0.025 }); }
    }
  });
  const end = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (sim.mode === 'cut') {
      const res = drag.moved ? sim.slice(drag.startX, drag.startY, drag.x, drag.y) : null;
      if (res) { audio.slice(res.x, res.intensity); if (res.count) onCut(); }
      else if (sim.poke(drag.x, drag.y, 1)) audio.poke(1, drag.x);
      sim.cutGuide = null;
    } else sim.release();
    drag = null;
  };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, end);
  const modeBtns = [...tools.querySelectorAll('[data-mode]')];
  const setMode = (m) => { sim.setMode(m); sim.cutGuide = null; drag = null; for (const b of modeBtns) b.setAttribute('aria-pressed', String(b.dataset.mode === m)); };
  for (const b of modeBtns) b.addEventListener('click', () => { setMode(b.dataset.mode); audio.poke(0.6); });
  tools.querySelector('[data-action="reform"]').addEventListener('click', () => {
    if (sim.mouldAll()) audio.squish(4, 0.5); else audio.poke(0.9, 0.5);
  });
  return {
    reset() { drag = null; speed = 0; setMode(sim.mode); },
    frame() { const s = speed; speed = 0; return { speed: s, x: lastX }; },
  };
}

export function bindDough({ canvas, tools, sim, renderer, audio }) {
  const pointers = new Map();
  let speed = 0, lastX = 0.5, lastSound = 0;
  const playAction = (ev) => {
    if (!ev || !audio.ready()) return;
    const now = performance.now();
    if (now - lastSound < 180) return;
    lastSound = now;
    audio.playSample(ev.kind, Math.min(1.25, 0.55 + ev.intensity * 0.65), ev.x, 0.92 + ev.intensity * 0.14, 0.04);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* lifted */ }
    const p = toNorm(e, renderer.box); lastX = p.x;
    pointers.set(e.pointerId, { x: p.x, y: p.y, dx: 0, dy: 0 });
    if (pointers.size === 1 && sim.poke(p.x, p.y, 1)) audio.poke(1, p.x);
    else if (pointers.size > 1) playAction(sim.applyHands([...pointers.values()]));
  });
  canvas.addEventListener('pointermove', (e) => {
    const f = pointers.get(e.pointerId);
    if (!f) return;
    const p = toNorm(e, renderer.box);
    f.dx = p.x - f.x; f.dy = p.y - f.y; f.x = p.x; f.y = p.y; lastX = p.x;
    speed = Math.max(speed, Math.hypot(f.dx, f.dy) * 60);
    playAction(sim.applyHands([...pointers.values()]));
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (!pointers.size) sim.release();
  };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, end);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = toNorm(e, renderer.box); lastX = p.x;
    playAction(sim.wheel(p.x, p.y, e.deltaY));
    speed = Math.max(speed, 1.1);
  }, { passive: false });
  const modeBtns = [...tools.querySelectorAll('[data-dough]')];
  const setMode = (m) => { sim.setMode(m); pointers.clear(); for (const b of modeBtns) b.setAttribute('aria-pressed', String(b.dataset.dough === m)); };
  for (const b of modeBtns) b.addEventListener('click', () => { setMode(b.dataset.dough); audio.poke(0.6); });
  tools.querySelector('[data-dough-action="roll"]').addEventListener('click', () => { sim.rollBack(); audio.squish(3, 0.5); });
  return {
    reset() { pointers.clear(); speed = 0; sim.release(); setMode(sim.mode); },
    frame() {
      // Hold pressure slowly keeps pinching/resisting while fingers stay down
      if (pointers.size) {
        const pts = [...pointers.values()].map((f) => ({ ...f, dx: 0, dy: 0 }));
        if (pointers.size === 1 && sim.mode === 'pinch') sim.applyHands(pts);
      }
      const s = Math.max(speed, sim.tension * 0.45);
      speed = 0;
      return { speed: s, x: lastX };
    },
  };
}
