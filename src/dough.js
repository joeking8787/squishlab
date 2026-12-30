// Pure resistive viscoplastic Playdough bar simulation (no DOM).
const N = 25, HALF_LEN = 0.40, BASE_W = 0.205, MIN_W = 0.042, MAX_W = 0.33;
const endProfile = (u) => { const e = Math.min(u, 1 - u); return e < 0.12 ? 0.52 + 0.48 * Math.sin((e / 0.12) * Math.PI * 0.5) : 1; };

export class DoughSim {
  constructor(rng = Math.random) {
    this.rng = rng; this.mode = 'pinch'; this.nodes = []; this.grips = [];
    this.tension = 0; this.scrunchAmt = 0; this.targetVol = 0; this.reform = 0;
    this.grain = Array.from({ length: 130 }, () => ({
      u: this.rng(), v: (this.rng() - 0.5) * 1.65, r: 0.002 + this.rng() * 0.0038, light: this.rng() > 0.52,
    }));
    this.reset();
  }

  reset(bounce = false) {
    this.reform = 0; this.tension = 0; this.scrunchAmt = 0; this.grips = [];
    this.nodes = Array.from({ length: N }, (_, i) => {
      const u = i / (N - 1), x = 0.5 - HALF_LEN + u * HALF_LEN * 2, w = BASE_W * endProfile(u);
      return { u, x, y: 0.5, vx: 0, vy: 0, restX: x, restY: 0.5, w: bounce ? w * 1.1 : w, wv: 0, restW: w, ridge: 0 };
    });
    this.targetVol = this.volume();
  }

  setMode(mode) { this.mode = mode; this.grips = []; }
  release() { this.grips = []; }
  rollBack() { this.reform = 1; this.grips = []; }

  volume() {
    let v = 0;
    for (let i = 0; i < N - 1; i++) v += Math.hypot(this.nodes[i + 1].x - this.nodes[i].x, this.nodes[i + 1].y - this.nodes[i].y) * (this.nodes[i].w + this.nodes[i + 1].w) * 0.5;
    return v;
  }

  influence(n, x, y, reach = 0.14) {
    const d = Math.hypot(n.x - x, n.y - y);
    if (d >= reach) return 0;
    const t = 1 - d / reach;
    return t * t * (3 - 2 * t);
  }

  poke(x, y, s = 1) {
    let hit = false;
    for (const n of this.nodes) {
      const k = this.influence(n, x, y, 0.14);
      if (k > 0.05) { n.wv -= 0.028 * k * s; n.vy += (n.y - y) * 0.04 * k * s; n.ridge = Math.min(1, n.ridge + 0.18 * k * s); hit = true; }
    }
    if (hit) this.scrunchAmt = Math.min(1, this.scrunchAmt + 0.5 * s);
    return hit;
  }

  applyHands(points) {
    this.grips = points.map(({ x, y, kind }) => ({ x, y, kind: kind || this.mode }));
    if (!points.length) return null;
    if (points.length === 1) {
      const { x, y, dx, dy } = points[0];
      return this.mode === 'pinch' ? this.pinchAt(x, y, dx, dy) : this.mode === 'stretch' ? this.stretchAt(x, y, dx, dy) : this.kneadAt(x, y, dx, dy);
    }
    const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
    const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
    let radial = 0;
    for (const p of points) {
      const rx = p.x - cx, ry = p.y - cy, rl = Math.hypot(rx, ry) || 1;
      radial += (p.dx * rx + p.dy * ry) / rl;
      this.kneadAt(p.x, p.y, p.dx * 0.65, p.dy * 0.65);
    }
    if (radial < -0.002) { this.pinchSpan(cx, cy, Math.min(0.28, Math.abs(radial) * 9)); return { kind: 'scrunch', x: cx, intensity: Math.min(1, Math.abs(radial) * 45) }; }
    if (radial > 0.002) { this.pullSpan(cx, Math.min(0.32, radial * 8)); return { kind: 'stretch', x: cx, intensity: Math.min(1, radial * 45) }; }
    return null;
  }

  pinchAt(x, y, dx, dy) {
    const move = Math.hypot(dx, dy), amt = Math.min(1, 0.25 + move * 28);
    const dOff = Math.max(0.055, 0.13 - Math.min(0.07, move * 2));
    this.grips = [{ x: x - dOff, y: y - 0.02, kind: 'pinch' }, { x: x + dOff, y: y + 0.02, kind: 'pinch' }];
    this.pinchSpan(x, y, amt * 0.085);
    if (move > 0.001) for (const n of this.nodes) { const k = this.influence(n, x, y, 0.2); n.vx += dx * 0.22 * k; n.vy += dy * 0.24 * k; }
    return { kind: 'scrunch', x, intensity: amt };
  }

  pinchSpan(cx, cy, strength) {
    let displaced = 0;
    for (const n of this.nodes) {
      const k = this.influence(n, cx, cy, 0.18);
      if (!k) continue;
      const resist = Math.max(0.18, (n.w - MIN_W) / (BASE_W - MIN_W));
      const nw = Math.max(MIN_W, n.w - strength * k * resist);
      displaced += n.w - nw; n.w = nw; n.restW += (nw - n.restW) * 0.14;
      n.x += (cx - n.x) * 0.09 * k * resist; n.ridge = Math.min(1, n.ridge + 0.28 * k * resist);
    }
    if (displaced > 0) for (const n of this.nodes) {
      const d = Math.abs(n.x - cx);
      if (d > 0.11 && d < 0.38) { const nw = Math.min(MAX_W, n.w + displaced * 0.08); n.w = nw; n.restW += (nw - n.restW) * 0.1; }
    }
    this.scrunchAmt = Math.min(1, this.scrunchAmt + 0.4); this.tension = Math.min(1, this.tension + 0.18);
  }

  stretchAt(x, y, dx, dy) {
    const pull = Math.hypot(dx, dy), side = x >= 0.5 ? 1 : -1;
    this.grips = [{ x, y, kind: 'stretch' }, { x: 1 - x, y, kind: 'stretch' }];
    const mag = Math.max(0.008, Math.abs(dx) * 1.15 + Math.abs(dy) * 0.35);
    this.pullSpan(0.5, mag * 0.55);
    for (const n of this.nodes) {
      const k = this.influence(n, x, y, 0.24);
      n.vx += (dx * 0.28 + side * mag * 0.06) * k; n.vy += dy * 0.22 * k;
    }
    return { kind: 'stretch', x, intensity: Math.min(1, 0.35 + pull * 26) };
  }

  pullSpan(cx, amount) {
    const curLen = Math.max(0.24, this.nodes[N - 1].x - this.nodes[0].x);
    const resist = Math.max(0.2, 1 - Math.max(0, curLen - 0.80) / 0.36), eff = amount * resist;
    for (const n of this.nodes) {
      const dir = (n.x - cx) / (curLen * 0.5 || 1);
      n.x = Math.max(0.04, Math.min(0.96, n.x + dir * eff)); n.restX += (n.x - n.restX) * 0.1;
      n.w = Math.max(MIN_W, n.w - eff * Math.max(0, 1 - Math.abs(dir) * 0.85) * 0.30);
      n.restW += (n.w - n.restW) * 0.08; n.ridge = Math.max(0, n.ridge - eff * 1.8);
    }
    this.tension = Math.min(1, this.tension + 0.25 + (1 - resist) * 0.2);
  }

  kneadAt(x, y, dx, dy) {
    const move = Math.hypot(dx, dy);
    for (const n of this.nodes) {
      const k = this.influence(n, x, y, 0.16);
      if (!k) continue;
      n.vx += dx * 0.24 * k; n.vy += dy * 0.24 * k;
      n.restX += dx * 0.07 * k; n.restY += dy * 0.07 * k;
      n.w = Math.max(MIN_W, Math.min(MAX_W, n.w - move * 0.22 * k));
      n.ridge = Math.min(1, n.ridge + move * 1.2 * k);
    }
    this.scrunchAmt = Math.min(1, this.scrunchAmt + move * 6);
    return move > 0.004 ? { kind: 'scrunch', x, intensity: Math.min(1, move * 24) } : null;
  }

  wheel(x, y, delta) {
    if (delta < 0) { this.pinchSpan(x, y, 0.032); return { kind: 'scrunch', x, intensity: 0.7 }; }
    this.pullSpan(0.5, 0.022); return { kind: 'stretch', x, intensity: 0.7 };
  }

  step() {
    const dt = 1 / 60;
    if (this.reform > 0) {
      this.reform += dt;
      for (let i = 0; i < N; i++) {
        const n = this.nodes[i], tx = 0.5 - HALF_LEN + n.u * HALF_LEN * 2, tw = BASE_W * endProfile(n.u);
        n.x += (tx - n.x) * 0.15; n.y += (0.5 - n.y) * 0.15; n.w += (tw - n.w) * 0.15;
        n.restX = n.x; n.restY = n.y; n.restW = n.w; n.ridge *= 0.85; n.vx = 0; n.vy = 0;
      }
      this.tension *= 0.85; this.scrunchAmt *= 0.85;
      if (this.reform > 0.52) { this.reset(true); return { reformed: true }; }
      return null;
    }
    for (let i = 0; i < N; i++) {
      const n = this.nodes[i];
      n.vx += (n.restX - n.x) * 0.045; n.vy += (n.restY - n.y) * 0.045;
      n.vx *= 0.76; n.vy *= 0.76;
      n.x = Math.max(0.04, Math.min(0.96, n.x + n.vx)); n.y = Math.max(0.12, Math.min(0.88, n.y + n.vy));
      n.wv += (n.restW - n.w) * 0.08; n.wv *= 0.7; n.w = Math.max(MIN_W, Math.min(MAX_W, n.w + n.wv));
      if (i > 0 && i < N - 1) {
        n.y += ((this.nodes[i - 1].y + this.nodes[i + 1].y) * 0.5 - n.y) * 0.12;
        n.w += ((this.nodes[i - 1].w + this.nodes[i + 1].w) * 0.5 - n.w) * 0.08;
      }
      n.ridge *= 0.996;
    }
    const curV = this.volume();
    if (curV > 1e-4) {
      const scale = 1 + (this.targetVol / curV - 1) * 0.04;
      for (const n of this.nodes) n.w = Math.max(MIN_W, Math.min(MAX_W, n.w * scale));
    }
    this.tension *= 0.92; this.scrunchAmt *= 0.9;
    return null;
  }
}
