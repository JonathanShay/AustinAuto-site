// MP4 export of the light show with the song: rendered offline, frame by frame, so the picture is
// smooth at a fixed frame rate and in perfect sync whatever the speed of the GPU.
// Audio: the song rendered by the engine. Pictures: the live show's renderer, fed by an offline
// analyser that does what AnalyserNode does. Encoding: WebCodecs (H.264 + AAC), muxed with mp4-muxer.
import { state, songEnd, BAR } from '../state.js';
import { renderSong } from '../audio.js';
import { createRenderer, FeatureTracker, SceneDirector, musicalClock, SCENES, DAW_SCENE } from './visuals.js';
import { DawTiles } from './dawtiles.js';
import { $, modal, toast, esc } from './widgets.js';

const MUXER_URL = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.1/build/mp4-muxer.mjs';
const FFT_N = 4096; // matches the live analyser

export const FORMATS = [
  { id: '720p', label: '720p widescreen', w: 1280, h: 720 },
  { id: '1080p', label: '1080p widescreen', w: 1920, h: 1080 },
  { id: 'square', label: 'Square 1080', w: 1080, h: 1080 },
  { id: 'vertical', label: 'Vertical 1080 × 1920', w: 1080, h: 1920 },
];

// ---------- an offline AnalyserNode ----------
// Blackman window, FFT, magnitude / N, exponential smoothing between frames, then dB.
class OfflineAnalyser {
  constructor(fps) {
    this.win = new Float32Array(FFT_N);
    for (let i = 0; i < FFT_N; i++) { const x = i / FFT_N; this.win[i] = 0.42 - 0.5 * Math.cos(2 * Math.PI * x) + 0.08 * Math.cos(4 * Math.PI * x); }
    this.re = new Float64Array(FFT_N); this.im = new Float64Array(FFT_N);
    this.smooth = new Float32Array(FFT_N / 2); this.db = new Float32Array(FFT_N / 2);
    this.tau = Math.pow(0.72, 60 / fps); // the live analyser smooths once per 60 Hz frame
    this.rev = new Uint32Array(FFT_N);
    const bits = Math.log2(FFT_N);
    for (let i = 0; i < FFT_N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
  }
  spectrum(mono, end) {
    const { re, im, win, rev } = this;
    for (let i = 0; i < FFT_N; i++) { const j = end - FFT_N + i; const v = j >= 0 && j < mono.length ? mono[j] : 0; re[rev[i]] = v * win[i]; im[rev[i]] = 0; }
    for (let size = 2; size <= FFT_N; size <<= 1) {
      const half = size >> 1, step = (-2 * Math.PI) / size;
      for (let start = 0; start < FFT_N; start += size) {
        for (let k = 0; k < half; k++) {
          const a = step * k, wr = Math.cos(a), wi = Math.sin(a);
          const i = start + k, j = i + half;
          const tr = re[j] * wr - im[j] * wi, ti = re[j] * wi + im[j] * wr;
          re[j] = re[i] - tr; im[j] = im[i] - ti; re[i] += tr; im[i] += ti;
        }
      }
    }
    for (let k = 0; k < FFT_N / 2; k++) {
      const mag = Math.hypot(re[k], im[k]) / FFT_N;
      this.smooth[k] = this.tau * this.smooth[k] + (1 - this.tau) * mag;
      this.db[k] = this.smooth[k] > 1e-7 ? 20 * Math.log10(this.smooth[k]) : -140;
    }
    return this.db;
  }
}

// ---------- codec negotiation ----------
async function pickVideo(w, h, fps) {
  if (typeof VideoEncoder === 'undefined') return null;
  const bitrate = Math.round(w * h * fps * 0.1); // about 12 Mbit/s for 1080p60
  for (const codec of ['avc1.640034', 'avc1.640033', 'avc1.64002A', 'avc1.640028', 'avc1.4D4028']) {
    const cfg = { codec, width: w, height: h, bitrate, framerate: fps, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch { /* next */ }
  }
  return null;
}
async function pickAudio(sampleRate) {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    const cfg = { codec, sampleRate, numberOfChannels: 2, bitrate: 192000 };
    try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, mux }; } catch { /* next */ }
  }
  return null;
}

const tick = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

// ---------- the render ----------
export async function renderVideo({ w, h, fps, scene, canvas, onProgress, cancelled }) {
  const vcfg = await pickVideo(w, h, fps);
  if (!vcfg) throw new Error('This browser cannot encode H.264 video. Use a current Chrome or Edge.');
  onProgress('Rendering the audio', 0);
  const buf = await renderSong((p) => onProgress('Rendering the audio', p));
  if (cancelled()) return null;
  const sr = buf.sampleRate;
  const acfg = await pickAudio(sr);
  const { Muxer, ArrayBufferTarget } = await import(MUXER_URL);
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: w, height: h, frameRate: fps },
    audio: acfg ? { codec: acfg.mux, sampleRate: sr, numberOfChannels: 2 } : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });
  let failure = null;
  const venc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e; } });
  venc.configure(vcfg);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);

  // audio first: it is quick, and the muxer interleaves by timestamp
  if (acfg) {
    const aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { failure = e; } });
    aenc.configure(acfg.cfg);
    const CH = 4096;
    for (let i = 0; i < buf.length; i += CH) {
      const n = Math.min(CH, buf.length - i);
      const data = new Float32Array(n * 2);
      data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / sr) * 1e6), data });
      aenc.encode(ad); ad.close();
    }
    await aenc.flush(); aenc.close();
  }

  // pictures: the live renderer on the video's own timeline
  const mono = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) mono[i] = (L[i] + R[i]) * 0.5;
  const Rr = createRenderer(canvas, { preserve: true });
  if (!Rr) throw new Error('WebGL2 is turned off in this browser.');
  Rr.resize(w, h);
  const an = new OfflineAnalyser(fps);
  const tracker = new FeatureTracker(sr, FFT_N / 2);
  const director = new SceneDirector(scene === 'auto' ? 0 : scene, scene === 'auto');
  const tiles = new DawTiles();
  const frames = Math.ceil((buf.length / sr) * fps);
  const songTicks = Math.max(songEnd(), BAR);
  const tps = (state.bpm * state.ppq) / 60;
  const hop = Math.round(sr / fps);
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    if (cancelled() || failure) break;
    const t = i / fps;
    const end = Math.min(buf.length, Math.round(t * sr));
    let pl = 0, pr = 0;
    for (let j = Math.max(0, end - hop); j < end; j++) { const a = Math.abs(L[j]), b = Math.abs(R[j]); if (a > pl) pl = a; if (b > pr) pr = b; }
    const tk = t * tps;
    const playing = tk < songTicks;
    const clock = playing ? musicalClock(tk, state.ppq) : { beatPulse: 0, bar: tk / (state.ppq * 4) };
    const f = tracker.update(an.spectrum(mono, end), (pl + pr) * 0.7, clock.beatPulse);
    const sc = director.update(clock.bar, t, playing);
    if ((sc.scene === DAW_SCENE || (sc.prevScene === DAW_SCENE && sc.mixT < 1)) && i % 2 === 0) Rr.setTiles(tiles.paint(tk, tracker.spec, playing));
    Rr.draw({ ...f, ...sc, time: t, bar: clock.bar, hue: t * 0.02 + Math.floor(clock.bar) * 0.13 });
    const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
    venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    while (venc.encodeQueueSize > 6 && !failure) await tick(); // let the encoder keep up
    if (i % 4 === 0) {
      const done = (i + 1) / frames;
      const el = (performance.now() - t0) / 1000;
      onProgress(`Rendering frame ${i + 1} of ${frames}`, done, el / done - el);
      await tick();
    }
  }
  Rr.dispose();
  if (failure) throw failure;
  if (cancelled()) { venc.close(); return null; }
  onProgress('Finishing the file', 1);
  await venc.flush(); venc.close();
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

// ---------- the dialog ----------
export function openVideoExport({ scene = 'auto' } = {}) {
  if (!state.clips.length) { toast('The playlist is empty. Paint some patterns onto it first.', true); return; }
  const pref = (() => { try { return JSON.parse(localStorage.getItem('ostinato.videoPrefs')) || {}; } catch { return {}; } })();
  let fmt = FORMATS.find((f) => f.id === pref.fmt) || FORMATS[1];
  let fps = pref.fps || 60;
  modal(`<h2>Export video</h2>
    <p>An MP4 of the light show with <b>${esc(state.name || 'this song')}</b>, rendered frame by frame so it is smooth and in sync.</p>
    <div class="vx-opts">
      <div><span class="vx-l">Size</span><div class="seg small" id="vxFmt">${FORMATS.map((f) => `<button data-f="${f.id}">${esc(f.label)}</button>`).join('')}</div></div>
      <div><span class="vx-l">Frame rate</span><div class="seg small" id="vxFps"><button data-r="30">30 fps</button><button data-r="60">60 fps</button></div></div>
      <div><span class="vx-l">Scenes</span><div class="seg small" id="vxScene"><button data-s="auto">Change every 8 bars</button>${SCENES.map((n, i) => `<button data-s="${i}">${esc(n)}</button>`).join('')}</div></div>
    </div>
    <div class="vx-stage" hidden><canvas id="vxCanvas"></canvas></div>
    <div class="vx-status" hidden><span id="vxText">Starting…</span><span id="vxEta"></span></div>
    <div class="progress" hidden><i id="vxBar"></i></div>
    <div class="row"><button class="secondary" id="vxCancel">Cancel</button><button class="primary" id="vxGo">Export MP4</button></div>`, (m, close) => {
    m.classList.add('wide');
    const paint = () => {
      m.querySelectorAll('#vxFmt button').forEach((b) => b.classList.toggle('on', b.dataset.f === fmt.id));
      m.querySelectorAll('#vxFps button').forEach((b) => b.classList.toggle('on', +b.dataset.r === fps));
      m.querySelectorAll('#vxScene button').forEach((b) => b.classList.toggle('on', String(scene) === b.dataset.s));
    };
    paint();
    m.querySelectorAll('#vxFmt button').forEach((b) => (b.onclick = () => { fmt = FORMATS.find((f) => f.id === b.dataset.f); paint(); }));
    m.querySelectorAll('#vxFps button').forEach((b) => (b.onclick = () => { fps = +b.dataset.r; paint(); }));
    m.querySelectorAll('#vxScene button').forEach((b) => (b.onclick = () => { scene = b.dataset.s === 'auto' ? 'auto' : +b.dataset.s; paint(); }));
    let running = false, stopped = false;
    $('#vxCancel', m).onclick = () => { stopped = true; close(); };
    $('#vxGo', m).onclick = async () => {
      if (running) return;
      running = true;
      try { localStorage.setItem('ostinato.videoPrefs', JSON.stringify({ fmt: fmt.id, fps })); } catch { /* ignore */ }
      m.querySelector('.vx-opts').hidden = true;
      m.querySelector('.vx-stage').hidden = false; m.querySelector('.vx-status').hidden = false; m.querySelector('.progress').hidden = false;
      $('#vxGo', m).disabled = true;
      const cv = $('#vxCanvas', m);
      cv.style.aspectRatio = `${fmt.w} / ${fmt.h}`;
      const fmtTime = (s) => (s > 90 ? `${Math.round(s / 60)} min left` : `${Math.max(1, Math.round(s))} s left`);
      try {
        const blob = await renderVideo({
          w: fmt.w, h: fmt.h, fps, scene, canvas: cv,
          cancelled: () => stopped || !document.body.contains(m),
          onProgress: (text, p, eta) => { $('#vxText', m).textContent = text; $('#vxBar', m).style.width = `${(p * 100).toFixed(1)}%`; $('#vxEta', m).textContent = eta > 0 ? fmtTime(eta) : ''; },
        });
        if (!blob) return;
        close();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${(state.name || 'austin-auto').replace(/[^\w\- ]+/g, '').trim() || 'austin-auto'}.mp4`;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        toast(`Exported ${(blob.size / 1048576).toFixed(1)} MB MP4`);
      } catch (e) {
        close();
        toast(`Video export failed: ${e.message}`, true);
      }
    };
  });
}
