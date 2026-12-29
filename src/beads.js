// Foam beads packed in a crunchy slime. Pure, like sim.js, which owns and drives them.
// Positions are 0..1 across the bowl and speeds are bowl widths per 1/60 s step.
const BOWL = 0.46;          // no bead edge ever passes this distance from the centre
const DRAG = 0.8;           // speed kept each step inside the thick base
const CARRY = 0.1;          // how much the moving slime takes beads with it
const ROLL = 0.00005;       // downhill pull into dents
const PULL = 0.12;          // how hard a press packs nearby beads together
const FINGER = 0.055;       // fingertip radius that shoves beads aside
const SPREAD = 0.00003;     // faint push that evens the beads out again over some seconds
const SPREAD_REACH = 1.6;   // in bead contact distances
const MAX_SPEED = 0.05;
const THRESHOLD = 0.1;     // compression below this is silent
const COOLDOWN = 2;         // steps between crunches of one bead: 33 ms, never under 18 ms
const MAX_EVENTS = 64;

export class Beads {
  constructor({ count, radius, stiffness }, random) {
    this.count = count;
    this.stiffness = stiffness;
    this.data = new Float32Array(count * 4); // x, y, radius, colour mix: also the GPU buffer
    this.vx = new Float32Array(count);
    this.vy = new Float32Array(count);
    this.impulse = new Float32Array(count);  // compression felt since the last step
    this.cool = new Uint8Array(count);
    this.events = [];
    for (let i = 0; i < count; i++) {
      const r = radius * (0.85 + random() * 0.3);
      // Golden-angle spiral with a little jitter: evenly packed, never in rows.
      const far = Math.sqrt((i + 0.5) / count) * (0.44 - r), turn = i * 2.39996 + random() * 0.5;
      this.data.set([0.5 + Math.cos(turn) * far, 0.5 + Math.sin(turn) * far, r, random()], i * 4);
      this.clampBead(i);
    }
  }

  // A fingertip pressing down packs beads together. strength 1 is a full poke.
  press(x, y, radius, strength) {
    const { data, vx, vy, impulse } = this;
    for (let i = 0; i < this.count; i++) {
      const dx = data[i * 4] - x, dy = data[i * 4 + 1] - y;
      const w = Math.exp(-(dx * dx + dy * dy) / (radius * radius)) * strength;
      vx[i] -= dx * w * PULL;
      vy[i] -= dy * w * PULL;
      impulse[i] += w;
    }
  }

  // A finger sliding by (dx, dy) shoves the beads it touches ahead of itself.
  push(x, y, dx, dy) {
    const { data, vx, vy } = this;
    for (let i = 0; i < this.count; i++) {
      const ox = data[i * 4] - x, oy = data[i * 4 + 1] - y;
      const d = Math.hypot(ox, oy) || 1e-6, deep = FINGER + data[i * 4 + 2] - d;
      if (deep <= 0) continue;
      vx[i] += ox / d * deep * 0.35 + dx * 0.3;
      vy[i] += oy / d * deep * 0.35 + dy * 0.3;
    }
  }

  // One 1/60 s step on top of the slime grid (n by n heights h and surface speeds gx, gy).
  step(n, h, gx, gy) {
    const { data, vx, vy } = this;
    for (let i = 0; i < this.count; i++) {
      const cx = Math.floor(data[i * 4] * n), cy = Math.floor(data[i * 4 + 1] * n), c = cy * n + cx;
      vx[i] = vx[i] * DRAG + gx[c] * CARRY - (h[c + 1] - h[c - 1]) * 0.5 * n * ROLL;
      vy[i] = vy[i] * DRAG + gy[c] * CARRY - (h[c + n] - h[c - n]) * 0.5 * n * ROLL;
      const speed = Math.hypot(vx[i], vy[i]);
      if (speed > MAX_SPEED) { vx[i] *= MAX_SPEED / speed; vy[i] *= MAX_SPEED / speed; }
      data[i * 4] += vx[i];
      data[i * 4 + 1] += vy[i];
    }
    this.collide();
    for (let i = 0; i < this.count; i++) { this.clampBead(i); this.crunch(i); }
  }

  // Every pair once. 140 beads is under 10,000 cheap checks, so no spatial hash is needed.
  collide() {
    const { data, vx, vy, impulse, count, stiffness } = this;
    for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
      const a = i * 4, b = j * 4, dx = data[b] - data[a], dy = data[b + 1] - data[a + 1];
      const touch = data[a + 2] + data[b + 2], reach = touch * SPREAD_REACH, d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach) continue;
      const d = Math.sqrt(d2), nx = d > 0 ? dx / d : 1, ny = d > 0 ? dy / d : 0;
      let kick = SPREAD * (1 - d / reach);
      if (d < touch) {
        const shift = (touch - d) * 0.5 * stiffness;
        data[a] -= nx * shift; data[a + 1] -= ny * shift;
        data[b] += nx * shift; data[b + 1] += ny * shift;
        const closing = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny;
        if (closing > 0) {
          kick += closing * 0.5 * stiffness;
          // Hardest single contact, not the sum: a bead resting among many stays quiet.
          impulse[i] = Math.max(impulse[i], closing / touch);
          impulse[j] = Math.max(impulse[j], closing / touch);
        }
      }
      vx[i] -= nx * kick; vy[i] -= ny * kick;
      vx[j] += nx * kick; vy[j] += ny * kick;
    }
  }

  clampBead(i) {
    const { data } = this, x = data[i * 4] - 0.5, y = data[i * 4 + 1] - 0.5;
    const d = Math.hypot(x, y), most = BOWL - data[i * 4 + 2] - 1e-6; // room for float rounding
    if (d <= most) return;
    data[i * 4] = 0.5 + x / d * most;
    data[i * 4 + 1] = 0.5 + y / d * most;
  }

  crunch(i) {
    const felt = this.impulse[i];
    this.impulse[i] = 0;
    if (this.cool[i]) this.cool[i]--;
    if (this.cool[i] || felt <= THRESHOLD || this.events.length >= MAX_EVENTS) return;
    this.cool[i] = COOLDOWN;
    this.events.push({ x: this.data[i * 4], y: this.data[i * 4 + 1], intensity: Math.min(1, Math.sqrt((felt - THRESHOLD) / (1 - THRESHOLD))) });
  }

  takeEvents() { const e = this.events; this.events = []; return e; }
}
