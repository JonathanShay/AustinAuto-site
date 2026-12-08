// Header spectrum analyser rendered on the GPU (WebGL2): the CPU uploads one bar height and one peak
// per band each frame; a fragment shader draws the bars, their gradient, a bloom that bleeds between
// neighbouring bars and the falling peak caps. Returns null when WebGL2 is unavailable (2D fallback).

const VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uData;   // r: bar level 0..1, g: peak 0..1
uniform vec2 uRes;
uniform float uN;
uniform float uDpr;
out vec4 o;

float topOf(float v) { float pad = 4.0 * uDpr; return pad + v * (uRes.y - 2.0 * pad); }

void main() {
  vec2 p = gl_FragCoord.xy;
  float bw = uRes.x / uN;
  float i = floor(p.x / bw);
  vec2 d = texelFetch(uData, ivec2(int(i), 0), 0).rg;
  float fx = fract(p.x / bw);
  float gap = min(0.3, 1.25 * uDpr / bw);
  float inX = smoothstep(gap - 0.06, gap, fx) * (1.0 - smoothstep(1.0 - gap, 1.0 - gap + 0.06, fx));
  float top = topOf(d.x);
  float inBar = inX * (1.0 - smoothstep(top - 0.75 * uDpr, top + 0.75 * uDpr, p.y)) * step(2.0 * uDpr, p.y);

  float t = clamp(p.y / uRes.y, 0.0, 1.0);
  vec3 c1 = vec3(1.0, 0.416, 0.239);   // vermilion
  vec3 c2 = vec3(1.0, 0.694, 0.600);   // peach
  vec3 c3 = vec3(1.0, 0.953, 0.918);   // warm white
  vec3 col = mix(c1, c2, smoothstep(0.0, 0.55, t));
  col = mix(col, c3, smoothstep(0.55, 1.0, t));

  // bloom: light from this bar and its neighbours, strongest just above their tops
  float glow = 0.0;
  for (int k = -3; k <= 3; k++) {
    float j = i + float(k);
    if (j < 0.0 || j >= uN) continue;
    float v = texelFetch(uData, ivec2(int(j), 0), 0).r;
    float cx = (j + 0.5) * bw;
    float dy = max(0.0, p.y - topOf(v)) / (9.0 * uDpr);
    float dx = (p.x - cx) / (bw * 1.6);
    glow += exp(-(dx * dx + dy * dy) * 1.4) * v * v;
  }

  float py = topOf(d.y) + 2.0 * uDpr;
  float cap = inX * (1.0 - smoothstep(0.0, 1.2 * uDpr, abs(p.y - py))) * step(0.03, d.y);

  vec3 bg = vec3(0.039, 0.043, 0.047);
  vec3 rgb = bg + col * inBar * (0.35 + 0.65 * d.x) + c1 * glow * 0.22 + c3 * cap * 0.75;
  o = vec4(min(rgb, vec3(1.0)), 1.0);
}`;

export function createGpuSpectrum(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  let uRes, uN, uDpr, tex;
  // builds the program and texture; runs again if the GPU context is lost and restored
  function init() {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const u = (n) => gl.getUniformLocation(prog, n);
    uRes = u('uRes'); uN = u('uN'); uDpr = u('uDpr');
    gl.uniform1i(u('uData'), 0);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindVertexArray(gl.createVertexArray());
  }
  try { init(); } catch (e) { console.warn('GPU spectrum unavailable, using 2D', e); return null; }

  let n = 0, data = null, idleFrames = 0;
  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { try { init(); lost = false; idleFrames = 0; } catch (e) { console.warn(e); } });

  return {
    gpu: true,
    // bars and peaks are Float32Arrays of equal length, values 0..1
    draw(bars, peaks) {
      if (lost) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      let resized = false;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; resized = true; }
      // after the display has settled to silence there is nothing new to draw
      let energy = 0;
      for (let i = 0; i < bars.length; i++) energy += bars[i] + peaks[i];
      idleFrames = energy < 0.001 ? idleFrames + 1 : 0;
      if (idleFrames > 2 && !resized) return;
      if (n !== bars.length) { n = bars.length; data = new Float32Array(n * 2); }
      for (let i = 0; i < n; i++) { data[i * 2] = bars[i]; data[i * 2 + 1] = peaks[i]; }
      gl.viewport(0, 0, w, h);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, n, 1, 0, gl.RG, gl.FLOAT, data);
      gl.uniform2f(uRes, w, h);
      gl.uniform1f(uN, n);
      gl.uniform1f(uDpr, dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
