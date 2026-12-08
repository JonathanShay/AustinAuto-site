// Piano roll: canvas note editor for the selected channel in the current pattern.
// Click to add (then drag to move), drag a note's right edge to resize, right-click or drag with the right
// button to delete, Ctrl-drag to select a range, drag in the bottom lane to set velocity.
import { state, on, emit, snap, pushUndo, curPattern, selChannel, chById, STEP, BAR } from '../state.js';
import { engine, currentTick, noteOn, noteOff, seek } from '../audio.js';
import { fitCanvas, rrect, clamp, menu } from './widgets.js';
import { Playhead } from './playhead.js';
import { midiName } from '../library.js';

const KW = 58, RH = 24, VH = 70, ROW = 14;
let cv, host, dirty = true;
let playhead = null;
let ppt = 1.1; // pixels per tick
let sx = 0, sy = (127 - 84) * ROW;
let sel = new Set();
let lastLen = STEP;
let hover = null;
const pressedKeys = new Set();
let drag = null;
let centredFor = null;

export const markDirty = () => { dirty = true; };

// For the guided tour: centre the view on a key, and where a note cell sits on screen.
export function scrollRollTo(key) {
  const h = cv.clientHeight;
  sy = clamp((127 - key) * ROW - (h - RH - VH) / 2, 0, 128 * ROW - (h - RH - VH)); sx = 0;
  const c = selChannel(); centredFor = c ? c.id + state.pattern : null; dirty = true; // keep this view instead of auto-centring
}
export function noteScreenPos(t, k) {
  const r = cv.getBoundingClientRect();
  return { x: r.left + tx(t) + 8, y: r.top + ty(k) + ROW / 2 };
}

export function mountRoll(el) {
  host = el;
  host.innerHTML = '<div class="roll"><canvas class="canvas-fill" tabindex="0" aria-label="Piano roll"></canvas></div>';
  cv = host.querySelector('canvas');
  playhead = new Playhead(host.querySelector('.roll'), 'tri');
  new ResizeObserver(markDirty).observe(cv);
  on('song', () => { pruneSel(); dirty = true; });
  on('select', () => { sel.clear(); centredFor = null; dirty = true; });
  on('pattern', () => { sel.clear(); dirty = true; });
  on('channels', markDirty);
  cv.addEventListener('pointerdown', down);
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { hover = null; dirty = true; });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('wheel', wheel, { passive: false });
  cv.addEventListener('keydown', keys);
  cv.addEventListener('dblclick', (e) => { const n = hit(e).note; if (n) { sel = new Set([n]); dirty = true; } });
}

const notes = () => { const p = curPattern(), c = selChannel(); return p && c ? (p.notes[c.id] || []) : []; };
const ensureList = () => { const p = curPattern(), c = selChannel(); if (!p.notes[c.id]) p.notes[c.id] = []; return p.notes[c.id]; };
function pruneSel() { const s = new Set(notes()); for (const n of sel) if (!s.has(n)) sel.delete(n); }

const tx = (t) => KW + t * ppt - sx;
const ty = (k) => RH + (127 - k) * ROW - sy;
const xt = (x) => (x - KW + sx) / ppt;
const yk = (y) => 127 - Math.floor((y - RH + sy) / ROW);
const snapT = (t) => { const s = state.ui.snap || 1; return Math.floor(t / s) * s; };
const isBlack = (k) => [1, 3, 6, 8, 10].includes(((k % 12) + 12) % 12);

function centreOnNotes(h) {
  const c = selChannel();
  if (!c || centredFor === c.id + state.pattern) return;
  centredFor = c.id + state.pattern;
  const ns = notes();
  const mid = ns.length ? ns.reduce((a, n) => a + n.k, 0) / ns.length : (c.root ?? 60) + 6;
  const gridH = h - RH - VH;
  sy = clamp((127 - mid) * ROW - gridH / 2, 0, 128 * ROW - gridH);
  sx = 0;
}

function hit(e) {
  const r = cv.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  const h = r.height;
  const zone = x < KW ? (y < RH ? 'corner' : y > h - VH ? 'vcorner' : 'keys') : y < RH ? 'ruler' : y > h - VH ? 'vel' : 'grid';
  let note = null, edge = false;
  if (zone === 'grid') {
    const k = yk(y), t = xt(x);
    const ns = notes();
    for (let i = ns.length - 1; i >= 0; i--) {
      const n = ns[i];
      if (n.k === k && t >= n.t && t < n.t + n.d) { note = n; edge = tx(n.t + n.d) - x < Math.min(8, (n.d * ppt) / 3); break; }
    }
  }
  return { x, y, zone, note, edge, k: yk(y), t: xt(x), h };
}

let liveTag = null, liveKey = null;
function playKey(k) {
  const c = selChannel();
  if (!c) return;
  if (liveTag) noteOff(liveTag);
  liveTag = noteOn(c.id, k, 0.8); liveKey = k;
  pressedKeys.add(k);
}
function releaseKey() { if (liveTag) { noteOff(liveTag); liveTag = null; pressedKeys.delete(liveKey); dirty = true; } }

function down(e) {
  const c = selChannel(), p = curPattern();
  if (!c || !p) return;
  cv.focus({ preventScroll: true });
  const h = hit(e);
  cv.setPointerCapture(e.pointerId);
  if (h.zone === 'keys') { playKey(h.k); drag = { type: 'keys' }; dirty = true; return; }
  if (h.zone === 'ruler') { if (state.mode === 'pattern') seek(clamp(snapT(h.t), 0, p.len - 1)); return; }
  if (h.zone === 'vel') { drag = { type: 'vel', before: snap() }; velAt(h); return; }
  if (h.zone !== 'grid') return;
  const before = snap();
  if (e.button === 2 || e.altKey) {
    drag = { type: 'erase', before };
    if (h.note) eraseNote(h.note);
    return;
  }
  if (e.ctrlKey || e.metaKey) { drag = { type: 'marquee', x0: h.x, y0: h.y, x1: h.x, y1: h.y, add: e.shiftKey }; return; }
  if (h.note) {
    if (!sel.has(h.note)) { if (!e.shiftKey) sel.clear(); sel.add(h.note); }
    if (h.edge) { drag = { type: 'resize', before, t0: h.t, orig: [...sel].map((n) => [n, n.d]) }; }
    else {
      drag = { type: 'move', before, t0: h.t, k0: h.k, orig: [...sel].map((n) => [n, n.t, n.k]), lastK: h.note.k };
      lastLen = h.note.d;
      playKey(h.note.k);
    }
    dirty = true;
    return;
  }
  // new note
  const n = { t: Math.max(0, snapT(h.t)), d: lastLen, k: clamp(h.k, 0, 127), v: 0.8 };
  ensureList().push(n);
  sel = new Set([n]);
  growPattern(p);
  emit('song');
  playKey(n.k);
  drag = { type: 'move', before, t0: n.t + 0.0001, k0: n.k, orig: [[n, n.t, n.k]], lastK: n.k, created: true };
}

function move(e) {
  const h = hit(e);
  if (!drag) {
    const nh = h.zone === 'grid' ? (h.note ? (h.edge ? 'edge' : 'note') : 'empty') : h.zone;
    cv.style.cursor = nh === 'edge' ? 'ew-resize' : nh === 'note' ? 'grab' : nh === 'keys' ? 'pointer' : nh === 'vel' ? 'ns-resize' : 'crosshair';
    if (h.zone === 'grid' && !h.note) { const nhv = { t: snapT(h.t), k: h.k }; if (!hover || hover.t !== nhv.t || hover.k !== nhv.k) { hover = nhv; dirty = true; } }
    else if (hover) { hover = null; dirty = true; }
    return;
  }
  const p = curPattern();
  if (drag.type === 'keys') { if (h.zone === 'keys' && h.k !== liveKey) playKey(h.k); return; }
  if (drag.type === 'vel') { velAt(h); return; }
  if (drag.type === 'erase') { if (h.note) eraseNote(h.note); return; }
  if (drag.type === 'marquee') { drag.x1 = h.x; drag.y1 = h.y; dirty = true; return; }
  if (drag.type === 'move') {
    const s = state.ui.snap || 1;
    const dt = Math.round((h.t - drag.t0) / s) * s;
    const dk = h.k - drag.k0;
    let minT = Infinity;
    for (const [, t] of drag.orig) minT = Math.min(minT, t);
    const ddt = Math.max(dt, -minT);
    for (const [n, t, k] of drag.orig) { n.t = t + ddt; n.k = clamp(k + dk, 0, 127); }
    const lead = drag.orig[0][0];
    if (lead.k !== drag.lastK) { drag.lastK = lead.k; playKey(lead.k); }
    growPattern(p);
    emit('song');
  } else if (drag.type === 'resize') {
    const s = state.ui.snap || 1;
    const dd = Math.round((h.t - drag.t0) / s) * s;
    for (const [n, d] of drag.orig) n.d = Math.max(s, d + dd);
    lastLen = drag.orig[0][0].d;
    growPattern(p);
    emit('song');
  }
}

function up() {
  if (!drag) return;
  releaseKey();
  if (drag.type === 'marquee') {
    const [x0, x1] = [Math.min(drag.x0, drag.x1), Math.max(drag.x0, drag.x1)];
    const [y0, y1] = [Math.min(drag.y0, drag.y1), Math.max(drag.y0, drag.y1)];
    if (!drag.add) sel.clear();
    for (const n of notes()) if (tx(n.t + n.d) > x0 && tx(n.t) < x1 && ty(n.k) + ROW > y0 && ty(n.k) < y1) sel.add(n);
  } else if (drag.before) pushUndo(drag.type === 'vel' ? 'Velocity' : drag.type === 'erase' ? 'Delete notes' : 'Edit notes', drag.before);
  drag = null;
  dirty = true;
}

function eraseNote(n) {
  const p = curPattern(), c = selChannel();
  p.notes[c.id] = (p.notes[c.id] || []).filter((x) => x !== n);
  sel.delete(n);
  emit('song');
}

function velAt(h) {
  const ns = notes();
  const v = clamp(1 - (h.y - (h.h - VH) - 8) / (VH - 16), 0.02, 1);
  const targets = ns.filter((n) => Math.abs(tx(n.t) - h.x) < 6 && (!sel.size || sel.has(n) || ![...sel].some((s) => Math.abs(tx(s.t) - h.x) < 6)));
  for (const n of targets) n.v = v;
  if (targets.length) emit('song');
}

function growPattern(p) {
  let end = 0;
  for (const list of Object.values(p.notes)) for (const n of list) end = Math.max(end, n.t + n.d);
  const need = Math.ceil(end / BAR) * BAR;
  if (need > p.len) p.len = need;
}

function wheel(e) {
  e.preventDefault();
  const r = cv.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) {
    const x = e.clientX - r.left;
    const t = xt(x);
    ppt = clamp(ppt * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 0.15, 8);
    sx = Math.max(0, t * ppt - (x - KW));
  } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    sx = Math.max(0, sx + (e.deltaX || e.deltaY));
  } else {
    sy = clamp(sy + e.deltaY, 0, 128 * ROW - (r.height - RH - VH));
  }
  dirty = true;
}

function keys(e) {
  const c = selChannel(), p = curPattern();
  if (!c || !p) return;
  const list = p.notes[c.id] || [];
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); sel = new Set(list); dirty = true; return; }
  if (!sel.size) return;
  const before = snap();
  let changed = false;
  if (e.key === 'Delete' || e.key === 'Backspace') { p.notes[c.id] = list.filter((n) => !sel.has(n)); sel.clear(); changed = true; }
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const d = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1); for (const n of sel) n.k = clamp(n.k + d, 0, 127); changed = true; }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const d = (e.key === 'ArrowRight' ? 1 : -1) * (state.ui.snap || STEP); for (const n of sel) n.t = Math.max(0, n.t + d); changed = true; }
  else if (mod && e.key.toLowerCase() === 'd') {
    const span = Math.max(...[...sel].map((n) => n.t + n.d)) - Math.min(...[...sel].map((n) => n.t));
    const copies = [...sel].map((n) => ({ ...n, t: n.t + span }));
    list.push(...copies); sel = new Set(copies); growPattern(p); changed = true;
  } else return;
  e.preventDefault(); e.stopPropagation();
  if (changed) { emit('song'); pushUndo('Edit notes', before); }
}

// ---------- drawing ----------
export function drawRoll() {
  if (!cv || !host.classList.contains('on')) return;
  const pp = curPattern();
  if (pp) {
    playhead.place(KW, RH - 12, 0, VH);
    playhead.update({ show: state.mode === 'pattern', x: (t) => t * ppt - sx, lo: 0, hi: pp.len });
  }
  const playing = engine.playing;
  if (!dirty && !playing && !drag) return;
  dirty = false;
  const { g, w, h } = fitCanvas(cv);
  const p = curPattern(), c = selChannel();
  centreOnNotes(h);
  sy = clamp(sy, 0, Math.max(0, 128 * ROW - (h - RH - VH)));
  g.fillStyle = '#121316'; g.fillRect(0, 0, w, h);
  if (!p || !c) return;
  const gridB = h - VH;
  const t0 = Math.max(0, xt(KW)), t1 = xt(w);

  // rows
  const kTop = clamp(yk(RH) + 1, 0, 127), kBot = clamp(yk(gridB) - 1, 0, 127);
  g.save(); g.beginPath(); g.rect(KW, RH, w - KW, gridB - RH); g.clip();
  for (let k = kBot; k <= kTop; k++) {
    const y = ty(k);
    g.fillStyle = isBlack(k) ? '#141519' : '#191b1f';
    g.fillRect(KW, y, w - KW, ROW);
    if (k % 12 === 0) { g.fillStyle = '#25282e'; g.fillRect(KW, y + ROW - 1, w - KW, 1); }
  }
  // beyond pattern end
  const endX = tx(p.len);
  if (endX < w) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(endX, RH, w - endX, gridB - RH); }
  // vertical grid
  const s = state.ui.snap || STEP;
  const minorPx = s * ppt;
  for (let t = Math.floor(t0 / STEP) * STEP; t <= t1; t += STEP) {
    const x = Math.round(tx(t)) + 0.5;
    const isBar = t % BAR === 0, isBeat = t % state.ppq === 0;
    if (!isBeat && minorPx < 6 && STEP * ppt < 6) continue;
    g.fillStyle = isBar ? '#3a3e47' : isBeat ? '#2a2d34' : '#1f2126';
    g.fillRect(x - 0.5, RH, 1, gridB - RH);
  }
  // ghost notes from other channels
  for (const [chId, list] of Object.entries(p.notes)) {
    if (chId === c.id) continue;
    const oc = chById(chId);
    if (!oc || oc.type === 'audio') continue;
    g.fillStyle = oc.color; g.globalAlpha = 0.16;
    for (const n of list) { const x = tx(n.t); if (x > w || x + n.d * ppt < KW) continue; rrect(g, x + 1, ty(n.k) + 2, Math.max(3, n.d * ppt - 2), ROW - 4, 3); g.fill(); }
    g.globalAlpha = 1;
  }
  // hover ghost
  if (hover && !drag) {
    g.fillStyle = c.color; g.globalAlpha = 0.22;
    rrect(g, tx(hover.t) + 1, ty(hover.k) + 1, Math.max(4, lastLen * ppt - 2), ROW - 2, 3); g.fill();
    g.globalAlpha = 1;
  }
  // notes
  const ph = engine.playing && state.mode === 'pattern' ? currentTick() : -1;
  const list = p.notes[c.id] || [];
  g.font = '600 10px Inter Tight, sans-serif';
  for (const n of list) {
    const x = tx(n.t), y = ty(n.k), nw = Math.max(4, n.d * ppt - 1);
    if (x > w || x + nw < KW || y > gridB || y + ROW < RH) continue;
    const on = ph >= n.t && ph < n.t + n.d;
    if (on) { g.shadowColor = c.color; g.shadowBlur = 16; }
    g.fillStyle = c.color;
    g.globalAlpha = 0.55 + n.v * 0.45;
    rrect(g, x + 0.5, y + 1, nw, ROW - 2, 3.5); g.fill();
    g.shadowBlur = 0; g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x + 3, y + 2, Math.max(0, nw - 6), 1.5);
    if (sel.has(n)) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; rrect(g, x + 0.5, y + 1, nw, ROW - 2, 3.5); g.stroke(); }
    if (nw > 34) { g.fillStyle = 'rgba(10,10,12,.75)'; g.fillText(midiName(n.k), x + 5, y + ROW - 4); }
  }
  // marquee
  if (drag && drag.type === 'marquee') {
    g.fillStyle = 'rgba(255,106,61,.12)'; g.strokeStyle = 'rgba(255,106,61,.8)'; g.lineWidth = 1;
    const x = Math.min(drag.x0, drag.x1), y = Math.min(drag.y0, drag.y1);
    g.fillRect(x, y, Math.abs(drag.x1 - drag.x0), Math.abs(drag.y1 - drag.y0));
    g.strokeRect(x + 0.5, y + 0.5, Math.abs(drag.x1 - drag.x0), Math.abs(drag.y1 - drag.y0));
  }
  g.restore();

  // keyboard (keys light up while their notes sound)
  const sounding = new Set(ph >= 0 ? list.filter((n) => ph >= n.t && ph < n.t + n.d).map((n) => n.k) : []);
  g.save(); g.beginPath(); g.rect(0, RH, KW, gridB - RH); g.clip();
  for (let k = kBot; k <= kTop; k++) {
    const y = ty(k);
    const blk = isBlack(k);
    const down = pressedKeys.has(k) || sounding.has(k);
    g.fillStyle = down ? c.color : blk ? '#1d1f24' : '#d9d4cb';
    g.fillRect(0, y, KW - (blk ? 18 : 0), ROW - 1);
    if (blk && !down) { g.fillStyle = '#c4beb4'; g.fillRect(KW - 18, y, 18, ROW - 1); }
    if (k % 12 === 0) { g.fillStyle = down ? '#111' : '#55524c'; g.font = '600 10px Geist Mono, monospace'; g.fillText(midiName(k), KW - 30, y + ROW - 3.5); }
  }
  g.restore();
  g.fillStyle = '#2a2d34'; g.fillRect(KW - 1, RH, 1, gridB - RH);

  // ruler
  g.fillStyle = '#16171b'; g.fillRect(0, 0, w, RH);
  g.fillStyle = '#2a2d34'; g.fillRect(0, RH - 1, w, 1);
  g.font = '500 11px Geist Mono, monospace';
  for (let t = Math.floor(t0 / state.ppq) * state.ppq; t <= t1; t += state.ppq) {
    const x = tx(t);
    if (x < KW) continue;
    if (t % BAR === 0) { g.fillStyle = '#b9b4ab'; g.fillText(String(t / BAR + 1), x + 4, 15); g.fillStyle = '#3a3e47'; g.fillRect(x, 4, 1, RH - 5); }
    else if (ppt * state.ppq > 40) { g.fillStyle = '#5a5e66'; g.fillText(`${t / BAR + 1 | 0}.${(t % BAR) / state.ppq + 1}`, x + 3, 15); g.fillStyle = '#2a2d34'; g.fillRect(x, 12, 1, RH - 13); }
  }
  if (endX > KW && endX < w) { g.fillStyle = '#ff6a3d'; g.fillRect(endX - 1, 0, 2, RH); }

  // velocity lane
  g.fillStyle = '#141519'; g.fillRect(0, gridB, w, VH);
  g.fillStyle = '#2a2d34'; g.fillRect(0, gridB, w, 1);
  g.fillStyle = '#7e8189'; g.font = '11px Inter Tight, sans-serif'; g.fillText('Velocity', 8, gridB + 18);
  g.save(); g.beginPath(); g.rect(KW, gridB, w - KW, VH); g.clip();
  for (const n of list) {
    const x = tx(n.t) + 2;
    if (x < KW - 4 || x > w + 4) continue;
    const top = gridB + 8 + (1 - n.v) * (VH - 16);
    g.fillStyle = sel.has(n) ? '#fff' : c.color;
    g.fillRect(x, top, 2, h - 6 - top);
    g.beginPath(); g.arc(x + 1, top, 3.5, 0, Math.PI * 2); g.fill();
  }
  g.restore();

  // empty hint
  if (!list.length) {
    g.fillStyle = 'rgba(185,180,171,.55)'; g.font = '14px Inter Tight, sans-serif';
    const msg = `Click to draw notes for ${c.name} · right-click deletes · Ctrl-drag selects`;
    g.fillText(msg, KW + 16, RH + 28);
  }
}
