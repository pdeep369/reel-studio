// WebGL colour grading + image effects + chroma key in one fragment shader.
import { hexToRgb } from './util.js';

const VS = `attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x*0.5+0.5, 0.5-p.y*0.5); gl_Position = vec4(p,0.0,1.0); }`;
const FS = `precision mediump float;
varying vec2 v; uniform sampler2D tex; uniform vec2 px; uniform float aspect, seed;
uniform float exposure, brightness, contrast, highlights, shadows, whites, blacks, temp, tint, sat, vib, sharp, clarity, fade, vignette, grain;
uniform float hslOn; uniform float hsl[24];
uniform float rgbSplit, glitch, vhs, fisheye, mirror, bw, blurAmt;
uniform vec4 key; uniform vec2 keyP;
float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
float rnd(vec2 co){ return fract(sin(dot(co, vec2(12.9898,78.233)) + seed*7.13) * 43758.5453); }
vec3 rgb2hsv(vec3 c){ vec4 K = vec4(0.0,-1.0/3.0,2.0/3.0,-1.0); vec4 p = mix(vec4(c.bg,K.wz), vec4(c.gb,K.xy), step(c.b,c.g)); vec4 q = mix(vec4(p.xyw,c.r), vec4(c.r,p.yzx), step(p.x,c.r)); float d = q.x - min(q.w,q.y); float e = 1.0e-10; return vec3(abs(q.z + (q.w-q.y)/(6.0*d+e)), d/(q.x+e), q.x); }
vec3 hsv2rgb(vec3 c){ vec4 K = vec4(1.0,2.0/3.0,1.0/3.0,3.0); vec3 p = abs(fract(c.xxx + K.xyz)*6.0 - K.www); return c.z * mix(K.xxx, clamp(p-K.xxx,0.0,1.0), c.y); }
vec3 tap(vec2 uv){ return texture2D(tex, clamp(uv, vec2(0.0), vec2(1.0))).rgb; }
void main(){
  vec2 uv = v;
  if (mirror > 0.5) uv.x = uv.x < 0.5 ? uv.x : 1.0 - uv.x;
  if (fisheye > 0.0) { vec2 d = uv - 0.5; float r2 = dot(d,d); uv = 0.5 + d * (1.0 - fisheye*0.55 + fisheye*1.4*r2); }
  if (glitch > 0.0) { float band = floor(uv.y*28.0); float r = rnd(vec2(band, floor(seed*12.0))); if (r < glitch*0.45) uv.x += (rnd(vec2(band*3.1, seed)) - 0.5) * 0.18 * glitch; }
  vec4 src = texture2D(tex, clamp(uv, vec2(0.0), vec2(1.0)));
  vec3 col = src.rgb; float alpha = src.a;
  if (blurAmt > 0.0) { vec2 o = px * (1.0 + blurAmt*14.0); col = (tap(uv)*4.0 + tap(uv+vec2(o.x,0.0))*2.0 + tap(uv-vec2(o.x,0.0))*2.0 + tap(uv+vec2(0.0,o.y))*2.0 + tap(uv-vec2(0.0,o.y))*2.0 + tap(uv+o) + tap(uv-o) + tap(uv+vec2(o.x,-o.y)) + tap(uv+vec2(-o.x,o.y)))/16.0; }
  if (rgbSplit > 0.0 || vhs > 0.0) { float o = rgbSplit*0.014 + vhs*0.005; col.r = tap(uv + vec2(o,0.0)).r; col.b = tap(uv - vec2(o,0.0)).b; }
  if (sharp != 0.0) { vec3 n = (tap(uv+vec2(px.x,0.0)) + tap(uv-vec2(px.x,0.0)) + tap(uv+vec2(0.0,px.y)) + tap(uv-vec2(0.0,px.y))) * 0.25; col += (col - n) * sharp * 2.0; }
  if (clarity != 0.0) { vec2 o = px*7.0; vec3 nb = (tap(uv+vec2(o.x,0.0)) + tap(uv-vec2(o.x,0.0)) + tap(uv+vec2(0.0,o.y)) + tap(uv-vec2(0.0,o.y)) + tap(uv+o) + tap(uv-o) + tap(uv+vec2(o.x,-o.y)) + tap(uv+vec2(-o.x,o.y))) / 8.0; float l = luma(col); col += vec3(l - luma(nb)) * clarity * 1.2 * (1.0 - abs(l*2.0-1.0)); }
  col *= exp2(exposure * 1.5);
  col += brightness * 0.22;
  col.r += temp * 0.09; col.b -= temp * 0.09; col.g -= tint * 0.07; col.r += tint * 0.025; col.b += tint * 0.025;
  float l = luma(col);
  col += shadows * 0.32 * (1.0 - smoothstep(0.0, 0.55, l));
  col += highlights * 0.32 * smoothstep(0.45, 1.0, l);
  col += whites * 0.18 * smoothstep(0.6, 1.0, l);
  col += blacks * 0.14 * (1.0 - smoothstep(0.0, 0.35, l));
  col = (col - 0.5) * (1.0 + contrast * 0.9) + 0.5;
  float L = luma(col);
  col = mix(vec3(L), col, 1.0 + sat);
  float mx = max(col.r, max(col.g, col.b)), mn = min(col.r, min(col.g, col.b));
  col = mix(vec3(L), col, 1.0 + vib * (1.0 - clamp(mx - mn, 0.0, 1.0)));
  if (hslOn > 0.5) {
    vec3 h = rgb2hsv(clamp(col, 0.0, 1.0)); float hue = h.x * 360.0; float dh = 0.0, ds = 0.0, dl = 0.0, ws = 0.0;
    for (int i = 0; i < 8; i++) {
      float c = i == 0 ? 0.0 : i == 1 ? 30.0 : i == 2 ? 60.0 : i == 3 ? 120.0 : i == 4 ? 180.0 : i == 5 ? 225.0 : i == 6 ? 275.0 : 320.0;
      float d = abs(hue - c); d = min(d, 360.0 - d); float w = max(0.0, 1.0 - d / 40.0) * smoothstep(0.03, 0.2, h.y);
      dh += hsl[i*3] * w; ds += hsl[i*3+1] * w; dl += hsl[i*3+2] * w; ws += w;
    }
    h.x = fract(h.x + dh * 30.0 / 360.0); h.y = clamp(h.y * (1.0 + ds), 0.0, 1.0); h.z = clamp(h.z * (1.0 + dl * 0.6), 0.0, 1.0);
    col = hsv2rgb(h);
  }
  col = col * (1.0 - fade * 0.22) + fade * 0.11;
  if (bw > 0.0) col = mix(col, vec3(luma(col)), bw);
  if (vignette != 0.0) { vec2 d = v - 0.5; d.x *= aspect; float r = length(d) / length(vec2(0.5*aspect, 0.5)); float vg = smoothstep(0.35, 1.0, r); col = vignette > 0.0 ? col * (1.0 - vg * vignette * 0.95) : mix(col, vec3(1.0), vg * -vignette * 0.7); }
  if (grain > 0.0) col += (rnd(v * 1000.0) - 0.5) * grain * 0.2;
  if (vhs > 0.0) { col *= 1.0 - vhs * 0.18 * (0.5 + 0.5 * sin(v.y * 900.0)); col += (rnd(vec2(floor(v.y*240.0), seed)) - 0.5) * vhs * 0.1; col = mix(col, col * vec3(1.05, 0.98, 1.08), vhs); }
  if (key.a > 0.5) {
    vec3 s = src.rgb; float ys = luma(s), yk = luma(key.rgb);
    vec2 cs = vec2(s.b - ys, s.r - ys), ck = vec2(key.b - yk, key.r - yk);
    float dist = distance(cs, ck) + abs(ys - yk) * 0.15;
    float m = smoothstep(keyP.x * 0.45, keyP.x * 0.45 + keyP.y * 0.35 + 0.001, dist);
    alpha *= m;
    if (m < 1.0) col = mix(vec3(luma(col)), col, m);
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), alpha);
}`;

const UNIFORMS = ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib', 'sharp', 'clarity', 'fade', 'vignette', 'grain', 'rgbSplit', 'glitch', 'vhs', 'fisheye', 'mirror', 'bw', 'blurAmt', 'aspect', 'seed', 'hslOn'];

export function createGrader() {
  const canvas = document.createElement('canvas');
  let gl = null, prog = null, loc = {}, tex = null;
  try {
    gl = canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, alpha: true, antialias: false });
    if (gl) {
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      for (const u of [...UNIFORMS, 'px', 'key', 'keyP', 'tex']) loc[u] = gl.getUniformLocation(prog, u);
      loc.hsl = gl.getUniformLocation(prog, 'hsl[0]') || gl.getUniformLocation(prog, 'hsl');
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.uniform1i(loc.tex, 0);
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; });
    }
  } catch (e) { console.warn('WebGL grading unavailable:', e.message); gl = null; }
  const hslBuf = new Float32Array(24);
  return {
    get ok() { return !!gl; },
    canvas,
    /** Returns the GL canvas (valid until the next apply) or null when WebGL is missing. */
    apply(src, outW, outH, g = {}, fx = {}, chroma = null, seed = 0) {
      if (!gl) return null;
      outW = Math.max(1, Math.round(outW)); outH = Math.max(1, Math.round(outH));
      if (canvas.width !== outW || canvas.height !== outH) { canvas.width = outW; canvas.height = outH; }
      gl.viewport(0, 0, outW, outH);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); } catch { return null; }
      const sw = src.videoWidth || src.width || outW, sh = src.videoHeight || src.height || outH;
      gl.uniform2f(loc.px, 1 / sw, 1 / sh);
      for (const k of ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib', 'sharp', 'clarity', 'fade', 'vignette', 'grain']) gl.uniform1f(loc[k], (g[k] || 0) / 100);
      for (const k of ['rgbSplit', 'glitch', 'vhs', 'fisheye', 'mirror', 'bw', 'blurAmt']) gl.uniform1f(loc[k], fx[k] || 0);
      gl.uniform1f(loc.aspect, outW / outH); gl.uniform1f(loc.seed, seed % 1000);
      let on = 0;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) { const v = (g.hsl?.[i]?.[j] || 0) / 100; hslBuf[i * 3 + j] = v; if (v) on = 1; }
      gl.uniform1f(loc.hslOn, on); gl.uniform1fv(loc.hsl, hslBuf);
      if (chroma && chroma.color) { const [r, gg, b] = hexToRgb(chroma.color); gl.uniform4f(loc.key, r / 255, gg / 255, b / 255, 1); gl.uniform2f(loc.keyP, chroma.sim ?? 0.3, chroma.smooth ?? 0.1); }
      else gl.uniform4f(loc.key, 0, 0, 0, 0);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return canvas;
    },
  };
}
