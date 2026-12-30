// Pure 2D partial-cut planar face splitter for real cake slicing (no DOM).
import { pointInPoly, signedArea } from './poly.js';

const SNAP = 0.004, MIN_SEG = 0.003;

function segHit(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-10) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / den;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  return t >= -1e-4 && t <= 1 + 1e-4 && u >= -1e-4 && u <= 1 + 1e-4 ? [t, u] : null;
}

// Snap a point gently to the nearest boundary vertex or slit endpoint so intersecting cuts close reliably.
export function snapCutPoint(x, y, poly, slits, tol = 0.012) {
  let best = [x, y], bd = tol;
  const test = (px, py) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = [px, py]; } };
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l2));
    test(a[0] + ex * t, a[1] + ey * t);
  }
  for (const s of slits) {
    const ex = s.x2 - s.x1, ey = s.y2 - s.y1, l2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((x - s.x1) * ex + (y - s.y1) * ey) / l2));
    test(s.x1 + ex * t, s.y1 + ey * t);
  }
  return best;
}

// Clip a finite knife segment strictly to the interior sub-segments inside a (possibly concave) polygon.
export function clipSegToPoly(x1, y1, x2, y2, poly) {
  const ts = [0, 1];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const hit = segHit(x1, y1, x2, y2, a[0], a[1], b[0], b[1]);
    if (hit) ts.push(Math.max(0, Math.min(1, hit[0])));
  }
  ts.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < ts.length - 1; i++) {
    const t0 = ts[i], t1 = ts[i + 1];
    if (t1 - t0 < 1e-4) continue;
    const ax = x1 + (x2 - x1) * t0, ay = y1 + (y2 - y1) * t0;
    const bx = x1 + (x2 - x1) * t1, by = y1 + (y2 - y1) * t1;
    if (Math.hypot(bx - ax, by - ay) < MIN_SEG) continue;
    if (pointInPoly((ax + bx) * 0.5, (ay + by) * 0.5, poly, 0)) out.push({ x1: ax, y1: ay, x2: bx, y2: by });
  }
  return out;
}

// Given a polygon + existing partial slits + new knife segment, return { faces, slits } or null if missed.
export function splitPiece(poly, oldSlits, x1, y1, x2, y2, minArea = 0.00018) {
  const p1 = snapCutPoint(x1, y1, poly, oldSlits);
  const p2 = snapCutPoint(x2, y2, poly, oldSlits);
  const added = clipSegToPoly(p1[0], p1[1], p2[0], p2[1], poly);
  if (!added.length) return null;

  const allSlits = [...oldSlits, ...added];
  const raw = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    raw.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], bnd: true });
  }
  for (const s of allSlits) raw.push({ ...s, bnd: false });

  // Vertex table with snapping so cuts that meet close to each other form clean closed loops
  const verts = [], vId = (x, y) => {
    for (let i = 0; i < verts.length; i++) if (Math.hypot(verts[i][0] - x, verts[i][1] - y) <= SNAP) return i;
    verts.push([x, y]); return verts.length - 1;
  };
  const splits = raw.map(() => [0, 1]);
  for (let i = 0; i < raw.length; i++) for (let j = i + 1; j < raw.length; j++) {
    const a = raw[i], b = raw[j], h = segHit(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2);
    if (h) { splits[i].push(Math.max(0, Math.min(1, h[0]))); splits[j].push(Math.max(0, Math.min(1, h[1]))); }
  }
  // Also project near-touching slit endpoints onto existing segments
  for (let i = 0; i < raw.length; i++) {
    const s = raw[i], ex = s.x2 - s.x1, ey = s.y2 - s.y1, l2 = ex * ex + ey * ey || 1;
    for (const o of allSlits) for (const [px, py] of [[o.x1, o.y1], [o.x2, o.y2]]) {
      const t = Math.max(0, Math.min(1, ((px - s.x1) * ex + (py - s.y1) * ey) / l2));
      if (Math.hypot(s.x1 + ex * t - px, s.y1 + ey * t - py) <= SNAP) splits[i].push(t);
    }
  }

  const edgeSet = new Set(), adj = new Map();
  const addEdge = (u, v, bnd) => {
    if (u === v) return;
    const key = u < v ? `${u}:${v}` : `${v}:${u}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    for (const [a, b] of [[u, v], [v, u]]) { if (!adj.has(a)) adj.set(a, []); adj.get(a).push({ to: b, key, bnd }); }
  };
  const dangling = [];
  raw.forEach((s, i) => {
    const ts = splits[i].sort((a, b) => a - b);
    for (let k = 0; k < ts.length - 1; k++) {
      if (ts[k + 1] - ts[k] < 1e-4) continue;
      const u = vId(s.x1 + (s.x2 - s.x1) * ts[k], s.y1 + (s.y2 - s.y1) * ts[k]);
      const v = vId(s.x1 + (s.x2 - s.x1) * ts[k + 1], s.y1 + (s.y2 - s.y1) * ts[k + 1]);
      addEdge(u, v, s.bnd);
    }
  });

  // Iteratively prune degree-1 partial-cut spurs; keep them as visible slits on the resulting face(s)
  let pruned = true;
  while (pruned) {
    pruned = false;
    for (const [u, list] of [...adj.entries()]) {
      if (list.length !== 1) continue;
      const e = list[0];
      if (e.bnd) continue;
      pruned = true;
      dangling.push({ x1: verts[u][0], y1: verts[u][1], x2: verts[e.to][0], y2: verts[e.to][1] });
      adj.delete(u);
      adj.set(e.to, (adj.get(e.to) || []).filter((x) => x.to !== u));
    }
  }
  for (const [u, list] of adj) {
    list.forEach((e) => { e.ang = Math.atan2(verts[e.to][1] - verts[u][1], verts[e.to][0] - verts[u][0]); });
  }

  // Minimal interior face extraction (signedArea > 0 in screen coords where Y points down)
  const used = new Set(), faces = [];
  const norm = (a) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  for (const [u, list] of adj) for (const e of list) {
    const startKey = `${u}>${e.to}`;
    if (used.has(startKey)) continue;
    const face = [];
    let cur = u, nxt = e.to, guard = 0;
    while (guard++ < 400) {
      const dk = `${cur}>${nxt}`;
      if (used.has(dk)) break;
      used.add(dk);
      face.push(verts[cur]);
      const back = Math.atan2(verts[cur][1] - verts[nxt][1], verts[cur][0] - verts[nxt][0]);
      const outs = (adj.get(nxt) || []).filter((o) => o.to !== cur);
      if (!outs.length) break;
      outs.sort((a, b) => norm(back - a.ang) - norm(back - b.ang));
      cur = nxt; nxt = outs[0].to;
      if (cur === u && nxt === e.to) break;
    }
    if (face.length >= 3 && signedArea(face) >= minArea) faces.push(face);
  }
  if (faces.length <= 1) return { faces: null, slits: allSlits };
  return { faces, slits: dangling };
}
