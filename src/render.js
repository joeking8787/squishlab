// WebGL2 setup and draw: one full-screen triangle, the sim grid as a texture.
import { VERT, FRAG, MAX_BUBBLES } from './shader.js';
import { N } from './sim.js';

const MAX_RATIO = 2;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Where the bowl sits, in CSS pixels. Input uses it too, so touches always line up.
export function layout(width, height, bottomSpace) {
  const free = height - bottomSpace;
  const radius = Math.max(40, Math.min(width, free) / 2 / 1.085 - 12);
  return { x: width / 2, y: free / 2 + 4, radius };
}

export class Renderer {
  constructor(canvas, scene) {
    this.canvas = canvas;
    this.scene = scene;
    this.pixels = new Float32Array(N * N * 4);
    this.bubbles = new Float32Array(MAX_BUBBLES * 4);
    this.box = layout(1, 1, 0);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; });
    canvas.addEventListener('webglcontextrestored', () => this.setup());
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!this.gl) throw new Error('WebGL2 is not available');
    this.setup();
  }

  setup() {
    const gl = this.gl;
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error('Shader: ' + gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return;
      throw new Error('Program: ' + gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    this.at = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(program, i).name.replace('[0]', '');
      this.at[name] = gl.getUniformLocation(program, name);
    }
    // Half-float textures are always filterable in WebGL2, so no RGBA8 packing is needed.
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, N, N);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.at.uGrid, 0);
    gl.uniform1f(this.at.uGridN, N);
    const s = this.scene;
    const colours = {
      uBgTop: s.bgTop, uBgBottom: s.bgBottom, uBowlColor: s.bowl, uRimShade: s.rimShade,
      uFloor: s.floor, uFloorDot: s.floorDot, uLight: s.light, uShadow: s.shadow,
    };
    for (const k in colours) gl.uniform3fv(this.at[k], rgb(colours[k]));
    this.ready = true;
    if (this.slime) this.setSlime(this.slime);
  }

  setSlime(slime) {
    this.slime = slime;
    if (!this.ready) return;
    const { gl, at } = this;
    gl.uniform1f(at.uGloss, slime.gloss);
    gl.uniform1f(at.uClarity, slime.clarity);
    gl.uniform1f(at.uMetal, slime.metal);
    gl.uniform3fv(at.uColor, rgb(slime.color));
    gl.uniform3fv(at.uColor2, rgb(slime.color2));
    gl.uniform1f(at.uGlitter, slime.glitter ? slime.glitter.density : 0);
    gl.uniform3fv(at.uGlitterColor, rgb(slime.glitter ? slime.glitter.color : slime.color));
  }

  resize(width, height, bottomSpace) {
    this.ratio = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);
    this.box = layout(width, height, bottomSpace);
  }

  draw(sim, time) {
    if (!this.ready) return;
    const { gl, at, pixels, bubbles, box, ratio, canvas } = this;
    const { h, ox, oy, mix } = sim;
    for (let i = 0, j = 0; i < h.length; i++) {
      pixels[j++] = h[i]; pixels[j++] = ox[i]; pixels[j++] = oy[i]; pixels[j++] = mix[i];
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, pixels);
    bubbles.fill(0);
    sim.bubbles.slice(0, MAX_BUBBLES).forEach((b, i) =>
      bubbles.set([b.x, b.y, b.r, Math.min(1, 0.25 + b.age / b.life)], i * 4));
    gl.uniform4fv(at.uBubbles, bubbles);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.uRes, canvas.width, canvas.height);
    gl.uniform3f(at.uBowl, box.x * ratio, box.y * ratio, box.radius * ratio);
    gl.uniform1f(at.uTime, time % 3600);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
