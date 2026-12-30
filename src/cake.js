// Pure solid-cake cutting, piece physics, and moulding simulation (no DOM).
import { polyArea, polyCentroid, clipPoly, convexHull, pointInPoly, ensureCCW, approxR, makeCircle, worldPts } from './poly.js';
export { worldPts };

const PLATE_R = 0.48, CAKE_R = 0.385, MAX_PIECES = 18, MIN_AREA = 0.008;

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
      squash: withGlow ? 0.22 : 0, squashV: 0, seamGlow: withGlow ? 1 : 0, r: CAKE_R, spr, area: polyArea(circle),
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
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    if (len < 0.045) return null;
    const nx = -dy / len, ny = dx / len, next = [];
    let cutCount = 0, hitX = 0;
    for (const p of this.pieces) {
      if (this.pieces.length + cutCount >= MAX_PIECES) { next.push(p); continue; }
      const wp = ensureCCW(worldPts(p));
      let hasPos = false, hasNeg = false;
      for (const [wx, wy] of wp) {
        const d = (wx - x1) * nx + (wy - y1) * ny;
        if (d > 0.006) hasPos = true;
        if (d < -0.006) hasNeg = true;
      }
      if (!hasPos || !hasNeg) { next.push(p); continue; }
      const a = ensureCCW(clipPoly(wp, x1, y1, nx, ny));
      const b = ensureCCW(clipPoly(wp, x1, y1, -nx, -ny));
      if (a.length < 3 || b.length < 3 || polyArea(a) < MIN_AREA || polyArea(b) < MIN_AREA) { next.push(p); continue; }
      const makeHalf = (poly, sign) => {
        const [cx, cy] = polyCentroid(poly), local = poly.map(([wx, wy]) => [wx - cx, wy - cy]);
        const spr = p.spr.map((sp) => this.toWorldSpr(p, sp))
          .filter((sp) => ((sp.x - x1) * nx + (sp.y - y1) * ny) * sign >= 0)
          .map((sp) => ({ x: sp.x - cx, y: sp.y - cy, a: sp.a, c: sp.c }));
        return {
          id: this.nextId++, pts: local, x: cx + nx * sign * 0.006, y: cy + ny * sign * 0.006,
          vx: p.vx + nx * sign * 0.0055, vy: p.vy + ny * sign * 0.0055, rot: 0, rotV: sign * (this.rng() - 0.5) * 0.012,
          squash: 0.14, squashV: -0.02, seamGlow: 1, r: approxR(local), spr, area: polyArea(local),
        };
      };
      next.push(makeHalf(a, 1), makeHalf(b, -1));
      cutCount++; hitX += p.x;
      this.spawnCrumbs((x1 + x2) * 0.5, (y1 + y2) * 0.5, 9, 0.03, 0.0055);
    }
    if (!cutCount) return null;
    this.pieces = next; this.whole = false; this.moulding = 0;
    return { count: cutCount, x: hitX / cutCount, intensity: Math.min(1, 0.65 + cutCount * 0.25) };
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
      rot: 0, rotV: 0, squash: 0.24, squashV: -0.025, seamGlow: 1, r: approxR(local), spr, area: polyArea(local),
    };
  }

  mouldAll() {
    if (this.pieces.length === 1 && this.whole) { this.pieces[0].squashV = -0.06; return false; }
    this.grabId = null; this.moulding = 1;
    return true;
  }

  keepOnPlate(p) {
    const dx = p.x - 0.5, dy = p.y - 0.5, d = Math.hypot(dx, dy), maxD = Math.max(0.02, PLATE_R - p.r * 0.72);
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
      this.moulding += dt;
      let maxD = 0;
      for (const p of this.pieces) {
        p.x += (0.5 - p.x) * 0.14; p.y += (0.5 - p.y) * 0.14; p.rot *= 0.85;
        p.squash = 0.16 * Math.sin(this.moulding * 18); p.seamGlow = 1;
        maxD = Math.max(maxD, Math.hypot(p.x - 0.5, p.y - 0.5));
      }
      if (this.moulding > 0.55 || maxD < 0.025) { this.reset(true); return { reformed: true }; }
      return null;
    }
    for (const p of this.pieces) {
      if (p.id !== this.grabId) { p.x += p.vx; p.y += p.vy; }
      p.vx *= 0.84; p.vy *= 0.84; p.rot += p.rotV; p.rotV *= 0.82;
      p.squashV += -0.22 * p.squash; p.squashV *= 0.72; p.squash += p.squashV;
      p.seamGlow = Math.max(0, p.seamGlow - dt * 1.4);
      this.keepOnPlate(p);
    }
    if (this.mode !== 'mould') {
      for (let i = 0; i < this.pieces.length; i++) for (let j = i + 1; j < this.pieces.length; j++) {
        const a = this.pieces[i], b = this.pieces[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-4, minD = (a.r + b.r) * 0.78;
        if (d < minD) {
          const push = (minD - d) * 0.08, nx = dx / d, ny = dy / d;
          if (a.id !== this.grabId) { a.x -= nx * push; a.y -= ny * push; }
          if (b.id !== this.grabId) { b.x += nx * push; b.y += ny * push; }
        }
      }
    }
    return null;
  }
}
