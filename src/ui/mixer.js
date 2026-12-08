// Mixer: a strip per channel, the master strip and the shared effects (reverb, tempo-synced delay, glue compressor).
import { state, on, emit } from '../state.js';
import { engine } from '../audio.js';
import * as A from '../actions.js';
import { openWindow, removeMasterFx, toggleBypass, isLive } from '../wam.js';
import { esc, knob, fader, volDb, panTxt, pct } from './widgets.js';

let root;
const strips = new Map();
let masterEls = null;
let grEl = null;

export function mountMixer(el) {
  root = el;
  root.innerHTML = '<div class="mixer"></div>';
  on('channels', render);
  on('select', markSel);
  on('param', (c) => { const s = strips.get(c.id); if (s) { s.fd.set(c.vol); s.pan.set(c.pan); s.rev.set(c.rev); s.dly.set(c.dly); s.db.textContent = volDb(c.vol); } });
  on('fx', syncFx);
  render();
}

function meterCanvas() {
  const m = document.createElement('div');
  m.className = 'meter';
  m.innerHTML = '<canvas></canvas><canvas></canvas>';
  return m;
}

function render() {
  const host = root.firstChild;
  host.innerHTML = '';
  strips.clear();
  // master first, like a console's right-hand section brought forward
  host.append(masterStrip(), fxRack());
  for (const c of state.channels) host.append(strip(c));
  markSel();
}

function strip(c) {
  const s = document.createElement('div');
  s.className = 'strip';
  s.style.setProperty('--c', c.color);
  s.innerHTML = `<div class="nm" title="${esc(c.name)}">${esc(c.name)}</div><div class="sends"></div><div class="fader-wrap"></div><div class="db">${volDb(c.vol)}</div><div class="ms"><button class="m ${c.mute ? 'on' : ''}" title="Mute">M</button><button class="s ${c.solo ? 'on' : ''}" title="Solo">S</button></div>`;
  const pan = knob({ label: 'Pan', mini: true, min: -1, max: 1, value: c.pan, def: 0, curve: 'bi', color: c.color, fmt: panTxt, ...A.paramBinding(c, 'pan', 'Pan') });
  const rev = knob({ label: 'Reverb send', mini: true, min: 0, max: 1, value: c.rev, def: 0, color: '#8fb3ff', fmt: pct, ...A.paramBinding(c, 'rev', 'Reverb send') });
  const dly = knob({ label: 'Delay send', mini: true, min: 0, max: 1, value: c.dly, def: 0, color: '#b18cff', fmt: pct, ...A.paramBinding(c, 'dly', 'Delay send') });
  s.querySelector('.sends').append(pan, rev, dly);
  const db = s.querySelector('.db');
  const fd = fader({ label: `${c.name} volume`, value: c.vol, def: 0.78, fmt: volDb, ...A.paramBinding(c, 'vol', 'Volume', (v) => { db.textContent = volDb(v); }) });
  const mt = meterCanvas();
  s.querySelector('.fader-wrap').append(fd, mt);
  const [m, so] = s.querySelectorAll('.ms button');
  m.onclick = () => A.setChannel(c, { mute: !c.mute }, 'Mute');
  so.onclick = () => A.setChannel(c, { solo: !c.solo }, 'Solo');
  s.onpointerdown = (e) => { if (!e.target.closest('.knob,.fader,button')) A.selectChannel(c.id); };
  strips.set(c.id, { s, fd, pan, rev, dly, db, meter: mt, peak: [0, 0], hold: [0, 0] });
  return s;
}

function masterStrip() {
  const s = document.createElement('div');
  s.className = 'strip master';
  s.style.setProperty('--c', '#ff6a3d');
  s.innerHTML = `<div class="nm">Master</div><div class="sends"></div><div class="fader-wrap"></div><div class="db">${volDb(state.fx.master)}</div><div class="db" id="voices">0 voices</div>`;
  const db = s.querySelectorAll('.db')[0];
  const glue = knob({ label: 'Glue', mini: true, min: 0, max: 1, value: state.fx.glue, def: 0.45, fmt: pct, ...A.fxBinding('glue', 'Glue') });
  s.querySelector('.sends').append(glue);
  const b = A.fxBinding('master', 'Master volume');
  const fd = fader({ label: 'Master volume', value: state.fx.master, def: 0.85, fmt: volDb, ...b, onInput: (v) => { b.onInput(v); db.textContent = volDb(v); } });
  const mt = meterCanvas();
  s.querySelector('.fader-wrap').append(fd, mt);
  masterEls = { fd, glue, meter: mt, db, voices: s.querySelector('#voices'), peak: [0, 0], hold: [0, 0] };
  return s;
}

let fxKnobs = {};
const DIVS = [[0.25, '1/16'], [0.5, '1/8'], [0.75, '1/8 dotted'], [1, '1/4'], [1.5, '1/4 dotted'], [2, '1/2']];
function fxRack() {
  const r = document.createElement('div');
  r.className = 'fxrack';
  r.innerHTML = `<h3>Reverb <small>plate · send bus</small></h3><div class="knobs" id="fxRev"></div>
    <h3>Delay <small>ping-pong · tempo synced</small></h3><div class="knobs" id="fxDly"></div>
    <h3>Glue <small>master compressor</small></h3><div class="gr" title="Gain reduction"><i></i></div>
    <h3>Master plugins <small>Web Audio Modules</small></h3><div class="mfx" id="mfx"></div>`;
  fxKnobs = {};
  const K = (host, key, label, min, max, def, fmt) => { const k = knob({ label, min, max, value: state.fx[key], def, fmt, color: host === '#fxRev' ? '#8fb3ff' : '#b18cff', ...A.fxBinding(key, label) }); fxKnobs[key] = k; r.querySelector(host).append(k); };
  K('#fxRev', 'revSize', 'Size', 0, 1, 0.78, pct);
  K('#fxRev', 'revDamp', 'Damping', 0, 1, 0.4, pct);
  K('#fxRev', 'rev', 'Return', 0, 1.5, 0.9, pct);
  const divs = DIVS;
  const tb = A.fxBinding('dlyBeats', 'Delay time');
  const dt = knob({ label: 'Time', min: 0, max: divs.length - 1, value: divs.findIndex((d) => d[0] === state.fx.dlyBeats), def: 2, fmt: (i) => divs[Math.round(i)][1], color: '#b18cff', ...tb, onInput: (i) => tb.onInput(divs[Math.round(i)][0]) });
  fxKnobs.dlyTimeIdx = dt;
  r.querySelector('#fxDly').append(dt);
  K('#fxDly', 'dlyFb', 'Feedback', 0, 0.92, 0.38, pct);
  K('#fxDly', 'dlyTone', 'Tone', 0, 1, 0.5, pct);
  K('#fxDly', 'dly', 'Return', 0, 1.5, 0.8, pct);
  grEl = r.querySelector('.gr i');
  paintMfx(r.querySelector('#mfx'));
  return r;
}

function paintMfx(host) {
  host = host || root.querySelector('#mfx');
  if (!host) return;
  const list = state.masterFx || [];
  host.innerHTML = list.length ? list.map((f) => `<div class="mfx-row${f.bypass ? ' off' : ''}" data-id="${esc(f.id)}"><span title="${esc(f.name)}">${esc(f.name)}</span><button class="chip" data-a="open" ${isLive(f.id) ? '' : 'disabled'}>Open</button><button class="chip ${f.bypass ? '' : 'on'}" data-a="byp" title="Bypass">${f.bypass ? 'Off' : 'On'}</button><button class="ibtn" data-a="del" aria-label="Remove">✕</button></div>`).join('')
    : '<p class="hint" style="white-space:normal;margin:0">Add effects from Web Audio Modules in the browser.</p>';
  host.querySelectorAll('[data-a]').forEach((b) => {
    const id = b.closest('[data-id]').dataset.id;
    const f = list.find((x) => x.id === id);
    b.onclick = () => { if (b.dataset.a === 'open') openWindow(id, f.name); if (b.dataset.a === 'byp') toggleBypass(id); if (b.dataset.a === 'del') removeMasterFx(id); };
  });
}
on('wamChain', () => paintMfx());

function syncFx() {
  paintMfx();
  for (const [k, el] of Object.entries(fxKnobs)) if (k in state.fx) el.set(state.fx[k]);
  if (fxKnobs.dlyTimeIdx) fxKnobs.dlyTimeIdx.set(Math.max(0, DIVS.findIndex((d) => d[0] === state.fx.dlyBeats)));
  if (masterEls) { masterEls.fd.set(state.fx.master); masterEls.glue.set(state.fx.glue); masterEls.db.textContent = volDb(state.fx.master); }
}

function markSel() { for (const [id, s] of strips) s.s.classList.toggle('sel', id === state.ui.selCh); }

// Meter canvases keep their size from a ResizeObserver and their gradient between frames, and skip
// drawing when the level has not visibly moved: no layout reads and almost no work while idle.
const meterRO = new ResizeObserver((entries) => { for (const en of entries) en.target._size = null; });
function meterCtx(cv) {
  if (!cv._size) {
    if (!cv._observed) { meterRO.observe(cv); cv._observed = true; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#3fbf7f'); grad.addColorStop(0.72, '#c9e05a'); grad.addColorStop(0.88, '#ffc145'); grad.addColorStop(1, '#ff5a3d');
    cv._size = { g, w, h, grad };
    cv._key = '';
  }
  return cv._size;
}
const dbOf = (x) => (x <= 0.0001 ? -60 : 20 * Math.log10(x));

function paintMeter(m, l, r, st) {
  if (!m.cvs) m.cvs = m.meter.querySelectorAll('canvas');
  for (let i = 0; i < 2; i++) {
    const v = i ? r : l;
    st.peak[i] = Math.max(v, st.peak[i] * 0.9); // instant rise, smooth fall
    if (st.peak[i] > st.hold[i]) st.hold[i] = st.peak[i]; else st.hold[i] = Math.max(0, st.hold[i] - 0.004);
    const cv = m.cvs[i];
    const { g, w, h, grad } = meterCtx(cv);
    const y = (x) => h - Math.max(0, Math.min(1, (dbOf(x) + 54) / 60)) * h;
    const top = Math.round(y(st.peak[i])), hy = Math.round(y(st.hold[i]));
    const key = top * 10000 + hy;
    if (key === cv._key) continue;
    cv._key = key;
    g.clearRect(0, 0, w, h);
    g.fillStyle = grad;
    for (let yy = h - 3; yy > top; yy -= 3) g.fillRect(0, yy, w, 2);
    g.fillStyle = st.hold[i] > 0.98 ? '#ff5a3d' : '#ece6dc';
    g.fillRect(0, hy, w, 1.5);
  }
}

export function animateMixer() {
  if (!root || !root.classList.contains('on')) return;
  for (const c of state.channels) {
    const s = strips.get(c.id);
    if (!s || c.slot == null) continue;
    paintMeter(s, engine.meters[c.slot * 2] || 0, engine.meters[c.slot * 2 + 1] || 0, s);
  }
  if (masterEls) {
    paintMeter(masterEls, engine.master[0], engine.master[1], masterEls);
    const vt = `${engine.master[3] | 0} voices`;
    if (masterEls.voices.textContent !== vt) masterEls.voices.textContent = vt;
  }
  if (grEl) { const q = Math.round(Math.min(1, (1 - engine.master[2]) * 2.5) * 100); if (q !== grEl._q) { grEl._q = q; grEl.style.transform = `scaleX(${q / 100})`; } }
}

export { emit };
