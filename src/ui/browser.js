// Sample browser: built-in kit, synth presets, free online libraries, Freesound and the user's own files.
import { BUILTIN, REPOS, SYNTHS, loadRepo, freesound, local, addLocalFiles, real, loadRealInstruments, REAL_CREDIT } from '../library.js';
import { audition, auditionStop, loadSample, engine } from '../audio.js';
import { state, emit, on } from '../state.js';
import { $, esc, fitCanvas, drawPeaks, drag, toast } from './widgets.js';
import * as A from '../actions.js';
import { loadCatalogue, addWamInstrument, addMasterFx, addWamByUrl, loadFaustCatalogue } from '../wam.js';

const open = new Set(['real', 'builtin', 'synths', 'local']);
const loaded = new Map(); // repo id -> folders
const loading = new Set();
const errors = new Map();
let fsResults = null, fsBusy = false, fsErr = '';
let selKey = null;
let wamList = null, wamBusy = false, wamErr = '';
let faustList = null;
let query = '';
let tree;

const ICON = {
  folder: '<svg viewBox="0 0 16 16"><path d="M1.5 4.5a1 1 0 011-1h3.2l1.5 1.5h6.3a1 1 0 011 1v6.5a1 1 0 01-1 1h-11a1 1 0 01-1-1z" fill="none" stroke="#7e8189" stroke-width="1.3"/></svg>',
  globe: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="#7e8189" stroke-width="1.3"/><path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12" fill="none" stroke="#7e8189" stroke-width="1.1"/></svg>',
  keys: '<svg viewBox="0 0 16 16"><rect x="1.5" y="3" width="13" height="10" rx="1.5" fill="none" stroke="#7e8189" stroke-width="1.3"/><path d="M5 3v6M8 3v6M11 3v6" stroke="#7e8189" stroke-width="1.6"/></svg>',
  wave: '<svg viewBox="0 0 16 16"><path d="M1 8h2l1.5-4 2 8 2-10 2 9 1.5-5H15" fill="none" stroke="#ff6a3d" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  user: '<svg viewBox="0 0 16 16"><path d="M2.5 13.5V5a1 1 0 011-1h3l1.5 1.5h4.5a1 1 0 011 1v7" fill="none" stroke="#7e8189" stroke-width="1.3"/><path d="M8 8v4M6 10h4" stroke="#7e8189" stroke-width="1.3"/></svg>',
};

export function mountBrowser() {
  tree = $('#bTree');
  const search = $('#bSearch');
  search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); render(); });
  search.addEventListener('keydown', (e) => e.stopPropagation());
  tree.addEventListener('click', onClick);
  tree.addEventListener('dragstart', onDragStart);
  tree.addEventListener('dragend', () => { setTimeout(() => { drag.item = null; }, 0); });
  tree.addEventListener('keydown', onKey);
  on('localFiles', render);
  loadRealInstruments().then(render);
  loadFaustCatalogue().then((l) => { faustList = l; open.add('faust'); render(); }).catch(() => {});
  render();
  new ResizeObserver(() => drawPreview()).observe($('#bWave'));
}

function row({ id, name, count, depth = 0, isOpen, kind = 'folder', icon, extra = '', draggable = false, data = '' }) {
  return `<div class="b-row ${kind} ${isOpen ? 'open' : ''} ${selKey && data.includes(`data-key="${esc(selKey)}"`) ? 'sel' : ''}" role="treeitem" tabindex="-1" data-id="${esc(id || '')}" ${data} ${draggable ? 'draggable="true"' : ''} style="padding-left:${8 + depth * 12}px">
    ${kind === 'file' || kind === 'inst' ? '' : `<span class="tw">▶</span>`}
    <span class="ico">${icon || ''}</span><span class="nm">${esc(name)}</span>${count != null ? `<span class="ct">${count}</span>` : ''}${extra}</div>`;
}

const fileRow = (it, depth, color) => row({ name: it.name, depth, kind: 'file', draggable: true, data: `data-key="${esc(it.key)}" data-name="${esc(it.name)}" style="--sw:${color || '#7e8189'}"`, extra: it.meta ? `<span class="ct">${esc(it.meta)}</span>` : '' });

function folderBlock(f, depth, path) {
  const id = path + '/' + f.id;
  const isOpen = open.has(id) || !!query;
  let html = '';
  if (f.zones) {
    html += row({ id, name: f.name, count: `${f.zones.length} keys`, depth, isOpen, kind: 'inst', icon: ICON.keys, draggable: true, data: `data-inst="${esc(id)}"` });
  } else html += row({ id, name: f.name, count: f.children ? f.children.length : f.items.length, depth, isOpen, icon: ICON.folder });
  if (isOpen && !f.zones) {
    html += `<div class="b-kids">`;
    if (f.children) for (const c of f.children) html += folderBlock(c, depth + 1, id);
    else for (const it of f.items) html += fileRow(it, depth + 1);
    html += `</div>`;
  }
  return html;
}

const instIndex = new Map();
function indexInst(f, path) {
  const id = path + '/' + f.id;
  if (f.zones) instIndex.set(id, f);
  if (f.children) for (const c of f.children) indexInst(c, id);
}

function matches(f) {
  if (!query) return f;
  const q = query;
  if (f.name.toLowerCase().includes(q)) return f;
  if (f.children) { const k = f.children.map(matches).filter(Boolean); return k.length ? { ...f, children: k } : null; }
  const items = f.items.filter((i) => i.name.toLowerCase().includes(q));
  return items.length ? { ...f, items, zones: null } : null;
}

function render() {
  let html = '';
  instIndex.clear();
  // built-in kit
  const kitItems = BUILTIN.filter((i) => !query || i.name.toLowerCase().includes(query));
  if (kitItems.length) {
    html += `<div class="b-src">${row({ id: 'builtin', name: 'Built-in kit', count: BUILTIN.length, isOpen: open.has('builtin') || !!query, icon: ICON.wave })}`;
    if (open.has('builtin') || query) html += `<div class="b-kids">${kitItems.map((i) => fileRow(i, 1, '#ff6a3d')).join('')}</div>`;
    html += `</div>`;
  }
  const syn = SYNTHS.filter((s) => !query || s.name.toLowerCase().includes(query));
  if (syn.length) {
    html += `<div class="b-src">${row({ id: 'synths', name: 'Synth presets', count: SYNTHS.length, isOpen: open.has('synths') || !!query, icon: ICON.keys })}`;
    if (open.has('synths') || query) html += `<div class="b-kids">${syn.map((s) => row({ name: s.name, depth: 1, kind: 'inst', icon: ICON.keys, draggable: true, data: `data-synth="${esc(s.synth)}"` })).join('')}</div>`;
    html += `</div>`;
  }
  // recorded instruments
  const reals = [...real.values()].filter((r) => !query || r.name.toLowerCase().includes(query));
  if (reals.length) {
    html += `<div class="b-src">${row({ id: 'real', name: 'Recorded instruments', count: real.size, isOpen: open.has('real') || !!query, icon: ICON.keys })}`;
    if (open.has('real') || query) {
      if (!query) html += `<div class="b-blurb">${esc(REAL_CREDIT)}. Click to add one as a channel.</div>`;
      html += `<div class="b-kids">${reals.map((r) => { instIndex.set('real/' + r.id, r); return row({ name: r.name, depth: 1, kind: 'inst', icon: ICON.keys, draggable: true, count: `${r.zones.length} notes`, data: `data-inst="real/${esc(r.id)}"` }); }).join('')}</div>`;
    }
    html += `</div>`;
  }
  // local
  html += `<div class="b-src">${row({ id: 'local', name: 'My sounds', count: local.folders.reduce((a, f) => a + f.items.length, 0) || null, isOpen: open.has('local'), icon: ICON.user })}`;
  if (open.has('local')) {
    html += `<div class="b-actions"><button class="chip" data-act="dir">Add folder</button><button class="chip" data-act="files">Add files</button></div>`;
    if (!local.folders.length) html += `<div class="b-blurb">Your own samples stay on this device. Drop audio files anywhere on the studio to add them.</div>`;
    html += `<div class="b-kids">${local.folders.map((f) => matches(f)).filter(Boolean).map((f) => folderBlock(f, 1, 'local')).join('')}</div>`;
  }
  html += `</div>`;
  // online repositories
  for (const r of REPOS) {
    const isOpen = open.has(r.id);
    const folders = loaded.get(r.id);
    const extra = loading.has(r.id) ? '<span class="spin"></span>' : '';
    const filtered = folders && (query ? folders.map(matches).filter(Boolean) : folders);
    if (query && folders && !filtered.length) continue;
    html += `<div class="b-src">${row({ id: r.id, name: r.name, count: folders ? folders.length : null, isOpen: isOpen || (!!query && !!folders), icon: ICON.globe, extra })}`;
    if (isOpen && !query) html += `<div class="b-blurb">${esc(r.blurb)} · <a href="${esc(r.home)}" target="_blank" rel="noopener">source</a></div>`;
    if (errors.has(r.id)) html += `<div class="b-note b-err">${esc(errors.get(r.id))}</div>`;
    if ((isOpen || query) && filtered) {
      for (const f of filtered) indexInst(f, r.id);
      html += `<div class="b-kids">${filtered.map((f) => folderBlock(f, 1, r.id)).join('')}</div>`;
    }
    html += `</div>`;
  }
  // Faust: effects and physical-model instruments built into the app
  if (faustList) {
    const fl = faustList.filter((p) => !query || p.name.toLowerCase().includes(query));
    if (fl.length) {
      html += `<div class="b-src">${row({ id: 'faust', name: 'Faust instruments and effects', count: faustList.length, isOpen: open.has('faust') || !!query, icon: ICON.keys })}`;
      if (open.has('faust') || query) {
        if (!query) html += `<div class="b-blurb">Compiled from <a href="https://faust.grame.fr" target="_blank" rel="noopener">Faust</a> into the app. Instruments become channels; effects go on the master bus.</div>`;
        for (const [kind, label] of [['Instrument', 'Physical-model instruments'], ['Effect', 'Effects']]) {
          const items = fl.filter((p) => p.kind === kind);
          if (!items.length) continue;
          html += `<div class="b-kids">${row({ id: 'faust/' + kind, name: label, count: items.length, depth: 1, isOpen: open.has('faust/' + kind) || !!query, icon: ICON.folder })}`;
          if (open.has('faust/' + kind) || query) html += `<div class="b-kids">${items.map((p) => row({ name: p.name, depth: 2, kind: 'inst', icon: ICON.keys, data: `data-faust="${esc(p.id)}" title="${esc(p.description || '')}"` })).join('')}</div>`;
          html += `</div>`;
        }
      }
      html += `</div>`;
    }
  }
  // Web Audio Modules
  html += `<div class="b-src">${row({ id: 'wam', name: 'Web Audio Modules', count: wamList ? wamList.length : null, isOpen: open.has('wam'), icon: ICON.globe, extra: wamBusy ? '<span class="spin"></span>' : '' })}`;
  if (open.has('wam')) {
    html += `<div class="b-blurb">Plugins from the <a href="https://www.webaudiomodules.com/community/" target="_blank" rel="noopener">WAM community</a>. Instruments become channels; effects go on the master bus.</div>`;
    if (wamErr) html += `<div class="b-note b-err">${esc(wamErr)}</div>`;
    if (wamList) {
      for (const [kind, label] of [['Instrument', 'Instruments'], ['Effect', 'Effects']]) {
        const items = wamList.filter((p) => p.kind === kind && (!query || p.name.toLowerCase().includes(query)));
        if (!items.length) continue;
        const gid = 'wam/' + kind;
        html += `<div class="b-kids">${row({ id: gid, name: label, count: items.length, depth: 1, isOpen: open.has(gid) || !!query, icon: ICON.folder })}`;
        if (open.has(gid) || query) html += `<div class="b-kids">${items.map((p) => row({ name: p.name, depth: 2, kind: 'inst', icon: ICON.keys, count: esc((p.category || [])[1] || ''), data: `data-wam="${esc(p.url)}"` })).join('')}</div>`;
        html += `</div>`;
      }
    }
    html += `<div class="b-key"><input id="wamUrl" placeholder="Or paste a plugin's index.js URL" autocomplete="off" spellcheck="false" aria-label="Plugin URL"><button class="chip" data-act="wamurl">Add</button></div>`;
  }
  html += `</div>`;
  // freesound
  html += `<div class="b-src">${row({ id: 'freesound', name: 'Freesound', isOpen: open.has('freesound'), icon: ICON.globe, extra: fsBusy ? '<span class="spin"></span>' : '' })}`;
  if (open.has('freesound')) {
    if (!freesound.token) {
      html += `<div class="b-blurb">Search Freesound's community library. It needs a free API key: <a href="https://freesound.org/apiv2/apply" target="_blank" rel="noopener">get one here</a>, then paste it below. It is kept only in this browser.</div>
        <div class="b-key"><input id="fsKey" placeholder="Freesound API key" autocomplete="off" spellcheck="false" aria-label="Freesound API key"><button class="chip" data-act="fskey">Save</button></div>`;
    } else {
      html += `<div class="b-key"><input id="fsQ" placeholder="Search Freesound, then Enter" value="${esc(query)}" aria-label="Search Freesound"><button class="chip" data-act="fsgo">Go</button></div>`;
      if (fsErr) html += `<div class="b-note b-err">${esc(fsErr)} <button class="chip" data-act="fsreset">Change key</button></div>`;
      if (fsResults) html += fsResults.length ? `<div class="b-kids">${fsResults.map((i) => fileRow(i, 1, '#5cc8ff')).join('')}</div>` : `<div class="b-note">No sounds found.</div>`;
    }
  }
  html += `</div>`;
  tree.innerHTML = html;
  const fsQ = $('#fsQ', tree);
  if (fsQ) fsQ.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fsSearch(fsQ.value); });
  const wu = $('#wamUrl', tree);
  if (wu) wu.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') addByUrl(wu.value); });
  if (open.has('wam') && !wamList && !wamBusy && !wamErr) { wamBusy = true; loadCatalogue().then((l) => { wamList = l; }).catch((e) => { wamErr = `Couldn't load the plugin list (${e.message}).`; }).finally(() => { wamBusy = false; render(); }); }
  const fsKey = $('#fsKey', tree);
  if (fsKey) fsKey.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') saveKey(fsKey.value); });
  // load repos that are open but not loaded
  for (const r of REPOS) if ((open.has(r.id) || query) && !loaded.has(r.id) && !loading.has(r.id) && !errors.has(r.id) && open.has(r.id)) fetchRepo(r);
}

function addByUrl(v) {
  v = v.trim();
  if (!/^https:\/\//.test(v)) { toast("Paste the https:// address of a plugin's index.js", true); return; }
  addWamByUrl(v).then((kind) => emit('openTab', kind === 'effect' ? 'mixer' : 'rack'));
}

function saveKey(v) { v = v.trim(); if (!v) return; freesound.token = v; fsErr = ''; render(); toast('Freesound key saved in this browser'); }

async function fsSearch(q) {
  q = q.trim();
  if (!q) return;
  fsBusy = true; fsErr = ''; render();
  try { fsResults = await freesound.search(q); }
  catch (e) { fsErr = e.message; fsResults = null; }
  fsBusy = false; render();
}

async function fetchRepo(r) {
  loading.add(r.id); render();
  try { loaded.set(r.id, await loadRepo(r)); }
  catch (e) { errors.set(r.id, `Couldn't reach ${r.name} (${e.message}). Check the connection and reopen.`); }
  loading.delete(r.id); render();
}

function onClick(e) {
  const act = e.target.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'dir') $('#dirInput').click();
    if (a === 'files') { state.ui.fileTarget = 'browser'; $('#fileInput').click(); }
    if (a === 'fskey') saveKey($('#fsKey', tree).value);
    if (a === 'fsgo') fsSearch($('#fsQ', tree).value);
    if (a === 'fsreset') { freesound.token = ''; fsErr = ''; render(); }
    if (a === 'wamurl') addByUrl($('#wamUrl', tree).value);
    return;
  }
  const r = e.target.closest('.b-row');
  if (!r) return;
  if (r.dataset.key) { pick(r.dataset.key, r.dataset.name); for (const x of tree.querySelectorAll('.b-row.sel')) x.classList.remove('sel'); r.classList.add('sel'); return; }
  if (r.dataset.faust) {
    const p = faustList.find((x) => x.id === r.dataset.faust);
    if (p && p.kind === 'Instrument') { addWamInstrument(p); emit('openTab', 'rack'); } else if (p) { addMasterFx(p); emit('openTab', 'mixer'); }
    return;
  }
  if (r.dataset.wam) {
    const p = wamList.find((x) => x.url === r.dataset.wam);
    if (p && p.kind === 'Instrument') { addWamInstrument(p); emit('openTab', 'rack'); } else if (p) { addMasterFx(p); emit('openTab', 'mixer'); }
    return;
  }
  if (r.dataset.synth) { A.addSynthChannel(r.dataset.synth); emit('openTab', 'rack'); toast(`Added ${r.dataset.synth}`); return; }
  if (r.dataset.inst) { const f = instIndex.get(r.dataset.inst); if (f) { A.addInstrumentChannel(f); emit('openTab', 'roll'); } return; }
  const id = r.dataset.id;
  if (!id) return;
  if (r.classList.contains('open')) {
    open.delete(id);
    if (errors.has(id)) errors.delete(id);
  } else open.add(id);
  if (errors.has(id) && open.has(id)) errors.delete(id);
  render();
}

async function pick(key, name) {
  selKey = key;
  $('#bName').textContent = name;
  $('#bInfo').textContent = 'loading…';
  drawPreview();
  try {
    const s = await loadSample(key);
    if (selKey !== key) return;
    $('#bInfo').textContent = `${s.dur.toFixed(2)} s`;
    drawPreview();
    audition(key);
    emit('picked', key);
  } catch (err) {
    if (selKey === key) { $('#bInfo').textContent = ''; $('#bName').textContent = `${name}: couldn't load`; }
    toast(`Couldn't load ${name}: ${err.message}`, true);
  }
}

function drawPreview() {
  const cv = $('#bWave');
  const { g, w, h } = fitCanvas(cv);
  g.clearRect(0, 0, w, h);
  const s = selKey && engine.samples.get(selKey);
  if (!s) {
    g.fillStyle = '#2a2d34';
    for (let x = 4; x < w - 4; x += 4) { const v = Math.sin(x * 0.09) * Math.sin(x * 0.023) * (h * 0.28); g.fillRect(x, h / 2 - Math.abs(v), 2, Math.abs(v) * 2 + 1); }
    return;
  }
  drawPeaks(g, s.peaks, 2, 4, w - 4, h - 8, '#ff6a3d');
}

function onDragStart(e) {
  const r = e.target.closest('.b-row');
  if (!r) return;
  if (r.dataset.key) drag.item = { type: 'sample', key: r.dataset.key, name: r.dataset.name };
  else if (r.dataset.synth) drag.item = { type: 'synth', synth: r.dataset.synth, name: r.dataset.synth };
  else if (r.dataset.inst) { const f = instIndex.get(r.dataset.inst); if (f) drag.item = { type: 'inst', folder: f, name: f.name }; }
  if (!drag.item) return;
  e.dataTransfer.effectAllowed = 'copy';
  e.dataTransfer.setData('text/plain', drag.item.name);
  const ghost = document.createElement('div');
  ghost.textContent = drag.item.name;
  ghost.style.cssText = 'position:fixed;top:-100px;padding:6px 12px;border-radius:8px;background:#ff6a3d;color:#1a0d07;font:600 13px Inter Tight,sans-serif';
  document.body.append(ghost);
  e.dataTransfer.setDragImage(ghost, 10, 10);
  setTimeout(() => ghost.remove(), 0);
  if (r.dataset.key) loadSample(r.dataset.key).catch(() => {});
}

function onKey(e) {
  const rows = [...tree.querySelectorAll('.b-row')];
  const i = rows.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); e.stopPropagation();
    const n = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { n.focus(); if (n.dataset.key) n.click(); }
  } else if (e.key === 'Enter' && i >= 0) { e.stopPropagation(); rows[i].click(); }
  else if (e.key === ' ') { e.stopPropagation(); e.preventDefault(); auditionStop(); }
}

export function addFiles(files) {
  const n = addLocalFiles(files);
  if (!n) { toast('No audio files found there.', true); return []; }
  open.add('local');
  for (const f of local.folders) open.add('local/' + f.id);
  render();
  toast(`Added ${n} sound${n === 1 ? '' : 's'} to My sounds`);
  return local.folders.flatMap((f) => f.items).filter((it) => files.includes(it.file));
}
