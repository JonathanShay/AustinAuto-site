// Channel rack: one row per channel with mute LED, volume, pan, name and the step grid of the current pattern.
// The inspector on the right edits the selected channel's instrument.
import { state, on, emit, commit, curPattern, selChannel, STEP, SYNTH_PRESETS, COLORS, BAR } from '../state.js';
import { engine, currentTick, previewNote, loadSample, syncParams } from '../audio.js';
import * as A from '../actions.js';
import { $, esc, knob, menu, modal, toast, fitCanvas, drawPeaks, drag, volDb, panTxt, pct, hz, secs } from './widgets.js';
import { midiName } from '../library.js';
import { openWindow, isLive, isLoading } from '../wam.js';

let root, list, insp;
const rowEls = new Map();

export function mountRack(el) {
  root = el;
  root.innerHTML = `<div class="rack"><div class="rack-list" id="rackList"></div><div class="inspector" id="insp"></div></div>`;
  list = $('#rackList', root); insp = $('#insp', root);
  on('channels', render); on('song', queueSteps); on('pattern', queueSteps); on('select', () => { markSel(); renderInspector(); });
  on('param', (c) => { if (c.id === state.ui.selCh) syncInspectorKnobs(c); syncRowKnobs(c); });
  on('sampleLoaded', () => drawInsWave());
  setupDrop();
  render();
}

function render() {
  list.innerHTML = '';
  rowEls.clear();
  for (const c of state.channels) list.append(row(c));
  const add = document.createElement('div');
  add.className = 'rack-add';
  add.innerHTML = `<button class="chip" id="addSynth">+ Synth</button><button class="chip" id="addFile">+ Sample from file</button><span class="hint">or drag sounds here from the browser</span>`;
  list.append(add);
  $('#addSynth', add).onclick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    menu(r.left, r.bottom + 4, Object.keys(SYNTH_PRESETS).map((name) => ({ label: name, run: () => A.addSynthChannel(name) })));
  };
  $('#addFile', add).onclick = () => { state.ui.fileTarget = 'rack'; $('#fileInput').click(); };
  renderSteps();
  markSel();
  renderInspector();
}

function row(c) {
  const r = document.createElement('div');
  r.className = 'rrow';
  r.style.setProperty('--c', c.color);
  r.dataset.id = c.id;
  const led = document.createElement('button');
  led.className = 'led' + (c.mute ? '' : ' on');
  led.title = 'Mute (right-click: solo)';
  led.setAttribute('aria-label', `Mute ${c.name}`);
  led.onclick = () => A.setChannel(c, { mute: !c.mute }, 'Mute');
  led.oncontextmenu = (e) => { e.preventDefault(); A.setChannel(c, { solo: !c.solo }, 'Solo'); };
  const vol = knob({ label: 'Volume', mini: true, min: 0, max: 1, value: c.vol, def: 0.78, color: c.color, fmt: volDb, ...A.paramBinding(c, 'vol', 'Volume') });
  const pan = knob({ label: 'Pan', mini: true, min: -1, max: 1, value: c.pan, def: 0, curve: 'bi', color: c.color, fmt: panTxt, ...A.paramBinding(c, 'pan', 'Pan') });
  const nm = document.createElement('button');
  nm.className = 'chname';
  nm.innerHTML = `<span>${esc(c.name)}</span><i class="lvl"></i>`;
  nm.title = `${c.name} · click to select, double-click for the piano roll, right-click for more`;
  nm.onclick = () => { A.selectChannel(c.id); previewNote(c.id, c.root ?? 60, 0.85); };
  nm.ondblclick = () => { A.selectChannel(c.id); emit('openTab', 'roll'); };
  nm.oncontextmenu = (e) => { e.preventDefault(); channelMenu(c, e.clientX, e.clientY); };
  const steps = document.createElement('div');
  steps.className = 'steps';
  r.append(led, vol, pan, nm, steps);
  if (c.mute) r.classList.add('muted');
  rowEls.set(c.id, { r, steps, vol, pan, nm, lvl: nm.querySelector('.lvl'), led });
  stepEvents(c, steps);
  return r;
}

function syncRowKnobs(c) { const e = rowEls.get(c.id); if (e) { e.vol.set(c.vol); e.pan.set(c.pan); } }

function channelMenu(c, x, y) {
  const sw = document.createElement('div');
  sw.className = 'swatches';
  for (const col of COLORS) {
    const b = document.createElement('button');
    b.style.background = col; b.title = col; b.setAttribute('aria-label', `Colour ${col}`);
    b.onclick = () => { A.setChannel(c, { color: col }, 'Colour'); document.querySelector('.menu')?.remove(); };
    sw.append(b);
  }
  menu(x, y, [
    { label: 'Open in piano roll', run: () => { A.selectChannel(c.id); emit('openTab', 'roll'); } },
    { label: 'Rename', run: () => rename(c) },
    { label: c.solo ? 'Unsolo' : 'Solo', run: () => A.setChannel(c, { solo: !c.solo }, 'Solo') },
    { label: 'Clone channel', run: () => A.cloneChannel(c.id) },
    { label: 'Move up', run: () => A.moveChannel(c.id, -1) },
    { label: 'Move down', run: () => A.moveChannel(c.id, 1) },
    { label: 'Clear notes in this pattern', run: () => { const p = curPattern(); commit('Clear notes', () => { delete p.notes[c.id]; }); } },
    '-', { el: sw }, '-',
    { label: 'Delete channel', danger: true, run: () => A.deleteChannel(c.id) },
  ]);
}

function rename(c) {
  modal(`<h2>Rename channel</h2><input id="rn" value="${esc(c.name)}" style="width:100%;height:40px;border-radius:9px;background:var(--bg);border:1px solid var(--line2);padding:0 12px;font-size:16px"><div class="row"><button class="secondary" id="rnC">Cancel</button><button class="primary" id="rnOk">Rename</button></div>`, (m, close) => {
    const i = $('#rn', m); i.select();
    const ok = () => { const v = i.value.trim(); if (v) A.setChannel(c, { name: v.slice(0, 40) }, 'Rename'); close(); };
    $('#rnOk', m).onclick = ok; $('#rnC', m).onclick = close;
    i.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  });
}

// Edits can fire many 'song' events per frame (note drags): rebuild the grid at most once per frame.
let stepsQueued = false;
function queueSteps() { if (stepsQueued) return; stepsQueued = true; requestAnimationFrame(() => { stepsQueued = false; renderSteps(); }); }

function nSteps() { const p = curPattern(); return Math.max(16, Math.round((p ? p.len : BAR) / STEP)); }

function renderSteps() {
  const p = curPattern();
  const n = nSteps();
  for (const c of state.channels) {
    const e = rowEls.get(c.id);
    if (!e) continue;
    const notes = (p && p.notes[c.id]) || [];
    const at = new Map(notes.map((x) => [x.t, x]));
    const melodic = notes.some((x) => x.t % STEP || x.k !== (c.root ?? 60) || x.d > STEP * 1.5);
    let html = '';
    for (let i = 0; i < n; i++) {
      const note = at.get(i * STEP);
      const cls = ['step'];
      if ((i >> 2) % 2 === 1) cls.push('beat');
      if (i % 16 === 0 && i) cls.push('bar');
      if (note) cls.push('on');
      else if (melodic && notes.some((x) => x.t < (i + 1) * STEP && x.t + x.d > i * STEP)) cls.push('notes');
      html += `<button class="${cls.join(' ')}" data-i="${i}" ${note ? `style="--v:${note.v}"` : ''} aria-label="Step ${i + 1}" aria-pressed="${!!note}"></button>`;
    }
    e.steps.innerHTML = html;
    e.steps.style.gridTemplateColumns = `repeat(${n}, minmax(var(--smin, ${n > 32 ? 9 : 18}px), 1fr))`;
  }
}

function stepEvents(c, steps) {
  let painting = null;
  steps.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.step');
    if (!b) return;
    e.preventDefault();
    const i = +b.dataset.i;
    const want = e.button === 2 ? false : !b.classList.contains('on');
    A.toggleStep(c.id, i, want);
    if (want) previewNote(c.id, c.root ?? 60, 0.8, 120);
    painting = want;
    steps.setPointerCapture(e.pointerId);
  });
  steps.addEventListener('pointermove', (e) => {
    if (painting == null) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const b = el && el.closest && el.closest('.step');
    if (b && steps.contains(b)) A.toggleStep(c.id, +b.dataset.i, painting);
  });
  const end = () => { painting = null; };
  steps.addEventListener('pointerup', end); steps.addEventListener('pointercancel', end);
  steps.addEventListener('contextmenu', (e) => e.preventDefault());
  steps.addEventListener('wheel', (e) => {
    const b = e.target.closest('.step.on');
    if (!b) return;
    e.preventDefault();
    const p = curPattern(); const t = +b.dataset.i * STEP;
    const n = (p.notes[c.id] || []).find((x) => x.t === t);
    if (!n) return;
    commit('Step velocity*', () => { n.v = Math.min(1, Math.max(0.05, n.v - Math.sign(e.deltaY) * 0.05)); });
  }, { passive: false });
}

function markSel() {
  for (const [id, e] of rowEls) e.r.classList.toggle('sel', id === state.ui.selCh);
}

// ---------- playback animation (called every frame by main) ----------
let lastStep = -1;
export function animateRack() {
  if (!root || !root.classList.contains('on')) return;
  const p = curPattern();
  let step = -1;
  if (engine.playing && p) {
    let t = currentTick();
    if (state.mode === 'song') {
      const clip = state.clips.find((k) => k.kind === 'pattern' && k.pat === p.id && t >= k.start && t < k.start + k.len);
      t = clip ? ((t - clip.start + (clip.off || 0)) % p.len) : -1;
    }
    if (t >= 0) step = Math.floor(t / STEP);
  }
  if (step !== lastStep) {
    for (const e of rowEls.values()) {
      const kids = e.steps.children;
      if (lastStep >= 0 && kids[lastStep]) kids[lastStep].classList.remove('now', 'hit');
      if (step >= 0 && kids[step]) { kids[step].classList.add('now'); if (kids[step].classList.contains('on')) kids[step].classList.add('hit'); }
    }
    lastStep = step;
  }
  for (const c of state.channels) {
    const e = rowEls.get(c.id);
    if (!e || c.slot == null) continue;
    const m = Math.min(1, Math.max(engine.meters[c.slot * 2] || 0, engine.meters[c.slot * 2 + 1] || 0) * 1.1);
    const q = Math.round(m * 100);
    if (q !== e.lvlQ) { e.lvlQ = q; e.lvl.style.transform = `scaleX(${q / 100})`; } // compositor-only
  }
}

// ---------- drop sounds on the rack ----------
function setupDrop() {
  root.addEventListener('dragover', (e) => { if (drag.item || e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  root.addEventListener('drop', (e) => {
    e.preventDefault();
    const rowEl = e.target.closest('.rrow');
    if (drag.item) {
      if (rowEl && drag.item.type === 'sample' && e.target.closest('.chname')) A.replaceSample(rowEl.dataset.id, drag.item);
      else A.addFromDrag(drag.item);
      drag.item = null;
      return;
    }
    if (e.dataTransfer.files.length) emit('filesDropped', { files: [...e.dataTransfer.files], target: 'rack' });
  });
}

// ---------- inspector ----------
let insKnobs = {};
const WAVES = [
  ['Saw', 'M2 14L14 2v12L28 2'], ['Square', 'M2 14V2h7v12h7V2h7v12h5'], ['Triangle', 'M2 14L8 2l6 12 6-12 6 12'],
  ['Sine', 'M2 8c3-8 6-8 7 0s4 8 7 0 6-8 7 0 4 8 5 4'], ['Supersaw', 'M2 14L10 3v11l8-11v11l8-11'],
];

function renderInspector() {
  const c = selChannel();
  insKnobs = {};
  if (!c) { insp.innerHTML = '<p class="hint">Add a channel to start.</p>'; return; }
  insp.style.setProperty('--c', c.color);
  if (c.type === 'wam') { renderPluginInspector(c); return; }
  const kind = c.type === 'synth' ? 'Synth · WebAssembly oscillators' : c.type === 'audio' ? 'Audio clip channel' : c.zones ? `Multisampled · ${c.zones.length} zones` : 'Sampler';
  const src = c.sample && state.samples[c.sample] ? state.samples[c.sample].name : '';
  insp.innerHTML = `
    <div class="ins-head"><button class="sw" title="Colour" aria-label="Channel colour"></button><input id="insName" value="${esc(c.name)}" aria-label="Channel name" maxlength="40"></div>
    <div class="ins-sub">${esc(kind)}${src && c.type !== 'synth' ? ' · ' + esc(src) : ''}</div>
    ${c.type === 'synth' ? `<div class="wavepick">${WAVES.map(([n, d], i) => `<button data-w="${i}" class="${c.wave === i ? 'on' : ''}" title="${n}" aria-label="${n}"><svg viewBox="0 0 30 16"><path d="${d}"/></svg></button>`).join('')}</div>` : `<canvas class="ins-wave" id="insWave"></canvas>`}
    <div class="ins-sec">Mix</div><div class="knobs" id="kMix"></div>
    <div class="ins-sec">Envelope</div><div class="knobs" id="kEnv"></div>
    <div class="ins-sec">Filter</div><div class="knobs" id="kFlt"></div>
    ${c.type === 'synth' ? `<div class="ins-sec">Oscillator</div><div class="knobs" id="kOsc"></div><div class="ins-sec">Presets</div><div class="ins-row" id="presets"></div>`
      : c.type === 'sampler' ? `<div class="ins-sec">Playback</div><div class="ins-row" id="opts"></div>` : ''}
  `;
  const name = $('#insName', insp);
  name.onchange = () => { const v = name.value.trim(); if (v) A.setChannel(c, { name: v.slice(0, 40) }, 'Rename'); };
  name.onkeydown = (e) => { if (e.key === 'Enter') name.blur(); e.stopPropagation(); };
  $('.sw', insp).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); channelMenu(c, r.left, r.bottom + 4); };
  const K = (host, key, label, min, max, def, fmt, curve) => {
    const k = knob({ label, min, max, value: c[key], def, fmt, curve, color: c.color, ...A.paramBinding(c, key, label) });
    insKnobs[key] = k; $(host, insp).append(k);
  };
  K('#kMix', 'vol', 'Volume', 0, 1, 0.78, volDb);
  K('#kMix', 'pan', 'Pan', -1, 1, 0, panTxt, 'bi');
  K('#kMix', 'rev', 'Reverb', 0, 1, 0, pct);
  K('#kMix', 'dly', 'Delay', 0, 1, 0, pct);
  K('#kEnv', 'atk', 'Attack', 0.001, 2, 0.001, secs, 'log');
  K('#kEnv', 'dec', 'Decay', 0.01, 4, 0.3, secs, 'log');
  K('#kEnv', 'sus', 'Sustain', 0, 1, 1, pct);
  K('#kEnv', 'rel', 'Release', 0.005, 4, 0.06, secs, 'log');
  K('#kFlt', 'cutoff', 'Cutoff', 40, 20000, 20000, hz, 'log');
  K('#kFlt', 'reso', 'Reso', 0, 1, 0.1, pct);
  K('#kFlt', 'fenv', 'Env amt', -4, 6, 0, (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} oct`, 'bi');
  K('#kFlt', 'fdec', 'Env decay', 0.01, 3, 0.3, secs, 'log');
  if (c.type === 'synth') {
    K('#kOsc', 'detune', 'Detune', 0, 50, 7, (v) => `${v.toFixed(1)} ct`);
    K('#kOsc', 'spread', 'Spread', 0, 1, 0, pct);
    K('#kOsc', 'sub', 'Sub', 0, 1, 0, pct);
    K('#kOsc', 'drive', 'Drive', 0, 1, 0, pct);
    K('#kOsc', 'noise', 'Noise', 0, 1, 0, pct);
    K('#kOsc', 'pitch', 'Tune', -24, 24, 0, (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} st`, 'bi');
    insp.querySelectorAll('.wavepick button').forEach((b) => { b.onclick = () => { A.setChannel(c, { wave: +b.dataset.w }, 'Waveform'); renderInspector(); previewNote(c.id, 57, 0.8, 300); }; });
    const pr = $('#presets', insp);
    for (const name of Object.keys(SYNTH_PRESETS)) {
      const b = document.createElement('button');
      b.className = 'chip'; b.textContent = name;
      b.onclick = () => { A.setChannel(c, { ...SYNTH_PRESETS[name] }, 'Preset'); renderInspector(); previewNote(c.id, 57, 0.8, 400); };
      pr.append(b);
    }
  } else {
    K('#kMix', 'pitch', 'Pitch', -24, 24, 0, (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} st`, 'bi');
    K('#kFlt', 'drive', 'Drive', 0, 1, 0, pct);
    // five knobs per row once pitch and drive join
    $('#kMix', insp).style.gridTemplateColumns = 'repeat(5, minmax(0,1fr))';
    $('#kFlt', insp).style.gridTemplateColumns = 'repeat(5, minmax(0,1fr))';
    const o = $('#opts', insp);
    if (o) {
      const chip = (label, key, title) => {
        const b = document.createElement('button');
        b.className = 'chip' + (c[key] ? ' on' : ''); b.textContent = label; b.title = title;
        b.onclick = () => { A.setChannel(c, { [key]: !c[key] }, label); renderInspector(); };
        o.append(b);
      };
      chip('One-shot', 'oneshot', 'Play the whole sound regardless of note length');
      chip('Cut itself', 'cut', 'A new note stops the previous one (hi-hats, loops)');
      if (!c.zones) {
        const rk = document.createElement('button');
        rk.className = 'chip'; rk.textContent = `Root ${midiName(c.root ?? 60)}`;
        rk.title = 'The key that plays the sample at its original pitch';
        rk.onclick = (e) => {
          const r = e.currentTarget.getBoundingClientRect();
          menu(r.left, r.bottom + 4, [48, 53, 57, 60, 62, 64, 67, 69, 72].map((k) => ({ label: midiName(k), run: () => { A.setChannel(c, { root: k }, 'Root key'); renderInspector(); } })));
        };
        o.append(rk);
      }
    }
  }
  drawInsWave();
}

// a Web Audio Module channel: its own window holds the sound; here are its mixer controls
function renderPluginInspector(c) {
  const status = isLive(c.id) ? 'Loaded' : isLoading(c.id) ? 'Loading…' : 'Unavailable';
  insp.innerHTML = `
    <div class="ins-head"><button class="sw" title="Colour" aria-label="Channel colour"></button><input id="insName" value="${esc(c.name)}" aria-label="Channel name" maxlength="40"></div>
    <div class="ins-sub">Web Audio Module${c.wam.vendor ? ' · ' + esc(c.wam.vendor) : ''} · ${status}</div>
    <div class="ins-row"><button class="primary small" id="plugOpen" ${isLive(c.id) ? '' : 'disabled'}>Open plugin window</button></div>
    <p class="hint" style="white-space:normal;margin:0 0 12px">Notes from the channel rack and piano roll play this plugin. Its sound is shaped in its own window.</p>
    <div class="ins-sec">Mix</div><div class="knobs" id="kMix"></div>`;
  const name = $('#insName', insp);
  name.onchange = () => { const v = name.value.trim(); if (v) A.setChannel(c, { name: v.slice(0, 40) }, 'Rename'); };
  name.onkeydown = (e) => { if (e.key === 'Enter') name.blur(); e.stopPropagation(); };
  $('.sw', insp).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); channelMenu(c, r.left, r.bottom + 4); };
  $('#plugOpen', insp).onclick = () => openWindow(c.id, c.wam.name);
  const K = (key, label, min, max, def, fmt, curve) => { const k = knob({ label, min, max, value: c[key], def, fmt, curve, color: c.color, ...A.paramBinding(c, key, label) }); insKnobs[key] = k; $('#kMix', insp).append(k); };
  K('vol', 'Volume', 0, 1, 0.78, volDb); K('pan', 'Pan', -1, 1, 0, panTxt, 'bi'); K('rev', 'Reverb', 0, 1, 0, pct); K('dly', 'Delay', 0, 1, 0, pct);
}
on('wamReady', (id) => { if (id === state.ui.selCh) renderInspector(); });
on('wamFailed', (id) => { if (id === state.ui.selCh) renderInspector(); });

function syncInspectorKnobs(c) { for (const [k, el] of Object.entries(insKnobs)) el.set(c[k]); }

export function drawInsWave() {
  const cv = insp && $('#insWave', insp);
  const c = selChannel();
  if (!cv || !c) return;
  const { g, w, h } = fitCanvas(cv);
  g.clearRect(0, 0, w, h);
  const s = engine.samples.get(c.sample);
  if (!s) {
    g.fillStyle = '#7e8189'; g.font = '12px Inter Tight, sans-serif';
    g.fillText(c.sample ? 'Loading…' : 'No sample', 12, h / 2 + 4);
    if (c.sample) loadSample(c.sample).catch(() => {});
    return;
  }
  drawPeaks(g, s.peaks, 0, 6, w, h - 26, c.color);
  g.fillStyle = '#7e8189'; g.font = '11px Geist Mono, monospace';
  g.fillText(`${s.dur.toFixed(2)} s · ${s.R ? 'stereo' : 'mono'} · ${Math.round(s.sr / 100) / 10} kHz`, 8, h - 7);
}

export { syncParams };
