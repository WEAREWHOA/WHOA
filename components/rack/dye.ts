/**
 * The dye.
 *
 * Picking another colour does not swap one picture for another. Dye
 * hits the garment in three or four places, each splat throws a ragged
 * rim and a scatter of droplets, and then it wicks through the cloth
 * between them until the whole thing has taken the colour. This file
 * is the fragment shader that draws that and the little it needs
 * around it.
 *
 * TWO KINDS OF COLOUR, ONE TRANSITION
 *
 * A colourway either has its own photographs or it does not. Where it
 * does, the dye reveals the other photograph. Where it does not, the
 * dye reveals the SAME photograph recoloured: the cloth takes the new
 * colour and keeps its own folds, and anything that is not cloth (the
 * print, the hanger) is left exactly as it was. Both go through the
 * same mask, so the shader takes two "looks" and does not care which
 * kind either one is.
 *
 * WHY NOT THREE.JS
 *
 * three is in the bundle for the WHOADEGA and it would draw this. It
 * is also several hundred kilobytes on the one page of the site where
 * somebody is trying to buy something. This is one full-screen quad
 * and one program, which is about a hundred lines of raw WebGL.
 *
 * ONE CONTEXT, MANY CANVASES
 *
 * Browsers cap live WebGL contexts at around sixteen and a rail can
 * hold a dozen garments with two faces each. So there is exactly one
 * GL canvas, never attached to the page, and each face of each garment
 * has a plain 2D canvas that the finished frame is copied onto. Only
 * the garment being dyed is ever drawing, so the copy is one drawImage
 * a frame.
 */

export type Rgb = [number, number, number];

/** One face of one garment in one colour. */
export interface DyeLook {
  /** The photograph. */
  src: string;
  /** Null to show the photograph as it is; a colour to dye its cloth. */
  tint: Rgb | null;
}

/** Where a splat lands and when, in the photograph's own 0..1 space. */
export interface Splat {
  x: number;
  y: number;
  /** Final radius, as a fraction of the garment's width. */
  r: number;
  /** When it lands, 0..1 across the whole transition. */
  at: number;
}

interface Prepared {
  tex: WebGLTexture;
  mask: WebGLTexture;
  fabric: Rgb;
  w: number;
  h: number;
}

const NO_TINT: Rgb = [0, 0, 0];

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vUv;

uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform sampler2D uMaskA;
uniform sampler2D uMaskB;
uniform vec3 uFabA;
uniform vec3 uFabB;
uniform vec4 uTintA;   // rgb, and 1.0 in a when the look is a dye
uniform vec4 uTintB;
uniform vec2 uFit;     // canvas height over each photograph's height
uniform float uAspect; // canvas height over width
uniform float uT;      // 0..1
uniform float uSeed;
uniform vec4 uSplat[4]; // x, y, radius, lands-at

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return v;
}

// One look: the photograph, with its cloth dyed if the look says so.
//
// "Cloth" is two tests. The mask says where the garment is and the
// hanger is not. Then, inside it, a pixel far from the cloth's own
// colour is print and keeps the colour it was photographed in.
//
// The folds survive as a ratio: how much lighter or darker this pixel
// is than the cloth's usual tone, carried over on to the dye. On black
// cotton that ratio is measured between two very small numbers, so it
// is compressed harder the darker the cloth is, or the dyed garment
// comes out looking like the compression artefacts in the shadows.
vec4 look(sampler2D tex, sampler2D maskTex, vec3 fab, vec4 tint, float fit) {
  vec2 uv = vec2(vUv.x, vUv.y * fit);
  if (uv.y > 1.0) return vec4(0.0);
  vec4 c = texture2D(tex, uv);
  if (tint.a < 0.5) return c;

  float m = texture2D(maskTex, uv).r;
  float l = luma(c.rgb);
  float l0 = max(luma(fab), 0.035);
  vec3 offHue = (c.rgb - l) - (fab - luma(fab));
  float isPrint = max(
    smoothstep(0.075, 0.17, length(offHue)),
    smoothstep(0.30, 0.46, abs(l - l0))
  );

  float gamma = mix(0.5, 0.95, smoothstep(0.05, 0.4, l0));
  float s = pow(clamp(l / l0, 0.0, 3.2), gamma);
  vec3 dyed = tint.rgb * clamp(0.22 + 0.78 * s, 0.0, 1.5);
  // The brightest ridges of a fold pick up a little of the room.
  dyed = mix(dyed, vec3(1.0), clamp((s - 1.2) * 0.22, 0.0, 0.25));
  dyed = min(dyed, vec3(1.0));

  return vec4(mix(c.rgb, dyed, m * (1.0 - isPrint)), c.a);
}

void main() {
  vec4 a = look(uTexA, uMaskA, uFabA, uTintA, uFit.x);
  vec4 b = look(uTexB, uMaskB, uFabB, uTintB, uFit.y);

  // Everything about the splatter is measured in a space as wide as
  // the garment and as tall as it is, so splats are round.
  vec2 q = vec2(vUv.x, vUv.y * uAspect);

  // How far inside the dye this pixel is. Above zero is dyed.
  float depth = -1.0;
  float nearest = 9.0;

  for (int i = 0; i < 4; i++) {
    vec4 sp = uSplat[i];
    vec2 c = vec2(sp.x, sp.y * uAspect);
    vec2 d = q - c;
    float dist = length(d);
    nearest = min(nearest, dist / max(sp.z, 0.001));

    float tt = clamp((uT - sp.w) / 0.3, 0.0, 1.0);
    if (tt <= 0.0) continue;
    // Fast out and then creeping: an impact, not a wipe.
    float grow = 1.0 - pow(1.0 - tt, 3.0);
    float fi = float(i) * 7.31 + uSeed;

    // The rim. Noise looked up around the splat's own direction, so
    // it wraps without a seam: a few fat lobes and a lot of thin
    // fingers, which is what thrown liquid does when it lands.
    vec2 dir = d / max(dist, 0.0001);
    vec2 warped = dir + (vec2(vnoise(q * 7.0 + fi), vnoise(q * 7.0 + fi + 9.2)) - 0.5) * 0.35;
    float lobes = vnoise(warped * 1.6 + fi);
    float fingers = pow(vnoise(warped * 5.5 + fi * 1.9), 2.6);
    float r = sp.z * grow * (0.68 + 0.36 * lobes + 0.56 * fingers);
    r += (fbm(q * 8.0 + fi) - 0.5) * 0.1 * grow;
    depth = max(depth, r - dist);

    // The droplets that land clear of it. One per cell of a coarse
    // grid, most cells empty, thrown further the later you look.
    vec2 cell = q / 0.052;
    vec2 id = floor(cell);
    vec2 jitter = vec2(hash(id + fi), hash(id + fi + 31.7));
    float dropR = mix(0.05, 0.26, pow(hash(id + fi + 5.3), 2.0));
    float drop = dropR - length(fract(cell) - (0.25 + 0.5 * jitter));
    float thrown = step(dist, sp.z * (0.9 + 0.95 * grow)) * step(hash(id + fi + 11.9), 0.4);
    depth = max(depth, mix(-1.0, drop * 0.052, thrown * step(0.12, tt)));
  }

  // The wicking. Once the splats have landed, the dye creeps out from
  // them along the grain until there is no undyed cloth left. The
  // order is set by a field that is low near a splat and noisy
  // everywhere, and a threshold that rises past all of it by the end.
  float field = clamp(0.5 * fbm(q * 4.2 + uSeed) + 0.5 * clamp(nearest * 0.42, 0.0, 1.0), 0.0, 1.0);
  float soak = smoothstep(0.46, 0.96, uT) * 1.08;
  depth = max(depth, (soak - field) * 0.22);

  float cover = smoothstep(0.0, 0.011, depth);

  // Wet dye is darker than dry dye, and darkest of all at the edge,
  // where it pools. Both dry off over the last third.
  float drying = 1.0 - smoothstep(0.7, 1.0, uT);
  float rim = 1.0 - smoothstep(0.0, 0.05, depth);
  vec3 wet = b.rgb * (1.0 - drying * (0.12 + 0.26 * rim));

  vec4 o = mix(a, vec4(wet, b.a), cover);
  gl_FragColor = vec4(o.rgb * o.a, o.a);
}`;

/** "#f2a3bd" to 0..1 floats. Null for anything that is not a hex colour. */
export function hexToRgb(hex: string | null): Rgb | null {
  if (!hex) return null;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Small, fast, repeatable. Good enough for where splats land. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Where the dye lands. The first one always hits the chest, because
 * that is where somebody is looking; the rest scatter, kept apart so
 * two of them do not land on the same spot and leave a corner dry
 * until the very end.
 */
export function makeSplats(seed: number): Splat[] {
  const rand = seeded(seed);
  const out: Splat[] = [
    { x: 0.4 + rand() * 0.2, y: 0.4 + rand() * 0.12, r: 0.27 + rand() * 0.06, at: 0 },
  ];
  const starts = [0.11, 0.22, 0.32];
  for (const at of starts) {
    let best = { x: 0.5, y: 0.5 };
    let bestGap = -1;
    for (let k = 0; k < 6; k++) {
      const p = { x: 0.2 + rand() * 0.6, y: 0.24 + rand() * 0.62 };
      const gap = Math.min(...out.map((s) => Math.hypot(s.x - p.x, (s.y - p.y) * 1.4)));
      if (gap > bestGap) {
        bestGap = gap;
        best = p;
      }
    }
    out.push({ ...best, r: 0.17 + rand() * 0.1, at });
  }
  return out;
}

function boxMinMax(src: Uint8Array, w: number, h: number, radius: number, takeMax: boolean): Uint8Array {
  // Separable: across, then down. Small enough images that the plain
  // loop is a few milliseconds.
  const pick = takeMax ? Math.max : Math.min;
  const tmp = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = src[y * w + x];
      for (let k = -radius; k <= radius; k++) {
        const xx = x + k;
        // Past the edge counts as empty, so erosion eats in from the
        // borders of the picture too.
        v = pick(v, xx < 0 || xx >= w ? 0 : src[y * w + xx]);
      }
      tmp[y * w + x] = v;
    }
  }
  const out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = tmp[y * w + x];
      for (let k = -radius; k <= radius; k++) {
        const yy = y + k;
        v = pick(v, yy < 0 || yy >= h ? 0 : tmp[yy * w + x]);
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

/**
 * Where the cloth is, and what colour it is.
 *
 * The photographs are cut-outs, so alpha already separates garment
 * from wall. It does not separate garment from HANGER, and a pink
 * shirt on a pink wire hanger is the tell that gives the trick away.
 * The hanger is thin and the garment is not, so the mask is the alpha
 * with everything thin taken out: eroded until the wire is gone, then
 * grown back, then grown a little more so the corners of the hem are
 * not left behind.
 *
 * The cloth's colour is the median of the middle of the garment, which
 * a print across the chest cannot drag about the way a mean would.
 */
function analyse(img: HTMLImageElement): { mask: Uint8Array; mw: number; mh: number; fabric: Rgb } | null {
  const mw = Math.max(1, Math.round(img.naturalWidth / 2));
  const mh = Math.max(1, Math.round(img.naturalHeight / 2));
  const canvas = document.createElement("canvas");
  canvas.width = mw;
  canvas.height = mh;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, mw, mh);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, mw, mh).data;
  } catch {
    // A photograph from another origin without CORS. Not these, but a
    // rail that throws because of a header is not a rail.
    return null;
  }

  const alpha = new Uint8Array(mw * mh);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3] > 128 ? 255 : 0;

  // In proportion to the picture, so a larger photograph of the same
  // hanger still loses it.
  const thin = Math.max(2, Math.round(mw / 80));
  const opened = boxMinMax(boxMinMax(alpha, mw, mh, thin, false), mw, mh, thin, true);
  // Not cut back to the alpha: the soft pixels along the edge of the
  // garment are cloth too, and leaving them undyed draws a dark,
  // stepped line round a pale garment. The photograph's own alpha
  // still decides where the garment ends.
  const grown = boxMinMax(opened, mw, mh, thin + 1, true);
  const mask = new Uint8Array(mw * mh);
  for (let i = 0; i < mask.length; i++) mask[i] = grown[i];

  const samples: { l: number; r: number; g: number; b: number }[] = [];
  const x0 = Math.floor(mw * 0.28);
  const x1 = Math.ceil(mw * 0.72);
  const y0 = Math.floor(mh * 0.34);
  const y1 = Math.ceil(mh * 0.9);
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = y * mw + x;
      if (opened[i] === 0) continue;
      const r = data[i * 4] / 255;
      const g = data[i * 4 + 1] / 255;
      const b = data[i * 4 + 2] / 255;
      samples.push({ l: 0.299 * r + 0.587 * g + 0.114 * b, r, g, b });
    }
  }
  let fabric: Rgb = [0.1, 0.1, 0.1];
  if (samples.length > 0) {
    samples.sort((p, q) => p.l - q.l);
    const lo = Math.floor(samples.length * 0.4);
    const hi = Math.max(lo + 1, Math.ceil(samples.length * 0.6));
    const mid = samples.slice(lo, hi);
    fabric = [
      mid.reduce((t, p) => t + p.r, 0) / mid.length,
      mid.reduce((t, p) => t + p.g, 0) / mid.length,
      mid.reduce((t, p) => t + p.b, 0) / mid.length,
    ];
  }
  return { mask, mw, mh, fabric };
}

export class DyeEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private cache = new Map<string, Promise<Prepared | null>>();
  private ready = new Map<string, Prepared>();
  private dead = false;

  constructor() {
    this.canvas = document.createElement("canvas");
    const gl = this.canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) {
      this.dead = true;
      return;
    }

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error("Rack dye shader:", gl.getShaderInfoLog(shader));
        return null;
      }
      return shader;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      this.dead = true;
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("Rack dye program:", gl.getProgramInfoLog(program));
      this.dead = true;
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    for (const name of [
      "uTexA",
      "uTexB",
      "uMaskA",
      "uMaskB",
      "uFabA",
      "uFabB",
      "uTintA",
      "uTintB",
      "uFit",
      "uAspect",
      "uT",
      "uSeed",
      "uSplat",
    ]) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }
    gl.uniform1i(this.uniforms.uTexA, 0);
    gl.uniform1i(this.uniforms.uTexB, 1);
    gl.uniform1i(this.uniforms.uMaskA, 2);
    gl.uniform1i(this.uniforms.uMaskB, 3);
    gl.disable(gl.BLEND);

    // A lost context takes every texture with it. Rather than rebuild
    // them, the rail falls back to swapping photographs, which is what
    // it does on a machine with no WebGL at all.
    this.canvas.addEventListener("webglcontextlost", () => {
      this.dead = true;
    });

    this.gl = gl;
  }

  get supported(): boolean {
    return !this.dead && this.gl !== null;
  }

  /** Load a photograph and work out its cloth. Safe to call repeatedly. */
  prepare(src: string): Promise<boolean> {
    let pending = this.cache.get(src);
    if (!pending) {
      pending = this.load(src);
      this.cache.set(src, pending);
    }
    return pending.then((p) => p !== null);
  }

  private async load(src: string): Promise<Prepared | null> {
    const gl = this.gl;
    if (!gl || this.dead) return null;
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    try {
      await img.decode();
    } catch {
      return null;
    }
    if (this.dead) return null;
    const found = analyse(img);
    if (!found) return null;

    const makeTexture = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      // Not powers of two, so no mipmaps and no repeat: WebGL 1 draws
      // black otherwise.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const tex = makeTexture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    const mask = makeTexture();
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.LUMINANCE,
      found.mw,
      found.mh,
      0,
      gl.LUMINANCE,
      gl.UNSIGNED_BYTE,
      found.mask,
    );
    if (!tex || !mask) return null;

    const prepared: Prepared = {
      tex,
      mask,
      fabric: found.fabric,
      w: img.naturalWidth,
      h: img.naturalHeight,
    };
    this.ready.set(src, prepared);
    return prepared;
  }

  /**
   * Draw one frame of `from` turning into `to` on to `target`.
   *
   * Synchronous, and returns false without touching the canvas when
   * either photograph has not been prepared yet, so a caller in an
   * animation frame never waits on a network request.
   */
  draw(target: HTMLCanvasElement, from: DyeLook, to: DyeLook, t: number, splats: Splat[], seed: number): boolean {
    const gl = this.gl;
    const a = this.ready.get(from.src);
    const b = this.ready.get(to.src);
    if (!gl || this.dead || !a || !b) return false;

    // As wide as the photograph being revealed and as tall as the
    // taller of the two, both hung from the top, because the hook is
    // at the top and the hook must not move.
    const w = b.w;
    const h = Math.round(Math.max(b.h, (a.h * b.w) / a.w));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);

    const bind = (unit: number, texture: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    };
    bind(0, a.tex);
    bind(1, b.tex);
    bind(2, a.mask);
    bind(3, b.mask);

    const u = this.uniforms;
    gl.uniform3fv(u.uFabA, a.fabric);
    gl.uniform3fv(u.uFabB, b.fabric);
    const ta = from.tint ?? NO_TINT;
    const tb = to.tint ?? NO_TINT;
    gl.uniform4f(u.uTintA, ta[0], ta[1], ta[2], from.tint ? 1 : 0);
    gl.uniform4f(u.uTintB, tb[0], tb[1], tb[2], to.tint ? 1 : 0);
    gl.uniform2f(u.uFit, h / ((a.h * w) / a.w), h / b.h);
    gl.uniform1f(u.uAspect, h / w);
    gl.uniform1f(u.uT, Math.min(1, Math.max(0, t)));
    gl.uniform1f(u.uSeed, (seed % 1000) * 0.137);
    const flat = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      const s = splats[i];
      // A missing splat lands after the end, which is never.
      flat.set(s ? [s.x, s.y, s.r, s.at] : [0.5, 0.5, 0, 2], i * 4);
    }
    gl.uniform4fv(u.uSplat, flat);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (target.width !== w || target.height !== h) {
      target.width = w;
      target.height = h;
    }
    const ctx = target.getContext("2d");
    if (!ctx) return false;
    ctx.clearRect(0, 0, w, h);
    // Straight after the draw call, in the same task, which is the
    // only moment a GL canvas without preserveDrawingBuffer is
    // guaranteed to still hold the frame.
    ctx.drawImage(this.canvas, 0, 0);
    return true;
  }

  /** Draw a look as it is, with no transition in progress. */
  paint(target: HTMLCanvasElement, look: DyeLook): boolean {
    return this.draw(target, look, look, 1, [], 0);
  }

  dispose() {
    this.dead = true;
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
    this.cache.clear();
    this.ready.clear();
  }
}
