// Main-thread side of the audio engine: context + worklet, sample loading, parameter sync,
// a smooth playhead clock and offline WAV export.
import { state, on, emit, chById, loopBounds, songEnd, BAR, idbGet } from './state.js';

const WASM_URL = new URL('../dsp.wasm', import.meta.url);
const WORKLET_URL = new URL('./worklet.js', import.meta.url);
const PREVIEW_SLOT = 63;

export const engine = {
  ctx: null, node: null, analyser: null, wasmBytes: null, dsp: null,
  ready: false, playing: false, seq: 0,
  anchor: { tick: 0, time: 0 },
  meters: new Float32Array(128), master: [0, 0, 1, 0],
  samples: new Map(), // key -> { L, R, sr, len, peaks, name }
  loading: new Map(),
};

let wasmModulePromise = null;
function wasmBytes() {
  if (!wasmModulePromise) wasmModulePromise = fetch(WASM_URL).then((r) => { if (!r.ok) throw new Error(`dsp.wasm ${r.status}`); return r.arrayBuffer(); });
  return wasmModulePromise;
}

// A main-thread instance of the same WASM core renders the built-in drum kit.
async function mainDsp() {
  if (engine.dsp) return engine.dsp;
  const bytes = await wasmBytes();
  const { instance } = await WebAssembly.instantiate(bytes, { env: { abort: () => { throw new Error('dsp abort'); } } });
  instance.exports.init(engine.ctx ? engine.ctx.sampleRate : 48000);
  engine.dsp = instance.exports;
  return engine.dsp;
}

export async function initAudio() {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  engine.ctx = ctx;
  engine.wasmBytes = await wasmBytes();
  await ctx.audioWorklet.addModule(WORKLET_URL);
  // 8 stereo inputs carry Web Audio Module instruments into their mixer channels
  const node = new AudioWorkletNode(ctx, 'ostinato', { numberOfInputs: 8, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', processorOptions: { wasm: engine.wasmBytes } });
  const an = ctx.createAnalyser();
  an.fftSize = 4096; an.smoothingTimeConstant = 0.72;
  const masterIn = ctx.createGain(); // master plugin effects are inserted after this
  // listening volume: after the analyser (visuals still react when it is down) and outside the mix (exports ignore it)
  const monitor = ctx.createGain();
  monitor.gain.value = monitorGain();
  node.connect(masterIn); masterIn.connect(an); an.connect(monitor); monitor.connect(ctx.destination);
  engine.node = node; engine.analyser = an; engine.masterIn = masterIn; engine.monitor = monitor;
  node.port.onmessage = (e) => {
    const d = e.data;
    if (d.type === 'wam') { emit('wamEvents', d.ev); return; }
    if (d.type === 'pos') {
      engine.meters = d.meters; engine.master = d.master;
      // a report sent before the worklet saw our latest play/stop/seek is stale: keep meters only
      if (d.seq !== engine.seq) return;
      engine.anchor = { tick: d.tick, time: d.time };
      if (engine.playing !== d.playing) { engine.playing = d.playing; emit('transport'); }
    }
  };
  engine.ready = true;
  await mainDsp();
  readyResolve();
  for (const [key, s] of engine.samples) post({ type: 'sample', key, L: s.L, R: s.R });
  syncAll();
  on('song', queueSong);
  on('channels', () => { queueSong(); syncAllParams(); });
  on('fx', syncFx);
  return engine;
}

// ---------- listening and preview volume (this browser's settings, not part of a song) ----------
const pref = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
engine.volume = pref('ostinato.volume', 1);       // 0..1 slider position
engine.muted = pref('ostinato.muted', false);
engine.previewVolume = pref('ostinato.previewVolume', 0.8);
function monitorGain() { return engine.muted ? 0 : engine.volume * engine.volume; } // squared: even steps to the ear
export function setVolume(v, muted = engine.muted) {
  engine.volume = Math.min(1, Math.max(0, v)); engine.muted = !!muted;
  setPref('ostinato.volume', engine.volume); setPref('ostinato.muted', engine.muted);
  if (engine.monitor) engine.monitor.gain.setTargetAtTime(monitorGain(), engine.ctx.currentTime, 0.015); // no zipper noise
  emit('volume');
}
export function setPreviewVolume(v) { engine.previewVolume = Math.min(1, Math.max(0, v)); setPref('ostinato.previewVolume', engine.previewVolume); emit('volume'); }

export async function resume() {
  if (engine.ctx && engine.ctx.state !== 'running') { try { await engine.ctx.resume(); } catch { /* needs a gesture */ } }
}

const post = (m, transfer) => engine.node && engine.node.port.postMessage(m, transfer || []);

// ---------- song + params sync ----------
// The song goes to the audio thread at most once per frame however many edits happen (note drags fire
// per pointer move); play() flushes first so playback never starts on a stale copy.
let songQueued = false;
function queueSong() {
  if (songQueued) return;
  songQueued = true;
  requestAnimationFrame(flushSong);
}
function flushSong() {
  if (!songQueued) return;
  songQueued = false;
  post({ type: 'song', song: songForWorklet() });
}

export function songForWorklet(mode = state.mode) {
  const muted = new Set(state.tracks.filter((t) => t.mute).map((t) => t.id));
  return {
    bpm: state.bpm, ppq: state.ppq, mode, pattern: state.pattern, loop: state.loop,
    channels: state.channels.map((c) => ({
      id: c.id, slot: c.slot, type: c.type, sample: c.sample, root: c.root, pitch: c.pitch,
      oneshot: c.oneshot, cut: c.cut, mono: c.mono, sr: engine.samples.get(c.sample)?.sr,
      // only zones that have loaded: the nearest loaded recording plays until the rest arrive
      zones: c.zones ? c.zones.filter((z) => engine.samples.has(z.key)).map((z) => ({ k: z.k, key: z.key, sr: engine.samples.get(z.key).sr })) : null,
    })),
    patterns: state.patterns.map((p) => ({ id: p.id, len: p.len, notes: p.notes })),
    clips: state.clips.filter((c) => !muted.has(c.track)),
  };
}

function assignSlots() {
  const used = new Set(state.channels.map((c) => c.slot).filter((s) => s != null));
  for (const c of state.channels) {
    if (c.slot == null || c.slot >= PREVIEW_SLOT) {
      let s = 1; while (used.has(s)) s++;
      c.slot = s; used.add(s);
    }
  }
}

export function chParamVals(c) {
  const anySolo = state.channels.some((x) => x.solo);
  const gate = c.mute || (anySolo && !c.solo) ? 0 : 1;
  return [c.vol * c.vol * 1.25, c.pan, c.rev, c.dly, gate, c.atk, c.dec, c.sus, c.rel, c.cutoff, c.reso, c.fenv, c.fdec, c.wave, c.detune, c.sub, c.drive, c.noise, c.spread];
}

export function syncParams(c) { if (c && c.slot != null) post({ type: 'params', slot: c.slot, vals: chParamVals(c) }); }
export function syncAllParams() { assignSlots(); for (const c of state.channels) syncParams(c); }

export function fxVals() {
  const f = state.fx;
  const sr = engine.ctx ? engine.ctx.sampleRate : 48000;
  return [f.revSize, f.revDamp, f.rev, (60 / state.bpm) * f.dlyBeats * sr, f.dlyFb, f.dly, f.master * f.master * 1.2, 1 - f.glue * 0.8, 1 + f.glue * 5, f.dlyTone, 1];
}
export function syncFx() { post({ type: 'fx', fx: fxVals() }); }
export function syncAll() { assignSlots(); queueSong(); syncAllParams(); syncFx(); }

// ---------- transport ----------
export async function play(from) {
  await resume();
  flushSong();
  const [a, b] = loopBounds();
  const t = from ?? currentTick();
  const s = t >= a && t < b ? t : a;
  emit('wamStop'); // no notes left hanging from a previous run
  engine.startTick = s;
  post({ type: 'play', from: s, seq: ++engine.seq });
  engine.playing = true;
  engine.anchor = { tick: s, time: engine.ctx.currentTime };
  engine.playStart = { tick: s, time: engine.ctx.currentTime };
  emit('transport');
}
// Like FL Studio: stopping returns to where playback started; stopping again returns to the start.
export function stop() {
  const [a] = loopBounds();
  const to = engine.playing ? (engine.startTick ?? a) : a;
  post({ type: 'stop', rewind: true, to, seq: ++engine.seq });
  emit('wamStop');
  engine.playing = false;
  engine.startTick = to;
  engine.anchor = { tick: to, time: engine.ctx ? engine.ctx.currentTime : 0 };
  emit('transport');
}
export function seek(tick) {
  engine.anchor = { tick, time: engine.ctx ? engine.ctx.currentTime : 0 };
  engine.playStart = { tick, time: engine.ctx ? engine.ctx.currentTime : 0 };
  engine.startTick = tick;
  post({ type: 'seek', tick, seq: ++engine.seq });
  emit('transport');
}
export function panic() { post({ type: 'panic' }); }
export function setMetronome(on) { engine.metro = !!on; post({ type: 'metro', on: !!on }); emit('transport'); }

// ---------- the playhead clock ----------
// The marker must show what is being HEARD, not what the engine has rendered: output buffers and the
// device add latency (tens of ms on wired outputs, several hundred on Bluetooth). getOutputTimestamp()
// gives the context time leaving the speakers at a performance.now() instant; we keep a smoothed offset
// between the two timelines so the marker glides on performance.now() instead of stepping per block.
const AV_KEY = 'ostinato.avOffsetMs';
engine.avOffset = (() => { try { return (+localStorage.getItem(AV_KEY) || 0) / 1000; } catch { return 0; } })();
export function setAvOffset(ms) { engine.avOffset = ms / 1000; try { localStorage.setItem(AV_KEY, String(Math.round(ms))); } catch { /* ignore */ } }

const clk = { off: null };

// A frame drawn now reaches the screen at the next display refresh, so while drawing a frame we aim
// the playhead at that moment instead of "now". beginFrame/endFrame bracket each animation frame.
const disp = { last: 0, interval: 1 / 60, at: 0, inFrame: false };
export function beginFrame(ts) {
  if (disp.last) { const d = (ts - disp.last) / 1000; if (d > 0.004 && d < 0.1) disp.interval += (d - disp.interval) * 0.1; }
  disp.last = ts;
  disp.at = ts / 1000 + disp.interval;
  disp.inFrame = true;
}
export function endFrame() { disp.inFrame = false; }

// context time that is reaching the listener at performance time `at` (seconds); no user offset
function heardAt(at) {
  const ctx = engine.ctx;
  const now = performance.now() / 1000;
  let est;
  const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
  if (ts && ts.performanceTime > 0 && ts.contextTime > 0) est = ts.contextTime - ts.performanceTime / 1000;
  else est = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - now;
  if (clk.off == null || Math.abs(est - clk.off) > 0.05) clk.off = est; // first reading or a device change
  else clk.off += (est - clk.off) * 0.03; // ease out per-callback jitter
  return at + clk.off;
}
export function heardTime() { return heardAt(disp.inFrame ? disp.at : performance.now() / 1000) - engine.avOffset; }

// Song position (ticks, no loop wrap) heard at performance time `atMs`, ignoring the user offset:
// the sync dialog compares the user's taps against this.
export function tickHeardAt(atMs) {
  const a = engine.anchor;
  return a.tick + (heardAt(atMs / 1000) - a.time) * (state.bpm * state.ppq) / 60;
}

// For compositor-driven playheads: the heard song position at any performance time (ms), including
// the user's sync offset, plus whether playback is still waiting for its first block to be heard.
export function playheadClock() {
  const a = engine.anchor, tps = (state.bpm * state.ppq) / 60;
  const st = engine.playStart;
  const gated = !!st && heardAt(performance.now() / 1000) - engine.avOffset < st.time;
  return {
    tps, frameMs: disp.interval * 1000, gated, startTick: st ? st.tick : a.tick,
    tickAt: (ms) => a.tick + (heardAt(ms / 1000) - engine.avOffset - a.time) * tps,
  };
}

// Latency between rendering and hearing, for the sync dialog.
export function measuredLatency() {
  const ctx = engine.ctx;
  if (!ctx) return 0;
  const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
  if (ts && ts.performanceTime > 0) return Math.max(0, ctx.currentTime - (ts.contextTime + (performance.now() - ts.performanceTime) / 1000));
  return ctx.outputLatency || ctx.baseLatency || 0;
}

export function currentTick() {
  const a = engine.anchor;
  if (!engine.playing || !engine.ctx) return a.tick;
  const heard = heardTime();
  const st = engine.playStart;
  // until the first block of this playback reaches the speakers, stay where playback starts
  if (st && heard < st.time) return st.tick;
  const t = a.tick + (heard - a.time) * (state.bpm * state.ppq) / 60;
  const [lo, hi] = loopBounds();
  const len = hi - lo;
  if (t >= hi) return lo + ((t - lo) % len);
  if (t < lo) return hi - ((lo - t) % len); // still hearing the end of the previous loop
  return t;
}

// ---------- live notes ----------
let tagN = 1;
export function noteOn(chId, k, v = 0.8) {
  resume();
  const tag = tagN++;
  if (chById(chId)?.type === 'wam') emit('wamNoteOn', { ch: chId, k, v, tag });
  else post({ type: 'noteOn', ch: chId, k, v, tag });
  return tag;
}
export function noteOff(tag) { post({ type: 'noteOff', tag }); emit('wamNoteOff', tag); }
export function previewNote(chId, k, v = 0.8, ms = 220) { const t = noteOn(chId, k, v); setTimeout(() => noteOff(t), ms); }
export async function audition(key, rate = 1) {
  await resume();
  await loadSample(key);
  post({ type: 'audition', key, rate, gain: engine.previewVolume * engine.previewVolume * 1.25 });
}
export function auditionStop() { post({ type: 'auditionStop' }); }

// ---------- samples ----------
const sources = new Map(); // key -> async () => ArrayBuffer | {L,R,sr}
export function registerSource(key, loader) { if (!sources.has(key)) sources.set(key, loader); }

function computePeaks(L, R, buckets = 600) {
  const peaks = new Float32Array(buckets * 2);
  const step = Math.max(1, Math.floor(L.length / buckets));
  for (let b = 0; b < buckets; b++) {
    let mn = 0, mx = 0;
    const s = b * step, e = Math.min(L.length, s + step);
    for (let i = s; i < e; i++) { const v = R ? (L[i] + R[i]) * 0.5 : L[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    peaks[b * 2] = mn; peaks[b * 2 + 1] = mx;
  }
  return peaks;
}

const remoteCache = 'ostinato-samples-v1';
export async function fetchCached(url) {
  try {
    if ('caches' in self) {
      const c = await caches.open(remoteCache);
      const hit = await c.match(url);
      if (hit) return await hit.arrayBuffer();
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
      c.put(url, r.clone()).catch(() => {});
      return await r.arrayBuffer();
    }
  } catch (e) { if (String(e.message).match(/^\d{3}/)) throw e; }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.arrayBuffer();
}

async function resolveSource(key) {
  if (sources.has(key)) return sources.get(key)();
  if (key.startsWith('builtin:')) {
    const dsp = await mainDsp();
    const id = dsp.genDrum(+key.split(':')[1], 1234 + +key.split(':')[1]);
    const len = dsp.sampleLen(id);
    const L = new Float32Array(dsp.memory.buffer, dsp.samplePtrL(id), len).slice();
    dsp.freeSample(id);
    return { L, R: null, sr: engine.ctx.sampleRate };
  }
  if (key.startsWith('url:')) return fetchCached(key.slice(4));
  if (key.startsWith('local:')) {
    const blob = await idbGet(key);
    if (!blob) throw new Error('This local file is no longer stored in this browser. Drop it in again.');
    return blob.arrayBuffer ? blob.arrayBuffer() : blob;
  }
  throw new Error(`Unknown sample source ${key}`);
}

let readyResolve;
engine.readyP = new Promise((r) => { readyResolve = r; });

export function loadSample(key) {
  if (!key) return Promise.resolve(null);
  if (engine.samples.has(key)) return Promise.resolve(engine.samples.get(key));
  if (engine.loading.has(key)) return engine.loading.get(key);
  const p = (async () => {
    await engine.readyP; // decoding and the built-in kit need the audio context's sample rate
    const src = await resolveSource(key);
    let L, R, sr;
    if (src instanceof ArrayBuffer) {
      const ctx = engine.ctx || new OfflineAudioContext(2, 1, 48000);
      const buf = await ctx.decodeAudioData(src.slice(0));
      L = buf.getChannelData(0).slice();
      R = buf.numberOfChannels > 1 ? buf.getChannelData(1).slice() : null;
      sr = buf.sampleRate;
    } else ({ L, R, sr } = src);
    const s = { L, R, sr, len: L.length, dur: L.length / sr, peaks: computePeaks(L, R), name: state.samples[key]?.name || key.split('/').pop() };
    engine.samples.set(key, s);
    engine.loading.delete(key);
    post({ type: 'sample', key, L, R });
    queueSong(); // channels pick up the decoded sample rate
    emit('sampleLoaded', key);
    return s;
  })();
  p.catch(() => engine.loading.delete(key));
  engine.loading.set(key, p);
  return p;
}

// For multisampled channels, load only the recordings nearest to the notes the song uses.
function zonesNeeded(c) {
  const keys = new Set();
  for (const p of state.patterns) for (const n of p.notes[c.id] || []) keys.add(n.k);
  if (!keys.size) keys.add(c.root ?? 60);
  const need = new Set();
  for (const k of keys) {
    let best = c.zones[0], bd = 1e9;
    for (const z of c.zones) { const d = Math.abs(z.k - k); if (d < bd) { bd = d; best = z; } }
    need.add(best.key);
  }
  return [...need];
}

export async function loadProjectSamples() {
  const errs = [];
  const fellBack = [];
  const jobs = state.channels.map(async (c) => {
    if (c.zones && c.zones.length) {
      const keys = zonesNeeded(c);
      const res = await Promise.allSettled(keys.map((k) => loadSample(k)));
      const failed = res.filter((r) => r.status === 'rejected');
      if (failed.length === res.length && c.alt) {
        // the recordings are unreachable (offline?): play the channel on its synth patch instead
        const { alt } = c;
        Object.assign(c, alt, { alt: null, zones: null, sample: null });
        fellBack.push(c.name);
      } else for (const f of failed) errs.push([c.name, f.reason]);
      return;
    }
    if (c.sample) { try { await loadSample(c.sample); } catch (e) { errs.push([c.sample, e]); } }
  });
  await Promise.all(jobs);
  if (fellBack.length) { emit('channels'); emit('fellBack', fellBack); }
  return errs;
}

// Fill in the rest of a multisampled instrument in the background (when its channel is selected).
export function warmZones(c) {
  if (!c || !c.zones) return;
  let i = 0;
  const next = () => { while (i < c.zones.length && engine.samples.has(c.zones[i].key)) i++; if (i < c.zones.length) loadSample(c.zones[i++].key).catch(() => {}).finally(next); };
  next(); next();
}

// ---------- export ----------
// Render the whole song offline through the same engine; returns the AudioBuffer.
export async function renderSong(onProgress) {
  const sr = engine.ctx.sampleRate;
  const end = Math.max(songEnd(), BAR);
  const secs = (end / state.ppq) * (60 / state.bpm) + 2.5;
  const len = Math.ceil(secs * sr);
  const off = new OfflineAudioContext(2, len, sr);
  await off.audioWorklet.addModule(WORKLET_URL);
  await loadProjectSamples();
  const samples = [];
  for (const [key, s] of engine.samples) samples.push({ key, L: s.L, R: s.R });
  const song = songForWorklet('song');
  song.loop = { on: true, start: 0, end: end + BAR * 64 }; // never loop during export
  assignSlots();
  const params = state.channels.map((c) => [c.slot, chParamVals(c)]);
  const node = new AudioWorkletNode(off, 'ostinato', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { wasm: engine.wasmBytes, samples, song, params, fx: fxVals(), autoplay: true, from: 0, offline: true } });
  node.connect(off.destination);
  onProgress && onProgress(0.05);
  const t0 = performance.now();
  const iv = setInterval(() => onProgress && onProgress(Math.min(0.95, 0.05 + (performance.now() - t0) / (secs * 60))), 100);
  const buf = await off.startRendering();
  clearInterval(iv);
  onProgress && onProgress(1);
  return buf;
}

export async function renderWav(onProgress) { return encodeWav(await renderSong(onProgress)); }

function encodeWav(buf) {
  const ch = 2, sr = buf.sampleRate, n = buf.length;
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  w(36, 'data'); out.setUint32(40, n * ch * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (const s of [L[i], R[i]]) { const v = Math.max(-1, Math.min(1, s)); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  }
  return new Blob([out.buffer], { type: 'audio/wav' });
}

export { PREVIEW_SLOT, chById };
