// Project operations shared by every panel. Each one is a single undo step.
import { state, commit, emit, newChannel, newPattern, uid, COLORS, SYNTH_PRESETS, chById, curPattern, patById, BAR, STEP, snap, pushUndo, patternContentLen } from './state.js';
import { loadSample, syncParams, engine, warmZones } from './audio.js';
import { toast } from './ui/widgets.js';

const nextColor = () => COLORS[state.channels.length % COLORS.length];
const cleanName = (s) => String(s || 'Sound').replace(/\s+/g, ' ').trim().slice(0, 40);

export function selectChannel(id) { state.ui.selCh = id; emit('select'); warmZones(chById(id)); }

export function addSampleChannel(item, at = state.channels.length) {
  const name = cleanName(item.name);
  const long = /loop|break|pad|vox|vocal|chord|string|piano|ambient/i.test(name);
  const c = newChannel({ name, color: nextColor(), type: 'sampler', sample: item.key, oneshot: true, cut: long });
  state.samples[item.key] = { name };
  commit('Add channel', () => { state.channels.splice(at, 0, c); }, 'channels');
  selectChannel(c.id);
  loadSample(item.key).catch((e) => toast(`Couldn't load ${name}: ${e.message}`, true));
  return c;
}

export function addInstrumentChannel(folder) {
  const c = newChannel({ name: cleanName(folder.name), color: nextColor(), type: 'sampler', zones: folder.zones, sample: folder.zones[0].key, oneshot: false, atk: 0.002, rel: 0.35, sus: 1, rev: 0.2 });
  for (const z of folder.zones) state.samples[z.key] = { name: `${folder.name} ${z.k}` };
  commit('Add instrument', () => { state.channels.push(c); }, 'channels');
  selectChannel(c.id);
  // the recording nearest middle C first, so it plays at once; the rest fill in behind it
  const first = folder.zones.reduce((a, z) => (Math.abs(z.k - 60) < Math.abs(a.k - 60) ? z : a));
  toast(`Loading ${folder.name}…`);
  loadSample(first.key).then(() => { toast(`${folder.name} is ready to play`); warmZones(c); })
    .catch((e) => toast(`Couldn't load ${folder.name}: ${e.message}`, true));
  return c;
}

export function addSynthChannel(preset = 'Supersaw lead') {
  const p = SYNTH_PRESETS[preset] || {};
  const c = newChannel({ name: preset, color: nextColor(), type: 'synth', oneshot: false, ...p });
  commit('Add synth', () => { state.channels.push(c); }, 'channels');
  selectChannel(c.id);
  return c;
}

export function addFromDrag(item, at) {
  if (!item) return null;
  if (item.type === 'synth') return addSynthChannel(item.synth);
  if (item.type === 'inst' && item.folder.zones) return addInstrumentChannel(item.folder);
  if (item.type === 'sample') return addSampleChannel(item, at);
  return null;
}

export function replaceSample(chId, item) {
  const c = chById(chId);
  if (!c || item.type !== 'sample') return;
  state.samples[item.key] = { name: cleanName(item.name) };
  commit('Replace sample', () => { c.type = 'sampler'; c.sample = item.key; c.zones = null; c.name = cleanName(item.name); }, 'channels');
  loadSample(item.key).catch((e) => toast(e.message, true));
}

export function deleteChannel(id) {
  const c = chById(id);
  if (!c) return;
  commit('Delete channel', () => {
    state.channels = state.channels.filter((x) => x.id !== id);
    for (const p of state.patterns) delete p.notes[id];
    state.clips = state.clips.filter((cl) => !(cl.kind === 'audio' && cl.ch === id));
  }, 'channels');
  if (state.ui.selCh === id) selectChannel(state.channels[0]?.id ?? null);
}

export function cloneChannel(id) {
  const c = chById(id);
  if (!c) return;
  const n = { ...structuredClone(c), id: uid('c'), name: c.name + ' 2', slot: null, color: nextColor() };
  commit('Clone channel', () => { state.channels.splice(state.channels.indexOf(c) + 1, 0, n); }, 'channels');
  selectChannel(n.id);
}

export function moveChannel(id, dir) {
  const i = state.channels.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= state.channels.length) return;
  commit('Move channel', () => { const [c] = state.channels.splice(i, 1); state.channels.splice(j, 0, c); }, 'channels');
}

// ---------- continuous parameter edits ----------
export function paramBinding(c, key, label, onAfter) {
  let before = null;
  return {
    onStart: () => { before = snap(); },
    onInput: (v) => { if (before == null) before = snap(); c[key] = v; syncParams(c); emit('param', c); onAfter && onAfter(v); },
    onCommit: () => { pushUndo(label, before); before = null; },
  };
}
export function fxBinding(key, label) {
  let before = null;
  return {
    onStart: () => { before = snap(); },
    onInput: (v) => { if (before == null) before = snap(); state.fx[key] = v; emit('fx'); },
    onCommit: () => { pushUndo(label, before); before = null; },
  };
}

export function setChannel(c, patch, label = 'Edit channel') {
  commit(label, () => Object.assign(c, patch), 'channels');
}

// ---------- notes ----------
export function notesOf(p, chId) { if (!p.notes[chId]) p.notes[chId] = []; return p.notes[chId]; }

export function toggleStep(chId, i, force) {
  const p = curPattern();
  const c = chById(chId);
  if (!p || !c) return;
  const t = i * STEP;
  const list = p.notes[chId] || [];
  const has = list.find((n) => n.t === t);
  const want = force ?? !has;
  if (!!has === want) return;
  commit('Toggle step', () => {
    const l = notesOf(p, chId);
    if (want) l.push({ t, d: STEP, k: c.root ?? 60, v: 0.8 });
    else p.notes[chId] = l.filter((n) => n.t !== t);
    if (!p.notes[chId].length) delete p.notes[chId];
  });
  return want;
}

export function fitPatternLen(p) {
  const need = Math.ceil(patternContentLen(p) / BAR) * BAR;
  if (need > p.len) p.len = need;
}

// ---------- patterns ----------
export function addPattern(select = true) {
  const p = newPattern(state.patterns.length + 1);
  commit('New pattern', () => { state.patterns.push(p); if (select) state.pattern = p.id; });
  return p;
}
export function selectPattern(id) { if (patById(id)) { state.pattern = id; emit('song'); emit('pattern'); } }
export function clonePattern(id) {
  const p = patById(id);
  if (!p) return;
  const n = { ...structuredClone(p), id: uid('p'), name: p.name + ' copy', color: COLORS[state.patterns.length % COLORS.length] };
  commit('Clone pattern', () => { state.patterns.splice(state.patterns.indexOf(p) + 1, 0, n); state.pattern = n.id; });
}
export function deletePattern(id) {
  if (state.patterns.length <= 1) { toast('A project keeps at least one pattern.'); return; }
  commit('Delete pattern', () => {
    const i = state.patterns.findIndex((p) => p.id === id);
    state.patterns.splice(i, 1);
    state.clips = state.clips.filter((c) => c.pat !== id);
    if (state.pattern === id) state.pattern = state.patterns[Math.max(0, i - 1)].id;
  });
}

// ---------- playlist ----------
export function ensureTracks(n) {
  while (state.tracks.length < n) state.tracks.push({ id: uid('t'), name: `Track ${state.tracks.length + 1}`, mute: false });
}

export function audioChannelFor(item) {
  let c = state.channels.find((x) => x.type === 'audio' && x.sample === item.key);
  if (c) return c;
  c = newChannel({ name: cleanName(item.name), color: nextColor(), type: 'audio', sample: item.key, oneshot: false, atk: 0.001, rel: 0.01 });
  state.samples[item.key] = { name: cleanName(item.name) };
  state.channels.push(c);
  return c;
}

export async function dropAudioClip(item, track, start) {
  let s;
  try { s = await loadSample(item.key); } catch (e) { toast(`Couldn't load ${item.name}: ${e.message}`, true); return; }
  const ticks = Math.max(STEP, Math.round(s.dur * (state.bpm / 60) * state.ppq));
  commit('Add audio clip', () => {
    const c = audioChannelFor(item);
    ensureTracks(track + 1);
    state.clips.push({ id: uid('k'), kind: 'audio', ch: c.id, track: state.tracks[track].id, start, len: ticks, off: 0 });
    state.mode = 'song';
  }, 'channels');
  emit('song');
}

export const isPlaying = () => engine.playing;
