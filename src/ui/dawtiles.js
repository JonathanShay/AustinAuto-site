// Live tiles of the DAW for the kaleidoscope scene: channel rack, playlist, piano roll and mixer,
// drawn from the song itself in the app's visual language into one 2x2 texture atlas.
// Driven by a song position and a spectrum, so the live show and the MP4 export paint the same thing.
import { state, BAR, STEP } from '../state.js';

const BG = '#121316', PANEL = '#1b1d22', LINE = '#2a2d34', INK = '#ece6dc';

function rr(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

export class DawTiles {
  constructor(size = 1024) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext('2d');
    this.T = size / 2;
  }

  // tick: song position in ticks; spec: Float32Array of 64 bands 0..1; playing: bool
  paint(tick, spec, playing) {
    const { g, T } = this;
    const pat = state.patterns.find((p) => p.id === state.pattern) || state.patterns[0];
    const patTick = pat && pat.len ? ((tick % pat.len) + pat.len) % pat.len : 0;
    g.fillStyle = BG; g.fillRect(0, 0, T * 2, T * 2);
    this.rack(0, 0, pat, patTick, playing);
    this.playlist(T, 0, tick, playing);
    // the piano-roll tile shows the most melodic pattern (the most distinct pitches)
    // (re-chosen about once a second, not on every paint)
    if (!this.mel || this.melAge++ > 30 || !state.patterns.includes(this.mel)) {
      this.mel = state.patterns.reduce((best, p) => { const n = new Set(Object.values(p.notes).flat().map((x) => x.k)).size; return n > best.n ? { p, n } : best; }, { p: pat, n: -1 }).p;
      this.melAge = 0;
    }
    const mel = this.mel;
    const melTick = mel && mel.len ? ((tick % mel.len) + mel.len) % mel.len : 0;
    this.roll(0, T, mel, melTick, playing);
    this.mixer(T, T, spec);
    // hairline frame between tiles, so the folds show their seams
    g.strokeStyle = LINE; g.lineWidth = 2;
    g.strokeRect(1, 1, T * 2 - 2, T * 2 - 2); g.beginPath(); g.moveTo(T, 0); g.lineTo(T, T * 2); g.moveTo(0, T); g.lineTo(T * 2, T); g.stroke();
    return this.canvas;
  }

  rack(ox, oy, pat, patTick, playing) {
    const { g, T } = this;
    const chans = state.channels.slice(0, 12);
    const rows = Math.max(6, chans.length);
    const rh = (T - 40) / rows, pad = 20;
    const nameW = T * 0.24, stepsX = ox + pad + 26 + nameW, stepsW = T - (stepsX - ox) - pad;
    const now = playing ? Math.floor(patTick / STEP) % 16 : -1;
    chans.forEach((c, i) => {
      const y = oy + pad + i * rh;
      const notes = (pat && pat.notes[c.id]) || [];
      g.fillStyle = c.mute ? '#2a2d33' : c.color;
      g.beginPath(); g.arc(ox + pad + 8, y + rh / 2, Math.min(7, rh * 0.18), 0, Math.PI * 2); g.fill();
      rr(g, ox + pad + 22, y + rh * 0.18, nameW, rh * 0.64, 6); g.fillStyle = PANEL; g.fill();
      g.fillStyle = c.color; g.fillRect(ox + pad + 30, y + rh * 0.32, 4, rh * 0.36);
      const sw = stepsW / 16;
      for (let s = 0; s < 16; s++) {
        const on = notes.some((n) => Math.floor(n.t / STEP) % 16 === s);
        const x = stepsX + s * sw + (s % 4 === 0 && s ? 2 : 0);
        rr(g, x + 2, y + rh * 0.14, sw - 5, rh * 0.72, 5);
        if (on) {
          g.fillStyle = c.color;
          if (s === now) { g.shadowColor = c.color; g.shadowBlur = 24; }
          g.fill(); g.shadowBlur = 0;
        } else { g.fillStyle = (s >> 2) % 2 ? '#20232a' : PANEL; g.fill(); }
        if (s === now) { g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); }
      }
    });
  }

  playlist(ox, oy, tick, playing) {
    const { g, T } = this;
    const tracks = state.tracks.slice(0, 8);
    const end = Math.max(BAR * 8, ...state.clips.map((c) => c.start + c.len));
    const pad = 16, th = (T - pad * 2) / Math.max(6, tracks.length);
    const sx = (T - pad * 2) / end;
    for (let i = 0; i < tracks.length; i++) { g.fillStyle = i % 2 ? '#15161a' : '#17181c'; g.fillRect(ox + pad, oy + pad + i * th, T - pad * 2, th); }
    g.fillStyle = LINE;
    for (let b = 0; b <= end; b += BAR) g.fillRect(ox + pad + b * sx, oy + pad, 1, T - pad * 2);
    for (const c of state.clips) {
      const ti = tracks.findIndex((t) => t.id === c.track);
      if (ti < 0) continue;
      const p = c.kind === 'pattern' ? state.patterns.find((x) => x.id === c.pat) : null;
      const col = p ? p.color : state.channels.find((x) => x.id === c.ch)?.color || '#8fb3ff';
      const x = ox + pad + c.start * sx, y = oy + pad + ti * th + 3, w = Math.max(3, c.len * sx - 2), h = th - 6;
      rr(g, x, y, w, h, 6); g.fillStyle = col; g.globalAlpha = 0.35; g.fill(); g.globalAlpha = 1;
      g.fillStyle = col; g.fillRect(x, y, w, Math.min(10, h * 0.25));
      if (p && p.len) { // note lanes
        g.fillStyle = col;
        for (const [, list] of Object.entries(p.notes)) for (const n of list) {
          for (let rep = 0; rep < c.len; rep += p.len) {
            const t = rep + n.t;
            if (t >= c.len) break;
            const ky = y + h - 4 - ((n.k % 24) / 24) * (h - 14);
            g.fillRect(x + t * sx, ky, Math.max(1.5, n.d * sx), 2.5);
          }
        }
      }
    }
    if (playing) {
      const x = ox + pad + (tick % end) * sx;
      g.fillStyle = INK; g.shadowColor = INK; g.shadowBlur = 16; g.fillRect(x - 1, oy + pad, 3, T - pad * 2); g.shadowBlur = 0;
    }
  }

  roll(ox, oy, pat, patTick, playing) {
    const { g, T } = this;
    const kw = 46, pad = 14;
    const lo = 36, hi = 84, rows = hi - lo;
    const rh = (T - pad * 2) / rows;
    for (let k = lo; k < hi; k++) {
      const y = oy + pad + (hi - 1 - k) * rh;
      const black = [1, 3, 6, 8, 10].includes(k % 12);
      g.fillStyle = black ? '#141519' : '#191b1f'; g.fillRect(ox + pad + kw, y, T - pad * 2 - kw, rh);
      g.fillStyle = black ? '#1d1f24' : '#d9d4cb'; g.fillRect(ox + pad, y, kw - (black ? 14 : 2), rh - 1);
    }
    if (!pat) return;
    const sx = (T - pad * 2 - kw) / pat.len;
    g.fillStyle = LINE;
    for (let t = 0; t <= pat.len; t += state.ppq) g.fillRect(ox + pad + kw + t * sx, oy + pad, 1, T - pad * 2);
    for (const c of state.channels) {
      for (const n of pat.notes[c.id] || []) {
        let k = n.k; while (k < lo) k += 12; while (k >= hi) k -= 12;
        const y = oy + pad + (hi - 1 - k) * rh;
        const on = playing && patTick >= n.t && patTick < n.t + n.d;
        rr(g, ox + pad + kw + n.t * sx + 1, y + 1, Math.max(4, n.d * sx - 2), rh - 2, 3);
        g.fillStyle = c.color; g.globalAlpha = on ? 1 : 0.75;
        if (on) { g.shadowColor = c.color; g.shadowBlur = 22; }
        g.fill(); g.shadowBlur = 0; g.globalAlpha = 1;
      }
    }
    if (playing) { g.fillStyle = INK; g.fillRect(ox + pad + kw + patTick * sx - 1, oy + pad, 2, T - pad * 2); }
  }

  mixer(ox, oy, spec) {
    const { g, T } = this;
    const chans = state.channels.slice(0, 10);
    const n = Math.max(6, chans.length);
    const pad = 16, sw = (T - pad * 2) / n;
    for (let i = 0; i < n; i++) {
      const c = chans[i];
      const col = c ? c.color : '#ff6a3d';
      const x = ox + pad + i * sw + 3, w = sw - 6, top = oy + pad, h = T - pad * 2;
      rr(g, x, top, w, h, 10); g.fillStyle = PANEL; g.fill();
      // knob
      const kx = x + w / 2, ky = top + 28, kr = Math.min(14, w * 0.3);
      g.lineWidth = 4; g.lineCap = 'round';
      g.strokeStyle = '#2c3037'; g.beginPath(); g.arc(kx, ky, kr, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
      g.strokeStyle = col; g.beginPath(); g.arc(kx, ky, kr, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * (c ? 0.3 + c.vol * 0.6 : 0.6))); g.stroke();
      // meter from the spectrum: each strip watches its own slice of bands
      const band = spec ? spec[Math.min(63, Math.floor((i / n) * 56) + 2)] : 0;
      const mh = (h - 90) * Math.min(1, band * 1.1);
      const grad = g.createLinearGradient(0, top + h - 20, 0, top + 60);
      grad.addColorStop(0, '#3fbf7f'); grad.addColorStop(0.7, '#ffc145'); grad.addColorStop(1, '#ff5a3d');
      g.fillStyle = '#0a0b0c'; g.fillRect(x + w * 0.62, top + 60, w * 0.18, h - 80);
      g.fillStyle = grad; g.fillRect(x + w * 0.62, top + h - 20 - mh, w * 0.18, mh);
      // fader
      g.fillStyle = '#0a0b0c'; g.fillRect(x + w * 0.3 - 2, top + 60, 4, h - 80);
      const fy = top + 60 + (h - 80) * (1 - (c ? c.vol : 0.7));
      rr(g, x + w * 0.12, fy - 8, w * 0.36, 16, 4); g.fillStyle = '#4a4e57'; g.fill();
      g.fillStyle = col; g.fillRect(x + w * 0.12, fy - 1, w * 0.36, 2);
    }
  }
}
