// A tiny language for writing songs as code, used by the starter songs.
import { newChannel, newPattern, uid, COLORS, SYNTH_PRESETS, STEP, BAR, PPQ } from './state.js';
import { real } from './library.js';

// ---------- tiny composition language ----------
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(s) {
  const r = /^([A-G])(#|b)?(-?\d)$/.exec(s);
  if (!r) throw new Error(`Bad note ${s}`);
  return NOTE[r[1]] + (r[2] === '#' ? 1 : r[2] === 'b' ? -1 : 0) + (+r[3] + 1) * 12;
}
// "F#4/4 G4/2 -/2 D4+F#4+A4/8": note/length in 16ths, '-' rests, '+' stacks a chord. gate shortens notes.
export function mel(str, { v = 0.8, gate = 1, shift = 0, at = 0, scale = 1 } = {}) {
  let t = at;
  const out = [];
  for (const tok of str.trim().split(/\s+/)) {
    const [n, l] = tok.split('/');
    const len = +(l || 2) * scale;
    if (n !== '-') for (const k of n.split('+')) out.push({ t: t * STEP, d: Math.max(6, Math.round(len * STEP * gate)), k: midi(k) + shift, v });
    t += len;
  }
  return out;
}
// "x.o.~" one char per 16th: x loud, o medium, ~ soft. k picks the pitch (toms).
export function hits(str, k = 60) {
  const vel = { x: 0.95, X: 1, o: 0.65, '~': 0.38 };
  const out = [];
  [...str.replace(/\s|\|/g, '')].forEach((ch, i) => { if (vel[ch]) out.push({ t: i * STEP, d: STEP, k, v: vel[ch] }); });
  return out;
}
export const join = (...parts) => parts.flat();
export const shiftBars = (notes, bars) => notes.map((n) => ({ ...n, t: n.t + bars * BAR }));

// chords given as note names, one per bar or per half bar
export function block(chords, lenSteps, { v = 0.7, gate = 1, shift = 0 } = {}) {
  return chords.flatMap((c, i) => c.split(' ').map((n) => ({ t: i * lenSteps * STEP, d: Math.round(lenSteps * STEP * gate), k: midi(n) + shift, v })));
}
// arpeggiate chords in 16ths using an index pattern over the chord tones (+12 wraps an octave)
export function arp(chords, lenSteps, order, { v = 0.7, gate = 0.6 } = {}) {
  const out = [];
  chords.forEach((c, i) => {
    const tones = c.split(' ').map(midi);
    for (let s = 0; s < lenSteps; s++) {
      const o = order[s % order.length];
      const k = tones[o % tones.length] + 12 * Math.floor(o / tones.length);
      out.push({ t: (i * lenSteps + s) * STEP, d: Math.round(STEP * gate), k, v: s % 4 === 0 ? v : v * 0.75 });
    }
  });
  return out;
}

// Assemble a project from named channels, patterns and an arrangement of [track, pattern, startBar, bars].
export function build({ name, bpm, channels, patterns, arrangement, fx, order = [], presets = {} }) {
  presets = { ...BASE_PRESETS, ...presets };
  const ids = {};
  const chans = channels.map(([key, label, over], i) => {
    const preset = over.preset ? (presets[over.preset] || SYNTH_PRESETS[over.preset] || {}) : {};
    let c = newChannel({ name: label, color: COLORS[i % COLORS.length], ...(over.preset ? { type: 'synth', oneshot: false } : {}), ...preset, ...over });
    delete c.preset;
    // a recorded instrument, keeping the synth patch as its offline fallback
    const inst = over.real && real.get(over.real);
    if (inst) {
      const { real: _r, realOver = {}, ...synthOnly } = c;
      const alt = { type: 'synth', ...preset, ...over, zones: null, sample: null };
      delete alt.real; delete alt.realOver; delete alt.preset;
      c = { ...synthOnly, type: 'sampler', zones: inst.zones, sample: inst.zones[0].key, oneshot: false,
        atk: 0.002, dec: 0.4, sus: 1, rel: 0.35, cutoff: 20000, reso: 0.1, fenv: 0, drive: 0, pitch: 0, ...realOver, alt };
    } else { delete c.real; delete c.realOver; }
    ids[key] = c.id;
    return c;
  });
  // channels the generated sections need (riser, snare, crash) are added when a song asks for them
  const keysUsed = arrangement.map((a) => a[1]);
  const needBuild = keysUsed.some((k) => /^build:/.test(k));
  const needImpact = keysUsed.includes('impact');
  const addCh = (key, label, over) => {
    if (ids[key]) return;
    const c = newChannel({ name: label, color: COLORS[chans.length % COLORS.length], ...over });
    ids[key] = c.id; chans.push(c);
  };
  if (needBuild) {
    if (!ids.snare && !ids.clap) addCh('snare', 'Snare', { sample: 'builtin:1', vol: 0.7, rev: 0.3 });
    if (!ids.kick) addCh('kick', 'Kick', { sample: 'builtin:0', vol: 0.85 });
    addCh('riser', 'Riser', { type: 'synth', oneshot: false, ...SYNTH_PRESETS.Riser, ...BASE_PRESETS.Riser });
  }
  if (needImpact) { addCh('crash', 'Crash', { sample: 'builtin:4', vol: 0.55, pan: -0.25, pitch: -4, rev: 0.35 }); if (!ids.kick) addCh('kick', 'Kick', { sample: 'builtin:0', vol: 0.85 }); }

  const pats = {};
  const patList = [];
  const addPat = (key, label, bars, color, notes) => {
    const p = newPattern(patList.length + 1, { name: label, len: bars * BAR, color: COLORS[color % COLORS.length] });
    for (const [chKey, list] of Object.entries(notes)) if (list && list.length && ids[chKey]) p.notes[ids[chKey]] = list;
    pats[key] = p; patList.push(p);
    return p;
  };
  for (const [key, label, bars, color, notes] of patterns) addPat(key, label, bars, color, notes);

  // generated sections, asked for by name in the arrangement
  const drumIds = new Set(chans.filter((c) => (c.sample || '').startsWith('builtin:')).map((c) => c.id));
  for (const k of keysUsed) {
    if (pats[k]) continue;
    let m;
    if ((m = /^build:(\d+)$/.exec(k))) addPat(k, `Build (${m[1]} bars)`, +m[1], 8, buildUp(+m[1], ids, bpm));
    else if (k === 'impact') addPat(k, 'Impact', 1, 1, { crash: hits('x'), kick: hits('x'), boom: hits('x') });
    else if ((m = /^(.+)([+-]\d+)$/.exec(k)) && pats[m[1]]) {
      // a transposed copy: every melodic channel moves, drums stay put
      const src = pats[m[1]], semis = +m[2];
      const q = newPattern(patList.length + 1, { name: `${src.name} (${semis > 0 ? '+' : ''}${semis})`, len: src.len, color: src.color });
      for (const [cid, list] of Object.entries(src.notes)) q.notes[cid] = drumIds.has(cid) ? list.map((n) => ({ ...n })) : list.map((n) => ({ ...n, k: n.k + semis }));
      pats[k] = q; patList.push(q);
    } else throw new Error(`${name}: no pattern "${k}"`);
  }
  const trackNames = [...new Set([...order, ...arrangement.map((a) => a[0])])];
  while (trackNames.length < 10) trackNames.push(`Track ${trackNames.length + 1}`);
  const tracks = trackNames.map((n) => ({ id: uid('t'), name: n, mute: false }));
  const tId = Object.fromEntries(tracks.map((t) => [t.name, t.id]));
  const clips = arrangement.map(([tr, pk, start, bars]) => ({ id: uid('k'), kind: 'pattern', pat: pats[pk].id, track: tId[tr], start: start * BAR, len: bars * BAR, off: 0 }));
  return {
    name, bpm, ppq: PPQ, mode: 'song', pattern: patList[0].id, loop: { on: false, start: 0, end: BAR * 4 },
    channels: chans, patterns: patList, tracks, clips,
    samples: Object.fromEntries(['Kick', 'Snare', 'Clap', 'Closed hat', 'Open hat', 'Tom', 'Rim', 'Shaker', '808 boom', 'Cowbell'].map((n, i) => [`builtin:${i}`, { name: n }])),
    fx: { revSize: 0.78, revDamp: 0.4, rev: 0.9, dlyBeats: 0.75, dlyFb: 0.38, dly: 0.8, dlyTone: 0.5, master: 0.85, glue: 0.45, ...fx },
  };
}


// ---------- extra helpers ----------
// patches the generated sections use
export const BASE_PRESETS = {
  Riser: { wave: 3, noise: 1, cutoff: 9000, reso: 0.35, fenv: -6, fdec: 20, atk: 1.5, dec: 4, sus: 1, rel: 0.3, vol: 0.24, rev: 0.4 },
};

// An N-bar build: the kick speeds up from soft to full, the snare (or clap) rolls, a riser sweeps, then
// silence before the drop. The silence is sized in seconds (the last kick rings for about 0.9 s), so a
// fast song gets more of a bar than a slow one.
export function buildUp(bars, ids, bpm = 128) {
  const barSec = 240 / bpm;
  const gap = Math.min(1.5, Math.max(0.75, 1.0 / barSec + 0.6)); // the kick's tail, then 0.6 bar of quiet
  const end = (bars - gap) * BAR;
  const kick = [];
  for (let b = 0; b < bars; b++) {
    const every = b < bars / 2 ? 4 : b < bars - 2 ? 2 : 1;
    for (let s = 0; s < 16; s += every) {
      const t = (b * 16 + s) * STEP;
      if (t < end) kick.push({ t, d: STEP, k: 60, v: 0.4 + 0.5 * (t / end) });
    }
  }
  const sn = roll(bars).filter((n) => n.t < end);
  const out = { kick, riser: [{ t: 0, d: Math.round(end), k: 48, v: 0.9 }] };
  out[ids.snare ? 'snare' : 'clap'] = sn;
  return out;
}

// Sections one after another: form([[bars, { Track: 'pattern' | ['pattern', offsetBars, lengthBars] }], ...])
export function form(sections) {
  let at = 0;
  const out = [];
  for (const [bars, parts] of sections) {
    for (const [track, v] of Object.entries(parts)) {
      if (Array.isArray(v)) out.push([track, v[0], at + v[1], v[2]]);
      else out.push([track, v, at, bars]);
    }
    at += bars;
  }
  return out;
}

// arrangement section: sec(startBar, bars, { Track: 'patternKey', ... })
export const sec = (start, bars, parts) => Object.entries(parts).map(([track, pat]) => [track, pat, start, bars]);
// pitched hits on the 16th grid: "x..x" with a note name
export const hitsK = (str, note) => hits(str, midi(note));
// swing: delay every off-beat 16th by amt ticks (a 16th is 24)
export const swing = (notes, amt = 7) => notes.map((n) => ((n.t / STEP) % 2 === 1 ? { ...n, t: n.t + amt, d: Math.max(6, n.d - amt) } : n));
// triplet arpeggios: one chord per beat, three notes per beat
export function trip(beats, { v = 0.6, gate = 0.95 } = {}) {
  const out = [];
  beats.forEach((c, b) => c.split(' ').map(midi).forEach((k, j) => out.push({ t: b * PPQ + j * (PPQ / 3), d: Math.round((PPQ / 3) * gate), k, v: j === 0 ? v : v * 0.85 })));
  return out;
}
// one note per chord, held for lenSteps (bass roots, pads)
export const roots = (names, lenSteps, { v = 0.85, gate = 1 } = {}) => names.map((n, i) => ({ t: i * lenSteps * STEP, d: Math.round(lenSteps * STEP * gate), k: midi(n), v }));
// repeat each chord's root on the given 16th positions within its span
export const pulse = (names, lenSteps, at, { v = 0.8, gate = 1.4, oct = [] } = {}) => names.flatMap((n, i) => at.map((s, j) => ({ t: (i * lenSteps + s) * STEP, d: Math.round(STEP * gate), k: midi(n) + (oct[j] || 0), v: j === 0 ? v : v * 0.85 })));
// chord stabs on the given 16th positions within each chord's span
export const stabs = (chords, lenSteps, at, { v = 0.75, gate = 1 } = {}) => chords.flatMap((c, i) => at.flatMap((s) => c.split(' ').map((n) => ({ t: (i * lenSteps + s) * STEP, d: Math.round(STEP * gate), k: midi(n), v }))));
// a crescendo snare build over `bars` bars: quarters, eighths, then sixteenths
export function roll(bars = 4) {
  const out = [];
  for (let b = 0; b < bars; b++) {
    const every = b < bars / 4 ? 4 : b < bars / 2 ? 2 : 1;
    for (let s = 0; s < 16; s += every) out.push({ t: (b * 16 + s) * STEP, d: STEP, k: 60, v: 0.3 + 0.7 * ((b * 16 + s) / (bars * 16)) });
  }
  return out;
}
export { STEP, BAR, PPQ };
