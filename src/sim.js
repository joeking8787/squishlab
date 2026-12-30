// Spring-grid slime simulation. Pure: no DOM, WebGL or audio, runs under Node.
// All coordinates are 0..1 across the bowl, x to the right and y down.
// One step() is 1/60 s. Every feel number comes from the slime's type.
import { Beads } from './beads.js';

export const N = 96;
const CELLS = N * N;
const POKE_R = 0.075, DRAG_R = 0.085, SQUISH_R = 0.17;
const MIX_SETTLE = 0.0009; // how slowly streaks drift back to the resting marble
const STREAK_INK = 0.4;    // how much second colour a passing fingertip leaves
const MAX_BUBBLES = 12;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class Sim {
  constructor(type, random = Math.random) {
    this.random = random;
    for (const k of ['h', 'vh', 'ox', 'oy', 'vx', 'vy', 'mix', 'mixRest', 'tmp', 'wall'])
      this[k] = new Float32Array(CELLS);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      // Grip fades out at the bowl wall so slime is never pulled out of the bowl.
      const r = Math.hypot((x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) * 2;
      this.wall[y * N + x] = clamp((1.02 - r) / 0.22, 0, 1);
    }
    this.setType(type);
  }

  setType(type) {
    this.type = type;
    for (const k of ['h', 'vh', 'ox', 'oy', 'vx', 'vy']) this[k].fill(0);
    this.bubbles = [];
    this.pops = [];
    this.foamEvents = [];
    this.foamCool = 0;
    // Resting marble: soft ribbons of the second colour, different every time.
    const a = this.random() * 6.28, b = this.random() * 6.28, turn = this.random() * 6.28;
    const cs = Math.cos(turn), sn = Math.sin(turn);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = (x / N - 0.5) * cs - (y / N - 0.5) * sn, py = (x / N - 0.5) * sn + (y / N - 0.5) * cs;
      const bend = Math.sin(px * 7 + a) * 0.9 + Math.sin(px * 13 - py * 5 + b) * 0.35;
      const wave = 0.5 + 0.5 * Math.sin(py * 17 + bend * 1.6 + b);
      this.mix[y * N + x] = this.mixRest[y * N + x] = wave * wave * wave * 0.85;
    }
    this.beads = type.beads?.enabled ? new Beads(type.beads, this.random) : null;
  }

  // The live beads (count, data = x, y, radius, colour mix each), or null for a plain slime.
  getBeads() { return this.beads; }

  // Crunches since the last call: [{ x, y, intensity 0..1 }].
  takeCrunches() {
    if (this.beads) return this.beads.takeEvents();
    const e = this.foamEvents; this.foamEvents = []; return e;
  }

  emitFoam(x, y, intensity, count = 1) {
    if (!this.type.foam || this.beads || intensity < 0.14 || this.foamEvents.length > 24) return;
    for (let i = 0; i < count; i++) {
      this.foamEvents.push({ x: clamp(x + (this.random() - 0.5) * 0.12, 0, 1), y: clamp(y + (this.random() - 0.5) * 0.12, 0, 1), intensity: clamp(intensity, 0.1, 1) });
    }
  }

  // Visit every cell within reach of (x, y); t is squared distance over radius squared.
  around(x, y, radius, fn) {
    const reach = radius * 2.2;
    const x0 = Math.max(0, Math.floor((x - reach) * N)), x1 = Math.min(N - 1, Math.ceil((x + reach) * N));
    const y0 = Math.max(0, Math.floor((y - reach) * N)), y1 = Math.min(N - 1, Math.ceil((y + reach) * N));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const dx = (i + 0.5) / N - x, dy = (j + 0.5) / N - y;
      fn(j * N + i, (dx * dx + dy * dy) / (radius * radius), dx, dy);
    }
  }

  // Push down in the middle; the slime squeezed out makes a raised ring.
  press(x, y, radius, power) {
    const { vh, vx, vy, wall } = this;
    this.around(x, y, radius, (i, t, dx, dy) => {
      const w = Math.exp(-t) * wall[i];
      vh[i] -= power * w * (1 - 0.55 * t);
      vx[i] += dx * w * power * 0.35;
      vy[i] += dy * w * power * 0.35;
    });
    if (this.beads) this.beads.press(x, y, radius, power / this.type.dent);
    else this.emitFoam(x, y, power / this.type.dent * 0.85, Math.min(4, Math.ceil(power / this.type.dent * 2.5)));
  }

  poke(x, y, strength = 1) { this.press(x, y, POKE_R, strength * this.type.dent); }

  squish(points, strength = 1) {
    if (!points.length) return;
    const power = strength * this.type.dent * (0.75 + 0.12 * Math.min(points.length, 5));
    let cx = 0, cy = 0;
    for (const p of points) {
      this.press(p.x, p.y, SQUISH_R, power);
      cx += p.x / points.length; cy += p.y / points.length;
    }
    this.press(cx, cy, SQUISH_R * 1.3, power * 0.5);
  }

  // Pull the surface along with a finger that moved by (dx, dy) to reach (x, y).
  drag(x, y, dx, dy) {
    const len = Math.hypot(dx, dy);
    if (!(len > 0)) return;
    const { grip, maxStretch, dent } = this.type;
    const { ox, oy, vx, vy, vh, wall, mix } = this;
    const cap = Math.min(1, 0.05 / len), mx = dx * cap, my = dy * cap;
    const parts = Math.min(8, Math.ceil(len / (DRAG_R * 0.5)));
    for (let s = 1; s <= parts; s++) {
      const back = 1 - s / parts;
      this.around(x - dx * back, y - dy * back, DRAG_R, (i, t) => {
        // Grip slips as the slime nears its longest stretch in this direction.
        const along = (ox[i] * dx + oy[i] * dy) / len;
        const hold = clamp(1 - along / maxStretch, 0, 1);
        const w = Math.exp(-t) * grip * hold * wall[i];
        vx[i] += (mx - vx[i]) * w;
        vy[i] += (my - vy[i]) * w;
        vh[i] -= Math.exp(-t * 1.6) * wall[i] * dent * 0.12 / parts;
        // The fingertip draws up a thin ribbon of the second colour.
        mix[i] += (1 - mix[i]) * Math.exp(-t * 14) * wall[i] * STREAK_INK;
      });
      if (this.beads) this.beads.push(x - dx * back, y - dy * back, mx / parts, my / parts);
    }
    if (!this.beads && this.type.foam && !this.foamCool) {
      this.foamCool = 2;
      this.emitFoam(x, y, clamp(len * 26, 0.15, 0.95), 2);
    }
  }

  bubble(x, y) {
    if (this.bubbles.length >= MAX_BUBBLES || Math.hypot(x - 0.5, y - 0.5) > 0.44) return false;
    const r = this.random;
    this.bubbles.push({ x, y, age: 0, life: 28 + r() * 40, size: 0.018 + r() * 0.02, sway: r() * 6.28, r: 0 });
    return true;
  }

  takePops() { const p = this.pops; this.pops = []; return p; }

  step() {
    const { h, vh, ox, oy, vx, vy, wall } = this;
    const { stiffness, damping, spread, recover, bulge } = this.type;
    if (this.foamCool > 0) this.foamCool--;
    this.stepBubbles();
    for (let y = 0; y < N; y++) {
      const up = y ? -N : 0, down = y < N - 1 ? N : 0;
      for (let x = 0; x < N; x++) {
        const i = y * N + x, l = x ? i - 1 : i, r = x < N - 1 ? i + 1 : i, u = i + up, d = i + down;
        // Squeezed slime bulges up, stretched slime thins out.
        const squeeze = (ox[l] - ox[r] + oy[u] - oy[d]) * N * 0.5;
        vh[i] = (vh[i] - stiffness * h[i] + spread * (h[l] + h[r] + h[u] + h[d] - 4 * h[i])
          + bulge * clamp(squeeze, -1.5, 1.5) * wall[i]) * damping;
        vx[i] = (vx[i] - recover * ox[i] + spread * 0.25 * (ox[l] + ox[r] + ox[u] + ox[d] - 4 * ox[i])) * damping;
        vy[i] = (vy[i] - recover * oy[i] + spread * 0.25 * (oy[l] + oy[r] + oy[u] + oy[d] - 4 * oy[i])) * damping;
      }
    }
    for (let i = 0; i < CELLS; i++) {
      h[i] = clamp(h[i] + vh[i], -1.1, 0.8);
      ox[i] += vx[i];
      oy[i] += vy[i];
    }
    this.carryColour();
    if (this.beads) this.beads.step(N, h, vx, vy);
  }

  // Move the colour-mix channel along with the surface (semi-Lagrangian advection).
  carryColour() {
    const { mix, mixRest, tmp, ox, oy, vx, vy } = this;
    const { streak } = this.type;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      let v = mix[i];
      if (Math.abs(vx[i]) + Math.abs(vy[i]) > 1e-5) {
        // Springing back carries less colour than the finger did, so streaks stay.
        const k = vx[i] * ox[i] + vy[i] * oy[i] < 0 ? N * (1 - streak) * 0.5 : N;
        const sx = clamp(x - vx[i] * k, 0, N - 1.001), sy = clamp(y - vy[i] * k, 0, N - 1.001);
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, j = iy * N + ix;
        v = (mix[j] * (1 - fx) + mix[j + 1] * fx) * (1 - fy) + (mix[j + N] * (1 - fx) + mix[j + N + 1] * fx) * fy;
      }
      tmp[i] = v + (mixRest[i] - v) * MIX_SETTLE;
    }
    this.mix = tmp;
    this.tmp = mix;
  }

  stepBubbles() {
    for (const b of this.bubbles) {
      b.age++;
      const rise = Math.min(1, b.age / b.life);
      b.r = b.size * (0.25 + 0.75 * rise);
      b.x += Math.sin(b.age * 0.16 + b.sway) * 0.0004;
      b.y -= 0.0004;
      this.around(b.x, b.y, b.r * 1.3, (i, t) => { this.vh[i] += Math.exp(-t) * 0.02 * rise; });
      if (rise >= 1) {
        b.done = true;
        this.press(b.x, b.y, b.r * 1.5, 0.22);
        this.pops.push({ x: b.x, y: b.y, r: b.r });
      }
    }
    if (this.bubbles.some((b) => b.done)) this.bubbles = this.bubbles.filter((b) => !b.done);
  }
}
