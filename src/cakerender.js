// Tactile 3D layered solid-cake Canvas2D renderer matching Squish Lab's studio aesthetic.
import { worldPts } from './poly.js';
import { willTouch, worldSlits } from './cake.js';

const DEPTH = 0.115;
const parse = (h) => parseInt(h.slice(1), 16);
const rgba = (h, a = 1) => { const n = parse(h); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
const shade = (h, k) => {
  const n = parse(h), c = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
};
function tracePoly(ctx, pts, toX, toY, dy = 0) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(toX(x), toY(y + dy)) : ctx.moveTo(toX(x), toY(y + dy))));
  ctx.closePath();
}

export class CakeRenderer {
  constructor(canvas, scene) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.scene = scene;
    this.cake = null; this.ratio = 1; this.box = { x: 0.5, y: 0.5, radius: 100 };
  }

  setSlime(slime) { this.cake = slime.cake; }

  resize(width, height, bottomSpace) {
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);
    const free = height - bottomSpace;
    this.box = { x: width / 2, y: free / 2 + 4, radius: Math.max(48, Math.min(width, free) * 0.485) };
  }

  draw(sim, time) {
    if (!this.cake) return;
    const { ctx, canvas, box, ratio, scene, cake } = this;
    const W = canvas.width, H = canvas.height, R = box.radius * ratio;
    const cx = box.x * ratio, cy = box.y * ratio, D = R * 2;
    const toX = (x) => cx + (x - 0.5) * D, toY = (y) => cy + (y - 0.5) * D;

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, scene.bgTop); bg.addColorStop(1, scene.bgBottom);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // Ceramic serving plate
    ctx.fillStyle = rgba(scene.shadow, 0.24);
    ctx.beginPath(); ctx.ellipse(cx + R * 0.025, cy + R * 0.055, R * 0.99, R * 0.97, 0, 0, Math.PI * 2); ctx.fill();
    const plate = ctx.createRadialGradient(cx - R * 0.28, cy - R * 0.3, R * 0.1, cx, cy, R);
    plate.addColorStop(0, scene.floor); plate.addColorStop(0.86, scene.bowl); plate.addColorStop(1, scene.rimShade);
    ctx.fillStyle = plate; ctx.beginPath(); ctx.arc(cx, cy, R * 0.985, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba(scene.rimShade, 0.45); ctx.lineWidth = Math.max(1.5, R * 0.014);
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.90, 0, Math.PI * 2); ctx.stroke();

    if (sim.moulding > 0) {
      const k = Math.min(1, sim.moulding * 2);
      ctx.strokeStyle = rgba(cake.drip, (1 - k) * 0.7); ctx.lineWidth = Math.max(3, R * 0.025);
      ctx.beginPath(); ctx.arc(cx, cy, R * (0.45 + k * 0.42), 0, Math.PI * 2); ctx.stroke();
    }

    const layers = [
      { f0: 0.00, f1: 0.30, c: cake.sponge }, { f0: 0.30, f1: 0.42, c: cake.cream },
      { f0: 0.42, f1: 0.56, c: cake.jam }, { f0: 0.56, f1: 0.84, c: cake.sponge },
      { f0: 0.84, f1: 1.00, c: cake.frostingShade },
    ];
    const pieces = [...sim.pieces].sort((a, b) => a.y - b.y);
    for (const p of pieces) {
      const sq = 1 + p.squash * 0.42, syScale = (2 - sq) * 0.96, h = DEPTH * (1 - p.squash * 0.32);
      const wp = worldPts(p).map(([wx, wy]) => [p.x + (wx - p.x) * sq, p.y + (wy - p.y) * syScale]);
      ctx.fillStyle = rgba(scene.shadow, 0.24); tracePoly(ctx, wp, toX, toY, h * 1.18); ctx.fill();

      const walls = [];
      for (let i = 0; i < wp.length; i++) {
        const a = wp[i], b = wp[(i + 1) % wp.length], ex = b[0] - a[0], ey = b[1] - a[1];
        if (ex < 0) walls.push({ a, b, ex, ey, midY: (a[1] + b[1]) * 0.5 });
      }
      walls.sort((u, v) => u.midY - v.midY);
      for (const { a, b, ex, ey } of walls) {
        const len = Math.hypot(ex, ey) || 1, lit = 0.84 + 0.20 * Math.max(-0.5, -((ey * 0.65 - ex * 0.75) / len));
        for (const ly of layers) {
          const yT = h * (1 - ly.f1), yB = h * (1 - ly.f0);
          ctx.fillStyle = shade(ly.c, lit); ctx.beginPath();
          ctx.moveTo(toX(a[0]), toY(a[1] + yT)); ctx.lineTo(toX(b[0]), toY(b[1] + yT));
          ctx.lineTo(toX(b[0]), toY(b[1] + yB)); ctx.lineTo(toX(a[0]), toY(a[1] + yB));
          ctx.closePath(); ctx.fill();
        }
      }

      const top = ctx.createRadialGradient(toX(p.x - 0.08), toY(p.y - 0.1), R * 0.02, toX(p.x), toY(p.y), Math.max(R * 0.15, p.r * D * 1.1));
      top.addColorStop(0, scene.light); top.addColorStop(0.55, cake.frosting); top.addColorStop(1, cake.frostingShade);
      ctx.fillStyle = top; tracePoly(ctx, wp, toX, toY, 0); ctx.fill();
      const targeted = sim.cutGuide && willTouch(p, sim.cutGuide.x1, sim.cutGuide.y1, sim.cutGuide.x2, sim.cutGuide.y2);
      ctx.strokeStyle = targeted ? cake.drip : p.seamGlow > 0.05 ? rgba(cake.drip, 0.35 + p.seamGlow * 0.6) : rgba(cake.frostingShade, 0.9);
      ctx.lineWidth = Math.max(1, Math.min(R * (targeted ? 0.026 : p.seamGlow > 0.05 ? 0.02 : 0.01), Math.sqrt(p.area) * D * (targeted ? 0.2 : 0.14))); ctx.stroke();

      if (sim.whole && pieces.length === 1) {
        ctx.save(); ctx.strokeStyle = rgba(cake.drip, 0.85); ctx.lineWidth = Math.max(3, R * 0.028);
        ctx.setLineDash([R * 0.06, R * 0.045]); ctx.beginPath(); ctx.arc(toX(p.x), toY(p.y), p.r * D * 0.88, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      ctx.save(); tracePoly(ctx, wp, toX, toY, 0); ctx.clip();
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      for (const sp of p.spr) {
        ctx.save(); ctx.translate(toX(p.x + (sp.x * c - sp.y * s) * sq), toY(p.y + (sp.x * s + sp.y * c) * syScale));
        ctx.rotate(sp.a + p.rot); ctx.fillStyle = cake.sprinkles[sp.c % cake.sprinkles.length];
        ctx.beginPath(); ctx.roundRect(-R * 0.028, -R * 0.01, R * 0.056, R * 0.02, R * 0.01); ctx.fill(); ctx.restore();
      }
      for (const sl of worldSlits(p)) {
        const ax = toX(p.x + (sl.x1 - p.x) * sq), ay = toY(p.y + (sl.y1 - p.y) * syScale);
        const bx = toX(p.x + (sl.x2 - p.x) * sq), by = toY(p.y + (sl.y2 - p.y) * syScale);
        ctx.lineCap = 'round';
        ctx.strokeStyle = rgba(cake.frostingShade, 0.95); ctx.lineWidth = Math.max(4, R * 0.028);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = shade(cake.jam, 0.58); ctx.lineWidth = Math.max(2, R * 0.013);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = rgba(cake.sponge, 0.65); ctx.lineWidth = Math.max(1, R * 0.005);
        ctx.beginPath(); ctx.moveTo(ax, ay + 1); ctx.lineTo(bx, by + 1); ctx.stroke();
      }
      ctx.fillStyle = rgba(scene.light, 0.08 + 0.04 * Math.sin(time * 2.2));
      ctx.beginPath(); ctx.ellipse(toX(p.x - p.r * 0.35), toY(p.y - p.r * 0.35), p.r * R * 0.55, p.r * R * 0.25, -0.45, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    for (const cr of sim.crumbs) {
      ctx.fillStyle = rgba(cr.kind === 0 ? cake.drip : cr.kind === 1 ? cake.frosting : cake.crumb, 1 - cr.age / cr.life);
      ctx.beginPath(); ctx.arc(toX(cr.x), toY(cr.y), Math.max(1.5, cr.r * D), 0, Math.PI * 2); ctx.fill();
    }
    if (sim.cutGuide) {
      const { x1, y1, x2, y2 } = sim.cutGuide;
      ctx.save();
      // Exact-length virtual blade sheen underneath the dotted tracer
      ctx.strokeStyle = rgba(cake.blade, 0.72); ctx.lineWidth = Math.max(4, R * 0.026); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(toX(x1), toY(y1)); ctx.lineTo(toX(x2), toY(y2)); ctx.stroke();
      ctx.strokeStyle = cake.drip; ctx.lineWidth = Math.max(2, R * 0.012); ctx.setLineDash([R * 0.04, R * 0.032]);
      ctx.beginPath(); ctx.moveTo(toX(x1), toY(y1)); ctx.lineTo(toX(x2), toY(y2)); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = cake.drip;
      for (const [ex, ey] of [[x1, y1], [x2, y2]]) { ctx.beginPath(); ctx.arc(toX(ex), toY(ey), Math.max(3, R * 0.016), 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    for (let i = 1; i < sim.trail.length; i++) {
      const a = sim.trail[i - 1], b = sim.trail[i], k = Math.max(0, 1 - b.age / 0.24);
      ctx.strokeStyle = rgba(cake.blade, k * 0.92); ctx.lineWidth = Math.max(2, R * 0.036 * k); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(toX(a.x), toY(a.y)); ctx.lineTo(toX(b.x), toY(b.y)); ctx.stroke();
    }
  }
}
