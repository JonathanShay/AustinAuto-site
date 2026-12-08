// Song library: the user's saved songs and the starter songs, plus saving, opening and the unsaved-changes guard.
import { state, on, emit, replaceProject, exportJson, uid, scheduleSave } from '../state.js';
import { engine, stop, loadProjectSamples } from '../audio.js';
import { STARTERS } from '../starters.js';
import { loadRealInstruments } from '../library.js';
import { captureStates } from '../wam.js';
import * as lib from '../songlib.js';
import { $, $$, esc, toast, menu, modal, fitCanvas, rrect } from './widgets.js';

// What the current project was last saved or loaded as, to tell whether it has unsaved changes.
let baseJson = null;
let overlay = null;
let rows = [];

// Compare songs without engine bookkeeping (mixer slots are assigned when audio starts).
const norm = (json) => (json ? JSON.stringify(JSON.parse(json), (k, v) => (k === 'slot' ? undefined : v)) : null);
export function isDirty() { return norm(exportJson()) !== baseJson; }
export function markClean() { baseJson = norm(exportJson()); emit('dirty'); }

// After an autosave reload, a song linked to the library is clean when it matches its saved copy.
export async function initSongs({ fresh = false } = {}) {
  if (fresh) markClean();
  else if (state.songId) baseJson = norm(await lib.savedJson(state.songId));
  on('history', () => emit('dirty'));
  emit('dirty');
}

const fmtLen = (bars, bpm) => { const s = Math.round((bars * 4 * 60) / bpm); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmtWhen = (ms) => {
  const d = new Date(ms), now = new Date();
  const mins = Math.round((now - d) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const sameDay = d.toDateString() === now.toDateString();
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `today ${t}` : `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })} ${t}`;
};

// ---------- open / save ----------
export async function openProject(data, msg, { songId = null } = {}) {
  stop();
  data = { ...data, songId, masterFx: data.masterFx || [] };
  replaceProject(data);
  state.ui.selCh = state.channels[0]?.id ?? null;
  emit('select'); emit('pattern'); emit('transport');
  markClean();
  if (engine.ready) {
    const errs = await loadProjectSamples();
    if (errs.length) { toast(`${errs.length} sound${errs.length > 1 ? 's' : ''} couldn't load: ${errs[0][1].message}`, true); return; }
  }
  if (msg) toast(msg);
}

export async function saveCurrent({ asNew = false, name } = {}) {
  const nm = (name ?? state.name ?? '').trim() || 'Untitled';
  if (asNew || !state.songId || !rows.some((r) => r.id === state.songId)) {
    rows = await lib.listSongs().catch(() => rows);
  }
  const exists = state.songId && rows.some((r) => r.id === state.songId);
  state.name = nm;
  if (asNew || !exists) state.songId = uid('s');
  await captureStates(); // plugin settings travel with the song
  const json = exportJson();
  try {
    await lib.saveSong({ id: state.songId, name: nm, json });
  } catch (e) { toast(e.message || 'Couldn’t save the song.', true); return false; }
  markClean();
  scheduleSave(); // the autosave must remember which library song this is
  emit('song');
  toast(`Saved “${nm}” to your songs`);
  if (overlay) render();
  return true;
}

// Ctrl+S: save over the library copy, or ask for a name the first time.
export async function quickSave() {
  const known = state.songId && (await lib.savedJson(state.songId));
  if (known) return saveCurrent();
  openSongs({ focusName: true });
}

// Guard before replacing a project that has unsaved edits.
export function guard() {
  if (!isDirty() || !hasContent()) return Promise.resolve(true);
  return new Promise((resolve) => {
    modal(`<h2>Save “${esc(state.name || 'Untitled')}” first?</h2><p>It has changes that aren’t in your songs yet.</p>
      <div class="row"><button class="secondary" id="gC">Cancel</button><button class="secondary" id="gD">Open without saving</button><button class="primary" id="gS">Save and open</button></div>`, (m, close) => {
      $('#gC', m).onclick = () => { close(); resolve(false); };
      $('#gD', m).onclick = () => { close(); resolve(true); };
      $('#gS', m).onclick = async () => { close(); resolve(await saveCurrent()); };
    });
  });
}
const hasContent = () => state.clips.length > 0 || state.patterns.some((p) => Object.keys(p.notes).length);

async function openStarter(st) {
  if (!(await guard())) return;
  close();
  await loadRealInstruments();
  await openProject(st.make(), `Opened ${st.name} · press Space to play`);
}
async function openSaved(row) {
  if (state.songId === row.id && !isDirty()) { close(); return; }
  if (!(await guard())) return;
  try {
    const data = await lib.getSong(row.id);
    close();
    await openProject(data, `Opened ${row.name}`, { songId: row.id });
  } catch (e) { toast(e.message, true); }
}

// ---------- the panel ----------
export function openSongs({ focusName = false } = {}) {
  if (overlay) return;
  overlay = document.createElement('div');
  overlay.className = 'songs-bg';
  overlay.innerHTML = `<section class="songs" role="dialog" aria-modal="true" aria-labelledby="songsTitle">
    <header class="songs-head"><h2 id="songsTitle">Songs</h2><button class="ibtn" id="songsClose" aria-label="Close" title="Close (Esc)">✕</button></header>
    <div class="songs-body">
      <div class="savebar">
        <label for="songName">Current song</label>
        <input id="songName" maxlength="60" autocomplete="off" spellcheck="false">
        <button class="primary small" id="songSave">Save</button>
        <button class="secondary" id="songSaveNew">Save as new</button>
        <span class="savestate" id="saveState"></span>
      </div>
      <h3 class="songs-sec">Your songs <span id="mineCount"></span></h3>
      <div class="song-grid" id="mine"></div>
      <h3 class="songs-sec">Starter songs <span>${STARTERS.length}</span></h3>
      <p class="songs-note">Arrangements made for Austin Auto. The classical melodies are in the public domain. Open one, change anything, and save it as your own.</p>
      <div class="song-grid" id="starters"></div>
    </div>
  </section>`;
  document.body.append(overlay);
  const nameIn = $('#songName', overlay);
  nameIn.value = state.name || 'Untitled';
  nameIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') saveCurrent({ name: nameIn.value }); if (e.key === 'Escape') close(); });
  $('#songSave', overlay).onclick = () => saveCurrent({ name: nameIn.value });
  $('#songSaveNew', overlay).onclick = () => saveCurrent({ name: nameIn.value, asNew: true });
  $('#songsClose', overlay).onclick = close;
  overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', escClose, true);
  render();
  requestAnimationFrame(() => { overlay && overlay.classList.add('on'); (focusName ? nameIn : $('#songsClose', overlay)).focus(); if (focusName) nameIn.select(); });
}

// Esc closes the panel unless a dialog on top of it is open (that dialog takes Esc first).
function escClose(e) { if (e.key === 'Escape' && overlay && !document.querySelector('.modal-bg')) { e.stopPropagation(); close(); } }

export function close() {
  if (!overlay) return;
  document.removeEventListener('keydown', escClose, true);
  const o = overlay;
  overlay = null;
  o.classList.remove('on');
  setTimeout(() => o.remove(), 200);
}
export const songsOpen = () => !!overlay;

async function render() {
  if (!overlay) return;
  const st = $('#saveState', overlay);
  const linked = !!state.songId;
  st.textContent = linked && !isDirty() ? 'All changes saved' : linked ? 'Unsaved changes' : 'Not in your songs yet';
  st.classList.toggle('warn', isDirty() && hasContent());
  // starters
  const sg = $('#starters', overlay);
  sg.innerHTML = STARTERS.map((s, i) => card({ key: `st${i}`, name: s.name, tag: s.genre, line: s.credit, blurb: s.blurb, current: !state.songId && state.name === s.name })).join('');
  STARTERS.forEach((s, i) => {
    const el = $(`[data-key=st${i}]`, sg);
    const d = s.make();
    el.querySelector('.sc-meta').textContent = `${d.bpm} BPM · ${fmtLen(lib.previewOf(d).bars, d.bpm)}`;
    drawThumb(el.querySelector('canvas'), lib.previewOf(d));
    el.querySelector('.open').onclick = () => openStarter(s);
    el.querySelector('canvas').onclick = () => openStarter(s);
  });
  // saved
  const mg = $('#mine', overlay);
  try { rows = await lib.listSongs(); }
  catch (e) { mg.innerHTML = `<p class="songs-empty b-err">${esc(e.message)}</p>`; return; }
  if (!overlay) return;
  $('#mineCount', overlay).textContent = rows.length || '';
  if (!rows.length) {
    mg.innerHTML = `<p class="songs-empty">Songs you save appear here. They stay in this browser; use Download project file in the ⋯ menu to keep a copy elsewhere.</p>`;
    return;
  }
  mg.innerHTML = rows.map((r) => card({ key: r.id, name: r.name, meta: `${r.bpm} BPM · ${fmtLen(r.bars, r.bpm)}`, line: `Saved ${fmtWhen(r.savedAt)}`, mine: true, current: r.id === state.songId })).join('');
  for (const r of rows) {
    const el = $(`[data-key="${CSS.escape(r.id)}"]`, mg);
    drawThumb(el.querySelector('canvas'), { clips: r.preview, bars: r.bars });
    el.querySelector('.open').onclick = () => openSaved(r);
    el.querySelector('canvas').onclick = () => openSaved(r);
    el.querySelector('.more').onclick = (e) => { const b = e.currentTarget.getBoundingClientRect(); songMenu(r, b.right - 200, b.bottom + 4); };
  }
}

function card({ key, name, tag, meta = '', line, blurb, mine, current }) {
  return `<article class="song-card${current ? ' current' : ''}" data-key="${esc(key)}">
    <canvas class="thumb" aria-hidden="true"></canvas>
    <div class="sc-body">
      <div class="sc-title"><h4>${esc(name)}</h4>${tag ? `<span class="tag">${esc(tag)}</span>` : ''}${current ? '<span class="tag now">Open now</span>' : ''}</div>
      <div class="sc-meta">${esc(meta)}</div>
      ${blurb ? `<p class="sc-blurb">${esc(blurb)}</p>` : ''}
      <div class="sc-line">${esc(line)}</div>
    </div>
    <div class="sc-actions"><button class="chip open">Open</button>${mine ? '<button class="ibtn more" aria-label="More actions" title="More">⋯</button>' : ''}</div>
  </article>`;
}

function songMenu(r, x, y) {
  menu(x, y, [
    { label: 'Open', run: () => openSaved(r) },
    { label: 'Rename', run: () => renameDlg(r) },
    { label: 'Duplicate', run: async () => {
      try {
        const data = await lib.getSong(r.id);
        const id = uid('s'), name = `${r.name} copy`;
        await lib.saveSong({ id, name, json: JSON.stringify({ ...data, songId: id, name }) });
        toast(`Duplicated as “${name}”`); render();
      } catch (e) { toast(e.message, true); }
    } },
    '-',
    { label: 'Delete', danger: true, run: () => deleteDlg(r) },
  ]);
}

function renameDlg(r) {
  modal(`<h2>Rename song</h2><input id="rn" value="${esc(r.name)}" maxlength="60" style="width:100%;height:40px;border-radius:9px;background:var(--bg);border:1px solid var(--line2);padding:0 12px;font-size:16px"><div class="row"><button class="secondary" id="c">Cancel</button><button class="primary" id="o">Rename</button></div>`, (m, closeM) => {
    const i = $('#rn', m); i.select();
    const ok = async () => {
      const v = i.value.trim(); if (!v) return;
      closeM();
      try {
        await lib.renameSong(r.id, v);
        if (state.songId === r.id) { const wasClean = !isDirty(); state.name = v; if (wasClean) markClean(); scheduleSave(); emit('song'); }
        render();
      } catch (e) { toast(e.message, true); }
    };
    $('#o', m).onclick = ok; $('#c', m).onclick = closeM; i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(); };
  });
}

function deleteDlg(r) {
  modal(`<h2>Delete “${esc(r.name)}”?</h2><p>It will be removed from this browser. This can’t be undone.</p><div class="row"><button class="secondary" id="c">Keep it</button><button class="primary danger" id="o">Delete</button></div>`, (m, closeM) => {
    $('#c', m).onclick = closeM;
    $('#o', m).onclick = async () => {
      closeM();
      try {
        await lib.deleteSong(r.id);
        if (state.songId === r.id) { state.songId = null; baseJson = null; scheduleSave(); emit('dirty'); }
        toast(`Deleted “${r.name}”`); render();
      } catch (e) { toast(e.message, true); }
    };
  });
}

function drawThumb(cv, { clips, bars }) {
  requestAnimationFrame(() => {
    const { g, w, h } = fitCanvas(cv);
    g.fillStyle = '#0e0f12'; g.fillRect(0, 0, w, h);
    const tracks = Math.max(4, ...clips.map((c) => c[0] + 1));
    const rowH = (h - 12) / tracks, sx = (w - 16) / Math.max(bars, 8);
    g.fillStyle = '#1b1d22';
    for (let b = 0; b <= Math.max(bars, 8); b += 4) g.fillRect(8 + b * sx, 6, 1, h - 12);
    for (const [t, s, l, col] of clips) {
      g.fillStyle = col;
      g.globalAlpha = 0.9;
      rrect(g, 8 + s * sx + 0.5, 6 + t * rowH + 1, Math.max(2, l * sx - 1.5), Math.max(2, rowH - 2), Math.min(3, rowH / 3));
      g.fill();
    }
    g.globalAlpha = 1;
  });
}

let dirtyQueued = false;
on('dirty', () => {
  if (dirtyQueued) return;
  dirtyQueued = true;
  requestAnimationFrame(paintSongBtn);
});
function paintSongBtn() {
  dirtyQueued = false;
  const b = $('#songBtn');
  if (!b) return;
  $('.sn', b).textContent = state.name || 'Untitled';
  b.classList.toggle('unsaved', isDirty() && hasContent());
  b.title = `${state.name || 'Untitled'}${isDirty() && hasContent() ? ' · unsaved changes' : ''} · open Songs`;
}
on('song', () => emit('dirty'));
on('fellBack', (names) => toast(`Recorded instruments unavailable (offline?): ${names.join(', ')} use built-in synths instead`));
