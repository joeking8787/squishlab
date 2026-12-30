// Pure 2D convex polygon helpers for cake slicing and moulding (no DOM).
export function polyArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) * 0.5;
}

export function polyCentroid(pts) {
  let a2 = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], k = a[0] * b[1] - b[0] * a[1];
    a2 += k; cx += (a[0] + b[0]) * k; cy += (a[1] + b[1]) * k;
  }
  return Math.abs(a2) < 1e-7 ? [pts[0][0], pts[0][1]] : [cx / (3 * a2), cy / (3 * a2)];
}

export function clipPoly(pts, px, py, nx, ny) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const da = (a[0] - px) * nx + (a[1] - py) * ny, db = (b[0] - px) * nx + (b[1] - py) * ny;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export function convexHull(pts) {
  if (pts.length <= 3) return pts.slice();
  const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of s) { while (lo.length >= 2 && cross(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i];
    while (hi.length >= 2 && cross(hi.at(-2), hi.at(-1), p) <= 0) hi.pop();
    hi.push(p);
  }
  lo.pop(); hi.pop();
  return lo.concat(hi);
}

export function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s * 0.5;
}

export function pointInPoly(x, y, pts, pad = 0) {
  let inside = false, minD = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside;
    if (pad > 0) {
      const ex = xj - xi, ey = yj - yi, l2 = ex * ex + ey * ey || 1;
      const t = Math.max(0, Math.min(1, ((x - xi) * ex + (y - yi) * ey) / l2));
      minD = Math.min(minD, Math.hypot(x - (xi + ex * t), y - (yi + ey * t)));
    }
  }
  return inside || (pad > 0 && minD <= pad);
}

export function ensureCCW(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += (b[0] - a[0]) * (b[1] + a[1]);
  }
  return s > 0 ? pts.slice().reverse() : pts;
}

export const approxR = (pts) => pts.reduce((m, [x, y]) => Math.max(m, Math.hypot(x, y)), 0);
export const makeCircle = (r, n = 24) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  return [Math.cos(a) * r, Math.sin(a) * r];
});
export function worldPts(p) {
  const c = Math.cos(p.rot), s = Math.sin(p.rot);
  return p.pts.map(([lx, ly]) => [p.x + lx * c - ly * s, p.y + lx * s + ly * c]);
}
