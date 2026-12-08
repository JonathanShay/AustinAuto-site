// Project model, undo/redo and persistence.
// Steps in the channel rack and notes in the piano roll are the same data: a step is a note one 16th long.

export const PPQ = 96;
export const STEP = PPQ / 4;
export const BAR = PPQ * 4;
export const COLORS = ['#ff7a59', '#ffc145', '#7bd88f', '#5cc8ff', '#b18cff', '#ff6fb5', '#4fe0d0', '#e6e36a', '#ff9e7a', '#8fb3ff', '#c3e88d', '#f78c6c'];

let uidN = Date.now() % 1e6;
export const uid = (p = 'x') => `${p}${(uidN++).toString(36)}`;

export const CH_DEFAULTS = {
  vol: 0.78, pan: 0, rev: 0, dly: 0, mute: false, solo: false,
  atk: 0.001, dec: 0.3, sus: 1, rel: 0.06, cutoff: 20000, reso: 0.1, fenv: 0, fdec: 0.3,
  wave: 0, detune: 7, sub: 0, drive: 0, noise: 0, spread: 0, pitch: 0, root: 60,
};

export const SYNTH_PRESETS = {
  'Supersaw lead': { wave: 4, spread: 0.9, cutoff: 2400, reso: 0.25, fenv: 2.2, fdec: 0.35, atk: 0.005, dec: 0.4, sus: 0.7, rel: 0.25, rev: 0.3, dly: 0.2 },
  'Sub bass': { wave: 3, sub: 0.6, cutoff: 900, reso: 0.1, atk: 0.003, dec: 0.2, sus: 0.85, rel: 0.08, drive: 0.25, mono: true },
  'Acid bass': { wave: 0, detune: 0, cutoff: 320, reso: 0.82, fenv: 3.6, fdec: 0.18, atk: 0.002, dec: 0.25, sus: 0.4, rel: 0.05, drive: 0.35, mono: true },
  'Glass pluck': { wave: 1, detune: 9, cutoff: 900, reso: 0.35, fenv: 3.2, fdec: 0.12, atk: 0.001, dec: 0.35, sus: 0, rel: 0.3, rev: 0.35, dly: 0.25 },
  'Warm pad': { wave: 4, spread: 0.55, cutoff: 1400, reso: 0.15, fenv: 0.8, fdec: 1.2, atk: 0.6, dec: 1, sus: 0.8, rel: 1.4, rev: 0.6 },
  'Soft keys': { wave: 2, detune: 5, cutoff: 3200, reso: 0.05, fenv: 1, fdec: 0.5, atk: 0.004, dec: 0.9, sus: 0.3, rel: 0.4, rev: 0.25 },
  'Fuzz guitar': { wave: 0, detune: 14, cutoff: 2600, reso: 0.15, fenv: 1, fdec: 0.2, atk: 0.002, dec: 0.5, sus: 0.65, rel: 0.09, drive: 0.85 },
  'Fuzz lead': { wave: 4, spread: 0.35, cutoff: 3400, reso: 0.2, fenv: 1.2, fdec: 0.3, atk: 0.004, dec: 0.6, sus: 0.75, rel: 0.18, drive: 0.7, rev: 0.2, dly: 0.18 },
  'Pulse bass': { wave: 1, detune: 3, sub: 0.45, cutoff: 650, reso: 0.3, fenv: 1.8, fdec: 0.16, atk: 0.002, dec: 0.2, sus: 0.5, rel: 0.06, drive: 0.2, mono: true },
  'Trance pluck': { wave: 4, spread: 0.6, cutoff: 1100, reso: 0.3, fenv: 3, fdec: 0.14, atk: 0.001, dec: 0.25, sus: 0, rel: 0.2, rev: 0.3, dly: 0.35 },
};

export function newChannel(over = {}) {
  return { id: uid('c'), name: 'Channel', color: COLORS[0], type: 'sampler', sample: null, zones: null, oneshot: true, cut: false, mono: false, ...CH_DEFAULTS, ...over };
}

export function newPattern(n, over = {}) {
  return { id: uid('p'), name: `Pattern ${n}`, color: COLORS[(n - 1) % COLORS.length], len: BAR, notes: {}, ...over };
}

export const state = {
  name: 'Untitled',
  songId: null, // id in the song library, when saved there
  bpm: 124,
  ppq: PPQ,
  mode: 'pattern',
  pattern: null,
  loop: { on: false, start: 0, end: BAR * 4 },
  channels: [],
  patterns: [],
  tracks: [],
  clips: [],
  samples: {}, // key -> { name, src, sr }
  masterFx: [], // Web Audio Module effects on the master bus
  fx: { revSize: 0.78, revDamp: 0.4, rev: 0.9, dlyBeats: 0.75, dlyFb: 0.38, dly: 0.8, dlyTone: 0.5, master: 0.85, glue: 0.45 },
  ui: { selCh: null, snap: STEP, tool: 'draw', rollZoom: 1, plZoom: 1 },
};

// ---------- tiny event bus ----------
const subs = new Map();
export function on(topic, fn) { if (!subs.has(topic)) subs.set(topic, new Set()); subs.get(topic).add(fn); return () => subs.get(topic).delete(fn); }
export function emit(topic, data) { for (const fn of subs.get(topic) || []) fn(data); for (const fn of subs.get('*') || []) fn(topic, data); }

// ---------- undo / redo ----------
const undoStack = [];
const redoStack = [];
const snapshot = () => JSON.stringify({ ...state, ui: undefined });
let pendingLabel = null;

export function commit(label, fn, topic = 'song') {
  const before = snapshot();
  fn();
  const after = snapshot();
  if (after === before) return;
  const last = undoStack[undoStack.length - 1];
  // gestures that fire many times (knob drags) collapse into one undo step
  if (last && last.label === label && label.endsWith('*') && Date.now() - last.at < 900) last.at = Date.now();
  else undoStack.push({ label, json: before, at: Date.now() });
  if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
  emit(topic);
  emit('history');
  scheduleSave();
}

// For continuous gestures (knob drags): take a snapshot at the start, push it once at the end.
export const snap = snapshot;
export function pushUndo(label, before) {
  if (before == null || before === snapshot()) return;
  undoStack.push({ label, json: before, at: Date.now() });
  if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
  emit('history');
  scheduleSave();
}

function restore(json) {
  const ui = state.ui;
  Object.assign(state, JSON.parse(json), { ui });
  if (!state.channels.find((c) => c.id === ui.selCh)) ui.selCh = state.channels[0]?.id ?? null;
  emit('song'); emit('channels'); emit('fx'); emit('history');
  scheduleSave();
}

export function undo() { const u = undoStack.pop(); if (!u) return null; redoStack.push({ label: u.label, json: snapshot() }); restore(u.json); return u.label; }
export function redo() { const r = redoStack.pop(); if (!r) return null; undoStack.push({ label: r.label, json: snapshot(), at: 0 }); restore(r.json); return r.label; }
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

// ---------- helpers ----------
export const curPattern = () => state.patterns.find((p) => p.id === state.pattern) || state.patterns[0];
export const chById = (id) => state.channels.find((c) => c.id === id);
export const patById = (id) => state.patterns.find((p) => p.id === id);
export const selChannel = () => chById(state.ui.selCh) || state.channels[0];

export function songEnd() {
  return state.clips.reduce((m, c) => Math.max(m, c.start + c.len), 0);
}

export function loopBounds() {
  if (state.mode === 'pattern') { const p = curPattern(); return [0, p ? p.len : BAR]; }
  if (state.loop.on && state.loop.end > state.loop.start) return [state.loop.start, state.loop.end];
  return [0, Math.max(BAR, Math.ceil(songEnd() / BAR) * BAR)];
}

export function patternContentLen(p) {
  let end = 0;
  for (const notes of Object.values(p.notes)) for (const n of notes) end = Math.max(end, n.t + n.d);
  return end;
}

// ---------- persistence ----------
const KEY = 'ostinato.project.v1';
let saveTimer = 0;
export function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, snapshot()); emit('saved'); } catch { /* storage full or blocked: keep working */ }
  }, 600);
}
export function loadSaved() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data.channels || !data.patterns) return false;
    Object.assign(state, data, { ui: state.ui });
    state.ui.selCh = state.channels[0]?.id ?? null;
    return true;
  } catch { return false; }
}
export function replaceProject(data) {
  const ui = state.ui;
  Object.assign(state, data, { ui });
  ui.selCh = state.channels[0]?.id ?? null;
  undoStack.length = 0; redoStack.length = 0;
  emit('song'); emit('channels'); emit('fx'); emit('history');
  scheduleSave();
}
export const exportJson = () => snapshot();

// ---------- IndexedDB blob store for the user's own files ----------
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('ostinato', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
export async function idbPut(key, val) {
  try { const d = await db(); await new Promise((res, rej) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(val, key); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch { /* private mode */ }
}
export async function idbGet(key) {
  try { const d = await db(); return await new Promise((res, rej) => { const r = d.transaction('files').objectStore('files').get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } catch { return undefined; }
}
