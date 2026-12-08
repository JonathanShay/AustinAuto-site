// Web Audio Modules (WAM 2.0) host: plugin instruments as channels, plugin effects on the master bus.
// Instrument audio enters the WASM mixer through one of the engine node's inputs, so plugin channels get
// the same fader, pan, sends and meters as any other. Notes arrive from the audio-thread sequencer a
// little ahead of time with exact context timestamps (see scanWam in worklet.js).
import { state, on, emit, chById, uid, COLORS, newChannel, commit } from './state.js';
import { engine } from './audio.js';
import { toast, esc, knob } from './ui/widgets.js';

const SDK_URL = 'https://unpkg.com/@webaudiomodules/sdk@0.0.12/dist/index.js';
export const COMMUNITY_URL = 'https://www.webaudiomodules.com/community/plugins.json';
const COMMUNITY_BASE = 'https://www.webaudiomodules.com/community/plugins/';
export const MAX_WAM_INPUTS = 8;

let hostP = null;
function hostGroup() {
  if (!hostP) {
    hostP = (async () => {
      const { initializeWamHost } = await import(SDK_URL);
      const [groupId] = await initializeWamHost(engine.ctx);
      return groupId;
    })();
    hostP.catch(() => { hostP = null; });
  }
  return hostP;
}

const live = new Map(); // channel id or master-fx id -> { inst, node, url, input }
const pending = new Map();

// Faust plugins ship with the app; songs store them as faust:<id> so they load from wherever the app is hosted.
export const resolveUrl = (url) => (url.startsWith('faust:') ? new URL(`../faust/${url.slice(6)}/index.js`, import.meta.url).href : url);

async function instantiate(url, savedState) {
  const groupId = await hostGroup();
  const mod = await import(resolveUrl(url));
  const WAM = mod.default;
  if (!WAM || !WAM.createInstance) throw new Error('That URL is not a Web Audio Module.');
  const inst = await WAM.createInstance(groupId, engine.ctx);
  if (savedState) { try { await inst.audioNode.setState(savedState); } catch { /* plugin rejected old state */ } }
  return inst;
}

// ---------- the bundled Faust plugins ----------
let faustP = null;
export function loadFaustCatalogue() {
  if (!faustP) {
    faustP = fetch(new URL('../faust/index.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(`Faust plugin list ${r.status}`); return r.json(); })
      .then((list) => list.map((p) => ({ ...p, url: `faust:${p.id}`, vendor: 'Faust' })));
    faustP.catch(() => { faustP = null; });
  }
  return faustP;
}

// ---------- community catalogue ----------
let catalogueP = null;
export function loadCatalogue() {
  if (!catalogueP) {
    catalogueP = fetch(COMMUNITY_URL).then((r) => { if (!r.ok) throw new Error(`Plugin list ${r.status}`); return r.json(); })
      .then((list) => list.map((p) => ({ ...p, url: new URL(p.path, COMMUNITY_BASE).href, kind: (p.category || [])[0] || 'Other' })));
    catalogueP.catch(() => { catalogueP = null; });
  }
  return catalogueP;
}

// ---------- adding plugins ----------
export async function addWamInstrument(p) {
  if (!engine.ready) return;
  const used = state.channels.filter((c) => c.type === 'wam').length;
  if (used >= MAX_WAM_INPUTS) { toast(`Up to ${MAX_WAM_INPUTS} plugin instruments per song.`, true); return; }
  toast(`Loading ${p.name}…`);
  const c = newChannel({ name: p.name.slice(0, 40), color: COLORS[state.channels.length % COLORS.length], type: 'wam', oneshot: false, wam: { url: p.url, name: p.name, vendor: p.vendor || '', state: null } });
  commit('Add plugin instrument', () => { state.channels.push(c); }, 'channels');
  state.ui.selCh = c.id; emit('select');
}

export async function addMasterFx(p) {
  if (!engine.ready) return;
  const fx = { id: uid('w'), url: p.url, name: p.name, vendor: p.vendor || '', state: null, bypass: false };
  commit('Add master plugin', () => { (state.masterFx ||= []).push(fx); }, 'fx');
  toast(`Loading ${p.name} on the master bus…`);
}

export function removeMasterFx(id) { commit('Remove master plugin', () => { state.masterFx = (state.masterFx || []).filter((f) => f.id !== id); }, 'fx'); }
export function toggleBypass(id) { commit('Bypass plugin', () => { const f = (state.masterFx || []).find((x) => x.id === id); if (f) f.bypass = !f.bypass; }, 'fx'); }

// A pasted plugin URL: its descriptor.json says whether it is an instrument or an effect.
export async function addWamByUrl(url) {
  let d = null;
  try { d = await (await fetch(new URL('descriptor.json', url))).json(); } catch { /* no descriptor: assume an instrument */ }
  const p = { url, name: d?.name || decodeURIComponent(url.split('/').slice(-2, -1)[0] || 'Plugin'), vendor: d?.vendor || '' };
  if (d && d.isInstrument === false) { await addMasterFx(p); return 'effect'; }
  await addWamInstrument(p); return 'instrument';
}

// ---------- keeping live instances in step with the project ----------
async function syncInstruments() {
  if (!engine.ready) return;
  const wanted = new Map(state.channels.filter((c) => c.type === 'wam').map((c) => [c.id, c]));
  for (const [id, l] of live) if (!id.startsWith('w') && !wanted.has(id)) { drop(id, l); }
  // each instrument takes a free input on the engine node, reserved while it loads
  const used = new Set([...[...live.values()].map((l) => l.input), ...[...pending.values()].map((p) => p.input)].filter((x) => x != null));
  for (const [id, c] of wanted) {
    if (live.has(id) || pending.has(id)) continue;
    const input = [...Array(MAX_WAM_INPUTS).keys()].find((i) => !used.has(i));
    if (input == null) continue;
    used.add(input);
    const job = instantiate(c.wam.url, c.wam.state).then((inst) => {
      pending.delete(id);
      if (!chById(id)) { inst.audioNode.destroy?.(); return; }
      inst.audioNode.connect(engine.node, 0, input);
      live.set(id, { inst, node: inst.audioNode, url: c.wam.url, input });
      postInputs();
      toast(`${c.wam.name} is ready`);
      emit('wamReady', id);
    }).catch((e) => { pending.delete(id); toast(`Couldn't load ${c.wam.name}: ${e.message}`, true); emit('wamFailed', id); });
    pending.set(id, { job, input });
  }
  postInputs();
}

function postInputs() {
  const slots = new Array(MAX_WAM_INPUTS).fill(null);
  for (const [id, l] of live) { const c = chById(id); if (c && l.input != null) slots[l.input] = c.slot; }
  engine.node.port.postMessage({ type: 'inputs', slots });
}

function drop(id, l) {
  try { l.node.disconnect(); } catch { /* already */ }
  try { l.node.destroy?.(); } catch { /* ignore */ }
  live.delete(id);
  closeWindow(id);
}

// master effects: engine -> masterIn -> fx1 -> fx2 ... -> analyser
let chainBusy = Promise.resolve();
function syncMaster() {
  chainBusy = chainBusy.then(async () => {
    if (!engine.ready) return;
    const list = state.masterFx || [];
    for (const [id, l] of live) if (id.startsWith('w') && !list.some((f) => f.id === id)) drop(id, l);
    for (const f of list) {
      if (live.has(f.id)) continue;
      try { const inst = await instantiate(f.url, f.state); live.set(f.id, { inst, node: inst.audioNode, url: f.url, input: null }); toast(`${f.name} is on the master bus`); }
      catch (e) { toast(`Couldn't load ${f.name}: ${e.message}`, true); }
    }
    // rewire the chain in order, skipping bypassed or failed plugins
    try { engine.masterIn.disconnect(); } catch { /* none */ }
    for (const f of list) { const l = live.get(f.id); if (l) try { l.node.disconnect(); } catch { /* none */ } }
    let at = engine.masterIn;
    for (const f of list) { const l = live.get(f.id); if (!l || f.bypass) continue; at.connect(l.node); at = l.node; }
    at.connect(engine.analyser);
    emit('wamChain');
  });
  return chainBusy;
}

// ---------- notes ----------
const held = new Map(); // live tag -> { id, k }
function midi(id, bytes, time) { const l = live.get(id); if (l) l.node.scheduleEvents({ type: 'wam-midi', time, data: { bytes } }); }

on('wamEvents', (ev) => {
  for (let i = 0; i < ev.length; i += 5) {
    const [id, k, v, time, dur] = [ev[i], ev[i + 1], ev[i + 2], ev[i + 3], ev[i + 4]];
    midi(id, [0x90, k, Math.max(1, Math.round(v * 127))], time);
    midi(id, [0x80, k, 0], time + Math.max(0.01, dur));
  }
});
on('wamNoteOn', ({ ch, k, v, tag }) => { held.set(tag, { id: ch, k }); midi(ch, [0x90, k, Math.max(1, Math.round(v * 127))], engine.ctx.currentTime); });
on('wamNoteOff', (tag) => { const h = held.get(tag); if (h) { held.delete(tag); midi(h.id, [0x80, h.k, 0], engine.ctx.currentTime); } });
on('wamStop', () => {
  for (const [id, l] of live) {
    if (id.startsWith('w')) continue;
    l.node.clearEvents?.();
    midi(id, [0xb0, 123, 0], engine.ctx.currentTime); // all notes off
  }
});

// ---------- saving plugin settings with the song ----------
export async function captureStates() {
  for (const [id, l] of live) {
    let st = null;
    try { st = await l.node.getState(); } catch { continue; }
    const c = chById(id);
    if (c && c.wam) c.wam.state = st;
    const f = (state.masterFx || []).find((x) => x.id === id);
    if (f) f.state = st;
  }
}

export const isLive = (id) => live.has(id);
export const isLoading = (id) => pending.has(id);
export function hasPlugins() { return state.channels.some((c) => c.type === 'wam') || (state.masterFx || []).length > 0; }

// ---------- plugin windows ----------
const windows = new Map();
export async function openWindow(id, title) {
  if (windows.has(id)) { windows.get(id).style.zIndex = String(nextZ++); return; }
  const l = live.get(id);
  if (!l) { toast('The plugin is still loading.'); return; }
  let gui;
  try { gui = await l.inst.createGui(); } catch { gui = undefined; }
  if (!gui) gui = await paramPanel(l.node); // no window of its own: draw one from its parameters
  const w = document.createElement('section');
  w.className = 'plugwin';
  w.style.zIndex = String(nextZ++);
  w.innerHTML = `<header><b>${esc(title)}</b><button class="ibtn" aria-label="Close plugin window">✕</button></header><div class="plugbody"></div>`;
  w.querySelector('.plugbody').append(gui);
  document.body.append(w);
  const n = windows.size;
  w.style.transform = `translate(${120 + n * 28}px, ${100 + n * 28}px)`;
  windows.set(id, w);
  const head = w.querySelector('header');
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    head.setPointerCapture(e.pointerId);
    w.style.zIndex = String(nextZ++);
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(w.style.transform);
    let x = +m[1], y = +m[2], lx = e.clientX, ly = e.clientY;
    const mv = (ev) => { x += ev.clientX - lx; y += ev.clientY - ly; lx = ev.clientX; ly = ev.clientY; w.style.transform = `translate(${x}px, ${y}px)`; };
    const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); };
    head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up);
  });
  w.querySelector('button').onclick = () => closeWindow(id, gui);
}
let nextZ = 70;
function closeWindow(id, gui) {
  const w = windows.get(id);
  if (!w) return;
  const l = live.get(id);
  try { if (l && gui) l.inst.destroyGui?.(gui); } catch { /* ignore */ }
  w.remove();
  windows.delete(id);
  captureStates().then(() => emit('song'));
}

// ---------- lifecycle ----------
export function initWam() {
  on('channels', () => { syncInstruments(); });
  on('song', () => { postInputs(); });
  on('fx', () => { syncMaster(); });
  syncInstruments();
  syncMaster();
}

// A native control panel for plugins without a window: one knob per parameter, toggles for switches.
async function paramPanel(node) {
  const info = await node.getParameterInfo();
  const values = await node.getParameterValues(false);
  const el = document.createElement('div');
  el.className = 'pparams';
  // polyphonic instruments expose their voice controls; the notes drive those, not knobs
  const params = Object.values(info).filter((p) => !/\/(freq|gain|gate|key|vel|velocity)$/i.test(p.id));
  if (!params.length) { el.innerHTML = '<p class="hint" style="padding:16px">This plugin has no adjustable parameters.</p>'; return el; }
  const set = (id, v) => node.setParameterValues({ [id]: { id, value: v, normalized: false } });
  for (const p of params) {
    const label = (p.label || p.id).split('/').pop().replace(/_/g, ' ');
    const v = values[p.id]?.value ?? p.defaultValue;
    if (p.type === 'boolean' || (p.minValue === 0 && p.maxValue === 1 && p.discreteStep === 1)) {
      const b = document.createElement('button');
      b.className = 'chip' + (v ? ' on' : ''); b.textContent = label;
      b.onclick = () => { const on = !b.classList.contains('on'); b.classList.toggle('on', on); set(p.id, on ? 1 : 0); };
      el.append(b);
      continue;
    }
    const unit = p.units ? ` ${p.units}` : '';
    const log = /hz/i.test(p.units || '') && p.minValue > 0;
    const step = p.discreteStep || 0;
    const fmt = (x) => { const r = step >= 1 ? Math.round(x) : Math.abs(x) >= 100 ? Math.round(x) : x.toFixed(2); return `${r}${unit}`; };
    el.append(knob({ label, min: p.minValue, max: p.maxValue, value: v, def: p.defaultValue, curve: log ? 'log' : 'lin', fmt, color: '#5cc8ff', onInput: (x) => set(p.id, step ? Math.round(x / step) * step : x) }));
  }
  return el;
}
