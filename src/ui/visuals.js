// Psychedelic video mode: a full-screen WebGL2 light show driven by the music.
// Each frame feeds the previous one back in (zoomed, rotated, hue-shifted), then paints one of four
// scenes on top. Audio bands come from the analyser; beats and bars come from the sequencer clock,
// so every pulse lands exactly on the beat. The renderer, feature tracker and scene director are shared
// with the MP4 export, which runs them on the video's timeline instead of the wall clock.
import { state } from '../state.js';
import { engine, currentTick, play, stop, beginFrame, endFrame } from '../audio.js';
import { $ } from './widgets.js';
import { VS, SCENE_FS, PRESENT_FS } from './vis-shaders.js';
import { openVideoExport } from './video.js';
import { DawTiles } from './dawtiles.js';

export const SCENES = ['Kaleidotunnel', 'Liquid marble', 'Fractal bloom', 'Spectrum mandala', 'DAW kaleidoscope', 'Liquid metal'];
export const DAW_SCENE = 4;
export const METAL_SCENE = 5;

// the scene last shown in the light show; the start screen and the next visit open on it
const LAST_KEY = 'ostinato.lastScene';
export function lastScene() {
  try { const v = localStorage.getItem(LAST_KEY); const i = v == null ? NaN : +v; return i >= 0 && i < SCENES.length ? i : METAL_SCENE; } catch { return METAL_SCENE; }
}
function rememberScene(i) { try { localStorage.setItem(LAST_KEY, String(i)); } catch { /* ignore */ } }
export const SPN = 64; // spectrum bands handed to the shaders

// ---------- the GPU renderer ----------
export function createRenderer(canvas, { preserve = false, only = null } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: preserve, powerPreference: 'high-performance' });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const program = (fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  let progScene, progPresent;
  try { progScene = program(only == null ? SCENE_FS : SCENE_FS.replace('\n', `\n#define ONLY_SCENE ${only}\n`)); progPresent = program(PRESENT_FS); } catch (e) { console.warn(e); return null; }
  gl.bindVertexArray(gl.createVertexArray());
  const NAMES = ['uRes', 'uTime', 'uBass', 'uMid', 'uHigh', 'uLevel', 'uBeat', 'uBar', 'uHue', 'uMixT', 'uScene', 'uScenePrev', 'uPrev', 'uSpec', 'uTiles'];
  const uni = (p) => Object.fromEntries(NAMES.map((n) => [n, gl.getUniformLocation(p, n)]));
  const U = { s: uni(progScene), p: uni(progPresent) };
  const tex = (w, h) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const specTex = tex(SPN, 1);
  const tilesTex = tex(1, 1);
  gl.bindTexture(gl.TEXTURE_2D, tilesTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  // the DAW tile atlas for the kaleidoscope scene
  const setTiles = (src) => {
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tilesTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  };
  let fb = null; // ping-pong feedback targets
  const resize = (w, h) => {
    if (fb && fb.w === w && fb.h === h) return;
    canvas.width = w; canvas.height = h;
    const mk = () => { const t = tex(w, h); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; };
    fb = { w, h, a: mk(), b: mk() };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  // u: { time, bass, mid, high, level, beat, bar, hue, mixT, scene, prevScene, spec (Uint8Array SPN*4) }
  const draw = (u) => {
    const { w, h } = fb;
    const set = (L) => {
      gl.uniform2f(L.uRes, w, h); gl.uniform1f(L.uTime, u.time);
      gl.uniform1f(L.uBass, Math.min(1.5, u.bass)); gl.uniform1f(L.uMid, Math.min(1.5, u.mid)); gl.uniform1f(L.uHigh, Math.min(1.5, u.high));
      gl.uniform1f(L.uLevel, u.level); gl.uniform1f(L.uBeat, u.beat); gl.uniform1f(L.uBar, u.bar); gl.uniform1f(L.uHue, u.hue);
      gl.uniform1f(L.uMixT, u.mixT); gl.uniform1i(L.uScene, u.scene); gl.uniform1i(L.uScenePrev, u.prevScene);
      gl.uniform1i(L.uPrev, 0); gl.uniform1i(L.uSpec, 1); gl.uniform1i(L.uTiles, 2);
    };
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, specTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SPN, 1, gl.RGBA, gl.UNSIGNED_BYTE, u.spec);
    // pass 1: previous frame + scene -> b
    gl.useProgram(progScene); set(U.s);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb.b.f); gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fb.a.t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // pass 2: b -> screen with aberration, tone mapping, vignette and grain
    gl.useProgram(progPresent); set(U.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fb.b.t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const t = fb.a; fb.a = fb.b; fb.b = t;
  };
  const dispose = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return { gl, resize, draw, dispose, setTiles, renderer };
}

// ---------- audio features (same maths live and offline) ----------
// update() takes a dB spectrum like AnalyserNode.getFloatFrequencyData (fftSize 4096) once per frame.
export class FeatureTracker {
  constructor(sampleRate, binCount) {
    this.sr = sampleRate; this.bins = binCount;
    this.bass = 0; this.mid = 0; this.high = 0; this.lvl = 0; this.onset = 0; this.prevBass = 0;
    this.gBass = 0.02; this.gMid = 0.01; this.gHigh = 0.005;
    this.spec = new Float32Array(SPN); this.specBytes = new Uint8Array(SPN * 4);
    this.edges = [];
    for (let i = 0; i < SPN; i++) {
      const f0 = 40 * Math.pow(12000 / 40, i / SPN), f1 = 40 * Math.pow(12000 / 40, (i + 1) / SPN);
      this.edges.push([this.binOf(f0), this.binOf(f1)]);
    }
  }
  binOf(f) { return Math.min(this.bins - 1, Math.round(f / (this.sr / 2) * this.bins)); }
  band(db, f0, f1) { let s = 0, n = 0; for (let i = this.binOf(f0); i <= this.binOf(f1); i++) { s += Math.pow(10, db[i] / 20); n++; } return n ? s / n : 0; }
  update(db, level, beatPulse) {
    const rb = this.band(db, 30, 140), rm = this.band(db, 300, 2000), rh = this.band(db, 4000, 12000);
    this.gBass = Math.max(rb, this.gBass * 0.997, 0.004); this.gMid = Math.max(rm, this.gMid * 0.997, 0.002); this.gHigh = Math.max(rh, this.gHigh * 0.997, 0.001);
    const nb = rb / this.gBass, nm = rm / this.gMid, nh = rh / this.gHigh; // auto-gain to 0..1
    this.bass += (nb - this.bass) * (nb > this.bass ? 0.5 : 0.08);
    this.mid += (nm - this.mid) * 0.15;
    this.high += (nh - this.high) * 0.25;
    this.lvl += (Math.min(1, level) - this.lvl) * 0.1;
    if (nb - this.prevBass > 0.25 && nb > 0.6) this.onset = 1; // a hit off the grid
    this.prevBass = nb; this.onset *= 0.88;
    for (let i = 0; i < SPN; i++) {
      let m = -140;
      for (let b = this.edges[i][0]; b <= this.edges[i][1]; b++) if (db[b] > m) m = db[b];
      this.spec[i] = Math.max(Math.min(1, Math.max(0, (m + 85) / 60)), this.spec[i] * 0.85);
      this.specBytes[i * 4] = this.spec[i] * 255;
    }
    return { bass: this.bass, mid: this.mid, high: this.high, level: this.lvl, beat: Math.max(beatPulse, this.onset * 0.8), spec: this.specBytes };
  }
}

// beat pulse and bar position from a song position in ticks
export function musicalClock(tick, ppq) {
  const phase = (tick % ppq) / ppq;
  return { beatPulse: Math.exp(-phase * 6) * (Math.floor(tick / ppq) % 4 === 0 ? 1 : 0.7), bar: tick / (ppq * 4) };
}

// scene changes: every 8 bars when auto is on, crossfading over 2.2 s of the timeline
export class SceneDirector {
  constructor(scene = 0, auto = true) { this.scene = scene; this.prev = scene; this.mixStart = -10; this.auto = auto; this.lastBar = -1; }
  set(i, time) { const n = (i + SCENES.length) % SCENES.length; if (n === this.scene) return false; this.prev = this.scene; this.scene = n; this.mixStart = time; return true; }
  update(bar, time, playing) {
    const whole = Math.floor(bar);
    if (playing && this.auto && whole > 0 && whole % 8 === 0 && whole !== this.lastBar) { this.lastBar = whole; this.set(this.scene + 1, time); }
    return { scene: this.scene, prevScene: this.prev, mixT: Math.min(1, (time - this.mixStart) / 2.2) };
  }
}

// ---------- start-screen backdrop ----------
// Runs a scene with no audio: a gentle synthetic pulse at 100 BPM stands in for the music.
export function startBackdrop(canvas, scene = lastScene()) {
  const R = createRenderer(canvas, { only: scene });
  if (!R) return () => {};
  const spec = new Uint8Array(SPN * 4);
  const tiles = scene === DAW_SCENE ? new DawTiles(768) : null;
  const fps = /[?&]fps\b/.test(location.search) ? fpsMeter(canvas.parentElement, R.renderer) : null;
  let raf = 0, n = 0, t0 = null;
  const frame = (now) => {
    // motion follows the frame's own timestamp, so it advances evenly however the callback is delayed
    if (t0 == null) t0 = now;
    const t = (now - t0) / 1000;
    fps?.(now);
    const scale = Math.min(0.75, Math.sqrt(0.9e6 / (canvas.clientWidth * canvas.clientHeight))); // a backdrop can be soft: under a megapixel
    R.resize(Math.max(2, Math.round(canvas.clientWidth * scale)), Math.max(2, Math.round(canvas.clientHeight * scale)));
    // No music plays here, so there is no beat: a pulse on a fake beat made the whole surface lurch or slosh
    // every 0.6 s. Only slow swells drive it, so it flows evenly.
    const bar = t * (100 / 60) / 4;
    for (let i = 0; i < SPN; i++) spec[i * 4] = 255 * Math.max(0, 0.45 + 0.35 * Math.sin(i * 0.35 - t * 1.7) * Math.cos(i * 0.13 + t * 0.6) - i / SPN * 0.3);
    if (tiles && n++ % 6 === 0) R.setTiles(tiles.paint(t * 160, new Float32Array(SPN).fill(0.5), true));
    R.draw({ time: t, bass: 0.45 + 0.25 * Math.sin(t * 0.9), mid: 0.4 + 0.2 * Math.sin(t * 0.5), high: 0.3, level: 0.55, beat: 0, bar, hue: t * 0.02, mixT: 1, scene, prevScene: scene, spec });
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); R.dispose(); fps?.(null); };
}

// ?fps: a small readout of frame intervals (median and 95th percentile over the last 2 s) and the GPU
function fpsMeter(host, renderer) {
  const el = document.createElement('div');
  el.style.cssText = 'position:absolute;left:10px;bottom:10px;z-index:5;font:12px/1.4 ui-monospace,monospace;color:#fff;background:rgb(0 0 0/.6);padding:6px 8px;border-radius:6px;pointer-events:none;white-space:pre';
  host.append(el);
  let last = 0, ivs = [], shown = 0;
  return (now) => {
    if (now == null) { el.remove(); return; }
    if (last) ivs.push(now - last);
    last = now;
    if (now - shown < 2000 || ivs.length < 10) return;
    const s = ivs.sort((a, b) => a - b), med = s[s.length >> 1], p95 = s[Math.floor(s.length * 0.95)];
    el.textContent = `${(1000 / med).toFixed(0)} fps  median ${med.toFixed(1)} ms  p95 ${p95.toFixed(1)} ms\n${renderer || ''}`;
    ivs = []; shown = now;
  };
}

// ---------- live mode ----------
let vis = null;

export function visualsOpen() { return !!vis; }

export function toggleVisuals() { if (vis) closeVisuals(); else openVisuals(); }

export function openVisuals() {
  if (vis || !engine.ready) return;
  const root = document.createElement('div');
  root.className = 'vis';
  root.innerHTML = `<canvas></canvas>
    <div class="vis-hud">
      <div class="vis-top"><div><b class="vis-song"></b><span class="vis-scene"></span></div><button class="vis-x" aria-label="Close visuals" title="Close (Esc)">✕</button></div>
      <div class="vis-bottom">
        <button data-v="prev" aria-label="Previous scene">‹</button>
        <button data-v="play" class="vis-play" aria-label="Play or stop">▶</button>
        <button data-v="next" aria-label="Next scene">›</button>
        <button data-v="auto" class="vis-chip">Auto change</button>
        <button data-v="fs" class="vis-chip">Full screen</button>
        <button data-v="mp4" class="vis-chip">Export MP4</button>
        <span class="vis-keys">← → scenes · Space play · F full screen · Esc close</span>
      </div>
    </div>`;
  document.body.append(root);
  const R = createRenderer(root.querySelector('canvas'));
  if (!R) { root.remove(); alertNoGl(); return; }
  document.body.classList.add('vis-on');

  const an = engine.analyser;
  const fbuf = new Float32Array(an.frequencyBinCount);
  const tracker = new FeatureTracker(engine.ctx.sampleRate, fbuf.length);
  const director = new SceneDirector(lastScene(), true);
  const tiles = new DawTiles();
  let tileFrame = 0;
  vis = { root, R, raf: 0, t0: performance.now(), idle: 0, shown: -1 };
  const hud = root.querySelector('.vis-hud');
  const now = () => (performance.now() - vis.t0) / 1000;
  const showScene = () => { root.querySelector('.vis-scene').textContent = SCENES[director.scene]; vis.shown = director.scene; rememberScene(director.scene); };
  const setScene = (i) => { if (director.set(i, now())) showScene(); };
  root.querySelector('.vis-song').textContent = state.name || 'Untitled';
  showScene();
  const paintBtns = () => {
    root.querySelector('.vis-play').textContent = engine.playing ? '❚❚' : '▶';
    root.querySelector('[data-v=auto]').classList.toggle('on', director.auto);
  };
  paintBtns();
  root.addEventListener('click', (e) => {
    if (e.target.closest('.vis-x')) { closeVisuals(); return; }
    const b = e.target.closest('[data-v]');
    if (!b) return;
    const v = b.dataset.v;
    if (v === 'prev') setScene(director.scene - 1);
    if (v === 'next') setScene(director.scene + 1);
    if (v === 'play') { engine.playing ? stop() : play(); setTimeout(paintBtns, 50); }
    if (v === 'auto') { director.auto = !director.auto; paintBtns(); }
    if (v === 'fs') fullscreen(root);
    if (v === 'mp4') { if (engine.playing) { stop(); paintBtns(); } openVideoExport({ scene: director.auto ? 'auto' : director.scene }); }
  });
  const wake = () => { hud.classList.remove('hide'); root.style.cursor = ''; clearTimeout(vis.idle); vis.idle = setTimeout(() => { hud.classList.add('hide'); root.style.cursor = 'none'; }, 2600); };
  root.addEventListener('pointermove', wake);
  wake();
  vis.keys = (e) => {
    if (document.querySelector('.modal-bg')) return; // the export dialog has the keyboard
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (document.fullscreenElement) document.exitFullscreen(); else closeVisuals(); return; }
    const k = e.key.toLowerCase();
    if (e.key === 'ArrowRight') setScene(director.scene + 1);
    else if (e.key === 'ArrowLeft') setScene(director.scene - 1);
    else if (k === 'f') fullscreen(root);
    else if (e.code === 'Space') { engine.playing ? stop() : play(); setTimeout(paintBtns, 50); }
    else if (k === 'v') closeVisuals();
    else if (k >= '1' && k <= String(SCENES.length)) setScene(+k - 1);
    else return;
    e.preventDefault(); e.stopPropagation(); wake();
  };
  document.addEventListener('keydown', vis.keys, true);

  const frame = (ts) => {
    if (!vis) return;
    beginFrame(ts);
    // render size: the screen, capped near 1.3 megapixels so the feedback stays fast
    const cw = root.clientWidth, ch = root.clientHeight;
    const scale = Math.min(1, Math.sqrt(1.3e6 / (cw * ch))) * Math.min(window.devicePixelRatio || 1, 1.5);
    R.resize(Math.max(2, Math.round(cw * scale)), Math.max(2, Math.round(ch * scale)));
    an.getFloatFrequencyData(fbuf);
    const t = now();
    const clock = engine.playing ? musicalClock(currentTick(), state.ppq) : { beatPulse: 0, bar: t / 4 };
    const f = tracker.update(fbuf, (engine.master[0] + engine.master[1]) * 0.7, clock.beatPulse);
    const sc = director.update(clock.bar, t, engine.playing);
    if (director.scene !== vis.shown) showScene();
    if ((sc.scene === DAW_SCENE || (sc.prevScene === DAW_SCENE && sc.mixT < 1)) && tileFrame++ % 2 === 0) {
      R.setTiles(tiles.paint(engine.playing ? currentTick() : 0, tracker.spec, engine.playing));
    }
    R.draw({ ...f, ...sc, time: t, bar: clock.bar, hue: t * 0.02 + Math.floor(clock.bar) * 0.13 });
    endFrame();
    vis.raf = requestAnimationFrame(frame);
  };
  vis.raf = requestAnimationFrame(frame);
  requestAnimationFrame(() => root.classList.add('on'));
}

export function closeVisuals() {
  if (!vis) return;
  cancelAnimationFrame(vis.raf);
  clearTimeout(vis.idle);
  document.removeEventListener('keydown', vis.keys, true);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  vis.R.dispose(); // give the GPU memory back
  const r = vis.root;
  r.classList.remove('on');
  setTimeout(() => r.remove(), 300);
  document.body.classList.remove('vis-on');
  vis = null;
}

function fullscreen(el) {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else el.requestFullscreen?.().catch(() => {});
}

function alertNoGl() {
  const t = $('#toast');
  t.textContent = 'Visuals need WebGL2, which this browser has turned off.'; t.className = 'on err';
  setTimeout(() => { t.className = 'err'; }, 4000);
}
