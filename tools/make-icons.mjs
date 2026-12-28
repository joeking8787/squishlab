// node tools/make-icons.mjs - draws the app icons with only Node's built-in zlib.
import { deflateSync, crc32 } from 'node:zlib';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const at = (p) => new URL('../' + p, import.meta.url);
const { scene, slimes } = JSON.parse(readFileSync(at('data/slimes.json'), 'utf8'));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (lo, hi, v) => { const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
const top = rgb(scene.bgTop), bottom = rgb(scene.bgBottom), white = rgb(scene.light), shadow = rgb(scene.shadow);
const pink = rgb(slimes[0].color), violet = rgb(slimes[2].color2);

function pixel(x, y, aa) {
  let c = mix(top, bottom, y);
  const blob = (px, py) => {
    const a = Math.atan2(py, px), wave = 0.335 + 0.026 * Math.sin(a * 5 + 0.6) + 0.014 * Math.sin(a * 3 + 2);
    return Math.hypot(px, py) - wave;
  };
  c = mix(c, shadow, 0.35 * (1 - smooth(-0.05, 0.09, blob(x - 0.5, y - 0.56))));
  const d = blob(x - 0.5, y - 0.5);
  let body = mix(pink, violet, smooth(0.35, 1.45, x * 0.6 + y));
  body = mix(body, white, 0.30 * smooth(-0.06, -0.015, d) * (1 - smooth(0.7, 1.1, x + y)));
  body = mix(body, white, 1 - smooth(1 - aa * 9, 1 + aa * 9, Math.hypot((x - 0.38 + (y - 0.33) * 0.55) / 0.115, (y - 0.33 + (x - 0.38) * 0.2) / 0.062)));
  body = mix(body, white, 1 - smooth(1 - aa * 25, 1 + aa * 25, Math.hypot(x - 0.255, y - 0.445) / 0.024));
  return mix(c, body, 1 - smooth(-aa, aa, d));
}

function chunk(type, data) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
}

function png(size) {
  const rows = Buffer.alloc(size * (size * 3 + 1));
  const line = new Uint8Array(size * 3);
  let o = 0;
  for (let y = 0; y < size; y++) {
    const above = line.slice();
    for (let x = 0; x < size; x++)
      pixel((x + 0.5) / size, (y + 0.5) / size, 0.9 / size).forEach((v, i) => { line[x * 3 + i] = Math.round(v); });
    rows[o++] = 2; // "Up" filter: smooth gradients shrink well
    for (let i = 0; i < line.length; i++) rows[o++] = (line[i] - above[i]) & 255;
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(at('icons/'), { recursive: true });
for (const size of [192, 512]) {
  const file = png(size);
  writeFileSync(at(`icons/icon-${size}.png`), file);
  console.log(`icons/icon-${size}.png ${file.length} bytes`);
}
