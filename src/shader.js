// GLSL source strings. Colours and looks arrive as uniforms from slimes.json.
export const MAX_BUBBLES = 12;

// Shared with the bead pass, so both agree on the light and its reflection.
export const LIGHT_DIR = 'vec3(-0.5, -0.65, 0.8)';
export const SOFT_BOX = `float softBox(vec2 p, vec2 size, float corner, float blur) {
  vec2 d = abs(p) - size + corner;
  float s = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - corner;
  return 1.0 - smoothstep(-blur, blur, s);
}`;

export const VERT = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uGrid;       // r height, g/b offset x/y, a colour mix
uniform vec2 uRes;
uniform vec3 uBowl;            // centre x, y and radius in pixels, y down
uniform float uTime, uGridN;
uniform float uGloss, uClarity, uMetal, uGlitter, uFoam, uRainbowOn;
uniform vec3 uColor, uColor2, uGlitterColor, uRainbow[6];
uniform vec3 uBgTop, uBgBottom, uBowlColor, uRimShade, uFloor, uFloorDot, uLight, uShadow;
uniform vec4 uBubbles[${MAX_BUBBLES}]; // x, y, radius, how far risen
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Smooth (cubic B-spline) lookup, so gloss never shows the 96-cell grid.
vec4 grid(vec2 uv) {
  vec2 p = uv * uGridN - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 p0 = (i - 0.5 + w1 / a) / uGridN, p1 = (i + 1.5 + w3 / b) / uGridN;
  return (texture(uGrid, p0) * a.x + texture(uGrid, vec2(p1.x, p0.y)) * b.x) * a.y
       + (texture(uGrid, vec2(p0.x, p1.y)) * a.x + texture(uGrid, p1) * b.x) * b.y;
}
${SOFT_BOX}
vec3 background(vec2 px) {
  vec2 s = px / uRes;
  vec3 c = mix(uBgTop, uBgBottom, smoothstep(0.0, 1.0, s.y + 0.15 * sin(s.x * 3.0)));
  return mix(c, uLight, 0.25 * smoothstep(0.55, 0.0, distance(s, vec2(0.15, 0.1))));
}
vec3 bowlFloor(vec2 q) {
  vec2 cell = fract(mat2(0.707, -0.707, 0.707, 0.707) * q * 4.5) - 0.5;
  vec3 c = mix(uFloor, uFloorDot, 0.75 * smoothstep(0.21, 0.18, length(cell)));
  return c * mix(vec3(1.0), uRimShade, 0.75 * smoothstep(0.45, 1.05, length(q)));
}
// Sparkles stuck to the slime: each flake flashes when its tilt faces the light.
float sparkle(vec2 m, vec3 n, float scale, float px) {
  vec2 id = floor(m * scale), f = fract(m * scale) - 0.5;
  float a = hash(id), b = hash(id + 17.3), c = hash(id + 41.7);
  if (a > uGlitter) return 0.0;
  float d = length(f - (vec2(b, c) - 0.5) * 0.6), soft = scale * px;
  float dot_ = 1.0 - smoothstep(0.08 + 0.10 * c - soft * 0.5, 0.10 + 0.10 * c + soft, d);
  float flash = 0.5 + 0.5 * sin(b * 40.0 + uTime * (0.6 + c) + dot(n.xy, vec2(b - 0.5, c - 0.5)) * 38.0);
  return dot_ * (0.30 + 1.3 * flash * flash * flash * flash);
}
vec3 rainbowBand(float t) {
  float x = clamp(t, 0.0, 1.0) * 5.0;
  int i = int(floor(x));
  float f = smoothstep(0.0, 1.0, fract(x));
  if (i == 0) return mix(uRainbow[0], uRainbow[1], f);
  if (i == 1) return mix(uRainbow[1], uRainbow[2], f);
  if (i == 2) return mix(uRainbow[2], uRainbow[3], f);
  if (i == 3) return mix(uRainbow[3], uRainbow[4], f);
  return mix(uRainbow[4], uRainbow[5], f);
}
// Packed micro-foam cells that move and stretch with the slime surface.
vec2 foamCells(vec2 p) {
  float n1 = noise(p * 62.0), n2 = noise(p * 145.0 + 11.7);
  vec2 id = floor(p * 115.0), f = fract(p * 115.0) - 0.5;
  float cell = 1.0 - smoothstep(0.18, 0.52, length(f - (vec2(hash(id), hash(id + 9.3)) - 0.5) * 0.45));
  return vec2(n1 * 0.45 + n2 * 0.35 + cell * 0.20, cell);
}

vec3 slime(vec2 q, float r, float px) {
  vec2 uv = q * 0.5 + 0.5;
  float e = 0.75 / uGridN;
  vec4 gl = grid(uv - vec2(e, 0)), gr = grid(uv + vec2(e, 0));
  vec4 gu = grid(uv - vec2(0, e)), gd = grid(uv + vec2(0, e));
  vec4 g = (gl + gr + gu + gd) * 0.25;
  float h = g.r;
  vec2 m = uv - g.gb;                               // where this bit of slime rests
  vec2 slope = vec2(gr.r - gl.r, gd.r - gu.r) / (2.0 * e) * 0.17;
  // Slow lumps that travel with the slime give the gloss something to slide over.
  vec2 lp = m * 5.0 + vec2(uTime * 0.05, uTime * 0.035);
  float l0 = noise(lp);
  slope += (vec2(noise(lp + vec2(0.1, 0)), noise(lp + vec2(0, 0.1))) - l0) * 1.6;
  float foamH = 0.0, foamCell = 0.0;
  if (uFoam > 0.0) {
    vec2 fc = foamCells(m);
    foamH = fc.x; foamCell = fc.y;
    vec2 fdx = foamCells(m + vec2(0.004, 0.0)) - fc, fdy = foamCells(m + vec2(0.0, 0.004)) - fc;
    slope += vec2(fdx.x, fdy.x) * (14.0 * uFoam);
  }
  float edge = smoothstep(0.80, 1.0, r);
  vec3 n = normalize(vec3(-slope + q * 0.42 + q / max(r, 0.01) * edge * edge * 1.5, 1.0));

  vec3 light = normalize(${LIGHT_DIR});
  float lit = dot(n, light);
  float streak = smoothstep(0.12, 0.88, g.a);
  vec3 base = mix(uColor, uColor2, streak);
  if (uRainbowOn > 0.5) {
    float wave = (noise(m * 6.5) - 0.5) * 0.11 + (noise(m * 16.0) - 0.5) * 0.04;
    float bx = clamp(m.x * 1.06 - 0.03 + wave + (streak - 0.5) * 0.08, 0.0, 1.0);
    base = rainbowBand(bx);
  }
  vec3 deep = base * base * mix(vec3(0.75), vec3(0.9), base);   // richer, darker version
  float shade = smoothstep(-0.35, 0.95, lit) + clamp(h, -0.7, 0.4) * 0.45;
  vec3 col = mix(deep, mix(base, uLight, 0.10), clamp(shade, 0.0, 1.0));
  if (uFoam > 0.0) {
    // Velvety airy foam: frosted ridges, tiny shaded pores, rich dimples.
    float dent = clamp(-h * 1.45, 0.0, 1.0);
    vec3 airy = mix(base * 0.88, mix(base, uLight, 0.34), foamH);
    col = mix(col, airy, uFoam * 0.72);
    col *= 1.0 - (0.16 * (1.0 - foamCell) * uFoam) - (0.28 * dent * uFoam);
  }

  // Clear: the bowl floor shows through, bent by the surface and tinted by depth.
  vec3 through = bowlFloor(q * 0.92 - n.xy * 0.30);
  float thick = clamp(0.75 + h * 0.6 - edge * 0.3, 0.2, 1.1);
  vec3 tinted = through * mix(vec3(1.0), base * 1.08, thick);
  tinted += base * 0.35 * smoothstep(0.45, -0.25, lit);  // light pooling on the far side
  col = mix(col, tinted, uClarity);

  // Reflections: a big soft window up and left, a dim strip opposite.
  vec2 rv = 2.0 * n.z * n.xy;
  vec2 wv = q - slope * 1.5;                        // no bowl-edge curl: keeps the window whole
  float blur = mix(0.26, 0.03, uGloss);
  float window = softBox(wv - vec2(-0.42, -0.50), vec2(0.20, 0.13), 0.10, blur);
  float strip = softBox(rv - vec2(0.62, 0.66), vec2(0.30, 0.05), 0.05, blur + 0.05);

  // Metal: sky, dark horizon and ground bands along the reflected direction.
  float band = rv.y * 0.8 + rv.x * 0.45 + (l0 - 0.5) * 0.5;
  vec3 shimmer = mix(uColor, uColor2, clamp(0.5 + 0.7 * sin(band * 3.2 + streak * 2.6), 0.0, 1.0));
  vec3 metal = mix(shimmer * 1.05, uLight, 0.80 * smoothstep(0.12, -0.55, band) * smoothstep(-1.25, -0.55, band));
  metal *= mix(vec3(1.0), 0.25 + 0.40 * shimmer, smoothstep(0.02, 0.22, band) * smoothstep(0.62, 0.26, band));
  metal += shimmer * 0.35 * smoothstep(0.7, 1.2, band);
  col = mix(col, metal, uMetal);

  if (uGlitter > 0.0) {
    float s = sparkle(m, n, 46.0, px) + 0.8 * sparkle(m + 0.37, n, 78.0, px);
    col = mix(col, uGlitterColor, clamp(s, 0.0, 1.0));
  }
  for (int i = 0; i < ${MAX_BUBBLES}; i++) {
    vec4 b = uBubbles[i];
    if (b.z <= 0.0) continue;
    vec2 d = (uv - b.xy) / b.z;
    float l = length(d);
    if (l > 1.2) continue;
    float body = 1.0 - smoothstep(0.92, 1.05, l), rim = body * smoothstep(0.55, 0.98, l);
    float dotLight = 1.0 - smoothstep(0.16, 0.30, length(d + vec2(0.36, 0.40)));
    col = mix(col, mix(col, uLight, 0.28 + 0.45 * rim), body * b.w);
    col = mix(col, uLight, dotLight * b.w);
  }
  float power = mix(0.50, 0.97, uGloss) * (1.0 - 0.65 * uFoam);
  col = mix(col, uLight, clamp(window * power + strip * power * 0.35, 0.0, 1.0));
  float glint = pow(max(dot(n, normalize(light + vec3(0, 0, 1))), 0.0), mix(18.0, 260.0, uGloss));
  col = mix(col, uLight, glint * mix(0.22, 0.75, uGloss) * (1.0 - 0.55 * uFoam));
  return col * mix(vec3(1.0), uShadow, 0.45 * smoothstep(0.955, 1.0, r));  // seat in the bowl
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 q = (px - uBowl.xy) / uBowl.z;
  float r = length(q), aa = 1.5 / uBowl.z;
  vec3 col = background(px);
  float drop = 1.0 - smoothstep(0.80, 1.28, length(q - vec2(0.02, 0.09)));
  col = mix(col, col * uShadow, 0.55 * drop);
  float rimW = 0.085;
  if (r < 1.0 + rimW + aa) {
    float t = clamp((r - 1.0) / rimW, 0.0, 1.0) * 2.0 - 1.0;  // -1 inner lip, 1 outer lip
    vec3 n = vec3(q / max(r, 0.01) * t, sqrt(max(1.0 - t * t, 0.02)));
    float lit = dot(normalize(n), normalize(${LIGHT_DIR}));
    vec3 rim = mix(uBowlColor * uRimShade, uBowlColor, smoothstep(-0.5, 0.75, lit));
    rim = mix(rim, uLight, 0.9 * smoothstep(0.93, 0.99, lit));
    col = mix(col, rim, 1.0 - smoothstep(1.0 + rimW - aa, 1.0 + rimW + aa, r));
    if (r < 1.0 + aa) col = mix(slime(q, r, aa * 0.33), col, smoothstep(1.0 - aa, 1.0 + aa, r));
  }
  col += (hash(px) - 0.5) / 255.0;                  // hides gradient banding
  outColor = vec4(col, 1.0);
}`;
