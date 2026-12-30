// Tactile matte-clay Canvas2D renderer for the Playdough bar mode (no hard-coded hex colours).
const parse = (h) => parseInt(h.slice(1), 16);
const rgba = (h, a = 1) => { const n = parse(h); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };

function barGeometry(nodes) {
  const top = [], bot = [], norms = [];
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[Math.max(0, i - 1)], b = nodes[Math.min(nodes.length - 1, i + 1)];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
    const nx = -ty / l, ny = tx / l;
    norms.push([nx, ny]);
    top.push([nodes[i].x - nx * nodes[i].w, nodes[i].y - ny * nodes[i].w]);
    bot.push([nodes[i].x + nx * nodes[i].w, nodes[i].y + ny * nodes[i].w]);
  }
  return { top, bot, norms };
}

function traceBar(ctx, top, bot, toX, toY, dy = 0) {
  ctx.beginPath();
  top.forEach(([x, y], i) => (i ? ctx.lineTo(toX(x), toY(y + dy)) : ctx.moveTo(toX(x), toY(y + dy))));
  for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(toX(bot[i][0]), toY(bot[i][1] + dy));
  ctx.closePath();
}

export class DoughRenderer {
  constructor(canvas, scene) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.scene = scene;
    this.dough = null; this.ratio = 1; this.box = { x: 0.5, y: 0.5, radius: 100 };
  }

  setSlime(slime) { this.dough = slime.dough; }

  resize(width, height, bottomSpace) {
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);
    const free = height - bottomSpace;
    const ry = Math.max(48, Math.min(width, free) * 0.485);
    const rx = Math.max(ry, Math.min(width * 0.485, ry * 1.65));
    this.box = { x: width / 2, y: free / 2 + 4, radius: ry, rx };
  }

  draw(sim, time) {
    if (!this.dough) return;
    const { ctx, canvas, box, ratio, scene, dough } = this;
    const W = canvas.width, H = canvas.height, R = box.radius * ratio, RX = (box.rx || box.radius) * ratio;
    const cx = box.x * ratio, cy = box.y * ratio, D = R * 2, DX = RX * 2;
    const toX = (x) => cx + (x - 0.5) * DX, toY = (y) => cy + (y - 0.5) * D;

    // Studio backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, scene.bgTop); bg.addColorStop(1, scene.bgBottom);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // Sculpting mat
    const mw = DX * 0.99, mh = D * 0.91, mx = cx - mw / 2, my = cy - mh / 2, mr = R * 0.22;
    ctx.fillStyle = rgba(scene.shadow, 0.2);
    ctx.beginPath(); ctx.roundRect(mx + R * 0.02, my + R * 0.05, mw, mh, mr); ctx.fill();
    const mat = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.25, R * 0.1, cx, cy, Math.max(RX, R) * 1.25);
    mat.addColorStop(0, scene.floor); mat.addColorStop(1, scene.bowl);
    ctx.fillStyle = mat; ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, mr); ctx.fill();
    ctx.save(); ctx.strokeStyle = rgba(scene.rimShade, 0.48); ctx.lineWidth = Math.max(1.5, R * 0.014);
    ctx.setLineDash([R * 0.04, R * 0.035]);
    ctx.beginPath(); ctx.roundRect(mx + R * 0.07, my + R * 0.07, mw - R * 0.14, mh - R * 0.14, mr * 0.72); ctx.stroke(); ctx.restore();

    const { top, bot, norms } = barGeometry(sim.nodes);

    // Contact shadow underneath bar
    ctx.fillStyle = rgba(scene.shadow, 0.28);
    traceBar(ctx, top, bot, toX, toY, 0.036); ctx.fill();

    // Thick extruded clay base lip for 3D bar volume
    ctx.fillStyle = dough.shade;
    traceBar(ctx, top, bot, toX, toY, 0.022); ctx.fill();

    // Matte-clay main body gradient
    const body = ctx.createLinearGradient(0, cy - R * 0.46, 0, cy + R * 0.48);
    body.addColorStop(0, dough.light); body.addColorStop(0.32, dough.base); body.addColorStop(0.82, dough.mid); body.addColorStop(1, dough.shade);
    ctx.fillStyle = body;
    traceBar(ctx, top, bot, toX, toY, 0); ctx.fill();

    // Clip interior details: clay grain, scrunch ridges, matte sheen & tension glow
    ctx.save(); traceBar(ctx, top, bot, toX, toY, 0); ctx.clip();

    // Material-anchored clay grain speckle (stretches & bunches with the dough!)
    for (const g of sim.grain) {
      const idx = Math.min(sim.nodes.length - 1, Math.round(g.u * (sim.nodes.length - 1)));
      const n = sim.nodes[idx], [nx, ny] = norms[idx];
      ctx.fillStyle = rgba(g.light ? scene.light : dough.shade, g.light ? 0.28 : 0.22);
      ctx.beginPath();
      ctx.arc(toX(n.x + nx * n.w * g.v), toY(n.y + ny * n.w * g.v), Math.max(1.2, g.r * D), 0, Math.PI * 2);
      ctx.fill();
    }

    // Scrunch compression ridges / folds
    for (let i = 1; i < sim.nodes.length - 1; i++) {
      const n = sim.nodes[i];
      if (n.ridge < 0.08) continue;
      const [nx, ny] = norms[i];
      ctx.strokeStyle = rgba(dough.shade, n.ridge * 0.55);
      ctx.lineWidth = Math.max(1.5, R * (0.012 + n.ridge * 0.016));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(toX(n.x - nx * n.w * 0.78), toY(n.y - ny * n.w * 0.78));
      ctx.quadraticCurveTo(toX(n.x + nx * 0.015), toY(n.y + ny * 0.015), toX(n.x + nx * n.w * 0.78), toY(n.y + ny * n.w * 0.78));
      ctx.stroke();
    }

    // Tension highlight along stretched clay waist
    if (sim.tension > 0.12) {
      ctx.strokeStyle = rgba(scene.light, sim.tension * 0.42);
      ctx.lineWidth = Math.max(2, R * 0.06);
      ctx.lineCap = 'round';
      ctx.beginPath();
      sim.nodes.forEach((n, i) => (i ? ctx.lineTo(toX(n.x), toY(n.y - n.w * 0.25)) : ctx.moveTo(toX(n.x), toY(n.y - n.w * 0.25))));
      ctx.stroke();
    }

    // Soft top matte bevel sheen
    ctx.strokeStyle = rgba(scene.light, 0.34 + 0.05 * Math.sin(time * 2));
    ctx.lineWidth = Math.max(3, R * 0.045); ctx.lineCap = 'round';
    ctx.beginPath();
    top.forEach(([x, y], i) => (i ? ctx.lineTo(toX(x), toY(y + 0.025)) : ctx.moveTo(toX(x), toY(y + 0.025))));
    ctx.stroke();
    ctx.restore();

    // Subtle crisp silhouette outline
    ctx.strokeStyle = rgba(dough.shade, 0.55); ctx.lineWidth = Math.max(1.5, R * 0.012);
    traceBar(ctx, top, bot, toX, toY, 0); ctx.stroke();

    // Active multi-hand / virtual finger pressure pads (shows opposing pinch/pull resistance)
    for (const g of sim.grips) {
      const pr = R * (0.11 + sim.tension * 0.03);
      ctx.fillStyle = rgba(scene.light, 0.28);
      ctx.strokeStyle = rgba(dough.accent, 0.85);
      ctx.lineWidth = Math.max(2, R * 0.018);
      ctx.beginPath(); ctx.arc(toX(g.x), toY(g.y), pr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba(dough.accent, 0.75);
      ctx.beginPath(); ctx.arc(toX(g.x), toY(g.y), R * 0.025, 0, Math.PI * 2); ctx.fill();
    }
  }
}
