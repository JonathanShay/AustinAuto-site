// The project a first visit opens with: a 32-bar deep house sketch made only from the built-in kit
// and the WebAssembly synths, so it plays with no downloads.
import { newChannel, newPattern, uid, COLORS, SYNTH_PRESETS, STEP, BAR, PPQ } from './state.js';
import { buildUp, BASE_PRESETS } from './compose.js';

export function makeDemo() {
  const ch = (name, color, over) => newChannel({ name, color, ...over });
  const kick = ch('Kick', COLORS[0], { sample: 'builtin:0', vol: 0.86 });
  const clap = ch('Clap', COLORS[1], { sample: 'builtin:2', vol: 0.7, rev: 0.22 });
  const chat = ch('Closed hat', COLORS[2], { sample: 'builtin:3', vol: 0.55, pan: 0.18, cut: true });
  const ohat = ch('Open hat', COLORS[6], { sample: 'builtin:4', vol: 0.5, pan: -0.12, cut: true, dly: 0.12 });
  const shkr = ch('Shaker', COLORS[7], { sample: 'builtin:7', vol: 0.45, pan: -0.35 });
  const rim = ch('Rim', COLORS[8], { sample: 'builtin:6', vol: 0.5, pan: 0.3, dly: 0.35 });
  const bass = ch('Acid bass', COLORS[3], { type: 'synth', oneshot: false, ...SYNTH_PRESETS['Acid bass'], reso: 0.55, cutoff: 260, fenv: 3, vol: 0.74 });
  const keys = ch('Glass pluck', COLORS[4], { type: 'synth', oneshot: false, ...SYNTH_PRESETS['Glass pluck'], vol: 0.6 });
  const pad = ch('Warm pad', COLORS[5], { type: 'synth', oneshot: false, ...SYNTH_PRESETS['Warm pad'], vol: 0.5 });
  const lead = ch('Supersaw lead', COLORS[9], { type: 'synth', oneshot: false, ...SYNTH_PRESETS['Supersaw lead'], vol: 0.5 });
  const riser = ch('Riser', COLORS[10], { type: 'synth', oneshot: false, ...BASE_PRESETS.Riser });
  const channels = [kick, clap, chat, ohat, shkr, rim, bass, keys, pad, lead, riser];

  const steps = (c, list, v = 0.8, k = 60) => list.map((s) => (Array.isArray(s) ? { t: s[0] * STEP, d: STEP, k, v: s[1] } : { t: s * STEP, d: STEP, k, v }));
  const notes = (list) => list.map(([s, k, d, v = 0.8]) => ({ t: s * STEP, d: d * STEP, k, v }));

  const groove = newPattern(1, { name: 'Groove', color: COLORS[0], len: BAR });
  groove.notes[kick.id] = steps(kick, [0, 4, 8, 12], 0.95);
  groove.notes[clap.id] = steps(clap, [4, 12], 0.8);
  groove.notes[chat.id] = steps(chat, [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15].map((s) => [s, s % 2 ? 0.55 : 0.32]));
  groove.notes[ohat.id] = steps(ohat, [2, 6, 10, 14], 0.62);
  groove.notes[shkr.id] = steps(shkr, [...Array(16).keys()].map((s) => [s, [0.5, 0.25, 0.7, 0.3][s % 4]]));
  groove.notes[rim.id] = steps(rim, [3, 10], 0.6);

  const hats = newPattern(2, { name: 'Hats intro', color: COLORS[2], len: BAR });
  hats.notes[chat.id] = steps(chat, [0, 2, 4, 6, 8, 10, 12, 14].map((s) => [s, s % 4 ? 0.55 : 0.35]));
  hats.notes[shkr.id] = steps(shkr, [...Array(16).keys()].map((s) => [s, [0.45, 0.2, 0.6, 0.25][s % 4]]));
  hats.notes[rim.id] = steps(rim, [11], 0.5);

  // Am7 | Fmaj7 | Cmaj7 | Em7
  const roots = [33, 29, 36, 28];
  const bassPat = newPattern(3, { name: 'Bassline', color: COLORS[3], len: BAR * 4 });
  bassPat.notes[bass.id] = roots.flatMap((r, b) => notes([
    [b * 16 + 2, r, 1.5, 0.9], [b * 16 + 6, r, 1.5, 0.8], [b * 16 + 7, r + 12, 0.75, 0.6],
    [b * 16 + 10, r, 1.5, 0.85], [b * 16 + 13, r + (b === 3 ? 3 : 7), 1, 0.7], [b * 16 + 14, r, 1.5, 0.8],
  ]));

  const chords = [[57, 60, 64, 67], [57, 60, 64, 65], [55, 59, 60, 64], [55, 59, 62, 64]];
  const stab = newPattern(4, { name: 'Chord stabs', color: COLORS[4], len: BAR * 4 });
  stab.notes[keys.id] = chords.flatMap((c, b) => [0, 3, 6, 10, 13].flatMap((s, i) => c.map((k) => ({ t: (b * 16 + s) * STEP, d: STEP * (i === 2 ? 2 : 1), k, v: i % 2 ? 0.6 : 0.8 }))));

  const padPat = newPattern(5, { name: 'Pad', color: COLORS[5], len: BAR * 4 });
  padPat.notes[pad.id] = chords.flatMap((c, b) => c.map((k) => ({ t: b * BAR, d: BAR, k: k - 12, v: 0.7 })));

  const leadPat = newPattern(6, { name: 'Lead hook', color: COLORS[9], len: BAR * 4 });
  leadPat.notes[lead.id] = notes([
    [0, 76, 3], [3, 74, 1], [4, 72, 2], [6, 69, 2], [8, 72, 3], [11, 74, 2], [13, 76, 3],
    [16, 79, 4], [20, 76, 2], [22, 74, 2], [24, 72, 6], [30, 74, 2],
    [32, 76, 3], [35, 74, 1], [36, 72, 2], [38, 69, 2], [40, 67, 4], [44, 69, 4],
    [48, 72, 3], [51, 71, 1], [52, 69, 8, 0.85], [60, 64, 4, 0.7],
  ]);

  // a 4-bar build: kick speeds up, the clap rolls, a riser sweeps, then a breath before the drop
  const build = newPattern(7, { name: 'Build', color: COLORS[8], len: BAR * 4 });
  const bu = buildUp(4, { clap: true }, 122);
  build.notes[kick.id] = bu.kick; build.notes[clap.id] = bu.clap; build.notes[riser.id] = bu.riser;

  const patterns = [groove, hats, bassPat, stab, padPat, leadPat, build];
  const trackNames = ['Drums', 'Hats', 'Bass', 'Chords', 'Pad', 'Lead', 'Build', 'Track 8', 'Track 9', 'Track 10'];
  const tracks = trackNames.map((name) => ({ id: uid('t'), name, mute: false }));
  const clip = (ti, p, startBar, bars) => ({ id: uid('k'), kind: 'pattern', pat: p.id, track: tracks[ti].id, start: startBar * BAR, len: bars * BAR, off: 0 });
  // 92 bars, about three minutes: intro, groove, verse, hook, breakdown, build, main section, outro
  const clips = [
    clip(1, hats, 0, 8), clip(4, padPat, 0, 8),
    clip(0, groove, 8, 8), clip(4, padPat, 8, 8),
    clip(0, groove, 16, 16), clip(2, bassPat, 16, 16), clip(3, stab, 16, 16),
    clip(0, groove, 32, 8), clip(2, bassPat, 32, 8), clip(3, stab, 32, 8), clip(4, padPat, 32, 8), clip(5, leadPat, 32, 8),
    clip(4, padPat, 40, 8), clip(3, stab, 40, 8), clip(5, leadPat, 40, 4),
    clip(6, build, 48, 4), clip(4, padPat, 48, 3),
    clip(0, groove, 52, 16), clip(2, bassPat, 52, 16), clip(3, stab, 52, 16), clip(4, padPat, 52, 16), clip(5, leadPat, 52, 16),
    clip(0, groove, 68, 8), clip(2, bassPat, 68, 8), clip(3, stab, 68, 8),
    clip(0, groove, 76, 8), clip(2, bassPat, 76, 8), clip(3, stab, 76, 8), clip(5, leadPat, 76, 8), clip(1, hats, 76, 8),
    clip(1, hats, 84, 8), clip(4, padPat, 84, 8), clip(3, stab, 84, 4),
  ];

  return {
    name: 'Night drive',
    bpm: 122, ppq: PPQ, mode: 'pattern', pattern: groove.id,
    loop: { on: false, start: 0, end: BAR * 4 },
    channels, patterns, tracks, clips,
    samples: Object.fromEntries(['Kick', 'Snare', 'Clap', 'Closed hat', 'Open hat', 'Tom', 'Rim', 'Shaker', '808 boom', 'Cowbell'].map((n, i) => [`builtin:${i}`, { name: n }])),
    fx: { revSize: 0.8, revDamp: 0.45, rev: 0.9, dlyBeats: 0.75, dlyFb: 0.4, dly: 0.75, dlyTone: 0.45, master: 0.85, glue: 0.45 },
  };
}
