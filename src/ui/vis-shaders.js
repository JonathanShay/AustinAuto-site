// GLSL for the visualizer: a feedback pass with four scenes, and a present pass (aberration, tone, grain).
export const VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const COMMON = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime, uBass, uMid, uHigh, uLevel, uBeat, uBar, uHue, uMixT;
uniform int uScene, uScenePrev;
uniform sampler2D uPrev, uSpec, uTiles;
out vec4 o;
const float TAU = 6.2831853;
vec3 pal(float t, vec3 d) { return 0.5 + 0.5 * cos(TAU * (t + d)); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = rot(0.6) * p * 2.03; a *= 0.5; } return v; }
float spec(float x) { return texture(uSpec, vec2(clamp(x, 0.0, 1.0), 0.5)).r; }
vec3 hueRot(vec3 c, float a) { const vec3 k = vec3(0.57735); float ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
`;

export const SCENE_FS = COMMON + `
vec3 kaleido(vec2 p) {
  float r = length(p), a = atan(p.y, p.x);
  float n = 6.0 + 2.0 * floor(mod(uBar * 0.25, 3.0));
  a = mod(a, TAU / n); a = abs(a - TAU / n * 0.5);
  vec2 q = vec2(a, 0.35 / (r + 0.05) + uTime * (0.6 + uBass * 1.6));
  float pat = sin(q.x * 9.0 + sin(q.y * 3.0) * 2.0) * cos(q.y * 5.0 - uTime * 0.7);
  float rings = smoothstep(0.03, 0.0, abs(fract(q.y * 0.5) - 0.5) - 0.1 * uMid);
  vec3 c = pal(q.y * 0.15 + pat * 0.2 + uHue, vec3(0.0, 0.33, 0.67)) * (0.5 + 0.5 * pat);
  c += rings * pal(uHue + 0.5, vec3(0.1, 0.2, 0.3)) * (0.4 + uBeat);
  float sp = spec(a / (TAU / n) * 2.0);
  c += smoothstep(0.0, 0.02, sp * 0.45 - abs(r - 0.25 - uBeat * 0.08)) * pal(uHue + 0.2, vec3(0.6, 0.2, 0.9));
  return c * smoothstep(0.0, 0.25, r) * (0.65 + 0.7 * uLevel);
}
vec3 liquid(vec2 p) {
  p *= 1.6 - uBass * 0.4;
  vec2 q = vec2(fbm(p + uTime * 0.12), fbm(p + vec2(5.2, 1.3) - uTime * 0.1));
  vec2 r = vec2(fbm(p + 3.5 * q + vec2(1.7, 9.2) + uTime * 0.15), fbm(p + 3.5 * q + vec2(8.3, 2.8)));
  float f = fbm(p + (3.0 + uBass * 3.0) * r);
  vec3 c = pal(f * 1.4 + uHue + length(q) * 0.5, vec3(0.05, 0.25, 0.55));
  c *= 0.35 + 1.4 * f * f;
  c += pow(noise(p * 40.0 + uTime * 6.0), 12.0) * uHigh * 3.0;
  return c * (0.6 + 0.8 * uLevel + uBeat * 0.4);
}
vec3 fractal(vec2 p) {
  p *= 1.2 - uBeat * 0.15;
  p = rot(uTime * 0.07) * p;
  vec2 c = vec2(-0.72 + 0.1 * sin(uTime * 0.13), -0.55 + 0.12 * cos(uTime * 0.11)) + uMid * 0.05;
  float acc = 0.0, m = 0.0;
  for (int i = 0; i < 14; i++) { p = abs(p) / dot(p, p) + c; float l = length(p); acc += exp(-l * 2.5); m = max(m, exp(-abs(l - 1.0) * 8.0)); }
  vec3 col = pal(acc * 0.08 + uHue, vec3(0.8, 0.3, 0.1)) * acc * 0.12;
  col += pal(uHue + 0.4, vec3(0.2, 0.6, 0.9)) * m * (0.4 + uBass);
  return col * (0.6 + 0.8 * uLevel);
}
vec3 mandala(vec2 p) {
  float r = length(p), a = atan(p.y, p.x);
  float seg = 8.0;
  float x = abs(fract(a / TAU * seg) - 0.5) * 2.0;
  float s = spec(x);
  float bars = smoothstep(0.01, 0.0, r - (0.12 + s * 0.55 + uBeat * 0.05)) * smoothstep(0.0, 0.02, r - 0.1);
  float rings = 0.0;
  for (int i = 1; i < 6; i++) { float rr = fract(uBar * 0.25 + float(i) * 0.2) * 1.2; rings += smoothstep(0.012, 0.0, abs(r - rr)) * (1.0 - rr / 1.2); }
  vec3 c = pal(r * 1.5 - uTime * 0.2 + uHue, vec3(0.0, 0.1, 0.2)) * bars * (0.7 + s);
  c += pal(uHue + 0.6, vec3(0.5, 0.2, 0.25)) * rings * (0.5 + uBeat);
  c += pal(uHue + 0.3, vec3(0.3, 0.6, 0.1)) * exp(-r * 10.0) * (0.5 + uBass * 2.0);
  return c;
}
// the DAW itself, folded: tiles of the rack, playlist, piano roll and mixer in mirrored segments
vec3 dawKaleido(vec2 p) {
  float r = length(p), a = atan(p.y, p.x);
  float n = 6.0 + 2.0 * floor(mod(uBar * 0.125, 3.0));          // 6, 8 or 10 segments, changing every 8 bars
  float seg = TAU / n;
  a = mod(a + uTime * 0.08 + uBeat * 0.05, seg);
  a = abs(a - seg * 0.5);                                      // mirror inside each segment
  vec2 q = vec2(cos(a), sin(a)) * r;
  float z = 0.85 - uBass * 0.22 - uBeat * 0.08;                // breathe in on the bass
  q = rot(uTime * 0.04) * q * z + vec2(uTime * 0.025, uTime * 0.017);
  vec2 uv = abs(fract(q * 0.36 + 0.5) * 2.0 - 1.0);           // mirrored repeat: big chunks, tile edges always meet
  vec3 c = texture(uTiles, uv).rgb;
  c = hueRot(c, r * 0.35 + uHue * 1.2);                       // drift, but keep the DAW's own colours
  float glow = smoothstep(0.65, 1.0, max(c.r, max(c.g, c.b)));
  c = c * (0.75 + 0.55 * uLevel + 0.5 * uBeat) + glow * uBeat * 0.4;
  return c * smoothstep(0.0, 0.08, r);
}
// liquid metal: a flowing height field shaded as polished chrome, reflecting a studio of soft lights
// the slow domain warp, computed once per pixel: the surface normal's neighbour samples reuse it
vec2 metalWarp(vec2 p) {
  return vec2(fbm(p * 1.3 + uTime * 0.08), fbm(p * 1.3 + vec2(3.1, 1.7) - uTime * 0.07)) * (2.2 + uBass * 1.6);
}
float metalH(vec2 p, vec2 w) { return fbm(p * 1.6 + w + uTime * 0.05); }
vec3 liquidMetal(vec2 p) {
  p *= 0.8;                                                   // big, slow, mercury-like forms
  vec2 w = metalWarp(p);
  float e = 0.004, h = metalH(p, w);
  vec2 g = vec2(metalH(p + vec2(e, 0.0), w) - h, metalH(p + vec2(0.0, e), w) - h) / e;
  vec3 n = normalize(vec3(-g * 0.22, 1.0));
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  vec3 env = mix(vec3(0.04, 0.05, 0.07), vec3(0.86, 0.88, 0.94), smoothstep(-0.6, 0.9, r.y));
  env += smoothstep(0.9, 1.0, sin(r.y * 6.0 + r.x * 2.0 + uTime * 0.3) * 0.5 + 0.5) * 1.3;   // softbox reflections
  float fres = pow(1.0 - max(n.z, 0.0), 2.0);
  vec3 tint = pal(uHue + h * 0.5 + fres * 0.3, vec3(0.0, 0.12, 0.25));                       // iridescent sheen
  vec3 c = env * mix(vec3(0.78), tint, 0.3 + fres * 0.5);
  c += pow(max(dot(r, normalize(vec3(0.4, 0.6, 0.7))), 0.0), 40.0) * (0.8 + uBeat * 1.6);   // highlight flashes on the beat
  return c * (0.75 + 0.4 * uLevel);
}
vec3 scene(int i, vec2 p) {
#ifdef ONLY_SCENE
  // a renderer that only ever shows one scene (the start-screen backdrop) compiles just that one
  #if ONLY_SCENE == 0
  return kaleido(p);
  #elif ONLY_SCENE == 1
  return liquid(p);
  #elif ONLY_SCENE == 2
  return fractal(p);
  #elif ONLY_SCENE == 3
  return mandala(p);
  #elif ONLY_SCENE == 4
  return dawKaleido(p);
  #else
  return liquidMetal(p);
  #endif
#endif
  if (i == 0) return kaleido(p);
  if (i == 1) return liquid(p);
  if (i == 2) return fractal(p);
  if (i == 3) return mandala(p);
  if (i == 4) return dawKaleido(p);
  return liquidMetal(p);
}
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // feedback: the last frame, pulled toward the centre, turned and recoloured
  vec2 q = rot(0.004 + uMid * 0.02 + uBeat * 0.01) * p;
  q *= 0.975 - uBass * 0.035 - uBeat * 0.02;
  q += vec2(sin(uTime * 0.3), cos(uTime * 0.23)) * 0.002;
  vec2 fuv = q * vec2(uRes.y / uRes.x, 1.0) + 0.5;
  vec3 prev = texture(uPrev, fuv).rgb;
  prev = hueRot(prev, 0.02 + uHigh * 0.05) * 0.965;
  vec3 cur = scene(uScene, p);
  if (uMixT < 1.0) cur = mix(scene(uScenePrev, p), cur, smoothstep(0.0, 1.0, uMixT));
  // blend rather than add, so colour stays saturated instead of piling up to white; flare on the beat
  // the DAW kaleidoscope keeps its tiles crisp with only a short trail
  // the DAW kaleidoscope and liquid metal stay crisp, with only a short trail
  float fNow = uScene >= 4 ? 0.75 : 0.3, fPrev = uScenePrev >= 4 ? 0.75 : 0.3;
  float fresh = mix(fPrev, fNow, uMixT);
  o = vec4(mix(prev, cur, fresh + uBeat * 0.15) + cur * uBeat * 0.12, 1.0);
}`;

export const PRESENT_FS = COMMON + `
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 d = (uv - 0.5);
  float ab = 0.002 + uBeat * 0.012 + uBass * 0.006;
  vec3 c = vec3(texture(uPrev, uv + d * ab).r, texture(uPrev, uv).g, texture(uPrev, uv - d * ab).b);
  c = 1.0 - exp(-c * (1.25 + uBeat * 0.6));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = clamp(mix(vec3(l), c, 1.45), 0.0, 1.0);            // saturation
  c = c * c * (3.0 - 2.0 * c);                           // contrast S-curve
  c *= 1.0 - dot(d, d) * 0.9;
  c += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.03;
  o = vec4(c, 1.0);
}`;
