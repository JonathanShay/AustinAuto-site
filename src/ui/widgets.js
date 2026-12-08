// Shared UI pieces: knobs, faders, tooltips, menus, dialogs, toasts and a hi-dpi canvas helper.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- canvas ----------
export function fitCanvas(cv) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h, dpr };
}
export function rrect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
export function drawPeaks(g, peaks, x, y, w, h, color, from = 0, to = 1) {
  if (!peaks) return;
  const n = peaks.length / 2;
  const a = Math.floor(from * n), b = Math.max(a + 1, Math.ceil(to * n));
  g.fillStyle = color;
  g.beginPath();
  const mid = y + h / 2;
  const cols = Math.max(1, Math.floor(w));
  for (let i = 0; i < cols; i++) {
    const s = a + Math.floor((i / cols) * (b - a));
    const e = Math.max(s + 1, a + Math.floor(((i + 1) / cols) * (b - a)));
    let mn = 0, mx = 0;
    for (let j = s; j < e && j < n; j++) { mn = Math.min(mn, peaks[j * 2]); mx = Math.max(mx, peaks[j * 2 + 1]); }
    const t = mid - mx * h * 0.48, bt = mid - mn * h * 0.48;
    g.rect(x + i, t, 1, Math.max(1, bt - t));
  }
  g.fill();
}

// ---------- tooltip ----------
let tipEl = null;
export function showTip(x, y, text) {
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; document.body.append(tipEl); }
  tipEl.textContent = text; tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px'; tipEl.hidden = false;
}
export function hideTip() { if (tipEl) tipEl.hidden = true; }

// ---------- knob ----------
// opts: { label, min, max, value, def, curve: 'lin'|'log'|'bi', fmt, color, mini, onInput(v), onCommit(v) }
export function knob(opts) {
  const el = document.createElement('div');
  el.className = 'knob' + (opts.mini ? ' mini' : '');
  el.tabIndex = 0;
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-label', opts.label || 'knob');
  if (opts.color) el.style.setProperty('--c', opts.color);
  const S = 44, R = 17, A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
  el.innerHTML = `<svg viewBox="0 0 ${S} ${S}"><path class="trk"/><path class="val"/><circle class="cap" cx="22" cy="22" r="12"/><line class="ptr" x1="22" y1="22" x2="22" y2="12"/></svg>${opts.mini ? '' : `<label>${esc(opts.label)}</label>`}`;
  const [trk, val] = el.querySelectorAll('path');
  const ptr = el.querySelector('.ptr');
  const arc = (a, b) => {
    const p = (t) => [22 + R * Math.cos(t), 22 + R * Math.sin(t)];
    const [x0, y0] = p(a), [x1, y1] = p(b);
    return `M${x0} ${y0}A${R} ${R} 0 ${b - a > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
  };
  trk.setAttribute('d', arc(A0, A1));
  const { min, max } = opts;
  const curve = opts.curve || 'lin';
  const toN = (v) => curve === 'log' ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min);
  const fromN = (n) => curve === 'log' ? min * Math.pow(max / min, n) : min + n * (max - min);
  let v = opts.value;
  const fmt = opts.fmt || ((x) => x.toFixed(2));
  const paint = () => {
    const n = clamp(toN(v), 0, 1);
    const a = A0 + n * (A1 - A0);
    if (curve === 'bi') {
      const mid = A0 + 0.5 * (A1 - A0);
      val.setAttribute('d', Math.abs(a - mid) < 0.01 ? '' : a > mid ? arc(mid, a) : arc(a, mid));
    } else val.setAttribute('d', n < 0.005 ? '' : arc(A0, a));
    ptr.setAttribute('x2', 22 + 10 * Math.cos(a)); ptr.setAttribute('y2', 22 + 10 * Math.sin(a));
    el.setAttribute('aria-valuetext', fmt(v));
    el.title = `${opts.label}: ${fmt(v)}`;
  };
  const set = (nv, commit) => {
    nv = clamp(nv, Math.min(min, max), Math.max(min, max));
    if (nv === v && !commit) return;
    v = nv; paint(); opts.onInput && opts.onInput(v);
    if (commit) opts.onCommit && opts.onCommit(v);
  };
  el.set = (nv) => { v = nv; paint(); };
  paint();
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
    opts.onStart && opts.onStart();
    let lastY = e.clientY, n = clamp(toN(v), 0, 1);
    const r = el.getBoundingClientRect();
    showTip(r.left + r.width / 2, r.top, fmt(v));
    const move = (ev) => {
      const dy = lastY - ev.clientY; lastY = ev.clientY;
      n = clamp(n + dy * (ev.shiftKey ? 0.0012 : 0.0065), 0, 1);
      set(fromN(n));
      showTip(r.left + r.width / 2, r.top, fmt(v));
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); hideTip(); opts.onCommit && opts.onCommit(v); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  el.addEventListener('dblclick', () => { if (opts.def != null) set(opts.def, true); });
  el.addEventListener('wheel', (e) => { e.preventDefault(); set(fromN(clamp(toN(v) - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.03), 0, 1)), true); }, { passive: false });
  el.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); set(fromN(clamp(toN(v) + d * (e.shiftKey ? 0.005 : 0.03), 0, 1)), true); }
  });
  return el;
}

// ---------- vertical fader ----------
export function fader(opts) {
  const el = document.createElement('div');
  el.className = 'fader';
  el.tabIndex = 0;
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-label', opts.label || 'Volume');
  el.innerHTML = '<div class="fill"></div><div class="cap"></div>';
  const fill = el.firstChild, cap = el.lastChild;
  let v = opts.value;
  const paint = () => {
    const h = el.clientHeight - 12;
    const y = 6 + (1 - v) * h;
    cap.style.top = (y - 7) + 'px'; cap.style.transform = 'none';
    fill.style.height = Math.max(0, h * v) + 'px';
    el.setAttribute('aria-valuetext', opts.fmt(v));
  };
  const set = (nv, commit) => { v = clamp(nv, 0, 1); paint(); opts.onInput(v); if (commit) opts.onCommit && opts.onCommit(v); };
  el.set = (nv) => { v = nv; paint(); };
  new ResizeObserver(paint).observe(el);
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true });
    opts.onStart && opts.onStart();
    const h = el.clientHeight - 12;
    let last = e.clientY;
    const r = el.getBoundingClientRect();
    if (!e.target.classList.contains('cap')) set(1 - clamp((e.clientY - r.top - 6) / h, 0, 1));
    showTip(r.left + r.width / 2, r.top, opts.fmt(v));
    const move = (ev) => { const dy = last - ev.clientY; last = ev.clientY; set(v + dy / h * (ev.shiftKey ? 0.2 : 1)); showTip(r.left + r.width / 2, r.top, opts.fmt(v)); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); hideTip(); opts.onCommit && opts.onCommit(v); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  });
  el.addEventListener('dblclick', () => set(opts.def ?? 0.78, true));
  el.addEventListener('wheel', (e) => { e.preventDefault(); set(v - Math.sign(e.deltaY) * 0.02, true); }, { passive: false });
  el.addEventListener('keydown', (e) => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); set(v + d * 0.02, true); } });
  return el;
}

// gain helpers (fader value -> dB text)
export const volDb = (v) => { const g = v * v * 1.25; return g <= 0.0001 ? '−∞ dB' : `${(20 * Math.log10(g)).toFixed(1)} dB`; };
export const panTxt = (p) => Math.abs(p) < 0.01 ? 'Centre' : `${Math.round(Math.abs(p) * 100)}% ${p < 0 ? 'L' : 'R'}`;
export const pct = (x) => `${Math.round(x * 100)}%`;
export const hz = (f) => f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)} kHz` : `${Math.round(f)} Hz`;
export const secs = (s) => s < 1 ? `${Math.round(s * 1000)} ms` : `${s.toFixed(2)} s`;

// ---------- toast ----------
let toastT = 0;
export function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'on' + (err ? ' err' : '');
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.className = err ? 'err' : ''; }, err ? 5200 : 2400);
}

// ---------- context menu ----------
let openMenu = null;
export function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
export function menu(x, y, items) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu';
  m.setAttribute('role', 'menu');
  for (const it of items) {
    if (it === '-') { m.append(document.createElement('hr')); continue; }
    if (it.el) { m.append(it.el); continue; }
    const b = document.createElement('button');
    b.setAttribute('role', 'menuitem');
    if (it.danger) b.className = 'danger';
    b.innerHTML = `<span>${esc(it.label)}</span>${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}`;
    if (it.disabled) b.disabled = true, b.style.opacity = .4;
    b.onclick = () => { closeMenu(); it.run(); };
    m.append(b);
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = clamp(x, 6, innerWidth - r.width - 6) + 'px';
  m.style.top = clamp(y, 6, innerHeight - r.height - 6) + 'px';
  openMenu = m;
  m.querySelector('button')?.focus({ preventScroll: true });
  m.addEventListener('keydown', (e) => {
    const bs = $$('button:not(:disabled)', m); const i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
    if (e.key === 'Escape') closeMenu();
  });
  return m;
}
addEventListener('pointerdown', (e) => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }, true);
addEventListener('blur', closeMenu);

// ---------- modal ----------
export function modal(html, onMount) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key, true); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  bg.addEventListener('pointerdown', (e) => { if (e.target === bg) close(); });
  document.addEventListener('keydown', key, true);
  document.body.append(bg);
  onMount && onMount(bg.firstChild, close);
  (bg.querySelector('input,button.primary,button') || bg).focus();
  return close;
}

// ---------- drag-and-drop payload between panels ----------
export const drag = { item: null };
