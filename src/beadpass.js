// Draws the foam beads as lit point sprites over the slime. Needs the sim grid bound on unit 0.
import { link, rgb } from './gl.js';
import { SOFT_BOX, LIGHT_DIR } from './shader.js';

const VERT = `#version 300 es
layout(location = 0) in vec4 aBead;   // x, y, radius, colour mix
uniform sampler2D uGrid;
uniform vec2 uRes;
uniform vec3 uBowl;
uniform float uGridN;
out vec2 vMid;                        // centre in the bowl, -1..1
out vec2 vSlope;
out float vSize, vMix, vHeight;
void main() {
  vec2 uv = aBead.xy;
  float e = 1.5 / uGridN;
  vHeight = texture(uGrid, uv).r;
  vSlope = vec2(texture(uGrid, uv + vec2(e, 0)).r - texture(uGrid, uv - vec2(e, 0)).r,
                texture(uGrid, uv + vec2(0, e)).r - texture(uGrid, uv - vec2(0, e)).r) / (2.0 * e) * 0.17;
  vMid = uv * 2.0 - 1.0;
  vMix = aBead.w;
  // Deep beads look a touch smaller. The sprite is 1.5 times the bead, to fit its shadow.
  vSize = aBead.z * 2.0 * (1.0 + clamp(vHeight, -0.8, 0.4) * 0.16);
  vec2 px = uBowl.xy + vMid * uBowl.z;
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
  gl_PointSize = vSize * uBowl.z * 2.0 * 1.5;
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec3 uBowl;
uniform float uGloss;
uniform vec3 uColor, uBead, uBead2, uLight, uShadow;
in vec2 vMid, vSlope;
in float vSize, vMix, vHeight;
out vec4 outColor;
${SOFT_BOX}
void main() {
  vec2 p = (gl_PointCoord * 2.0 - 1.0) * 1.5;      // 1 = the bead's edge
  float l = length(p), aa = 1.5 / (vSize * uBowl.z);
  // Contact shadow: a dark seat in the slime, heavier on the side away from the light.
  float seat = 0.62 * (1.0 - smoothstep(0.70, 1.32, length(p - vec2(0.10, 0.13))));
  float body = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, l);
  if (max(seat, body) < 0.004) discard;

  vec3 light = normalize(${LIGHT_DIR});
  vec3 n = vec3(p, sqrt(max(1.0 - l * l, 0.0)));
  float lit = dot(n, light);
  vec3 base = mix(uBead, uBead2, vMix);
  vec3 col = mix(base * mix(uShadow, uColor, 0.6), base, smoothstep(-0.55, 0.75, lit));
  // Slime climbs the bead's sides, and closes over it as it sinks into a dent.
  float deep = clamp(-vHeight * 1.6, 0.0, 1.0);
  float film = 0.12 + 0.42 * deep + (0.55 - 0.15 * deep) * smoothstep(0.62, 1.0, l);
  col = mix(col, uColor * (0.80 + 0.30 * lit), clamp(film, 0.0, 0.85));
  col *= 1.0 - 0.22 * deep;
  // The slime's own window reflection carries on across the beads.
  vec2 q = vMid + p * vSize;
  float window = softBox(q - (vSlope - p * 0.05) * 1.5 - vec2(-0.42, -0.50), vec2(0.20, 0.13), 0.10, mix(0.26, 0.03, uGloss));
  col = mix(col, uLight, window * mix(0.50, 0.97, uGloss) * 0.6);
  float glint = pow(max(dot(n, normalize(light + vec3(0, 0, 1))), 0.0), 70.0);
  col = mix(col, uLight, glint * 0.8 * (1.0 - 0.4 * deep));

  float alpha = body + seat * (1.0 - body);
  outColor = vec4(mix(uColor * uShadow * 0.8, col, body / alpha), alpha);
}`;

export class BeadPass {
  constructor(gl, gridN, scene) {
    this.gl = gl;
    const linked = link(gl, VERT, FRAG);
    if (!linked) return;
    Object.assign(this, linked);
    this.array = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.useProgram(this.program);
    gl.uniform1i(this.at.uGrid, 0);
    gl.uniform1f(this.at.uGridN, gridN);
    gl.uniform3fv(this.at.uLight, rgb(scene.light));
    gl.uniform3fv(this.at.uShadow, rgb(scene.shadow));
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  setSlime(slime) {
    if (!this.program || !slime.beads?.enabled) return;
    const { gl, at } = this;
    gl.useProgram(this.program);
    gl.uniform1f(at.uGloss, slime.gloss);
    gl.uniform3fv(at.uColor, rgb(slime.color));
    gl.uniform3fv(at.uBead, rgb(slime.beads.color));
    gl.uniform3fv(at.uBead2, rgb(slime.beads.color2));
  }

  draw(beads, width, height, bowl) {
    if (!this.program || !beads) return;
    const { gl, at } = this;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, beads.data, gl.DYNAMIC_DRAW);
    gl.uniform2f(at.uRes, width, height);
    gl.uniform3fv(at.uBowl, bowl);
    gl.enable(gl.BLEND);
    gl.drawArrays(gl.POINTS, 0, beads.count);
    gl.disable(gl.BLEND);
  }
}
