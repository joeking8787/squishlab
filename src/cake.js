// Pure solid-cake cutting (with real partial slits), piece physics, and moulding simulation.
import { polyArea, polyCentroid, convexHull, pointInPoly, ensureCCW, approxR, makeCircle, worldPts } from './poly.js';
import { splitPiece, clipSegToPoly, snapCutPoint } from './split.js';
export { worldPts };

const PLATE_R = 0.48, CAKE_R = 0.385, MAX_PIECES = 120, MIN_AREA = 0.00018;
const effR = (p) => Math.sqrt(p.area / Math.PI);

export function worldSlits(p) {
  if (!p.slits?.length) return [];
  const c = Math.cos(p.rot), s = Math.sin(p.rot);
  return p.slits.map((l) => ({
    x1: p.x + l.x1 * c - l.y1 * s, y1: p.y + l.x1 * s + l.y1 * c,
    x2: p.x + l.x2 * c - l.y2 * s, y2: p.y + l.x2 * s + l.y2 * c,
  }));
}
const toLocalSlit = (cx, cy, l) => ({ x1: l.x1 - cx, y1: l.y1 - cy, x2: l.x2 - cx, y2: l.y2 - cy });
function toLocalSlitRot(p, l) {
  const c = Math.cos(-p.rot), s = Math.sin(-p.rot);
  const tr = (x, y) => { const dx = x - p.x, dy = y - p.y; return [dx * c - dy * s, dx * s + dy * c]; };
  const [x1, y1] = tr(l.x1, l.y1), [x2, y2] = tr(l.x2, l.y2);
  return { x1, y1, x2, y2 };
}

export function willTouch(p, x1, y1, x2, y2) {
  if (Math.hypot(x2 - x1, y2 - y1) < 0.018) return false;
  const wp = ensureCCW(worldPts(p)), ws = worldSlits(p);
  const p1 = snapCutPoint(x1, y1, wp, ws), p2 = snapCutPoint(x2, y2, wp, ws);
  return clipSegToPoly(p1[0], p1[1], p2[0], p2[1], wp).length > 0;
}

export class CakeSim {
  constructor(rng = Math.random) {
    this.rng = rng; this.nextId = 1; this.mode = 'cut';
    this.pieces = []; this.crumbs = []; this.trail = [];
    this.grabId = null; this.moulding = 0; this.whole = true; this.cutGuide = null;
    this.reset();
  }

  reset(withGlow = false) {
    this.nextId = 1; this.grabId = null; this.moulding = 0; this.whole = true; this.crumbs = [];
    const spr = Array.from({ length: 28 }, (_, i) => {
      const a = this.rng() * Math.PI * 2, d = Math.sqrt(this.rng()) * CAKE_R * 0.78;
      return { x: Math.cos(a) * d, y: Math.sin(a) * d, a: this.rng() * Math.PI, c: i % 5 };
    });
    const circle = ensureCCW(makeCircle(CAKE_R));
    this.pieces = [{
      id: this.nextId++, pts: circle, x: 0.5, y: 0.5, vx: 0, vy: 0, rot: 0, rotV: 0,
      squash: withGlow ? 0.22 : 0, squashV: 0, seamGlow: withGlow ? 1 : 0, r: CAKE_R, spr, area: polyArea(circle), slits: [],
    }];
  }

  setMode(mode) { this.mode = mode; this.grabId = null; }
  addTrail(x, y) { this.trail.push({ x, y, age: 0 }); if (this.trail.length > 26) this.trail.shift(); }

  spawnCrumbs(x, y, count, spread = 0.02, speed = 0.004) {
    for (let i = 0; i < count && this.crumbs.length < 70; i++) {
      const a = this.rng() * Math.PI * 2, v = (0.3 + this.rng() * 0.9) * speed;
      this.crumbs.push({
        x: x + (this.rng() - 0.5) * spread, y: y + (this.rng() - 0.5) * spread,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.0015,
        r: 0.004 + this.rng() * 0.006, life: 0.9 + this.rng() * 0.7, age: 0, kind: i % 3,
      });
    }
  }

  pieceAt(x, y, pad = 0.02) {
    return [...this.pieces].sort((a, b) => b.y - a.y).find((p) => pointInPoly(x, y, ensureCCW(worldPts(p)), pad)) || null;
  }

  poke(x, y, strength = 1) {
    const p = this.pieceAt(x, y, 0.05);
    if (!p) return false;
    p.squashV -= 0.06 * strength;
    this.spawnCrumbs(x, y, 4, 0.025, 0.003);
    return true;
  }

  toWorldSpr(p, sp) {
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    return { x: p.x + sp.x * c - sp.y * s, y: p.y + sp.x * s + sp.y * c, a: sp.a + p.rot, c: sp.c };
  }

  slice(x1, y1, x2, y2) {
    if (this.pieces.length >= MAX_PIECES) return null;
    if (Math.hypot(x2 - x1, y2 - y1) < 0.018) return null;
    const next = [];
    let cutCount = 0, slitCount = 0, hitX = 0, hits = 0;
    for (const p of this.pieces) {
      if (this.pieces.length + cutCount >= MAX_PIECES) { next.push(p); continue; }
      const wp = ensureCCW(worldPts(p)), ws = worldSlits(p);
      const res = splitPiece(wp, ws, x1, y1, x2, y2, MIN_AREA);
      if (!res) { next.push(p); continue; }
      hits++; hitX += p.x;
      if (!res.faces) {
        p.slits = res.slits.map((sl) => toLocalSlitRot(p, sl));
        p.seamGlow = 0.7; p.squashV -= 0.02;
        const last = res.slits.at(-1);
        if (last && slitCount < 6) this.spawnCrumbs((last.x1 + last.x2) * 0.5, (last.y1 + last.y2) * 0.5, 3, 0.015, 0.0035);
        slitCount++; next.push(p); continue;
      }
      const centers = res.faces.map((f) => polyCentroid(f));
      const midX = centers.reduce((t, c) => t + c[0], 0) / centers.length;
      const midY = centers.reduce((t, c) => t + c[1], 0) / centers.length;
      const wSpr = p.spr.map((sp) => this.toWorldSpr(p, sp));
      res.faces.forEach((face, idx) => {
        const [cx, cy] = centers[idx], local = face.map(([wx, wy]) => [wx - cx, wy - cy]);
        const area = polyArea(local), kick = Math.min(0.006, 0.0014 + Math.sqrt(area) * 0.025);
        const dx = cx - midX, dy = cy - midY, d = Math.hypot(dx, dy) || 1;
        const spr = wSpr.filter((sp) => pointInPoly(sp.x, sp.y, face, 0)).map((sp) => ({ x: sp.x - cx, y: sp.y - cy, a: sp.a, c: sp.c }));
        const slits = res.slits.filter((sl) => pointInPoly((sl.x1 + sl.x2) * 0.5, (sl.y1 + sl.y2) * 0.5, face, 0.002)).map((sl) => toLocalSlit(cx, cy, sl));
        next.push({
          id: this.nextId++, pts: local, x: cx + (dx / d) * kick, y: cy + (dy / d) * kick,
          vx: p.vx + (dx / d) * kick * 0.9, vy: p.vy + (dy / d) * kick * 0.9, rot: 0, rotV: (idx % 2 ? 1 : -1) * (this.rng() - 0.5) * 0.008,
          squash: Math.min(0.14, 0.06 + Math.sqrt(area) * 0.4), squashV: -0.015, seamGlow: 1, r: approxR(local), spr, area, slits,
        });
      });
      cutCount++;
      if (cutCount <= 6) this.spawnCrumbs(p.x, p.y, 4, 0.02, 0.0045);
    }
    if (!hits) return null;
    this.pieces = next;
    if (cutCount) { this.whole = false; this.moulding = 0; }
    return { count: cutCount, slits: slitCount, x: hitX / hits, intensity: Math.min(1, (cutCount ? 0.55 : 0.38) + (cutCount + slitCount) * 0.12) };
  }

  grab(x, y) { const p = this.pieceAt(x, y, 0.025); this.grabId = p ? p.id : null; return !!p; }
  release() { this.grabId = null; }
  dragPiece(dx, dy) {
    const p = this.pieces.find((q) => q.id === this.grabId);
    if (!p) return null;
    p.x += dx; p.y += dy; p.vx = dx * 0.45; p.vy = dy * 0.45;
    p.rotV += dx * 0.08; p.squash = Math.min(0.18, p.squash + Math.hypot(dx, dy) * 0.35);
    this.keepOnPlate(p);
    return this.mode === 'mould' ? this.tryMerge(p) : { moved: true, x: p.x };
  }
  tryMerge(p) {
    for (const q of this.pieces) {
      if (q.id === p.id || Math.hypot(q.x - p.x, q.y - p.y) >= (p.r + q.r) * 0.72) continue;
      const merged = this.mergeTwo(p, q);
      this.pieces = this.pieces.filter((it) => it.id !== p.id && it.id !== q.id);
      this.pieces.push(merged); this.grabId = merged.id; this.whole = this.pieces.length === 1;
      this.spawnCrumbs(merged.x, merged.y, 6, 0.025, 0.003);
      return { merged: true, x: merged.x, whole: this.whole };
    }
    return { moved: true, x: p.x };
  }
  mergeTwo(a, b) {
    const hull = ensureCCW(convexHull([...worldPts(a), ...worldPts(b)]));
    const [cx, cy] = polyCentroid(hull), local = hull.map(([wx, wy]) => [wx - cx, wy - cy]);
    const spr = [...a.spr.map((s) => this.toWorldSpr(a, s)), ...b.spr.map((s) => this.toWorldSpr(b, s))]
      .map((s) => ({ x: s.x - cx, y: s.y - cy, a: s.a, c: s.c })).slice(0, 32);
    return {
      id: this.nextId++, pts: local, x: cx, y: cy, vx: (a.vx + b.vx) * 0.3, vy: (a.vy + b.vy) * 0.3,
      rot: 0, rotV: 0, squash: 0.24, squashV: -0.025, seamGlow: 1, r: approxR(local), spr, area: polyArea(local), slits: [],
    };
  }
  mouldAll() {
    if (this.pieces.length === 1 && this.whole && !this.pieces[0].slits?.length) { this.pieces[0].squashV = -0.06; return false; }
    this.grabId = null; this.moulding = 1;
    return true;
  }

  keepOnPlate(p) {
    const dx = p.x - 0.5, dy = p.y - 0.5, d = Math.hypot(dx, dy), maxD = Math.max(0.02, PLATE_R - effR(p) * 0.68);
    if (d > maxD) { p.x = 0.5 + (dx / d) * maxD; p.y = 0.5 + (dy / d) * maxD; p.vx *= 0.4; p.vy *= 0.4; }
  }

  step() {
    const dt = 1 / 60;
    for (let i = this.trail.length - 1; i >= 0; i--) if ((this.trail[i].age += dt) > 0.24) this.trail.splice(i, 1);
    for (let i = this.crumbs.length - 1; i >= 0; i--) {
      const c = this.crumbs[i]; c.age += dt; c.x += c.vx; c.y += c.vy; c.vx *= 0.93; c.vy = c.vy * 0.93 + 0.00018;
      if (c.age >= c.life) this.crumbs.splice(i, 1);
    }
    if (this.moulding > 0) {
      this.moulding += dt; let maxD = 0;
      for (const p of this.pieces) {
        p.x += (0.5 - p.x) * 0.14; p.y += (0.5 - p.y) * 0.14; p.rot *= 0.85;
        p.squash = 0.16 * Math.sin(this.moulding * 18); p.seamGlow = 1;
        maxD = Math.max(maxD, Math.hypot(p.x - 0.5, p.y - 0.5));
      }
      if (this.moulding > 0.55 || (maxD < 0.025 && this.pieces.length > 1)) { this.reset(true); return { reformed: true }; }
      return null;
    }
    for (const p of this.pieces) {
      if (p.id !== this.grabId) { p.x += p.vx; p.y += p.vy; }
      p.vx *= 0.84; p.vy *= 0.84; p.rot += p.rotV; p.rotV *= 0.82;
      p.squashV += -0.22 * p.squash; p.squashV *= 0.72; p.squash += p.squashV;
      p.seamGlow = Math.max(0, p.seamGlow - dt * 1.4);
      this.keepOnPlate(p);
    }
    if (this.mode !== 'mould' && this.pieces.length > 1) {
      for (let i = 0; i < this.pieces.length; i++) for (let j = i + 1; j < this.pieces.length; j++) {
        const a = this.pieces[i], b = this.pieces[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-4;
        const minD = (effR(a) + effR(b)) * 0.72;
        if (d < minD) {
          const push = Math.min(0.004, (minD - d) * 0.05), nx = dx / d, ny = dy / d;
          if (a.id !== this.grabId) { a.x -= nx * push; a.y -= ny * push; }
          if (b.id !== this.grabId) { b.x += nx * push; b.y += ny * push; }
        }
      }
    }
    return null;
  }
}
