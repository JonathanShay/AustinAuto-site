// Austin Auto bootstrap: mounts every panel, runs the render loop and owns the transport, shortcuts and files.
import { state, on, emit, commit, undo, redo, canUndo, canRedo, curPattern, selChannel, loadSaved, replaceProject, exportJson, snap, pushUndo, BAR, STEP, PPQ, COLORS, newPattern, uid } from './state.js';
import { engine, initAudio, play, stop, currentTick, loadProjectSamples, renderWav, noteOn, noteOff, syncFx, resume, setMetronome, beginFrame, endFrame, setVolume, setPreviewVolume } from './audio.js';
import * as A from './actions.js';
import { makeDemo } from './demo.js';
import { initSongs, openSongs, openProject, quickSave, guard, songsOpen } from './ui/songs.js';
import { mountBrowser, addFiles } from './ui/browser.js';
import { mountRack, animateRack } from './ui/rack.js';
import { mountRoll, drawRoll, markDirty as rollDirty } from './ui/pianoroll.js';
import { mountPlaylist, drawPlaylist, zoomCentre, markDirty as plDirty } from './ui/playlist.js';
import { mountMixer, animateMixer } from './ui/mixer.js';
import { $, $$, esc, toast, menu, modal, fitCanvas, clamp, reduceMotion } from './ui/widgets.js';
import { midiName, loadRealInstruments, REAL_CREDIT } from './library.js';
import { createGpuSpectrum } from './ui/spectrum.js';
import { openSync } from './ui/sync.js';
import { startTour } from './ui/tour.js';
import { toggleVisuals, visualsOpen, startBackdrop } from './ui/visuals.js';
import { openVideoExport } from './ui/video.js';
import { initWam, hasPlugins } from './wam.js';

// ---------------- project ----------------
const freshVisit = !loadSaved();
if (freshVisit) replaceProject(makeDemo());
if (!state.pattern) state.pattern = state.patterns[0]?.id;
state.ui.selCh = state.channels[0]?.id ?? null;
state.ui.snap = STEP;
state.ui.plTool = 'draw';
state.ui.typing = true;
state.ui.oct = 4;

loadRealInstruments();
mountBrowser();
mountRack($('#tab-rack'));
mountRoll($('#tab-roll'));
mountMixer($('#tab-mixer'));
mountPlaylist($('#plCanvas'));

// ---------------- tabs ----------------
let tab = 'rack';
function openTab(t) {
  tab = t;
  for (const b of $$('.tabs [role=tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
  for (const p of $$('.tabpane')) p.classList.toggle('on', p.id === `tab-${t}`);
  const b = $(`.tabs [data-tab=${t}]`);
  const ink = $('.tab-ink');
  ink.style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`;
  renderDockTools();
  rollDirty();
}
$$('.tabs [role=tab]').forEach((b) => (b.onclick = () => openTab(b.dataset.tab)));
on('openTab', openTab);

function renderDockTools() {
  const host = $('#dockTools');
  const p = curPattern();
  if (tab === 'rack' || tab === 'roll') {
    const lens = [1, 2, 4, 8];
    let html = `<div class="seg small" role="radiogroup" aria-label="Pattern length">${lens.map((n) => `<button data-len="${n}" class="${p && p.len === n * BAR ? 'on' : ''}" title="Pattern length">${n} bar${n > 1 ? 's' : ''}</button>`).join('')}</div>`;
    if (tab === 'roll') {
      const snaps = [[BAR / 4, '1/4'], [STEP * 2, '1/8'], [STEP, '1/16'], [STEP / 2, '1/32'], [1, 'Off']];
      html = `<div class="seg small" aria-label="Snap">${snaps.map(([v, n]) => `<button data-snap="${v}" class="${state.ui.snap === v ? 'on' : ''}" title="Snap to grid">${n}</button>`).join('')}</div>` + html;
    }
    html += `<button class="chip ${state.ui.typing ? 'on' : ''}" id="typingBtn" title="Play the selected channel with your computer keyboard (A–K, W E T Y U; Z/X octave)">Keys · ${midiName(state.ui.oct * 12 + 12)}</button>`;
    html += `<button class="chip ${state.ui.rec ? 'on' : ''}" id="recBtn" title="Record keyboard playing into the pattern while it plays">● Rec</button>`;
    host.innerHTML = html;
    $$('[data-len]', host).forEach((b) => (b.onclick = () => { const n = +b.dataset.len; commit('Pattern length', () => { curPattern().len = n * BAR; }); emit('pattern'); renderDockTools(); }));
    $$('[data-snap]', host).forEach((b) => (b.onclick = () => { state.ui.snap = +b.dataset.snap; renderDockTools(); rollDirty(); }));
    $('#typingBtn').onclick = () => { state.ui.typing = !state.ui.typing; renderDockTools(); };
    $('#recBtn').onclick = () => { state.ui.rec = !state.ui.rec; renderDockTools(); if (state.ui.rec) toast('Recording armed: play the pattern and use your keyboard'); };
  } else host.innerHTML = '<span class="hint">Double-click a fader or knob to reset it · Shift-drag for fine control</span>';
}

// ---------------- splitter ----------------
{
  const sp = $('#split'), main = $('#main');
  try { const h = localStorage.getItem('ostinato.dockH'); if (h) document.documentElement.style.setProperty('--dock-h', h); } catch { /* ignore */ }
  sp.addEventListener('pointerdown', (e) => {
    sp.setPointerCapture(e.pointerId);
    const r = main.getBoundingClientRect();
    const mv = (ev) => {
      const pct = clamp((r.bottom - ev.clientY) / r.height * 100, 22, 78);
      document.documentElement.style.setProperty('--dock-h', pct.toFixed(1) + '%');
    };
    const upH = () => { sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', upH); try { localStorage.setItem('ostinato.dockH', getComputedStyle(document.documentElement).getPropertyValue('--dock-h')); } catch { /* ignore */ } openTab(tab); };
    sp.addEventListener('pointermove', mv); sp.addEventListener('pointerup', upH);
  });
}

// ---------------- transport ----------------
const btnPlay = $('#btnPlay');
async function togglePlay() {
  if (!engine.ready) return;
  if (engine.playing) stop(); else await play();
}
btnPlay.onclick = togglePlay;
$('#btnStop').onclick = () => { if (engine.ready) stop(); };
$('#btnVis').onclick = () => toggleVisuals();

// listening volume and preview volume (settings of this browser, not part of the song)
{
  const vol = $('#volume'), mute = $('#btnMute'), pv = $('#pvol');
  const paint = () => {
    vol.value = engine.volume; vol.style.setProperty('--v', engine.volume); vol.classList.toggle('off', engine.muted);
    mute.classList.toggle('muted', engine.muted || engine.volume === 0); mute.classList.toggle('low', engine.volume < 0.5);
    mute.setAttribute('aria-pressed', String(engine.muted)); mute.setAttribute('aria-label', engine.muted ? 'Unmute' : 'Mute');
    vol.title = engine.muted ? 'Muted' : `Volume ${Math.round(engine.volume * 100)}%`;
    pv.value = engine.previewVolume; pv.style.setProperty('--v', engine.previewVolume); pv.title = `Preview ${Math.round(engine.previewVolume * 100)}%`;
  };
  vol.addEventListener('input', () => setVolume(+vol.value, false));
  mute.onclick = () => setVolume(engine.volume || 0.8, !engine.muted);
  pv.addEventListener('input', () => setPreviewVolume(+pv.value));
  for (const [el, set, get] of [[vol, (v) => setVolume(v, false), () => engine.volume], [pv, setPreviewVolume, () => engine.previewVolume]]) {
    el.addEventListener('wheel', (e) => { e.preventDefault(); set(Math.round((get() - Math.sign(e.deltaY) * 0.05) * 100) / 100); }, { passive: false });
    el.addEventListener('keydown', (e) => e.stopPropagation()); // arrows adjust the slider, not the song
  }
  on('volume', paint);
  paint();
}
$('#btnMetro').onclick = () => { if (engine.ready) setMetronome(!engine.metro); };
function setMode(m) {
  if (state.mode === m) return;
  const wasPlaying = engine.playing;
  commit(m === 'song' ? 'Song mode' : 'Pattern mode', () => { state.mode = m; });
  if (wasPlaying) play(m === 'song' ? state.loop.on ? state.loop.start : 0 : 0);
  else stop();
  emit('transport');
}
$('#modePat').onclick = () => setMode('pattern');
$('#modeSong').onclick = () => setMode('song');
on('transport', paintTransport);
on('song', paintTransport);
function paintTransport() {
  btnPlay.classList.toggle('on', engine.playing);
  $('#btnMetro').classList.toggle('on', !!engine.metro);
  $('#btnMetro').setAttribute('aria-pressed', String(!!engine.metro));
  btnPlay.setAttribute('aria-label', engine.playing ? 'Stop' : 'Play');
  $('#modePat').classList.toggle('on', state.mode === 'pattern');
  $('#modeSong').classList.toggle('on', state.mode === 'song');
  $('#modePat').setAttribute('aria-checked', String(state.mode === 'pattern'));
  $('#modeSong').setAttribute('aria-checked', String(state.mode === 'song'));
  $('#loopBtn').classList.toggle('on', !!state.loop.on);
  $('#bpm').textContent = state.bpm % 1 ? state.bpm.toFixed(1) : String(state.bpm);
  const p = curPattern();
  if (p) { $('#patName span').textContent = p.name; $('#patDot').style.background = p.color; }
  plDirty();
}
$('#loopBtn').onclick = () => {
  commit(state.loop.on ? 'Loop off' : 'Loop on', () => { state.loop.on = !state.loop.on; if (state.loop.on) state.mode = 'song'; });
  emit('transport');
  if (state.loop.on) toast('Looping the orange region · drag in the playlist ruler to move it');
};

// BPM: drag, wheel, double-click to type
{
  const el = $('#bpm');
  let before = null;
  const setBpm = (v) => { state.bpm = Math.round(clamp(v, 40, 240) * 10) / 10; emit('song'); syncFx(); paintTransport(); };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); el.setPointerCapture(e.pointerId);
    before = snap();
    let last = e.clientY, acc = state.bpm;
    const mv = (ev) => { acc += (last - ev.clientY) * (ev.shiftKey ? 0.05 : 0.35); last = ev.clientY; setBpm(ev.shiftKey ? acc : Math.round(acc)); };
    const upB = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', upB); pushUndo('Tempo', before); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', upB);
  });
  el.addEventListener('wheel', (e) => { e.preventDefault(); const b = snap(); setBpm(state.bpm - Math.sign(e.deltaY)); pushUndo('Tempo', b); }, { passive: false });
  el.addEventListener('keydown', (e) => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); const b = snap(); setBpm(state.bpm + d * (e.shiftKey ? 0.1 : 1)); pushUndo('Tempo', b); } });
  el.addEventListener('dblclick', () => {
    const inp = document.createElement('input');
    inp.value = state.bpm; inp.setAttribute('aria-label', 'Tempo');
    el.replaceWith(inp); inp.select();
    const done = (ok) => { if (ok) { const v = parseFloat(inp.value); if (v) { const b = snap(); setBpm(v); pushUndo('Tempo', b); } } inp.replaceWith(el); paintTransport(); };
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true);
  });
}

// patterns
const cyclePattern = (d) => { const i = state.patterns.indexOf(curPattern()); A.selectPattern(state.patterns[(i + d + state.patterns.length) % state.patterns.length].id); };
$('#patPrev').onclick = () => cyclePattern(-1);
$('#patNext').onclick = () => cyclePattern(1);
$('#patAdd').onclick = () => { A.addPattern(); toast('New empty pattern · paint steps in the channel rack'); };
$('#patName').onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const p = curPattern();
  menu(r.left, r.bottom + 4, [
    ...state.patterns.map((x) => ({ label: (x.id === p.id ? '● ' : '   ') + x.name, run: () => A.selectPattern(x.id) })),
    '-',
    { label: 'Rename pattern', run: () => renamePattern(p) },
    { label: 'Clone pattern', run: () => A.clonePattern(p.id) },
    { label: 'Delete pattern', danger: true, run: () => A.deletePattern(p.id) },
  ]);
};
function renamePattern(p) {
  modal(`<h2>Rename pattern</h2><input id="rp" value="${esc(p.name)}" style="width:100%;height:40px;border-radius:9px;background:var(--bg);border:1px solid var(--line2);padding:0 12px;font-size:16px"><div class="row"><button class="secondary" id="c">Cancel</button><button class="primary" id="o">Rename</button></div>`, (m, close) => {
    const i = $('#rp', m); i.select();
    const ok = () => { const v = i.value.trim(); if (v) commit('Rename pattern', () => { p.name = v.slice(0, 32); }); close(); };
    $('#o', m).onclick = ok; $('#c', m).onclick = close; i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(); };
  });
}
on('pattern', () => { paintTransport(); renderDockTools(); });

// undo / redo
const doUndo = () => { const l = undo(); if (l) toast(`Undid ${l.replace('*', '').toLowerCase()}`); };
const doRedo = () => { const l = redo(); if (l) toast(`Redid ${l.replace('*', '').toLowerCase()}`); };
$('#btnUndo').onclick = doUndo; $('#btnRedo').onclick = doRedo;
on('history', () => { $('#btnUndo').disabled = !canUndo(); $('#btnRedo').disabled = !canRedo(); });
emit('history');
on('history', () => { paintTransport(); renderDockTools(); });

// playlist toolbar
$$('#plTools button').forEach((b) => (b.onclick = () => { state.ui.plTool = b.dataset.tool; paintTools(); }));
function paintTools() { $$('#plTools button').forEach((b) => b.classList.toggle('on', b.dataset.tool === state.ui.plTool)); }
paintTools();
$('#plZoomIn').onclick = () => zoomCentre(1.3);
$('#plZoomOut').onclick = () => zoomCentre(1 / 1.3);

// ---------------- project menu ----------------
$('#btnMenu').onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  menu(r.right - 240, r.bottom + 6, [
    { label: 'Songs…', run: () => openSongs() },
    { label: 'Save to my songs', kbd: 'Ctrl+S', run: quickSave },
    { label: 'New empty song', run: newProject },
    '-',
    { label: 'Open project file…', run: () => $('#projInput').click() },
    { label: 'Download project file', run: saveProjectFile },
    { label: 'Export song as WAV', run: exportSong },
    { label: 'Export video (MP4)…', run: () => { if (engine.playing) stop(); openVideoExport(); } },
    '-',
    { label: 'Visuals', kbd: 'V', run: toggleVisuals },
    { label: 'Guided tour', run: startTour },
    { label: 'Playhead sync…', run: openSync },
    { label: 'Keyboard shortcuts', kbd: '?', run: showHelp },
    { label: 'About and credits', run: showAbout },
  ]);
};

function newProject() {
  const d = makeDemo();
  const p = newPattern(1);
  loadProject({
    name: 'Untitled', bpm: 120, ppq: PPQ, mode: 'pattern', pattern: p.id, loop: { on: false, start: 0, end: BAR * 4 },
    channels: d.channels.slice(0, 3).map((c) => ({ ...c, id: uid('c'), slot: null })),
    patterns: [p], tracks: Array.from({ length: 10 }, (_, i) => ({ id: uid('t'), name: `Track ${i + 1}`, mute: false })), clips: [],
    samples: d.samples, fx: d.fx,
  }, 'New empty song');
}

async function loadProject(data, msg) {
  if (!(await guard())) return;
  await openProject(data, msg);
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const fileName = () => (state.name || 'ostinato').replace(/[^\w\- ]+/g, '').trim() || 'ostinato';

function saveProjectFile() {
  download(new Blob([exportJson()], { type: 'application/json' }), `${fileName()}.ostinato.json`);
  const hasLocal = state.channels.some((c) => (c.sample || '').startsWith('local:'));
  toast(hasLocal ? 'Project saved. Your own sound files stay in this browser and aren\'t inside the file.' : 'Project file saved');
}

$('#projInput').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data.channels) || !Array.isArray(data.patterns)) throw new Error('This file is not an Austin Auto project.');
    await loadProject(data, `Opened ${f.name}`);
  } catch (err) { toast(err.message, true); }
});

async function exportSong() {
  if (!engine.ready) return;
  if (!state.clips.length) { toast('The playlist is empty. Paint some patterns onto it first.', true); return; }
  if (hasPlugins()) toast('Plugin instruments and master plugins are not included in WAV exports yet.');
  let close;
  modal(`<h2>Exporting WAV</h2><p>Rendering the whole song through the WebAssembly engine, faster than real time.</p><div class="progress"><i id="expBar"></i></div>`, (m, c) => { close = c; });
  try {
    const blob = await renderWav((p) => { const b = $('#expBar'); if (b) b.style.width = (p * 100).toFixed(0) + '%'; });
    close();
    download(blob, `${fileName()}.wav`);
    toast(`Exported ${(blob.size / 1048576).toFixed(1)} MB WAV`);
  } catch (err) { close && close(); toast(`Export failed: ${err.message}`, true); }
}

function showHelp() {
  const rows = [
    ['Space', 'Play / stop'], ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'], ['Ctrl+S', 'Save to my songs'],
    ['A W S E D F T G Y H U J K', 'Play the selected channel (when Keys is on)'], ['Z / X', 'Octave down / up'], ['V', 'Visuals: ← → or 1–5 change scene, F full screen'], ['M', 'Metronome'],
    ['Click a step', 'Toggle it · drag to paint · wheel sets velocity'], ['Piano roll', 'Click adds a note · drag the right edge to resize · right-click deletes · Ctrl-drag selects · arrows move · Ctrl+D duplicates'],
    ['Playlist', 'Click paints the current pattern · Shift-drag duplicates · drag the ruler for a loop · Ctrl+wheel zooms'],
    ['Knobs and faders', 'Drag up/down · Shift for fine · double-click resets · wheel'],
    ['Delete', 'Remove the selected notes or clips'],
  ];
  modal(`<h2>Keyboard and mouse</h2><table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table><div class="row"><button class="primary" id="ok">Got it</button></div>`, (m, close) => { $('#ok', m).onclick = close; });
}

function showAbout() {
  modal(`<h2>Austin Auto</h2>
  <p>Every voice, oscillator, filter, envelope, the reverb, delay and master compressor run in a WebAssembly module compiled from AssemblyScript. The sequencer runs on the audio thread, so timing is sample-accurate.</p>
  <p>Online sounds stream from their public repositories and are cached by your browser: <a href="https://github.com/tidalcycles/Dirt-Samples" target="_blank" rel="noopener">Dirt-Samples</a>, <a href="https://github.com/ritchse/tidal-drum-machines" target="_blank" rel="noopener">tidal-drum-machines</a>, <a href="https://github.com/sgossner/VCSL" target="_blank" rel="noopener">VCSL</a>, the piano via <a href="https://github.com/felixroos/dough-samples" target="_blank" rel="noopener">dough-samples</a>, and <a href="https://freesound.org" target="_blank" rel="noopener">Freesound</a>. Check each source's licence before releasing music made with it.</p>
  <p>Faust instruments and effects are compiled from <a href="https://faust.grame.fr" target="_blank" rel="noopener">Faust</a> (GRAME) with faust2wam; see faust/_runtime/NOTICE.md for their licences.</p>
  <p>${esc(REAL_CREDIT)} (<a href="https://github.com/nbrosowsky/tonejs-instruments" target="_blank" rel="noopener">source</a>, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">licence</a>).</p>
  <p>Your projects save automatically in this browser.</p>
  <div class="row"><button class="primary" id="ok">Close</button></div>`, (m, close) => { $('#ok', m).onclick = close; });
}

// ---------------- files ----------------
function filesTo(files, target, extra = {}) {
  const items = addFiles(files);
  if (!items.length) return;
  if (target === 'rack') for (const it of items.slice(0, 16)) A.addSampleChannel(it);
  if (target === 'playlist') {
    let t = extra.t || 0;
    (async () => { for (const it of items.slice(0, 8)) { await A.dropAudioClip(it, extra.track || 0, t); const s = engine.samples.get(it.key); t += s ? Math.ceil(s.dur * state.bpm / 60 * PPQ / BAR) * BAR : BAR; } })();
  }
}
on('filesDropped', ({ files, target, track, t }) => filesTo(files, target, { track, t }));
$('#fileInput').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; filesTo(fs, state.ui.fileTarget || 'browser'); });
$('#dirInput').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; filesTo(fs, 'browser'); });
addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', (e) => {
  document.body.classList.remove('dropping');
  if (!e.dataTransfer.files.length || e.defaultPrevented) return;
  e.preventDefault();
  filesTo([...e.dataTransfer.files], 'browser');
});
// panels call preventDefault themselves: make the window handler skip them
for (const el of [$('#plCanvas'), $('#tab-rack')]) el.addEventListener('drop', () => document.body.classList.remove('dropping'));

// ---------------- keyboard ----------------
const PIANO = 'awsedftgyhujkolp;';
const held = new Map(); // key -> {tag, k, start}
addEventListener('keydown', (e) => {
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;
  if ($('.modal-bg') || songsOpen()) return;
  if (e.target.closest && e.target.closest('.tour-card') && (e.code === 'Space' || e.key === 'Enter')) return; // let tour buttons take Space/Enter
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
  if (mod && k === 'y') { e.preventDefault(); doRedo(); return; }
  if (mod && k === 's') { e.preventDefault(); quickSave(); return; }
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); return; }
  if (mod || e.altKey) return;
  if (e.key === '?') { showHelp(); return; }
  if (k === 'm') { if (engine.ready) setMetronome(!engine.metro); return; }
  if (k === 'v') { toggleVisuals(); return; }
  if (!state.ui.typing) return;
  if (k === 'z' || k === 'x') { state.ui.oct = clamp(state.ui.oct + (k === 'z' ? -1 : 1), 0, 8); renderDockTools(); toast(`Keyboard octave ${state.ui.oct}`); return; }
  const i = PIANO.indexOf(k);
  if (i < 0 || e.repeat || held.has(k)) return;
  const c = selChannel();
  if (!c) return;
  const note = state.ui.oct * 12 + 12 + i;
  held.set(k, { tag: noteOn(c.id, note, 0.85), k: note, start: currentTick(), ch: c.id });
});
addEventListener('keyup', (e) => {
  const h = held.get(e.key.toLowerCase());
  if (!h) return;
  held.delete(e.key.toLowerCase());
  noteOff(h.tag);
  if (state.ui.rec && engine.playing && state.mode === 'pattern') recordNote(h);
});
addEventListener('blur', () => { for (const h of held.values()) noteOff(h.tag); held.clear(); });

function recordNote(h) {
  const p = curPattern();
  const s = state.ui.snap > 1 ? state.ui.snap : STEP;
  let t = Math.round(h.start / s) * s;
  if (t >= p.len) t -= p.len;
  let d = currentTick() - h.start;
  if (d < 0) d += p.len;
  d = Math.max(s, Math.round(d / s) * s);
  commit('Record note', () => { if (!p.notes[h.ch]) p.notes[h.ch] = []; p.notes[h.ch].push({ t, d, k: h.k, v: 0.85 }); });
}

// ---------------- header spectrum + LCD ----------------
const spec = $('#spectrum');
const gpuSpec = createGpuSpectrum(spec);
let fbuf = null, bars = null, peaks = null, bands = null;
// log-spaced band edges (30 Hz to 16 kHz), computed once per width instead of every frame
function bandEdges(n) {
  const sr = engine.ctx.sampleRate, bins = engine.analyser.frequencyBinCount;
  const e = new Int32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const f0 = 30 * Math.pow(16000 / 30, i / n), f1 = 30 * Math.pow(16000 / 30, (i + 1) / n);
    e[i * 2] = Math.floor(f0 / (sr / 2) * bins);
    e[i * 2 + 1] = Math.min(bins, Math.max(e[i * 2] + 1, Math.floor(f1 / (sr / 2) * bins)));
  }
  return e;
}
function drawSpectrum() {
  const an = engine.analyser;
  const n = Math.max(24, Math.floor(spec.clientWidth / 7));
  if (!bars || bars.length !== n) { bars = new Float32Array(n); peaks = new Float32Array(n); bands = null; }
  if (an) {
    if (!fbuf) fbuf = new Float32Array(an.frequencyBinCount);
    if (!bands) bands = bandEdges(n);
    an.getFloatFrequencyData(fbuf);
    for (let i = 0; i < n; i++) {
      let m = -140;
      for (let b = bands[i * 2]; b < bands[i * 2 + 1]; b++) if (fbuf[b] > m) m = fbuf[b];
      const v = clamp((m + 90 + i * 0.12) / 70, 0, 1);
      bars[i] = Math.max(v, bars[i] * 0.88);
      peaks[i] = Math.max(bars[i], peaks[i] - 0.006);
    }
  }
  if (gpuSpec) { gpuSpec.draw(bars, peaks); return; }
  const { g, w, h } = fitCanvas(spec);
  g.clearRect(0, 0, w, h);
  const bw = w / n;
  const grad = g.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, '#ff6a3d'); grad.addColorStop(0.6, '#ffb199'); grad.addColorStop(1, '#fff3ea');
  g.fillStyle = grad;
  for (let i = 0; i < n; i++) {
    const bh = Math.max(1.5, bars[i] * (h - 8));
    g.globalAlpha = 0.35 + bars[i] * 0.65;
    g.fillRect(i * bw + 1, h - 4 - bh, Math.max(1, bw - 2.5), bh);
  }
  g.globalAlpha = 1;
}

const lcd = { bar: $('#posBar'), beat: $('#posBeat'), step: $('#posStep'), time: $('#posTime') };
let lastLcd = '';
function drawLcd() {
  const t = currentTick();
  const b = Math.floor(t / BAR) + 1, be = Math.floor((t % BAR) / PPQ) + 1, st = Math.floor((t % PPQ) / STEP) + 1;
  const secs = (t / PPQ) * (60 / state.bpm);
  const s = `${b}|${be}|${st}|${Math.floor(secs / 60)}:${(secs % 60).toFixed(1).padStart(4, '0')}`;
  if (s === lastLcd) return;
  lastLcd = s;
  lcd.bar.textContent = b; lcd.beat.textContent = be; lcd.step.textContent = st;
  lcd.time.textContent = s.split('|')[3];
}

// Frame cost of all UI drawing, readable in the console as ostinato.perf (avg/max ms over the last 2 s).
const perf = { avg: 0, max: 0, frames: 0, _sum: 0, _max: 0, _n: 0, _t: 0 };
let splashGone = false; // the studio stays undrawn while the opaque start screen covers it
function frame(now) {
  if (visualsOpen()) { requestAnimationFrame(frame); return; } // the light show has the GPU to itself
  if (!splashGone) { requestAnimationFrame(frame); return; }    // so does the start screen's backdrop
  const t0 = performance.now();
  beginFrame(now); // aim the playhead at when this frame will be on screen
  drawPlaylist();
  drawRoll();
  animateRack();
  animateMixer();
  drawSpectrum();
  drawLcd();
  endFrame();
  const dt = performance.now() - t0;
  perf._sum += dt; perf._max = Math.max(perf._max, dt); perf._n++;
  if (now - perf._t > 2000) { perf.avg = perf._sum / perf._n; perf.max = perf._max; perf.frames = perf._n; perf._sum = perf._max = perf._n = 0; perf._t = now; }
  requestAnimationFrame(frame);
}

// ---------------- splash ----------------
function splashArt() {
  const cv = $('#splashArt');
  let raf = 0;
  const t0 = performance.now();
  const loop = () => {
    if ($('#splash').classList.contains('gone')) { cancelAnimationFrame(raf); return; }
    const { g, w, h } = fitCanvas(cv);
    g.clearRect(0, 0, w, h);
    const cols = 16, rows = 5;
    const cell = Math.min((w - 40) / cols, (h - 10) / rows);
    const ox = (w - cell * cols) / 2, oy = (h - cell * rows) / 2;
    const step = Math.floor(((performance.now() - t0) / 1000) * (122 / 60) * 4) % cols;
    const pat = ['1000100010001000', '0000100000001000', '0010001000100010', '1011101110111011', '0010010010000100'];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const on = pat[r][c] === '1';
      const now = c === (reduceMotion ? -1 : step);
      g.globalAlpha = on ? (now ? 1 : 0.8) : now ? 0.35 : 0.12;
      g.fillStyle = on ? COLORS[r] : '#ece6dc';
      const pad = cell * 0.14, s = cell - pad * 2;
      const sc = on && now ? 1.08 : 1;
      g.beginPath(); g.roundRect(ox + c * cell + pad - (s * (sc - 1)) / 2, oy + r * cell + pad - (s * (sc - 1)) / 2, s * sc, s * sc, 5); g.fill();
    }
    g.globalAlpha = 1;
    raf = requestAnimationFrame(loop);
  };
  loop();
}
splashArt();
// the last-used visual (or liquid metal) plays behind the start screen until the studio opens
const stopBackdrop = startBackdrop($('#splashBg'));

$('#songBtn').onclick = () => openSongs();
initSongs({ fresh: freshVisit });

async function start(then) {
  const b = $('#startBtn');
  b.disabled = true; b.textContent = 'Starting the engine…';
  try {
    await initAudio();
    initWam();
    await resume();
    const errs = await loadProjectSamples();
    $('#splash').classList.add('gone');
    splashGone = true;
    setTimeout(stopBackdrop, 600); // after the fade
    openTab('rack');
    if (then === 'songs') openSongs();
    else if (then === 'tour') startTour();
    else toast(errs.length ? `${errs.length} sound(s) couldn't load` : 'Press Space to play', !!errs.length);
  } catch (err) {
    b.disabled = false; b.textContent = 'Try again';
    $('#splashNote').textContent = `The audio engine couldn't start: ${err.message}`;
  }
}
$('#startBtn').addEventListener('click', () => start());
$('#startSongs').addEventListener('click', () => start('songs'));
$('#startTour').addEventListener('click', () => start('tour'));

// ---------------- narrow screens: browser drawer ----------------
{
  const t = document.createElement('button');
  t.className = 'ibtn bToggle'; t.setAttribute('aria-label', 'Sounds'); t.title = 'Sounds';
  t.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
  t.onclick = () => document.body.classList.toggle('browser-open');
  $('#top').prepend(t);
  $('#main').addEventListener('pointerdown', () => document.body.classList.remove('browser-open'));
}

openTab('rack');
paintTransport();
requestAnimationFrame(frame);
addEventListener('resize', () => openTab(tab));

// Handle for the browser console: ostinato.state, ostinato.engine
window.ostinato = { state, engine, perf };
