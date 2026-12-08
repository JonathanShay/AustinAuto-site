// Playlist: the song arrangement. Pattern clips and audio clips on tracks, drawn on one canvas.
import { state, on, emit, snap, pushUndo, commit, patById, chById, uid, BAR, STEP, curPattern, loopBounds } from '../state.js';
import { Playhead } from './playhead.js';
import { engine, currentTick, seek, loadSample } from '../audio.js';
import * as A from '../actions.js';
import { $, fitCanvas, rrect, clamp, drawPeaks, menu, modal, esc, drag as dnd, toast } from './widgets.js';

const HW = 150, RH = 30, TH = 56;
let cv, dirty = true;
let ppt = 0.25, sx = 0, sy = 0;
let sel = new Set();
let drag = null;
let hoverClip = null;
let dropHint = null;

export const markDirty = () => { dirty = true; };

let playhead = null;
export function mountPlaylist(canvas) {
  cv = canvas;
  playhead = new Playhead(cv.parentElement, 'tri');
  new ResizeObserver(markDirty).observe(cv);
  on('song', () => { for (const id of sel) if (!state.clips.some((c) => c.id === id)) sel.delete(id); dirty = true; });
  on('channels', markDirty); on('pattern', markDirty); on('sampleLoaded', markDirty);
  cv.addEventListener('pointerdown', down);
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('dblclick', dbl);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('wheel', wheel, { passive: false });
  cv.addEventListener('keydown', keys);
  cv.addEventListener('dragover', (e) => {
    if (!dnd.item && !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    const h = hit(e);
    dropHint = h.zone === 'grid' ? { track: h.track, t: snapT(h.t) } : null;
    dirty = true;
  });
  cv.addEventListener('dragleave', () => { dropHint = null; dirty = true; });
  cv.addEventListener('drop', (e) => {
    e.preventDefault();
    const h = hit(e);
    dropHint = null; dirty = true;
    const track = Math.max(0, h.track), t = Math.max(0, snapT(h.t));
    if (dnd.item) {
      const it = dnd.item; dnd.item = null;
      if (it.type === 'sample') A.dropAudioClip(it, track, t);
      else A.addFromDrag(it);
      return;
    }
    if (e.dataTransfer.files.length) emit('filesDropped', { files: [...e.dataTransfer.files], target: 'playlist', track, t });
  });
  // initial tracks
  if (state.tracks.length < 10) { A.ensureTracks(10); }
}

const tx = (t) => HW + t * ppt - sx;
const xt = (x) => (x - HW + sx) / ppt;
const trackY = (i) => RH + i * TH - sy;
const snapUnit = () => (ppt * BAR < 90 ? BAR : ppt * state.ppq < 40 ? state.ppq : STEP * 2);
const snapT = (t) => { const s = snapUnit(); return Math.round(t / s) * s; };
const snapFloor = (t) => { const s = snapUnit(); return Math.floor(t / s) * s; };
const trackIndex = (id) => state.tracks.findIndex((t) => t.id === id);

function hit(e) {
  const r = cv.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  const zone = y < RH ? (x < HW ? 'corner' : 'ruler') : x < HW ? 'head' : 'grid';
  const track = Math.floor((y - RH + sy) / TH);
  const t = xt(x);
  let clip = null, edge = null;
  if (zone === 'grid') {
    const tr = state.tracks[track];
    if (tr) {
      for (let i = state.clips.length - 1; i >= 0; i--) {
        const c = state.clips[i];
        if (c.track !== tr.id || t < c.start || t >= c.start + c.len) continue;
        clip = c;
        const x0 = tx(c.start), x1 = tx(c.start + c.len);
        edge = x1 - x < Math.min(10, (x1 - x0) / 3) ? 'r' : x - x0 < Math.min(8, (x1 - x0) / 4) ? 'l' : null;
        break;
      }
    }
  }
  return { x, y, zone, track, t, clip, edge };
}

function clipLabel(c) {
  if (c.kind === 'audio') return chById(c.ch)?.name || 'Audio';
  return patById(c.pat)?.name || 'Pattern';
}
function clipColor(c) { return c.kind === 'audio' ? chById(c.ch)?.color || '#8fb3ff' : patById(c.pat)?.color || '#ff7a59'; }

function down(e) {
  cv.focus({ preventScroll: true });
  const h = hit(e);
  cv.setPointerCapture(e.pointerId);
  const tool = state.ui.plTool || 'draw';
  if (h.zone === 'ruler') { drag = { type: 'ruler', x0: h.x, t0: h.t }; return; }
  if (h.zone === 'head') {
    const tr = state.tracks[h.track];
    if (!tr) return;
    if (h.x > HW - 34) commit(tr.mute ? 'Unmute track' : 'Mute track', () => { tr.mute = !tr.mute; });
    else if (e.button === 2) trackMenu(tr, e.clientX, e.clientY);
    return;
  }
  if (h.zone !== 'grid' || h.track < 0) return;
  const before = snap();
  if (e.button === 2 || (e.altKey && tool !== 'select')) {
    if (h.clip) clipMenu(h.clip, e.clientX, e.clientY);
    return;
  }
  if (tool === 'slice') {
    if (h.clip) sliceClip(h.clip, snapT(h.t));
    return;
  }
  if (h.clip) {
    if (!sel.has(h.clip.id)) { if (!e.shiftKey || tool === 'draw') sel.clear(); sel.add(h.clip.id); }
    let clips = state.clips.filter((c) => sel.has(c.id));
    if (e.shiftKey && tool === 'draw' && !h.edge) {
      // shift-drag duplicates
      clips = clips.map((c) => ({ ...c, id: uid('k') }));
      state.clips.push(...clips);
      sel = new Set(clips.map((c) => c.id));
    }
    if (h.edge) drag = { type: h.edge === 'r' ? 'resize' : 'trim', before, t0: h.t, orig: clips.map((c) => [c, c.start, c.len, c.off || 0]) };
    else drag = { type: 'move', before, t0: h.t, tr0: h.track, orig: clips.map((c) => [c, c.start, trackIndex(c.track)]) };
    if (h.clip.kind === 'pattern' && state.pattern !== h.clip.pat) A.selectPattern(h.clip.pat);
    dirty = true;
    return;
  }
  if (tool === 'select') { drag = { type: 'marquee', x0: h.x, y0: h.y, x1: h.x, y1: h.y, add: e.shiftKey }; if (!e.shiftKey) sel.clear(); return; }
  // draw: paint the current pattern
  const p = curPattern();
  if (!p) return;
  A.ensureTracks(h.track + 2);
  const c = { id: uid('k'), kind: 'pattern', pat: p.id, track: state.tracks[h.track].id, start: Math.max(0, snapFloor(h.t)), len: p.len, off: 0 };
  state.clips.push(c);
  sel = new Set([c.id]);
  if (state.mode !== 'song') { state.mode = 'song'; emit('transport'); }
  emit('song');
  drag = { type: 'move', before, t0: h.t, tr0: h.track, orig: [[c, c.start, h.track]], created: true };
}

function move(e) {
  const h = hit(e);
  if (!drag) {
    const tool = state.ui.plTool || 'draw';
    cv.style.cursor = h.zone === 'ruler' ? 'text' : h.zone === 'head' ? 'pointer' : h.clip ? (h.edge ? 'ew-resize' : tool === 'slice' ? 'col-resize' : 'grab') : tool === 'select' ? 'crosshair' : 'copy';
    if (hoverClip !== h.clip) { hoverClip = h.clip; dirty = true; }
    return;
  }
  if (drag.type === 'ruler') { drag.t1 = h.t; dirty = true; return; }
  if (drag.type === 'marquee') { drag.x1 = h.x; drag.y1 = h.y; dirty = true; return; }
  if (drag.type === 'move') {
    const dt = snapT(h.t - drag.t0);
    const dtr = h.track - drag.tr0;
    const minStart = Math.min(...drag.orig.map((o) => o[1]));
    const minTr = Math.min(...drag.orig.map((o) => o[2]));
    const ddt = Math.max(dt, -minStart), ddtr = Math.max(dtr, -minTr);
    A.ensureTracks(Math.max(...drag.orig.map((o) => o[2])) + ddtr + 2);
    for (const [c, s, tr] of drag.orig) { c.start = s + ddt; c.track = state.tracks[tr + ddtr].id; }
    emit('song');
  } else if (drag.type === 'resize') {
    const dd = snapT(h.t - drag.t0);
    for (const [c, , len] of drag.orig) c.len = Math.max(STEP, len + dd);
    emit('song');
  } else if (drag.type === 'trim') {
    const dd = snapT(h.t - drag.t0);
    for (const [c, s, len, off] of drag.orig) {
      const d = clamp(dd, -Math.min(s, off), len - STEP);
      c.start = s + d; c.len = len - d; c.off = off + d;
    }
    emit('song');
  }
}

function up() {
  if (!drag) return;
  if (drag.type === 'ruler') {
    const t0 = Math.max(0, drag.t0), t1 = drag.t1 == null ? null : Math.max(0, drag.t1);
    if (t1 != null && Math.abs(tx(t1) - tx(t0)) > 6) {
      const a = snapT(Math.min(t0, t1)), b = snapT(Math.max(t0, t1));
      if (b > a) commit('Loop region', () => { state.loop = { on: true, start: a, end: b }; state.mode = 'song'; });
      emit('transport');
    } else {
      if (state.mode !== 'song') commit('Song mode', () => { state.mode = 'song'; });
      emit('transport');
      seek(snapFloor(t0));
    }
  } else if (drag.type === 'marquee') {
    const x0 = Math.min(drag.x0, drag.x1), x1 = Math.max(drag.x0, drag.x1), y0 = Math.min(drag.y0, drag.y1), y1 = Math.max(drag.y0, drag.y1);
    for (const c of state.clips) {
      const i = trackIndex(c.track);
      if (tx(c.start + c.len) > x0 && tx(c.start) < x1 && trackY(i) + TH > y0 && trackY(i) < y1) sel.add(c.id);
    }
  } else if (drag.before) pushUndo(drag.created ? 'Add clip' : drag.type === 'move' ? 'Move clips' : 'Resize clips', drag.before);
  drag = null; dirty = true;
}

function dbl(e) {
  const h = hit(e);
  if (h.zone === 'head') { const tr = state.tracks[h.track]; if (tr && h.x < HW - 34) renameTrack(tr); return; }
  if (h.clip && h.clip.kind === 'pattern') { A.selectPattern(h.clip.pat); emit('openTab', 'rack'); }
  else if (h.clip && h.clip.kind === 'audio') { A.selectChannel(h.clip.ch); emit('openTab', 'rack'); }
}

function sliceClip(c, t) {
  if (t <= c.start || t >= c.start + c.len) return;
  commit('Slice clip', () => {
    const d = t - c.start;
    const n = { ...c, id: uid('k'), start: t, len: c.len - d, off: (c.off || 0) + d };
    c.len = d;
    state.clips.push(n);
  });
}

function deleteSel() {
  if (!sel.size) return;
  commit('Delete clips', () => { state.clips = state.clips.filter((c) => !sel.has(c.id)); });
  sel.clear();
}

function clipMenu(c, x, y) {
  if (!sel.has(c.id)) { sel = new Set([c.id]); dirty = true; }
  const items = [];
  if (c.kind === 'pattern') {
    items.push({ label: 'Edit pattern', run: () => { A.selectPattern(c.pat); emit('openTab', 'rack'); } });
    items.push({ label: 'Make unique', run: () => {
      const p = patById(c.pat);
      commit('Make unique', () => { const n = { ...structuredClone(p), id: uid('p'), name: p.name + ' v2' }; state.patterns.push(n); c.pat = n.id; state.pattern = n.id; });
    } });
  }
  items.push({ label: 'Duplicate after', run: () => commit('Duplicate clip', () => { state.clips.push({ ...c, id: uid('k'), start: c.start + c.len }); }) });
  items.push('-', { label: sel.size > 1 ? `Delete ${sel.size} clips` : 'Delete clip', kbd: 'Del', danger: true, run: deleteSel });
  menu(x, y, items);
}

function trackMenu(tr, x, y) {
  menu(x, y, [
    { label: 'Rename track', run: () => renameTrack(tr) },
    { label: tr.mute ? 'Unmute' : 'Mute', run: () => commit('Mute track', () => { tr.mute = !tr.mute; }) },
    { label: 'Clear track', danger: true, run: () => commit('Clear track', () => { state.clips = state.clips.filter((c) => c.track !== tr.id); }) },
  ]);
}

function renameTrack(tr) {
  modal(`<h2>Rename track</h2><input id="rt" value="${esc(tr.name)}" style="width:100%;height:40px;border-radius:9px;background:var(--bg);border:1px solid var(--line2);padding:0 12px;font-size:16px"><div class="row"><button class="secondary" id="c">Cancel</button><button class="primary" id="o">Rename</button></div>`, (m, close) => {
    const i = $('#rt', m); i.select();
    const ok = () => { const v = i.value.trim(); if (v) commit('Rename track', () => { tr.name = v.slice(0, 32); }); close(); };
    $('#o', m).onclick = ok; $('#c', m).onclick = close; i.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  });
}

function wheel(e) {
  e.preventDefault();
  const r = cv.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - r.left, e.deltaY < 0 ? 1.15 : 1 / 1.15);
  else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) sx = Math.max(0, sx + (e.deltaX || e.deltaY));
  else sy = clamp(sy + e.deltaY, 0, Math.max(0, state.tracks.length * TH - (r.height - RH)));
  dirty = true;
}
export function zoomAt(x, f) {
  const t = xt(x);
  ppt = clamp(ppt * f, 0.03, 2);
  sx = Math.max(0, t * ppt - (x - HW));
  dirty = true;
}
// Screen rectangle of a track/bar range, for the guided tour.
export function cellRect(track, startBar, bars = 1) {
  const r = cv.getBoundingClientRect();
  return { left: r.left + tx(startBar * BAR), top: r.top + trackY(track), width: bars * BAR * ppt, height: TH };
}
export function scrollPlaylistHome() { sx = 0; sy = 0; dirty = true; }

export function zoomCentre(f) { zoomAt(HW + (cv.clientWidth - HW) / 2, f); }

function keys(e) {
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); e.stopPropagation(); deleteSel(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); sel = new Set(state.clips.map((c) => c.id)); dirty = true; }
}

// ---------- drawing ----------
const notePreviewCache = new WeakMap();
function patternPreview(p) {
  let pv = notePreviewCache.get(p.notes);
  if (pv) return pv;
  const lanes = state.channels.filter((c) => p.notes[c.id]?.length);
  pv = lanes.map((c) => {
    const ns = p.notes[c.id];
    let lo = 127, hi = 0;
    for (const n of ns) { lo = Math.min(lo, n.k); hi = Math.max(hi, n.k); }
    return { color: c.color, notes: ns, lo, hi };
  });
  notePreviewCache.set(p.notes, pv);
  return pv;
}
on('song', () => { /* patterns mutate in place: drop cached previews */ for (const p of state.patterns) notePreviewCache.delete(p.notes); });

// Everything except the playhead is drawn into a cached layer; during playback each frame is one blit
// plus the playhead, so the cost no longer grows with the number of clips and notes on screen.
const layer = document.createElement('canvas');
const lg = layer.getContext('2d');
export function drawPlaylist() {
  if (!cv) return;
  const showPh = state.mode === 'song';
  const w = cv.clientWidth;
  // follow the playhead a page at a time
  if (engine.playing && showPh && !drag) {
    const x = tx(currentTick());
    if (x > w - 40 || x < HW) { sx = Math.max(0, currentTick() * ppt - (w - HW) * 0.1); dirty = true; }
  }
  // the canvas only redraws when something changed; the playhead is a compositor layer
  if (dirty || drag || cv.width !== Math.round(w * Math.min(window.devicePixelRatio || 1, 2))) {
    const { g, h, dpr } = fitCanvas(cv);
    if (layer.width !== cv.width || layer.height !== cv.height) { layer.width = cv.width; layer.height = cv.height; }
    lg.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStatic(lg, w, h);
    dirty = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(layer, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const [lo, hi] = loopBounds();
  playhead.place(HW, RH - 12, 0, 0);
  playhead.update({ show: showPh, x: (t) => t * ppt - sx, lo, hi });
}

function drawStatic(g, w, h) {
  g.fillStyle = '#121316'; g.fillRect(0, 0, w, h);
  const t0 = xt(HW), t1 = xt(w);

  // tracks background
  g.save(); g.beginPath(); g.rect(HW, RH, w - HW, h - RH); g.clip();
  for (let i = 0; i < state.tracks.length; i++) {
    const y = trackY(i);
    if (y > h || y + TH < RH) continue;
    g.fillStyle = i % 2 ? '#15161a' : '#17181c';
    g.fillRect(HW, y, w - HW, TH);
    g.fillStyle = '#1f2126'; g.fillRect(HW, y + TH - 1, w - HW, 1);
  }
  // grid
  const beatPx = state.ppq * ppt;
  for (let t = Math.floor(Math.max(0, t0) / state.ppq) * state.ppq; t <= t1; t += state.ppq) {
    const isBar = t % BAR === 0;
    if (!isBar && beatPx < 14) continue;
    if (isBar && BAR * ppt < 18 && (t / BAR) % 4) continue;
    g.fillStyle = isBar ? '#2c2f36' : '#1d1f24';
    g.fillRect(Math.round(tx(t)), RH, 1, h - RH);
  }
  // loop region
  if (state.loop.on) {
    g.fillStyle = 'rgba(255,106,61,.05)';
    g.fillRect(tx(state.loop.start), RH, (state.loop.end - state.loop.start) * ppt, h - RH);
  }
  // clips
  for (const c of state.clips) {
    const i = trackIndex(c.track);
    const x = tx(c.start), cw = c.len * ppt, y = trackY(i);
    if (i < 0 || x > w || x + cw < HW || y > h || y + TH < RH) continue;
    drawClip(g, c, x, y + 2, cw, TH - 4, w);
  }
  // drop hint
  if (dropHint && dropHint.track >= 0) {
    g.strokeStyle = '#ff6a3d'; g.setLineDash([5, 4]); g.lineWidth = 1.5;
    rrect(g, tx(dropHint.t) + 0.5, trackY(dropHint.track) + 2.5, Math.max(60, BAR * ppt), TH - 5, 6); g.stroke();
    g.setLineDash([]);
  }
  if (drag && drag.type === 'marquee') {
    g.fillStyle = 'rgba(255,106,61,.1)'; g.strokeStyle = 'rgba(255,106,61,.8)'; g.lineWidth = 1;
    const x = Math.min(drag.x0, drag.x1), y = Math.min(drag.y0, drag.y1);
    g.fillRect(x, y, Math.abs(drag.x1 - drag.x0), Math.abs(drag.y1 - drag.y0));
    g.strokeRect(x + 0.5, y + 0.5, Math.abs(drag.x1 - drag.x0), Math.abs(drag.y1 - drag.y0));
  }
  // empty state
  if (!state.clips.length) {
    g.fillStyle = 'rgba(185,180,171,.6)'; g.font = '15px Inter Tight, sans-serif';
    g.fillText('Click a track to paint the current pattern, or drag a sound here for an audio clip.', HW + 20, RH + TH / 2 + 5);
  }
  g.restore();

  // track headers
  g.save(); g.beginPath(); g.rect(0, RH, HW, h - RH); g.clip();
  for (let i = 0; i < state.tracks.length; i++) {
    const tr = state.tracks[i];
    const y = trackY(i);
    if (y > h || y + TH < RH) continue;
    g.fillStyle = '#1a1c20'; g.fillRect(0, y, HW, TH);
    g.fillStyle = '#24272d'; g.fillRect(0, y + TH - 1, HW, 1);
    g.fillStyle = tr.mute ? '#5a5e66' : '#d4cfc6'; g.font = '600 13px Inter Tight, sans-serif';
    g.fillText(tr.name.length > 15 ? tr.name.slice(0, 14) + '…' : tr.name, 14, y + TH / 2 + 4.5);
    // mute LED
    g.beginPath(); g.arc(HW - 18, y + TH / 2, 6, 0, Math.PI * 2);
    g.fillStyle = tr.mute ? '#2a2d33' : '#7bd88f'; g.fill();
    if (!tr.mute) { g.fillStyle = 'rgba(123,216,143,.25)'; g.beginPath(); g.arc(HW - 18, y + TH / 2, 9, 0, Math.PI * 2); g.fill(); }
  }
  g.restore();
  g.fillStyle = '#2a2d34'; g.fillRect(HW - 1, RH, 1, h - RH);

  // ruler
  g.fillStyle = '#16171b'; g.fillRect(0, 0, w, RH);
  g.fillStyle = '#2a2d34'; g.fillRect(0, RH - 1, w, 1);
  if (state.loop.on) {
    const lx = tx(state.loop.start), lw = (state.loop.end - state.loop.start) * ppt;
    g.fillStyle = 'rgba(255,106,61,.28)'; rrect(g, lx, 4, lw, RH - 9, 4); g.fill();
    g.fillStyle = '#ff6a3d'; g.fillRect(lx, 4, 2, RH - 9); g.fillRect(lx + lw - 2, 4, 2, RH - 9);
  }
  if (drag && drag.type === 'ruler' && drag.t1 != null) {
    g.fillStyle = 'rgba(255,106,61,.25)';
    const a = tx(Math.min(drag.t0, drag.t1)); g.fillRect(a, 4, Math.abs(drag.t1 - drag.t0) * ppt, RH - 9);
  }
  g.font = '500 11px Geist Mono, monospace';
  const every = BAR * ppt < 26 ? 4 : BAR * ppt < 50 ? 2 : 1;
  for (let b = Math.max(0, Math.floor(t0 / BAR)); b * BAR <= t1; b++) {
    if (b % every) continue;
    const x = tx(b * BAR);
    if (x < HW - 1) continue;
    g.fillStyle = '#3a3e47'; g.fillRect(x, 18, 1, RH - 19);
    g.fillStyle = '#b9b4ab'; g.fillText(String(b + 1), x + 4, 16);
  }
  g.fillStyle = '#16171b'; g.fillRect(0, 0, HW, RH);
  g.fillStyle = '#7e8189'; g.font = '12px Inter Tight, sans-serif';
  g.fillText(state.mode === 'song' ? 'Song' : 'Pattern mode', 14, 19);

}

function drawClip(g, c, x, y, cw, ch, W) {
  const col = clipColor(c);
  const selected = sel.has(c.id);
  const tr = state.tracks.find((t) => t.id === c.track);
  g.save();
  g.globalAlpha = tr && tr.mute ? 0.35 : 1;
  rrect(g, x + 0.5, y, Math.max(3, cw - 1), ch, 6);
  g.fillStyle = mix(col, '#17181c', 0.72); g.fill();
  g.save(); g.clip();
  // header band
  g.fillStyle = mix(col, '#17181c', 0.2); g.fillRect(x, y, cw, 17);
  const bodyY = y + 19, bodyH = ch - 22;
  if (c.kind === 'pattern') {
    const p = patById(c.pat);
    if (p && p.len) {
      const lanes = patternPreview(p);
      const laneH = lanes.length ? bodyH / lanes.length : bodyH;
      const off = c.off || 0;
      for (let rep = Math.floor(off / p.len) * p.len; rep < off + c.len; rep += p.len) {
        const rx = x + (rep - off) * ppt;
        if (rep > off) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(rx, bodyY, 1, bodyH); }
        if (rx > W || rx + p.len * ppt < HW) continue;
        lanes.forEach((ln, li) => {
          const span = Math.max(1, ln.hi - ln.lo);
          g.fillStyle = ln.color;
          for (const n of ln.notes) {
            const tt = rep + n.t;
            if (tt < off || tt >= off + c.len) continue;
            const nx = x + (tt - off) * ppt;
            const ny = bodyY + li * laneH + (ln.hi === ln.lo ? laneH / 2 - 1.5 : (1 - (n.k - ln.lo) / span) * (laneH - 3));
            g.globalAlpha = 0.85;
            g.fillRect(nx, ny, Math.max(1.5, n.d * ppt - 1), 3);
          }
          g.globalAlpha = 1;
        });
      }
    }
  } else {
    const ch2 = chById(c.ch);
    const s = ch2 && engine.samples.get(ch2.sample);
    if (s) {
      const secPerTick = 60 / state.bpm / state.ppq;
      const from = ((c.off || 0) * secPerTick) / s.dur, to = ((c.off || 0) + c.len) * secPerTick / s.dur;
      const visEnd = Math.min(to, 1);
      const pxw = ((visEnd - from) / (to - from)) * cw;
      if (pxw > 0) drawPeaks(g, s.peaks, x, bodyY, pxw, bodyH, col, from, visEnd);
    } else if (ch2) { loadSample(ch2.sample).catch(() => {}); }
  }
  g.restore();
  // label
  if (cw > 28) {
    g.fillStyle = '#121214'; g.font = '600 11px Inter Tight, sans-serif';
    const label = clipLabel(c);
    const maxC = Math.floor((cw - 12) / 6.2);
    g.fillText(label.length > maxC ? label.slice(0, Math.max(1, maxC - 1)) + '…' : label, x + 7, y + 12.5);
  }
  rrect(g, x + 0.5, y, Math.max(3, cw - 1), ch, 6);
  g.lineWidth = selected ? 2 : 1;
  g.strokeStyle = selected ? '#ffffff' : hoverClip === c ? mix(col, '#ffffff', 0.4) : mix(col, '#000000', 0.25);
  g.stroke();
  g.restore();
}

const mixCache = new Map();
function mix(a, b, t) {
  const k = a + b + t;
  if (mixCache.has(k)) return mixCache.get(k);
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const r = '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
  mixCache.set(k, r);
  return r;
}
export { mix };
