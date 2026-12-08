// Sixteen more starter songs: public-domain classics in modern styles, and originals.
// Written in the note language from compose.js; every one uses only built-in sounds so it works offline.
import { midi, mel, hits, hitsK, block, arp, build, join, shiftBars, sec, swing, trip, roots, pulse, stabs, roll, form, STEP, BAR } from './compose.js';

// synth patches used by these songs (on top of the shared presets)
const P = {
  'Chip lead': { wave: 1, detune: 0, cutoff: 9000, reso: 0, atk: 0.001, dec: 0.2, sus: 0.75, rel: 0.04, vol: 0.5 },
  'Chip bass': { wave: 2, detune: 0, cutoff: 6000, atk: 0.001, dec: 0.1, sus: 0.9, rel: 0.03, vol: 0.75 },
  'Chip arp': { wave: 1, detune: 0, cutoff: 5000, atk: 0.001, dec: 0.08, sus: 0, rel: 0.03, vol: 0.32 },
  Organ: { wave: 1, detune: 4, sub: 0.55, cutoff: 3200, reso: 0.05, atk: 0.012, dec: 0.4, sus: 1, rel: 0.35, rev: 0.6 },
  'Dark bass': { wave: 0, detune: 6, cutoff: 420, reso: 0.4, fenv: 2.2, fdec: 0.14, atk: 0.002, dec: 0.2, sus: 0.5, rel: 0.05, drive: 0.5, mono: true },
  Reese: { wave: 4, spread: 0.28, sub: 0.6, cutoff: 520, reso: 0.15, atk: 0.01, dec: 0.5, sus: 0.9, rel: 0.12, drive: 0.6, mono: true },
  Wobble: { wave: 0, detune: 10, sub: 0.5, cutoff: 260, reso: 0.72, fenv: 4.2, fdec: 0.09, atk: 0.002, dec: 0.15, sus: 0.7, rel: 0.04, drive: 0.7, mono: true },
  'Squeeze box': { wave: 1, detune: 9, cutoff: 2600, reso: 0.1, atk: 0.02, dec: 0.3, sus: 0.85, rel: 0.08, rev: 0.15 },
  Riser: { wave: 3, noise: 1, cutoff: 9000, reso: 0.35, fenv: -6, fdec: 20, atk: 1.5, dec: 4, sus: 1, rel: 0.3, vol: 0.35, rev: 0.4 },
  Vinyl: { wave: 3, noise: 1, cutoff: 3600, reso: 0.1, atk: 0.5, sus: 1, rel: 1, vol: 0.12 },
  Growl: { wave: 4, spread: 0.25, sub: 0.3, cutoff: 380, reso: 0.82, fenv: 5, fdec: 0.06, atk: 0.002, dec: 0.12, sus: 0.6, rel: 0.04, drive: 0.95, mono: true },
  Screech: { wave: 1, detune: 18, cutoff: 900, reso: 0.88, fenv: 4, fdec: 0.1, atk: 0.002, dec: 0.15, sus: 0.5, rel: 0.05, drive: 0.8, mono: true, dly: 0.15 },
  Clav: { wave: 1, detune: 3, cutoff: 1800, reso: 0.35, fenv: 2.5, fdec: 0.08, atk: 0.001, dec: 0.12, sus: 0, rel: 0.05 },
  Strings: { wave: 4, spread: 0.45, cutoff: 2200, reso: 0.1, atk: 0.25, dec: 1, sus: 0.85, rel: 0.6, rev: 0.45 },
  'Big saw': { wave: 4, spread: 1, cutoff: 4200, reso: 0.15, fenv: 1.2, fdec: 0.3, atk: 0.003, dec: 0.3, sus: 0.6, rel: 0.2, drive: 0.25, rev: 0.3, dly: 0.15 },
};
const K = {
  kick: ['kick', 'Kick', { sample: 'builtin:0', vol: 0.88 }],
  snare: ['snare', 'Snare', { sample: 'builtin:1', vol: 0.72, rev: 0.3 }],
  clap: ['clap', 'Clap', { sample: 'builtin:2', vol: 0.62, rev: 0.25 }],
  chat: ['chat', 'Closed hat', { sample: 'builtin:3', vol: 0.42, pan: 0.2, cut: true }],
  ohat: ['ohat', 'Open hat', { sample: 'builtin:4', vol: 0.45, pan: -0.15 }],
  tom: ['tom', 'Toms', { sample: 'builtin:5', vol: 0.7, rev: 0.25 }],
  rim: ['rim', 'Rim', { sample: 'builtin:6', vol: 0.5, pan: 0.3, dly: 0.2 }],
  shaker: ['shaker', 'Shaker', { sample: 'builtin:7', vol: 0.4, pan: -0.3 }],
  boom: ['boom', '808', { sample: 'builtin:8', vol: 0.8 }],
  cow: ['cow', 'Cowbell', { sample: 'builtin:9', vol: 0.4, pan: 0.25 }],
  crash: ['crash', 'Crash', { sample: 'builtin:4', vol: 0.55, pan: -0.25, pitch: -4, rev: 0.35 }],
};
const song = (cfg) => build({ presets: P, ...cfg });
// drum hits at explicit 16th positions
const at = (steps, v = 0.9, k = 60) => steps.map((s) => ({ t: s * STEP, d: STEP, k, v }));

// ===== Public-domain classics =====

// Für Elise (Ludwig van Beethoven, 1810) as synth-pop. The 3/8 phrases run on 16ths; the left-hand
// arpeggios fall where Beethoven put them.
function elise() {
  const MEL = 'E5/1 D#5/1 E5/1 D#5/1 E5/1 B4/1 D5/1 C5/1 A4/2 -/1 C4/1 E4/1 A4/1 B4/2 -/1 E4/1 G#4/1 B4/1 C5/2 -/1 E4/1 E5/1 D#5/1 E5/1 D#5/1 E5/1 B4/1 D5/1 C5/1 A4/2 -/1 C4/1 E4/1 A4/1 B4/2 -/1 E4/1 C5/1 B4/1 A4/6 -/14';
  const units = [['A', 2], ['A', 8], ['E', 14], ['A', 20], ['A', 26], ['A', 32], ['E', 38], ['A', 44]];
  const lhN = { A: ['A2', 'E3', 'A3'], E: ['E2', 'E3', 'G#3'] };
  const lh = units.flatMap(([r, s], i) => (i === 0 || i === 4 ? [] : lhN[r].map((n, j) => ({ t: (s + j) * STEP, d: (6 - j) * STEP, k: midi(n), v: 0.6 }))));
  const bass = units.map(([r, s]) => ({ t: s * STEP, d: 6 * STEP, k: midi(r === 'A' ? 'A1' : 'E1'), v: 0.85 }));
  return song({
    name: 'Elise', bpm: 112,
    channels: [K.kick, K.clap, K.chat, K.ohat, ['keys', 'Piano', { preset: 'Soft keys', vol: 0.6, real: 'piano', realOver: { rel: 0.5 } }], ['pluck', 'Bells', { preset: 'Glass pluck', vol: 0.5 }], ['lead', 'Lead', { preset: 'Supersaw lead', vol: 0.42 }], ['bass', 'Bass', { preset: 'Sub bass', vol: 0.7 }]],
    patterns: [
      ['mel', 'Theme', 4, 4, { pluck: mel(MEL, { gate: 0.9 }), keys: lh }],
      ['melHi', 'Theme up high', 4, 9, { lead: mel(MEL, { gate: 0.9, shift: 12 }) }],
      ['bass', 'Bass', 4, 3, { bass }],
      ['beat', 'Pop beat', 1, 0, { kick: hits('x...x...x...x...'), clap: hits('....x.......x...'), chat: hits('~.o.~.o.~.o.~.oo'), ohat: hits('..x...x...x...x.') }],
      ['hats', 'Hats', 1, 2, { chat: hits('~.o.~.o.~.o.~.o.') }],
      ['bridge', 'Bridge', 4, 6, { keys: arp(['F3 A3 C4', 'E3 G3 C4', 'D3 G3 B3', 'E3 G#3 B3'], 16, [0, 1, 2, 3, 2, 1, 2, 3], { v: 0.55 }), pluck: mel('A5/8 G5/4 F5/4 E5/8 G5/8 D5/8 B4/4 G4/4 G#4/8 B4/8', { gate: 0.9 }), bass: roots(['F1', 'C2', 'G1', 'E1'], 16) }],
      ['beatHalf', 'Half beat', 1, 0, { kick: hits('x.......x.......'), clap: hits('........x.......'), chat: hits('~.o.~.o.~.o.~.o.') }],
    ],
    arrangement: form([
      [8, { Keys: 'mel' }],
      [8, { Keys: 'mel', Bass: 'bass', Drums: 'hats' }],
      [8, { Keys: 'mel', Bass: 'bass', Drums: 'beat' }],
      [8, { Keys: 'bridge', Drums: 'beatHalf' }],
      [4, { Keys: 'mel', Build: 'build:4' }],
      [16, { Keys: 'mel', Lead: 'melHi', Bass: 'bass', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [8, { Keys: 'bridge', Drums: 'beat' }],
      [4, { Keys: 'mel+2', Build: 'build:4' }],
      [16, { Keys: 'mel+2', Lead: 'melHi+2', Bass: 'bass+2', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [4, { Keys: 'mel+2' }],
    ]),
    order: ['Drums', 'Bass', 'Keys', 'Lead'],
  });
}

// Eine kleine Nachtmusik (Wolfgang Amadeus Mozart, 1787) as chiptune.
function nachtmusik() {
  const MEL = 'G4/4 -/2 D4/2 G4/4 -/2 D4/2 G4/2 D4/2 G4/2 B4/2 D5/8 C5/4 -/2 A4/2 C5/4 -/2 A4/2 C5/2 A4/2 F#4/2 A4/2 D4/8';
  const chords = ['G3 B3 D4', 'G3 B3 D4', 'F#3 A3 C4 D4', 'F#3 A3 C4 D4'];
  return song({
    name: 'Night Music', bpm: 140,
    channels: [K.kick, K.snare, K.chat, ['lead', 'Square lead', { preset: 'Chip lead' }], ['arp', 'Arpeggio', { preset: 'Chip arp' }], ['bass', 'Triangle bass', { preset: 'Chip bass' }]],
    patterns: [
      ['mel', 'Serenade', 4, 9, { lead: mel(MEL, { gate: 0.8 }) }],
      ['melHi', 'Serenade, octave up', 4, 4, { lead: mel(MEL, { gate: 0.8, shift: 12 }) }],
      ['bass', 'Bass', 4, 3, { bass: pulse(['G2', 'G2', 'D2', 'D2'], 16, [0, 2, 4, 6, 8, 10, 12, 14], { gate: 1.6, oct: [0, 7, 12, 7, 0, 7, 12, 7] }) }],
      ['arp', 'Arpeggio', 4, 6, { arp: arp(chords, 16, [0, 1, 2, 3, 2, 1], { v: 0.6 }) }],
      ['beat', 'Chip beat', 1, 0, { kick: hits('x.......x.x.....'), snare: hits('....x.......x...'), chat: hits('x.x.x.x.x.x.x.xx') }],
      ['trio', 'Trio in D', 4, 4, { lead: mel('F#5/4 A5/4 D6/8 B5/4 G5/4 D5/8 C#5/4 E5/4 A5/4 G5/4 F#5/16', { gate: 0.8 }), arp: arp(['D4 F#4 A4', 'G3 B3 D4', 'A3 C#4 E4 G4', 'D4 F#4 A4'], 16, [0, 1, 2, 3, 2, 1], { v: 0.55 }), bass: pulse(['D2', 'G2', 'A2', 'D2'], 16, [0, 2, 4, 6, 8, 10, 12, 14], { gate: 1.6, oct: [0, 7, 12, 7, 0, 7, 12, 7] }) }],
      ['box', 'Music box', 4, 7, { lead: mel(MEL, { gate: 0.5, shift: 12, v: 0.85 }) }],
      ['beatFill', 'Chip fill', 1, 8, { kick: hits('x.......x.......'), snare: hits('....x...x.x.xxxx') }],
    ],
    arrangement: form([
      [8, { Lead: 'mel', Bass: 'bass' }],
      [8, { Lead: 'mel', Bass: 'bass', Arp: 'arp', Drums: 'beat' }],
      [8, { Lead: 'melHi', Bass: 'bass', Arp: 'arp', Drums: 'beat' }],
      [16, { Lead: 'trio', Drums: ['beat', 0, 15], Fills: ['beatFill', 15, 1] }],
      [8, { Arp: 'box' }],
      [4, { Arp: ['box', 0, 3], Build: 'build:4' }],
      [16, { Lead: 'melHi', Bass: 'bass', Arp: 'arp', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [8, { Lead: 'trio', Drums: 'beat' }],
      [4, { Arp: ['box+2', 0, 3], Build: 'build:4' }],
      [16, { Lead: 'mel+2', Bass: 'bass+2', Arp: 'arp+2', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [8, { Lead: 'mel+2', Bass: 'bass+2' }],
    ]),
    order: ['Drums', 'Bass', 'Arp', 'Lead'],
  });
}

// Rondo alla Turca (Mozart, 1783) as drum & bass: the melody at half speed over a 172 BPM break.
function allaTurca() {
  const MEL = 'B4/1 A4/1 G#4/1 A4/1 C5/4 D5/1 C5/1 B4/1 C5/1 E5/4 F5/1 E5/1 D#5/1 E5/1 B5/1 A5/1 G#5/1 A5/1 B5/1 A5/1 G#5/1 A5/1 C6/4 E5/2 A5/2 B5/2 C6/2 B5/2 G#5/2 A5/4 -/16';
  const pads = ['A3 C4 E4', 'A3 C4 E4', 'G#3 B3 E4', 'A3 C4 E4', 'G#3 B3 E4', 'A3 C4 E4', 'A3 C4 E4', 'A3 C4 E4'];
  const bassR = ['A1', 'A1', 'E1', 'A1', 'E1', 'A1', 'A1', 'A1'];
  return song({
    name: 'Alla Turca', bpm: 172,
    channels: [K.kick, K.snare, K.chat, K.rim, ['reese', 'Reese bass', { preset: 'Reese', vol: 0.7 }], ['pad', 'Pad', { preset: 'Warm pad', vol: 0.4 }], ['pluck', 'Pluck', { preset: 'Glass pluck', vol: 0.5 }], ['lead', 'Lead', { preset: 'Supersaw lead', vol: 0.45 }]],
    patterns: [
      ['pluck', 'Theme (pluck)', 8, 4, { pluck: mel(MEL, { scale: 2, gate: 0.85 }) }],
      ['lead', 'Theme (lead)', 8, 9, { lead: mel(MEL, { scale: 2, gate: 0.85 }) }],
      ['pad', 'Pad', 8, 5, { pad: block(pads, 16, { v: 0.6 }) }],
      ['reese', 'Reese', 8, 3, { reese: roots(bassR, 16, { gate: 0.95 }) }],
      ['beat', 'Two-step', 1, 0, { kick: hits('x.........x.....'), snare: hits('....x.......x...'), chat: hits('~.o.~.o.~.o.~.oo'), rim: hits('.......~......~.') }],
      ['fill', 'Fill', 1, 8, { kick: hits('x.........x.....'), snare: hits('....x.....o.xxxx'), chat: hits('~.o.~.o.~.o.....') }],
      ['half', 'Half-time', 1, 1, { kick: hits('x...............'), snare: hits('........x.......'), chat: hits('~...~...~...~...') }],
    ],
    arrangement: form([
      [16, { Pad: 'pad', Melody: 'pluck' }],
      [8, { Pad: ['pad', 0, 6], Build: 'build:8' }], // at 172+ BPM the pad and reverb need two bars to clear
      [16, { Melody: 'lead', Bass: 'reese', Drums: ['beat', 0, 15], Fills: ['fill', 15, 1], Impact: ['impact', 0, 1] }],
      [8, { Melody: 'pluck', Bass: 'reese', Drums: ['beat', 0, 7], Fills: ['fill', 7, 1] }],
      [16, { Pad: 'pad', Melody: 'pluck', Drums: ['half', 8, 8] }],
      [8, { Pad: ['pad', 0, 6], Build: 'build:8' }], // at 172+ BPM the pad and reverb need two bars to clear
      [16, { Melody: 'lead', Pluck: 'pluck', Bass: 'reese', Drums: ['beat', 0, 15], Fills: ['fill', 15, 1], Impact: ['impact', 0, 1] }],
      [16, { Melody: 'lead+2', Bass: 'reese+2', Pad: 'pad+2', Drums: ['beat', 0, 15], Fills: ['fill', 15, 1], Impact: ['impact', 0, 1] }],
      [16, { Pluck: 'pluck+2', Pad: 'pad+2', Melody: ['lead+2', 8, 8] }],
      [8, { Pad: 'pad+2' }],
    ]),
    order: ['Drums', 'Bass', 'Pad', 'Melody'],
    fx: { revSize: 0.85, dlyBeats: 0.75, dlyFb: 0.35 },
  });
}

// Toccata in D minor (attributed to Johann Sebastian Bach, c. 1705) as darksynth.
function toccata() {
  const motif = (o) => `A${o}/1 G${o}/1 A${o}/10 -/4 G${o}/1 F${o}/1 E${o}/1 D${o}/1 C#${o}/4 D${o}/8`;
  const prog = ['D2', 'A1', 'A#1', 'A1'];
  const padC = ['D3 F3 A3', 'C#3 E3 A3', 'D3 F3 A#3', 'C#3 E3 A3'];
  return song({
    name: 'Toccata', bpm: 100,
    channels: [K.kick, K.snare, K.clap, K.chat, ['organ', 'Organ', { preset: 'Organ', vol: 0.5, real: 'organ', realOver: { rel: 0.6, rev: 0.6 } }], ['bass', 'Dark bass', { preset: 'Dark bass', vol: 0.72 }], ['pad', 'Choir pad', { preset: 'Strings', vol: 0.38 }], ['lead', 'Lead', { preset: 'Fuzz lead', vol: 0.45 }]],
    patterns: [
      ['hi', 'Motif, high', 2, 9, { organ: mel(motif(5)) }],
      ['mid', 'Motif, middle', 2, 9, { organ: mel(motif(4)) }],
      ['low', 'Motif, low', 2, 9, { organ: mel(motif(3)) }],
      ['dm', 'D minor chord', 1, 5, { organ: block(['D3 F3 A3 D4'], 16, { v: 0.75 }) }],
      ['dim', 'Diminished to D minor', 1, 4, { organ: join(block(['C#3 E3 G3 A#3'], 8, { v: 0.8 }), block(['D3 F3 A3 D4'], 8, { v: 0.9 }).map((n) => ({ ...n, t: n.t + 8 * STEP }))) }],
      ['bass', 'Driving bass', 4, 3, { bass: pulse(prog, 16, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], { gate: 0.8, oct: [0, 0, 12, 0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 12, 0, 12] }) }],
      ['pad', 'Pad', 4, 5, { pad: block(padC, 16) }],
      ['lead', 'Motif lead', 4, 2, { lead: join(mel(motif(5)), mel(motif(5), { at: 32 })) }],
      ['beat', 'Half-time', 1, 0, { kick: hits('x.....x...x.....'), snare: hits('........x.......'), clap: hits('........x.......'), chat: hits('~~o~~~o~~~o~~~o~') }],
      ['end', 'Final chord', 2, 4, { organ: block(['D2 A2 D3 F3 A3 D4'], 32, { v: 0.95 }), kick: hits('x'), clap: hits('x') }],
      ['organPad', 'Organ chords', 4, 5, { organ: block(['D3 F3 A3', 'C#3 E3 A3', 'D3 F3 A#3', 'C#3 E3 A3'], 16, { v: 0.6 }) }],
      ['toms', 'Snare fill', 1, 8, { kick: hits('x.....x...x.....'), snare: hits('....x...x.x.xxxx') }],
    ],
    arrangement: [
      ['Organ', 'hi', 0, 2], ['Organ', 'dm', 2, 1], ['Organ', 'mid', 3, 2], ['Organ', 'dm', 5, 1], ['Organ', 'low', 6, 2], ['Organ', 'dim', 8, 1],
      ...form([
        [8, { Bass: 'bass', Pad: 'pad', Drums: 'beat' }],
        [8, { Bass: 'bass', Pad: 'pad', Drums: 'beat', Lead: 'lead' }],
        [8, { Organ: 'organPad', Pad: 'pad', Motif: ['mid', 4, 2] }],
        [4, { Build: 'build:4', Organ: ['dm', 0, 1] }],
        [16, { Bass: 'bass', Pad: 'pad', Drums: ['beat', 0, 15], Fills: ['toms', 15, 1], Lead: 'lead', Organ: 'organPad', Impact: ['impact', 0, 1] }],
        [16, { Bass: 'bass+2', Pad: 'pad+2', Drums: ['beat', 0, 15], Fills: ['toms', 15, 1], Lead: 'lead+2', Organ: 'organPad+2', Impact: ['impact', 0, 1] }],
        [1, { Organ: 'dim+2' }],
        [2, { Organ: 'end+2' }],
      ]).map(([t, k, st, b]) => [t, k, st + 9, b]),
    ],
    order: ['Drums', 'Bass', 'Pad', 'Organ', 'Lead'],
    fx: { revSize: 0.95, revDamp: 0.3, rev: 1.1 },
  });
}

// Moonlight Sonata, first movement (Beethoven, 1801) as lo-fi: the triplet arpeggios over a soft swung beat.
function moonlight() {
  const C = 'G#3 C#4 E4';
  const arps = trip([C, C, C, C, C, C, C, C, 'A3 C#4 E4', 'A3 C#4 E4', 'A3 D4 F#4', 'A3 D4 F#4', 'G#3 C4 F#4', 'G#3 C4 F#4', 'G#3 C4 D#4', 'G#3 C4 D#4'], { v: 0.55 });
  const bass = join(roots(['C#2', 'B1'], 16), [{ t: 2 * BAR, d: BAR / 2, k: midi('A1'), v: 0.85 }, { t: 2.5 * BAR, d: BAR / 2, k: midi('F#1'), v: 0.85 }, { t: 3 * BAR, d: BAR, k: midi('G#1'), v: 0.85 }]);
  const oct = bass.map((n) => ({ ...n, k: n.k + 12, v: 0.5 }));
  return song({
    name: 'Moonlight', bpm: 64,
    channels: [K.kick, ['snare', 'Snare', { sample: 'builtin:1', vol: 0.45, rev: 0.4 }], K.shaker, ['keys', 'Piano', { preset: 'Soft keys', vol: 0.62, rev: 0.35, real: 'piano', realOver: { rel: 0.9 } }], ['bass', 'Low piano', { preset: 'Soft keys', vol: 0.55, cutoff: 1400, real: 'piano', realOver: { rel: 0.9 } }], ['sub', 'Sub', { preset: 'Sub bass', vol: 0.5 }], ['vinyl', 'Vinyl', { preset: 'Vinyl' }], ['flute', 'Flute', { preset: 'Soft keys', vol: 0.5, rev: 0.45, dly: 0.2, real: 'flute', realOver: { rel: 0.5, rev: 0.45 } }]],
    patterns: [
      ['arps', 'Triplet arpeggios', 4, 4, { keys: arps }],
      ['bass', 'Bass octaves', 4, 3, { bass: oct, sub: bass }],
      ['beat', 'Lo-fi beat', 1, 0, { kick: swing(hits('x......x..x.....')), snare: hits('....o.......o...'), shaker: swing(hits('~.~.~.~.~.~.~.~.')) }],
      ['vinyl', 'Vinyl hiss', 4, 7, { vinyl: [{ t: 0, d: 4 * BAR, k: 24, v: 0.6 }] }],
      ['melody', 'Flute melody', 4, 9, { flute: mel('E5/16 E5/8 D#5/8 C#5/8 D5/8 C5/16', { gate: 0.95, v: 0.6 }) }],
      ['end', 'Final chord', 4, 4, { keys: block(['G#3 C#4 E4'], 64, { v: 0.6 }), bass: roots(['C#2'], 64, { v: 0.7 }), sub: roots(['C#2'], 64, { v: 0.6 }) }],
    ],
    arrangement: form([
      [8, { Piano: 'arps', Bass: 'bass', Vinyl: 'vinyl' }],
      [16, { Piano: 'arps', Bass: 'bass', Vinyl: 'vinyl', Drums: 'beat' }],
      [8, { Piano: 'arps', Bass: 'bass', Vinyl: 'vinyl', Drums: 'beat', Melody: 'melody' }],
      [8, { Piano: 'arps', Vinyl: 'vinyl' }],
      [4, { Piano: 'arps', Bass: 'bass', Vinyl: 'vinyl', Drums: 'beat', Melody: 'melody' }],
      [4, { Piano: 'end', Vinyl: 'vinyl' }],
    ]),
    order: ['Drums', 'Bass', 'Piano', 'Vinyl'],
    fx: { revSize: 0.88, revDamp: 0.6, rev: 1, glue: 0.35 },
  });
}

// Symphony No. 5 (Beethoven, 1808) as metal.
function fifth() {
  const FATE = '-/2 G4/2 G4/2 G4/2 Eb4/24 -/2 F4/2 F4/2 F4/2 D4/24';
  const RIFF = '-/2 G4/2 G4/2 G4/2 Eb4/8 -/2 Ab4/2 Ab4/2 Ab4/2 G4/8 -/2 Eb5/2 Eb5/2 Eb5/2 C5/8 -/2 G4/2 G4/2 G4/2 D4/8';
  const chug = (rootsList) => rootsList.flatMap((r, b) => [...Array(16).keys()].flatMap((s) => {
    const v = s % 4 === 0 ? 0.9 : 0.5;
    return [{ t: (b * 16 + s) * STEP, d: STEP * 0.8, k: midi(r), v }, { t: (b * 16 + s) * STEP, d: STEP * 0.8, k: midi(r) + 7, v }];
  }));
  const hitsFate = (notes) => notes.flatMap((n) => [n, { ...n, k: n.k + 7 }]);
  return song({
    name: 'Fate', bpm: 152,
    channels: [K.kick, K.snare, K.crash, K.tom, ['bass', 'Bass guitar', { preset: 'Pulse bass', wave: 0, cutoff: 900, drive: 0.6, vol: 0.7, real: 'bass-electric', realOver: { rel: 0.08 } }], ['rhythm', 'Rhythm guitar', { preset: 'Fuzz guitar', vol: 0.5, pan: -0.3, real: 'guitar-electric', realOver: { drive: 0.85, cutoff: 6500, rel: 0.08 } }], ['lead', 'Lead guitar', { preset: 'Fuzz lead', vol: 0.55, pan: 0.15, real: 'guitar-electric', realOver: { drive: 0.7, rel: 0.15, dly: 0.18, rev: 0.2 } }], ['strings', 'Cellos', { preset: 'Strings', vol: 0.45, real: 'cello', realOver: { rel: 0.4, rev: 0.4 } }]],
    patterns: [
      ['fate', 'Fate motif', 4, 0, { lead: mel(FATE), bass: mel(FATE, { shift: -24 }), rhythm: hitsFate(mel(FATE, { shift: -12 })), strings: mel(FATE, { shift: -12 }), crash: at([8, 40], 0.95), kick: at([2, 4, 6, 8, 34, 36, 38, 40], 0.9) }],
      ['chug', 'Heavy riff', 4, 1, { rhythm: chug(['C3', 'C3', 'G#2', 'G2']), bass: pulse(['C2', 'C2', 'G#1', 'G1'], 16, [0, 4, 8, 12], { gate: 3.5 }) }],
      ['riff', 'Melody riff', 4, 9, { lead: mel(RIFF, { gate: 0.9 }) }],
      ['heavy', 'Double kick', 1, 2, { kick: hits('xoxoxoxoxoxoxoxo'), snare: hits('....x.......x...'), crash: hits('x...............') }],
      ['half', 'Half-time', 1, 3, { kick: hits('x.....x.........'), snare: hits('........x.......'), tom: join(hits('............x.x.', 67)) }],
      ['end', 'Final hit', 2, 4, { rhythm: block(['C3 G3 C4'], 32, { v: 0.95 }), bass: mel('C2/32', { v: 0.95 }), lead: mel('C5/32'), crash: hits('x'), kick: hits('x'), snare: hits('x') }],
      ['gallop', 'Gallop riff', 4, 6, { rhythm: ['C3', 'C3', 'G#2', 'G2'].flatMap((r, b) => [...'x.xxx.xxx.xxx.xx'].flatMap((c, st) => (c === 'x' ? [0, 7].map((iv) => ({ t: (b * 16 + st) * STEP, d: STEP * 0.8, k: midi(r) + iv, v: st % 4 === 0 ? 0.9 : 0.6 })) : []))), bass: pulse(['C2', 'C2', 'G#1', 'G1'], 16, [0, 3, 4, 7, 8, 11, 12, 15], { gate: 0.9 }) }],
      ['gallopDrums', 'Gallop drums', 1, 2, { kick: hits('x.xxx.xxx.xxx.xx'), snare: hits('....x.......x...'), crash: hits('x...............') }],
      ['strBreak', 'Cello break', 4, 5, { strings: mel('-/2 G3/2 G3/2 G3/2 D#3/24 -/2 F3/2 F3/2 F3/2 D3/24', { v: 0.7 }), tom: join(hits('x.......x.......', 55), shiftBars(hits('x.......x.x.x.x.', 55), 3)) }],
    ],
    arrangement: form([
      [4, { Riff: 'fate' }],
      [8, { Guitars: 'chug', Drums: 'heavy', Lead: ['riff', 4, 4] }],
      [4, { Riff: 'fate', Drums: 'half' }],
      [8, { Guitars: 'chug', Drums: 'heavy', Lead: 'riff' }],
      [16, { Guitars: 'gallop', Drums: 'gallopDrums' }],
      [8, { Strings: 'strBreak' }],
      [4, { Build: 'build:4' }],
      [4, { Riff: 'fate', Drums: 'heavy' }],
      [16, { Guitars: 'chug', Drums: 'heavy', Lead: 'riff', Impact: ['impact', 0, 1] }],
      [8, { Guitars: 'chug+2', Drums: 'heavy', Lead: 'riff+2', Impact: ['impact', 0, 1] }],
      [16, { Guitars: 'gallop+2', Drums: 'gallopDrums', Lead: 'riff+2' }],
      [4, { Riff: 'fate+2', Drums: 'half' }],
      [8, { Guitars: 'chug+2', Drums: 'heavy', Lead: 'riff+2' }],
      [2, { Riff: 'end+2' }],
    ]),
    order: ['Drums', 'Guitars', 'Riff', 'Lead'],
    fx: { revSize: 0.6, rev: 0.7, glue: 0.6 },
  });
}

// Frère Jacques (traditional, 18th century) as minimal techno, sung as a three-voice round.
function brotherJohn() {
  const FJ = 'C4/4 D4/4 E4/4 C4/4 C4/4 D4/4 E4/4 C4/4 E4/4 F4/4 G4/8 E4/4 F4/4 G4/8 G4/2 A4/2 G4/2 F4/2 E4/4 C4/4 G4/2 A4/2 G4/2 F4/2 E4/4 C4/4 C4/4 G3/4 C4/8 C4/4 G3/4 C4/8';
  return song({
    name: 'Brother John', bpm: 126,
    channels: [K.kick, K.clap, K.chat, K.ohat, K.rim, ['v1', 'Voice 1', { preset: 'Glass pluck', vol: 0.5, pan: -0.3 }], ['v2', 'Voice 2', { preset: 'Chip lead', vol: 0.34, pan: 0.3, dly: 0.25, rev: 0.3 }], ['v3', 'Voice 3', { preset: 'Acid bass', vol: 0.55, cutoff: 500, reso: 0.6 }], ['pedal', 'Pedal bass', { preset: 'Sub bass', vol: 0.6 }]],
    patterns: [
      ['v1', 'Round, voice 1', 8, 4, { v1: mel(FJ, { shift: 12, gate: 0.85 }) }],
      ['v2', 'Round, voice 2', 8, 9, { v2: mel(FJ, { shift: 12, gate: 0.6 }) }],
      ['v3', 'Round, voice 3', 8, 3, { v3: mel(FJ, { shift: -12, gate: 0.5 }) }],
      ['pedal', 'Pedal', 1, 6, { pedal: hitsK('..x...x...x...x.', 'C2') }],
      ['beat', 'Techno', 1, 0, { kick: hits('x...x...x...x...'), ohat: hits('..x...x...x...x.'), chat: hits('~~~~~~~~~~~~~~~~'), rim: hits('...o..o....o..o.') }],
      ['full', 'Techno with clap', 1, 1, { kick: hits('x...x...x...x...'), clap: hits('....x.......x...'), ohat: hits('..x...x...x...x.'), chat: hits('~~o~~~o~~~o~~~o~'), rim: hits('...o..o....o..o.') }],
      ['hats', 'Hats only', 1, 2, { chat: hits('~~o~~~o~~~o~~~o~'), ohat: hits('..x...x...x...x.'), rim: hits('...o..o....o..o.') }],
    ],
    arrangement: [
      ...sec(0, 8, { Drums: 'beat' }),
      ...[8, 16, 24, 32].map((b) => ['Voice 1', 'v1', b, 8]), ...[10, 18, 26].map((b) => ['Voice 2', 'v2', b, 8]), ['Voice 2', 'v2', 34, 6],
      ...[12, 20, 28].map((b) => ['Voice 3', 'v3', b, 8]), ['Voice 3', 'v3', 36, 4],
      ...sec(8, 32, { Drums: 'full', Bass: 'pedal' }),
      ...sec(40, 8, { Drums: 'hats', 'Voice 2': 'v2' }),
      ...sec(48, 8, { Build: 'build:8', 'Voice 1': 'v1' }),
      ['Impact', 'impact', 56, 1],
      ...[56, 64, 72, 80].map((b) => ['Voice 1', 'v1+5', b, 8]), ...[58, 66, 74].map((b) => ['Voice 2', 'v2+5', b, 8]), ['Voice 2', 'v2+5', 82, 6],
      ...[60, 68, 76].map((b) => ['Voice 3', 'v3+5', b, 8]), ['Voice 3', 'v3+5', 84, 4],
      ...sec(56, 32, { Drums: 'full', Bass: 'pedal+5' }),
      ...sec(88, 8, { Drums: 'beat' }), ...sec(88, 4, { Bass: 'pedal+5' }),
    ],
    order: ['Drums', 'Bass', 'Voice 1', 'Voice 2', 'Voice 3'],
  });
}

// Twinkle, Twinkle, Little Star (traditional French melody, 1761) as future bass.
function littleStar() {
  const MEL = 'C4/4 C4/4 G4/4 G4/4 A4/4 A4/4 G4/8 F4/4 F4/4 E4/4 E4/4 D4/4 D4/4 C4/8 G4/4 G4/4 F4/4 F4/4 E4/4 E4/4 D4/8 G4/4 G4/4 F4/4 F4/4 E4/4 E4/4 D4/8 C4/4 C4/4 G4/4 G4/4 A4/4 A4/4 G4/8 F4/4 F4/4 E4/4 E4/4 D4/4 D4/4 C4/8';
  const Cc = 'C4 E4 G4', Fc = 'C4 F4 A4', Gc = 'B3 D4 G4';
  const half = [Cc, Cc, Fc, Cc, Fc, Cc, Gc, Cc, Cc, Fc, Cc, Gc, Cc, Fc, Cc, Gc, Cc, Cc, Fc, Cc, Fc, Cc, Gc, Cc];
  const rootOf = { [Cc]: 'C2', [Fc]: 'F1', [Gc]: 'G1' };
  return song({
    name: 'Little Star', bpm: 150,
    channels: [K.kick, K.snare, K.clap, K.chat, ['chords', 'Super chords', { preset: 'Big saw', vol: 0.4 }], ['pad', 'Pad', { preset: 'Warm pad', vol: 0.38 }], ['sub', 'Sub', { preset: 'Sub bass', vol: 0.7 }], ['lead', 'Xylophone', { preset: 'Glass pluck', vol: 0.6, real: 'xylophone', realOver: { rel: 0.3, rev: 0.3, dly: 0.2 } }], ['vox', 'Bell lead', { preset: 'Supersaw lead', vol: 0.4 }]],
    patterns: [
      ['mel', 'Melody (bells)', 12, 7, { lead: mel(MEL, { shift: 12, gate: 0.85 }) }],
      ['melBig', 'Melody (lead)', 12, 9, { vox: mel(MEL, { shift: 12, gate: 0.9 }) }],
      ['pad', 'Pad', 12, 5, { pad: block(half, 8, { v: 0.6 }) }],
      ['stabs', 'Chord stabs', 12, 4, { chords: stabs(half, 8, [0, 3, 6], { gate: 1.6 }), sub: roots(half.map((c) => rootOf[c]), 8) }],
      ['beat', 'Half-time', 1, 0, { kick: hits('x.........x.....'), snare: hits('........x.......'), clap: hits('........x.......'), chat: hits('~.o.~.o~~.o.~ooo') }],
      ['light', 'Light beat', 1, 1, { kick: hits('x.......x.......'), chat: hits('~.o.~.o.~.o.~.o.') }],
    ],
    arrangement: form([
      [12, { Melody: 'mel', Chords: 'pad' }],
      [12, { Melody: 'mel', Chords: 'pad', Drums: 'light' }],
      [4, { Build: 'build:4', Chords: ['pad', 0, 4] }],
      [12, { Melody: 'melBig', Chords: 'stabs', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [12, { Melody: 'mel', Chords: 'stabs', Pad: 'pad', Drums: 'beat' }],
      [12, { Melody: 'mel', Pad: 'pad' }],
      [4, { Build: 'build:4' }],
      [12, { Melody: 'melBig+2', Chords: 'stabs+2', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [12, { Melody: 'mel+2', Chords: 'stabs+2', Pad: 'pad+2', Drums: 'beat' }],
      [8, { Chords: ['stabs+2', 0, 8], Drums: 'beat' }],
      [12, { Melody: 'mel+2', Pad: 'pad+2' }],
    ]),
    order: ['Drums', 'Chords', 'Pad', 'Melody'],
    fx: { revSize: 0.85, dlyBeats: 0.5, dlyFb: 0.4 },
  });
}

// Drunken Sailor (traditional sea shanty) as folk-punk.
function drunkenSailor() {
  const MEL = 'A4/4 A4/2 A4/2 A4/4 A4/2 A4/2 A4/4 D4/4 F4/4 A4/4 G4/4 G4/2 G4/2 G4/4 G4/2 G4/2 G4/4 C4/4 E4/4 G4/4 A4/4 A4/2 A4/2 A4/4 A4/2 A4/2 A4/4 B4/4 C5/4 D5/4 C5/4 A4/4 G4/4 E4/4 D4/8 D4/8';
  const ch = ['D3', 'D3', 'D3', 'D3', 'C3', 'C3', 'C3', 'C3', 'D3', 'D3', 'D3', 'D3', 'A2', 'C3', 'D3', 'D3'];
  const power = ch.flatMap((r, i) => [0, 2, 4, 6].flatMap((s) => [{ t: (i * 8 + s) * STEP, d: STEP * 1.3, k: midi(r), v: s ? 0.6 : 0.85 }, { t: (i * 8 + s) * STEP, d: STEP * 1.3, k: midi(r) + 7, v: s ? 0.6 : 0.85 }]));
  return song({
    name: 'Drunken Sailor', bpm: 160,
    channels: [K.kick, K.snare, K.chat, K.crash, ['accordion', 'Harmonium', { preset: 'Squeeze box', vol: 0.55, real: 'harmonium', realOver: { rel: 0.12 } }], ['guitar', 'Guitar', { preset: 'Fuzz guitar', vol: 0.5, pan: -0.25, real: 'guitar-electric', realOver: { drive: 0.85, cutoff: 6500, rel: 0.08 } }], ['bass', 'Bass', { preset: 'Pulse bass', wave: 0, cutoff: 1000, drive: 0.4, vol: 0.7, real: 'bass-electric', realOver: { rel: 0.08 } }], ['lead', 'Lead guitar', { preset: 'Fuzz lead', vol: 0.5, pan: 0.2, real: 'guitar-electric', realOver: { drive: 0.7, rel: 0.15, dly: 0.18, rev: 0.2 } }]],
    patterns: [
      ['acc', 'Shanty (accordion)', 8, 7, { accordion: mel(MEL, { gate: 0.85 }) }],
      ['lead', 'Shanty (guitar)', 8, 9, { lead: mel(MEL, { gate: 0.85 }) }],
      ['gtr', 'Power chords', 8, 6, { guitar: power, bass: pulse(ch.map((r) => r.replace('3', '2').replace('A2', 'A1')), 8, [0, 2, 4, 6], { gate: 1.5 }) }],
      ['stomp', 'Stomp', 1, 1, { kick: hits('x.......x.......'), chat: hits('x.x.x.x.x.x.x.x.') }],
      ['punk', 'Punk beat', 1, 0, { kick: hits('x.....x.x.......'), snare: hits('....x.......x...'), chat: hits('x.x.x.x.x.x.x.x.') }],
      ['crash', 'Crash', 1, 2, { crash: hits('x'), kick: hits('x') }],
      ['tremolo', 'Tremolo guitars', 4, 6, { guitar: ['D3', 'D3', 'C3', 'C3'].flatMap((r, b) => [...Array(16).keys()].flatMap((st) => [0, 7].map((iv) => ({ t: (b * 16 + st) * STEP, d: STEP * 0.7, k: midi(r) + iv, v: 0.4 + 0.5 * ((b * 16 + st) / 64) })))) }],
      ['bassBreak', 'Bass break', 8, 3, { bass: pulse(ch.map((r) => r.replace('3', '2').replace('A2', 'A1')), 8, [0, 2, 4, 6], { gate: 1.5 }) }],
    ],
    arrangement: form([
      [8, { Melody: 'acc', Drums: 'stomp' }],
      [8, { Melody: 'acc', Guitars: 'gtr', Drums: 'punk', Cymbals: ['crash', 0, 1] }],
      [8, { Melody: 'lead', Guitars: 'gtr', Drums: 'punk', Cymbals: ['crash', 0, 1] }],
      [8, { Melody: 'acc', Drums: 'stomp' }],
      [8, { Melody: 'acc', Lead: 'lead', Guitars: 'gtr', Drums: 'punk', Cymbals: ['crash', 0, 1] }],
      [8, { Melody: 'acc+2', Guitars: 'gtr+2', Drums: 'punk', Cymbals: ['crash', 0, 1] }],
      [8, { Melody: 'lead+2', Guitars: 'gtr+2', Drums: 'punk' }],
      [8, { Bass: 'bassBreak+2', Drums: 'stomp' }],
      [4, { Guitars: ['tremolo+2', 0, 3.25], Build: 'build:4' }],
      [16, { Melody: 'acc+2', Lead: 'lead+2', Guitars: 'gtr+2', Drums: 'punk', Impact: ['impact', 0, 1] }],
      [8, { Melody: 'acc+5', Lead: 'lead+5', Guitars: 'gtr+5', Drums: 'punk', Cymbals: ['crash', 0, 1] }],
      [8, { Melody: 'lead+5', Guitars: 'gtr+5', Drums: 'punk' }],
      [8, { Melody: 'acc+5', Lead: 'lead+5', Guitars: 'gtr+5', Drums: 'punk', Cymbals: ['crash', 0, 1] }],
      [8, { Melody: 'acc+5', Drums: 'stomp' }],
      [1, { Cymbals: 'crash' }],
    ]),
    order: ['Drums', 'Cymbals', 'Guitars', 'Melody', 'Lead'],
    fx: { glue: 0.55 },
  });
}

// ===== Originals =====

function outrun() {
  const prog = ['A3 C4 E4', 'F3 A3 C4', 'G3 C4 E4', 'G3 B3 D4'];
  const MEL = 'E5/6 D5/2 C5/4 E5/4 F5/6 E5/2 C5/4 A4/4 G4/6 A4/2 C5/4 E5/4 D5/8 B4/4 G4/4';
  return song({
    name: 'Outrun 1986', bpm: 106,
    channels: [K.kick, K.snare, K.clap, K.chat, K.tom, ['bass', 'Pulse bass', { preset: 'Pulse bass', vol: 0.7 }], ['arp', 'Arp', { preset: 'Glass pluck', vol: 0.42, pan: -0.2 }], ['pad', 'Pad', { preset: 'Warm pad', vol: 0.42 }], ['lead', 'Lead', { preset: 'Supersaw lead', vol: 0.5 }]],
    patterns: [
      ['pad', 'Chords', 4, 5, { pad: block(prog, 16) }],
      ['bass', 'Bass pulse', 4, 3, { bass: pulse(['A1', 'F1', 'C2', 'G1'], 16, [0, 2, 4, 6, 8, 10, 12, 14], { gate: 1.4, oct: [0, 0, 12, 0, 0, 0, 12, 0] }) }],
      ['arp', 'Arpeggio', 4, 6, { arp: arp(prog, 16, [0, 1, 2, 3, 2, 1, 2, 3], { v: 0.65 }) }],
      ['lead', 'Lead', 4, 9, { lead: mel(MEL, { gate: 0.92 }) }],
      ['beat', 'Gated beat', 1, 0, { kick: hits('x.......x.......'), snare: hits('....x.......x...'), clap: hits('....x.......x...'), chat: hits('~.o.~.o.~.o.~.oo') }],
      ['fill', 'Tom fill', 1, 8, { kick: hits('x.......'), tom: join(hits('........x.x.....', 67), hits('............x.x.', 60)), snare: hits('....x...') }],
      ['bridge', 'Bridge', 4, 4, { pad: block(['D3 F3 A3', 'F3 A3 C4', 'G3 B3 D4', 'E3 G#3 B3'], 16), bass: pulse(['D2', 'F1', 'G1', 'E1'], 16, [0, 2, 4, 6, 8, 10, 12, 14], { gate: 1.4, oct: [0, 0, 12, 0, 0, 0, 12, 0] }), lead: mel('D5/8 F5/8 A5/8 G5/8 B5/8 D6/8 G#5/16', { gate: 0.92 }) }],
    ],
    arrangement: form([
      [8, { Chords: 'pad', Arp: 'arp' }],
      [8, { Chords: 'pad', Arp: 'arp', Bass: 'bass' }],
      [8, { Chords: 'pad', Arp: 'arp', Bass: 'bass', Drums: ['beat', 0, 7], Fills: ['fill', 7, 1] }],
      [16, { Chords: 'pad', Arp: 'arp', Bass: 'bass', Lead: 'lead', Drums: ['beat', 0, 15], Fills: ['fill', 15, 1] }],
      [8, { Chords: 'pad', Arp: 'arp' }],
      [8, { Bridge: 'bridge', Drums: ['beat', 0, 7], Fills: ['fill', 7, 1] }],
      [16, { Chords: 'pad+2', Arp: 'arp+2', Bass: 'bass+2', Lead: 'lead+2', Drums: ['beat', 0, 15], Fills: ['fill', 15, 1], Impact: ['impact', 0, 1] }],
      [8, { Chords: 'pad+2', Arp: 'arp+2' }],
    ]),
    order: ['Drums', 'Bass', 'Chords', 'Arp', 'Lead'],
    fx: { revSize: 0.9, rev: 1, dlyBeats: 0.75, dlyFb: 0.45 },
  });
}

// Halfstep: a three-minute dubstep track in F minor at 140 (half-time feel).
// Intro, build, drop, a melodic breakdown, a second build, a longer drop with a triplet switch-up, outro.
function halfstep() {
  const pads = ['F3 G#3 C4', 'C#3 F3 G#3', 'C3 D#3 G#3', 'A#2 D#3 G3'];
  const wobRoots = ['F1', 'C#2', 'G#1', 'D#1'], subRoots = ['F1', 'C#1', 'G#1', 'D#1'];
  const HOOK = 'C5/4 G#4/4 F4/4 G4/4 G#4/8 C5/8 A#4/4 G#4/4 G4/4 D#4/4 F4/16';
  const KEYS = 'C5/8 G#4/4 G4/4 F4/12 G#4/4 C5/6 D#5/2 C5/4 A#4/4 G4/16 C5/4 C#5/4 C5/4 G#4/4 F5/8 D#5/4 C#5/4 C5/8 D#5/8 A#4/8 G4/8';
  // one bar of bass in a rhythm written with X for the note, e.g. 'X/3 X/3 X/2 -/8'
  const bar = (rhythm, note, i, o = {}) => mel(rhythm.replace(/X/g, note), { at: i * 16, gate: 0.82, ...o });
  const four = (rhythm, roots, o) => roots.flatMap((r, i) => bar(rhythm, r, i, o));
  const WUB = 'X/3 X/3 X/2 X/2 X/2 X/1 X/1 X/1 X/1';
  const EIGHTS = 'X/2 X/2 X/2 X/2 X/2 X/2 X/2 X/2';
  const GROWL = 'X/1 -/2 X/1 -/2 X/2 -/2 X/1 X/1 -/4';
  const SCREECH = 'X/2 X/2 -/2 X/2 X/1 X/1 X/2 X/1 X/1 X/2';
  // triplet wobbles: twelve per bar
  const triplets = (roots) => roots.flatMap((r, i) => [...Array(12).keys()].map((j) => ({ t: i * BAR + j * 32, d: 26, k: midi(r), v: j % 3 === 0 ? 0.95 : 0.75 })));
  // a stutter: 32nd-note repeats over the last half bar of each bar listed
  const stutter = (notes, bars) => bars.flatMap((bi) => [...Array(16).keys()].map((j) => ({ t: bi * BAR + BAR / 2 + j * 12, d: 9, k: midi(notes[bi % notes.length]), v: 0.5 + j / 32 })));
  const tripHats = [...Array(12).keys()].map((j) => ({ t: j * 32, d: STEP, k: 60, v: j % 3 === 0 ? 0.55 : 0.32 }));
  // the build: kick speeds up and the snare rolls, then three quarters of a bar of silence before the drop
  const buildKick = join(...[0, 1, 2, 3].map((b) => shiftBars(hits('x...x...x...x...'), b)), ...[4, 5].map((b) => shiftBars(hits('x.x.x.x.x.x.x.x.'), b)), shiftBars(hits('xxxxxxxxxxxxxxxx'), 6), shiftBars(hits('xx'), 7))
    .map((n) => ({ ...n, v: 0.4 + 0.5 * (n.t / (8 * BAR)) })); // builds from soft to full
  const buildSnare = join(roll(4), shiftBars(roll(4).map((n) => ({ ...n, v: Math.min(1, n.v + 0.25) })), 4)).filter((n) => n.t < 7.25 * BAR); // then three quarters of a bar of silence before the drop
  return song({
    name: 'Halfstep', bpm: 140,
    channels: [K.kick, K.snare, K.clap, K.chat, K.rim, K.shaker, K.crash, K.boom,
      ['wobble', 'Wobble bass', { preset: 'Wobble', vol: 0.62 }],
      ['growl', 'Growl bass', { preset: 'Growl', vol: 0.55 }],
      ['screech', 'Screech', { preset: 'Screech', vol: 0.42, pan: 0.15 }],
      ['sub', 'Sub', { preset: 'Sub bass', vol: 0.7 }],
      ['pad', 'Pad', { preset: 'Warm pad', vol: 0.42 }],
      ['strings', 'Strings', { preset: 'Strings', vol: 0.36 }],
      ['pluck', 'Pluck', { preset: 'Glass pluck', vol: 0.5 }],
      ['piano', 'Piano', { preset: 'Soft keys', vol: 0.55, rev: 0.45, real: 'piano', realOver: { rel: 0.9, rev: 0.45 } }],
      ['lead', 'Lead', { preset: 'Supersaw lead', vol: 0.42 }],
      ['riser', 'Riser', { preset: 'Riser', vol: 0.24 }]],
    patterns: [
      ['pad', 'Pad', 4, 5, { pad: block(pads, 16) }],
      ['hook', 'Hook', 4, 7, { pluck: mel(HOOK, { gate: 0.8 }) }],
      ['intro', 'Intro hats', 1, 2, { chat: hits('~.o.~.o.~.o.~.oo'), rim: hits('......o.......o.') }],
      ['build', 'Build', 8, 8, { kick: buildKick, snare: buildSnare, riser: [{ t: 0, d: 7.25 * BAR, k: 48, v: 0.9 }] }],
      ['impact', 'Impact', 1, 1, { crash: hits('x'), boom: hits('x'), kick: hits('x') }],
      ['dropA', 'Drop: wobble', 4, 3, { wobble: four(WUB, wobRoots), sub: roots(subRoots, 16) }],
      ['dropB', 'Drop: call and response', 4, 6, {
        wobble: join(bar(EIGHTS, 'F1', 0), bar(EIGHTS, 'G#1', 2)),
        growl: join(bar(GROWL, 'C#2', 1), bar(GROWL, 'D#2', 3)),
        screech: join(bar(SCREECH, 'C#3', 1), bar(SCREECH, 'D#3', 3)),
        sub: roots(subRoots, 16) }],
      ['heavy', 'Drop: wobble and growl', 4, 9, { wobble: four(WUB, wobRoots), growl: four(GROWL, wobRoots.map((r) => r.replace('1', '2'))), sub: roots(subRoots, 16) }],
      ['switch', 'Switch-up: triplets', 4, 4, { wobble: triplets(wobRoots), growl: stutter(['F2', 'C#2', 'G#2', 'D#2'], [1, 3]), sub: roots(subRoots, 16) }],
      ['beat', 'Half-time', 1, 0, { kick: hits('x.........x.x...'), snare: hits('........x.......'), clap: hits('........x.......'), chat: hits('~.~.o.~.~.~.o.~.') }],
      ['beat2', 'Half-time, heavier', 1, 0, { kick: hits('x.....x...x.x...'), snare: hits('........x.......'), clap: hits('........x.......'), chat: hits('~o~o~o~o~o~o~o~o'), rim: hits('...~......~...~.') }],
      ['beat3', 'Half-time, triplet hats', 1, 0, { kick: hits('x.........x.x...'), snare: hits('........x.......'), clap: hits('........x.......'), chat: tripHats }],
      ['fill', 'Fill', 1, 8, { kick: hits('x.........x.....'), snare: hits('........x.x.xxxX').map((n, i) => ({ ...n, v: 0.5 + i * 0.1 })) }],
      ['keys', 'Breakdown piano', 8, 7, { piano: mel(KEYS, { gate: 0.95, v: 0.7 }), strings: block([...pads, ...pads].map((c) => c), 16, { v: 0.55 }) }],
      ['reprise', 'Hook on the lead', 8, 9, { lead: join(mel(HOOK, { gate: 0.9 }), mel(HOOK, { gate: 0.9, at: 64 })) }],
      ['softKick', 'Breakdown kick', 1, 1, { kick: hits('x.........x.....').map((n) => ({ ...n, v: 0.6 })), shaker: hits('~.~.~.~.~.~.~.~.') }],
    ],
    arrangement: [
      // intro
      ...sec(0, 16, { Pad: 'pad' }), ...sec(4, 12, { Drums: 'intro' }), ...sec(8, 8, { Keys: 'hook' }),
      // build 1
      ...sec(16, 8, { Build: 'build' }), ...sec(16, 7, { Pad: 'pad', Keys: 'hook' }), // the last bar falls silent before the drop
      // drop 1
      ...sec(24, 1, { Impact: 'impact' }), ...sec(24, 8, { Bass: 'dropA' }), ...sec(32, 8, { Bass: 'dropB' }),
      ...sec(24, 7, { Drums: 'beat' }), ...sec(31, 1, { Drums: 'fill' }), ...sec(32, 7, { Drums: 'beat' }), ...sec(39, 1, { Drums: 'fill' }),
      // breakdown
      ...sec(40, 1, { Impact: 'impact' }), ...sec(40, 16, { Pad: 'pad', Keys: 'keys' }), ...sec(48, 8, { Lead: 'reprise', Drums: 'softKick' }),
      // build 2
      ...sec(56, 8, { Build: 'build' }), ...sec(56, 7, { Pad: 'pad', Lead: 'reprise' }),
      // drop 2
      ...sec(64, 1, { Impact: 'impact' }), ...sec(64, 8, { Bass: 'heavy' }), ...sec(72, 8, { Bass: 'dropB' }),
      ...sec(80, 8, { Bass: 'switch' }), ...sec(88, 4, { Bass: 'heavy' }), ...sec(92, 4, { Bass: 'dropB' }),
      ...sec(64, 15, { Drums: 'beat2' }), ...sec(79, 1, { Drums: 'fill' }), ...sec(80, 7, { Drums: 'beat3' }), ...sec(87, 1, { Drums: 'fill' }),
      ...sec(88, 7, { Drums: 'beat2' }), ...sec(95, 1, { Drums: 'fill' }), ...sec(80, 1, { Impact: 'impact' }),
      // outro
      ...sec(96, 1, { Impact: 'impact' }), ...sec(96, 8, { Pad: 'pad', Keys: 'hook' }), ...sec(96, 4, { Drums: 'intro' }),
    ],
    order: ['Drums', 'Build', 'Impact', 'Bass', 'Pad', 'Keys', 'Lead'],
    fx: { glue: 0.6, revSize: 0.88, rev: 1, dlyBeats: 0.75, dlyFb: 0.4 },
  });
}

function rainyWindow() {
  const chords = ['F3 A3 C4 E4', 'F3 B3 E4', 'E3 G3 B3 D4', 'G3 C#4 E4'];
  const comp = swing(stabs(chords, 16, [0, 7, 10], { v: 0.6, gate: 4 }), 8);
  const MEL = 'A4/6 G4/2 F4/8 B4/6 A4/2 G4/8 G4/4 E4/4 D4/8 C#4/16';
  return song({
    name: 'Rainy Window', bpm: 80,
    channels: [K.kick, ['snare', 'Snare', { sample: 'builtin:1', vol: 0.4, rev: 0.25, cutoff: 3500 }], K.chat, K.shaker, ['keys', 'Piano', { preset: 'Soft keys', vol: 0.55, rev: 0.3, real: 'piano', realOver: { rel: 0.4, cutoff: 5000 } }], ['bass', 'Double bass', { preset: 'Sub bass', wave: 2, sub: 0.3, cutoff: 700, dec: 0.5, sus: 0.3, vol: 0.8, real: 'contrabass', realOver: { rel: 0.2 } }], ['lead', 'Saxophone', { preset: 'Soft keys', vol: 0.5, dly: 0.2, cutoff: 2400, real: 'saxophone', realOver: { rel: 0.2, rev: 0.3 } }], ['vinyl', 'Vinyl', { preset: 'Vinyl' }]],
    patterns: [
      ['keys', 'Jazzy chords', 4, 4, { keys: comp }],
      ['bass', 'Bass', 4, 3, { bass: swing(pulse(['D2', 'G1', 'C2', 'A1'], 16, [0, 7, 8], { gate: 3, oct: [0, 7, 7] })) }],
      ['mel', 'Melody', 4, 9, { lead: mel(MEL, { gate: 0.9 }) }],
      ['beat', 'Swung beat', 1, 0, { kick: swing(hits('x......x.x......')), snare: hits('....o.......o...'), chat: swing(hits('~.~.~.~.~.~.~.~~')), shaker: swing(hits('.~.~.~.~.~.~.~.~')) }],
      ['vinyl', 'Vinyl hiss', 4, 7, { vinyl: [{ t: 0, d: 4 * BAR, k: 24, v: 0.6 }] }],
      ['mel2', 'Melody 2', 4, 9, { lead: mel('D5/8 C5/4 A4/4 B4/8 G4/8 E4/4 G4/4 B4/8 A4/16', { gate: 0.9 }) }],
    ],
    arrangement: form([
      [4, { Keys: 'keys', Vinyl: 'vinyl' }],
      [8, { Keys: 'keys', Vinyl: 'vinyl', Bass: 'bass', Drums: 'beat' }],
      [8, { Keys: 'keys', Vinyl: 'vinyl', Bass: 'bass', Drums: 'beat', Melody: 'mel' }],
      [8, { Keys: 'keys', Vinyl: 'vinyl', Bass: 'bass', Drums: 'beat', Melody: 'mel2' }],
      [8, { Keys: 'keys', Vinyl: 'vinyl' }],
      [8, { Keys: 'keys', Vinyl: 'vinyl', Bass: 'bass', Drums: 'beat', Melody: 'mel' }],
      [8, { Keys: 'keys', Vinyl: 'vinyl', Bass: 'bass', Drums: 'beat', Melody: 'mel2' }],
      [8, { Keys: 'keys', Vinyl: 'vinyl', Bass: 'bass' }],
    ]),
    order: ['Drums', 'Bass', 'Keys', 'Melody', 'Vinyl'],
    fx: { revSize: 0.7, revDamp: 0.65, glue: 0.35 },
  });
}

function discoLights() {
  const A = ['G3 B3 D4 E4', 'G3 C#4 E4'];
  const B = ['G3 B3 E4', 'A3 D#4 F#4'];
  const octBass = (names) => pulse(names, 16, [0, 2, 4, 6, 8, 10, 12, 14], { gate: 1.2, oct: [0, 12, 0, 12, 0, 12, 0, 12] });
  const HOOK = 'B4/2 D5/2 E5/4 D5/2 B4/2 A4/4 G4/2 A4/2 B4/4 -/8';
  return song({
    name: 'Disco Lights', bpm: 118,
    channels: [K.kick, K.clap, K.chat, K.ohat, K.shaker, K.cow, ['bass', 'Octave bass', { preset: 'Pulse bass', wave: 0, cutoff: 1200, vol: 0.75, real: 'bass-electric', realOver: { rel: 0.08 } }], ['clav', 'Clav', { preset: 'Clav', vol: 0.5, pan: -0.2 }], ['strings', 'Strings', { preset: 'Strings', vol: 0.4, real: 'violin', realOver: { atk: 0.08, rel: 0.5, rev: 0.4 } }], ['lead', 'Lead', { preset: 'Supersaw lead', vol: 0.45 }]],
    patterns: [
      ['grooveA', 'Groove A', 2, 3, { bass: octBass(['E2', 'A1']), clav: stabs(A, 16, [2, 6, 10, 14], { gate: 0.5 }) }],
      ['grooveB', 'Groove B', 2, 6, { bass: octBass(['C2', 'B1']), clav: stabs(B, 16, [2, 6, 10, 14], { gate: 0.5 }), strings: block(B, 16) }],
      ['strings', 'Strings', 2, 5, { strings: block(A, 16) }],
      ['hook', 'Hook', 2, 9, { lead: mel(HOOK, { gate: 0.9 }) }],
      ['beat', 'Disco beat', 1, 0, { kick: hits('x...x...x...x...'), clap: hits('....x.......x...'), ohat: hits('..x...x...x...x.'), chat: hits('~o~~~o~~~o~~~o~~'), shaker: hits('~~~~~~~~~~~~~~~~'), cow: hits('..x.....x.x.....') }],
      ['break', 'Disco break', 1, 1, { kick: hits('x...x...x...x...'), clap: hits('....x.......x...'), shaker: hits('~~~~~~~~~~~~~~~~'), cow: hits('..x.....x.x.....') }],
      ['bassBreak', 'Bass break', 2, 3, { bass: octBass(['E2', 'A1']) }],
    ],
    arrangement: form([
      [8, { Drums: 'break' }],
      [8, { Rhythm: 'grooveA', Drums: 'beat' }],
      [8, { Rhythm: 'grooveA', Strings: 'strings', Drums: 'beat' }],
      [8, { Rhythm: 'grooveB', Drums: 'beat' }],
      [16, { Rhythm: 'grooveA', Strings: 'strings', Lead: 'hook', Drums: 'beat' }],
      [8, { Bass: 'bassBreak', Drums: 'break' }],
      [8, { Strings: 'strings', Lead: 'hook' }],
      [16, { Rhythm: 'grooveA+2', Strings: 'strings+2', Lead: 'hook+2', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [8, { Rhythm: 'grooveB+2', Drums: 'beat' }],
    ]),
    order: ['Drums', 'Rhythm', 'Strings', 'Lead'],
  });
}

function tunnelVision() {
  const pads = ['F#3 A3 C#4', 'D3 F#3 A3', 'E3 A3 C#4', 'E3 G#3 B3'];
  const MEL = 'C#5/24 E5/8 F#5/16 D5/16 E5/24 C#5/8 B4/32';
  return song({
    name: 'Tunnel Vision', bpm: 174,
    channels: [K.kick, K.snare, K.chat, K.rim, ['reese', 'Reese', { preset: 'Reese', vol: 0.68 }], ['pad', 'Pad', { preset: 'Warm pad', vol: 0.4 }], ['arp', 'Arp', { preset: 'Glass pluck', vol: 0.4 }], ['lead', 'Lead', { preset: 'Supersaw lead', vol: 0.45 }], ['riser', 'Riser', { preset: 'Riser' }]],
    patterns: [
      ['pad', 'Pad', 8, 5, { pad: block(pads, 32) }],
      ['reese', 'Reese', 8, 3, { reese: roots(['F#1', 'D1', 'A1', 'E1'], 32, { gate: 0.97 }) }],
      ['arp', 'Arp', 8, 6, { arp: arp(pads.flatMap((p) => [p, p]), 16, [0, 1, 2, 3, 1, 2, 3, 4], { v: 0.55 }) }],
      ['lead', 'Lead', 8, 9, { lead: mel(MEL, { shift: 12, gate: 0.95 }) }],
      ['beat', 'Two-step', 1, 0, { kick: hits('x.........x.....'), snare: hits('....x.......x...'), chat: hits('~~o~~~o~~~o~~~o~'), rim: hits('......o......o..') }],
      ['build', 'Build', 4, 8, { snare: roll(4), riser: [{ t: 0, d: 4 * BAR, k: 48, v: 0.8 }] }],
      ['half', 'Half-time', 1, 1, { kick: hits('x...............'), snare: hits('........x.......'), chat: hits('~...~...~...~...') }],
    ],
    arrangement: form([
      [16, { Pad: 'pad', Arp: 'arp' }],
      [8, { Pad: ['pad', 0, 6], Build: 'build:8' }], // at 172+ BPM the pad and reverb need two bars to clear
      [16, { Drums: 'beat', Bass: 'reese', Arp: 'arp', Impact: ['impact', 0, 1] }],
      [16, { Drums: 'beat', Bass: 'reese', Lead: 'lead', Pad: 'pad' }],
      [16, { Pad: 'pad', Lead: 'lead', Drums: ['half', 8, 8] }],
      [8, { Pad: ['pad', 0, 6], Build: 'build:8' }], // at 172+ BPM the pad and reverb need two bars to clear
      [16, { Drums: 'beat', Bass: 'reese', Arp: 'arp', Lead: 'lead', Impact: ['impact', 0, 1] }],
      [16, { Drums: 'beat', Bass: 'reese+2', Arp: 'arp+2', Lead: 'lead+2', Pad: 'pad+2', Impact: ['impact', 0, 1] }],
      [16, { Pad: 'pad+2', Arp: 'arp+2' }],
    ]),
    order: ['Drums', 'Build', 'Bass', 'Pad', 'Arp', 'Lead'],
    fx: { revSize: 0.88, dlyBeats: 0.75 },
  });
}

function garageAnthem() {
  const ch = ['E2', 'C2', 'G2', 'D2'];
  const power = ch.flatMap((r, i) => [0, 2, 4, 6, 8, 10, 12, 14].flatMap((s) => [{ t: (i * 16 + s) * STEP, d: STEP * 1.4, k: midi(r) + 12, v: s % 4 ? 0.6 : 0.85 }, { t: (i * 16 + s) * STEP, d: STEP * 1.4, k: midi(r) + 19, v: s % 4 ? 0.6 : 0.85 }]));
  const MEL = 'E4/4 G4/4 A4/4 B4/4 C5/8 B4/4 A4/4 G4/4 B4/4 D5/8 A4/8 F#4/8';
  return song({
    name: 'Garage Anthem', bpm: 148,
    channels: [K.kick, K.snare, K.chat, K.crash, K.tom, ['bass', 'Bass', { preset: 'Pulse bass', wave: 0, cutoff: 1000, drive: 0.5, vol: 0.72, real: 'bass-electric', realOver: { rel: 0.08 } }], ['guitar', 'Rhythm guitar', { preset: 'Fuzz guitar', vol: 0.5, pan: -0.3, real: 'guitar-electric', realOver: { drive: 0.85, cutoff: 6500, rel: 0.08 } }], ['lead', 'Lead guitar', { preset: 'Fuzz lead', vol: 0.52, pan: 0.2, real: 'guitar-electric', realOver: { drive: 0.7, rel: 0.15, dly: 0.18, rev: 0.2 } }]],
    patterns: [
      ['gtr', 'Power chords', 4, 6, { guitar: power, bass: pulse(ch.map((r) => r.replace('2', '1')), 16, [0, 4, 8, 12], { gate: 3.6 }) }],
      ['lead', 'Lead hook', 4, 9, { lead: mel(MEL, { shift: 12, gate: 0.9 }) }],
      ['verse', 'Verse beat', 1, 0, { kick: hits('x.......x.x.....'), snare: hits('....x.......x...'), chat: hits('x.x.x.x.x.x.x.x.') }],
      ['chorus', 'Chorus beat', 1, 1, { kick: hits('x...x...x.x.x...'), snare: hits('....x.......x...'), crash: hits('x.......'), chat: hits('x.x.x.x.x.x.x.x.') }],
      ['fill', 'Fill', 1, 8, { kick: hits('x.......'), snare: hits('....x.x.'), tom: join(hits('........x.x.....', 67), hits('............x.x.', 60)) }],
      ['bridge', 'Bridge', 4, 4, { guitar: ['A2', 'C3', 'G2', 'D3'].flatMap((r, i) => [0, 4, 8, 12].flatMap((st) => [0, 7].map((iv) => ({ t: (i * 16 + st) * STEP, d: STEP * 3.5, k: midi(r) + iv, v: 0.8 })))), bass: roots(['A1', 'C2', 'G1', 'D2'], 16), lead: mel('A4/8 C5/8 E5/8 D5/8 B4/8 G4/8 A4/8 F#4/8', { shift: 12, gate: 0.9 }) }],
      ['halfBeat', 'Half-time', 1, 3, { kick: hits('x.......x.......'), snare: hits('........x.......'), tom: hits('............x.x.', 62) }],
      ['solo', 'Guitar solo', 4, 9, { lead: mel('E5/2 G5/2 B5/2 G5/2 E5/2 G5/2 B5/2 D6/2 C5/2 E5/2 G5/2 E5/2 C5/2 E5/2 G5/2 B5/2 G5/2 B5/2 D6/2 B5/2 G5/2 B5/2 D6/2 F#6/2 D5/2 F#5/2 A5/2 F#5/2 D5/2 F#5/2 A5/2 C#6/2', { gate: 0.8 }) }],
      ['quiet', 'Quiet guitar', 4, 5, { guitar: power.map((n) => ({ ...n, v: n.v * 0.45 })), kick: hits('x.......x.......') }],
      ['endChord', 'Final chord', 2, 4, { guitar: block(['E2 B2 E3'], 32, { v: 0.95 }), bass: mel('E1/32', { v: 0.95 }), crash: hits('x'), kick: hits('x') }],
    ],
    arrangement: form([
      [4, { Guitar: 'gtr' }],
      [8, { Guitar: 'gtr', Drums: ['verse', 0, 7], Fills: ['fill', 7, 1] }],
      [8, { Guitar: 'gtr', Lead: 'lead', Drums: 'chorus' }],
      [8, { Guitar: 'gtr', Drums: ['verse', 0, 7], Fills: ['fill', 7, 1] }],
      [8, { Guitar: 'gtr', Lead: 'lead', Drums: 'chorus' }],
      [8, { Guitar: 'bridge', Drums: 'halfBeat' }],
      [16, { Guitar: 'gtr', Lead: 'solo', Drums: 'chorus' }],
      [8, { Guitar: 'quiet' }],
      [4, { Build: 'build:4' }],
      [16, { Guitar: 'gtr+2', Lead: 'lead+2', Drums: 'chorus', Impact: ['impact', 0, 1] }],
      [8, { Guitar: 'gtr+2', Lead: 'solo+2', Drums: 'chorus' }],
      [8, { Guitar: 'gtr+2', Lead: 'lead+2', Drums: 'chorus' }],
      [2, { Guitar: 'endChord+2' }],
    ]),
    order: ['Drums', 'Guitar', 'Lead'],
    fx: { glue: 0.55, revSize: 0.6 },
  });
}

function bigRoom() {
  const prog = ['F3 G#3 C4', 'C#3 F3 G#3', 'D#3 G3 A#3', 'C3 D#3 G3'];
  const DROP = 'F5/3 F5/3 G#5/2 C6/4 A#5/2 G#5/2 C#5/3 C#5/3 F5/2 G#5/4 G5/2 F5/2 D#5/3 D#5/3 G5/2 A#5/4 G#5/2 G5/2 C5/3 C5/3 D#5/2 G5/8';
  return song({
    name: 'Big Room', bpm: 128,
    channels: [K.kick, K.boom, K.snare, K.clap, K.chat, K.ohat, ['lead', 'Festival lead', { preset: 'Big saw', vol: 0.5 }], ['pluck', 'Pluck', { preset: 'Trance pluck', vol: 0.48 }], ['pad', 'Pad', { preset: 'Warm pad', vol: 0.38 }], ['sub', 'Sub', { preset: 'Sub bass', vol: 0.62 }], ['riser', 'Riser', { preset: 'Riser' }]],
    patterns: [
      ['pluck', 'Hook (pluck)', 4, 7, { pluck: mel(DROP, { shift: -12, gate: 0.7 }) }],
      ['pad', 'Pad', 4, 5, { pad: block(prog, 16) }],
      ['drop', 'Drop', 4, 9, { lead: mel(DROP, { shift: -12, gate: 0.85 }), sub: roots(['F1', 'C#1', 'D#1', 'C1'], 16) }],
      ['beat', 'Big room', 1, 0, { kick: hits('x...x...x...x...'), boom: hits('x...x...x...x...'), clap: hits('....x.......x...'), ohat: hits('..x...x...x...x.'), chat: hits('~~~~~~~~~~~~~~~~') }],
      ['intro', 'Intro hats', 1, 2, { kick: hits('x...x...x...x...'), chat: hits('~.o.~.o.~.o.~.o.') }],
      ['build', 'Build', 8, 8, { snare: join(roll(4), shiftBars(roll(4).map((n) => ({ ...n, v: Math.min(1, n.v + 0.2) })), 4)), riser: [{ t: 0, d: 8 * BAR, k: 48, v: 0.9 }], kick: join(hits('x...x...x...x...'), shiftBars(hits('x...x...x...x...'), 1), shiftBars(hits('x...x...x...x...'), 2), shiftBars(hits('x...x...x...x...'), 3)) }],
    ],
    arrangement: form([
      [8, { Pluck: 'pluck', Drums: 'intro' }],
      [8, { Pluck: 'pluck', Pad: 'pad', Drums: 'intro' }],
      [8, { Pluck: 'pluck', Pad: 'pad', Build: 'build:8' }],
      [16, { Lead: 'drop', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [16, { Pad: 'pad', Pluck: 'pluck' }],
      [8, { Pad: 'pad', Pluck: 'pluck', Build: 'build:8' }],
      [16, { Lead: 'drop', Pluck: 'pluck', Drums: 'beat', Impact: ['impact', 0, 1] }],
      [8, { Lead: 'drop', Drums: 'beat' }],
      [8, { Pad: 'pad', Pluck: 'pluck', Drums: 'intro' }],
    ]),
    order: ['Drums', 'Build', 'Lead', 'Pluck', 'Pad'],
    fx: { glue: 0.65, revSize: 0.85, dlyBeats: 0.75 },
  });
}

export const MORE = [
  { id: 'elise', name: 'Elise', genre: 'Synth-pop', credit: 'Ludwig van Beethoven, 1810 · public domain', blurb: 'Für Elise on bells and piano, with Beethoven’s left hand intact, over a pop beat.', make: elise },
  { id: 'night-music', name: 'Night Music', genre: 'Chiptune', credit: 'Wolfgang Amadeus Mozart, 1787 · public domain', blurb: 'Eine kleine Nachtmusik on square waves, a triangle bass and noise drums.', make: nachtmusik },
  { id: 'alla-turca', name: 'Alla Turca', genre: 'Drum & bass', credit: 'Wolfgang Amadeus Mozart, 1783 · public domain', blurb: 'The Turkish March at half speed over a 172 BPM two-step and a reese bass.', make: allaTurca },
  { id: 'toccata', name: 'Toccata', genre: 'Darksynth', credit: 'J. S. Bach (attrib.), c. 1705 · public domain', blurb: 'The organ motif falls three octaves, then a driving D minor groove takes over.', make: toccata },
  { id: 'moonlight', name: 'Moonlight', genre: 'Lo-fi', credit: 'Ludwig van Beethoven, 1801 · public domain', blurb: 'The triplet arpeggios of the first movement over a soft swung beat and vinyl hiss.', make: moonlight },
  { id: 'fate', name: 'Fate', genre: 'Metal', credit: 'Ludwig van Beethoven, 1808 · public domain', blurb: 'The Fifth’s four-note motif in unison, then double-kick and chugging guitars.', make: fifth },
  { id: 'brother-john', name: 'Brother John', genre: 'Techno', credit: 'Traditional, 18th century · public domain', blurb: 'Frère Jacques as a three-voice round over a minimal techno groove.', make: brotherJohn },
  { id: 'little-star', name: 'Little Star', genre: 'Future bass', credit: 'Traditional, 1761 · public domain', blurb: 'Twinkle Twinkle on bells, then huge chord stabs and a half-time beat.', make: littleStar },
  { id: 'drunken-sailor', name: 'Drunken Sailor', genre: 'Folk-punk', credit: 'Traditional sea shanty · public domain', blurb: 'Accordion and stomp, then power chords and a punk beat.', make: drunkenSailor },
  { id: 'outrun', name: 'Outrun 1986', genre: 'Synthwave', credit: 'Original', blurb: 'Am–F–C–G under neon arps, gated drums and a supersaw hook.', make: outrun },
  { id: 'halfstep', name: 'Halfstep', genre: 'Dubstep', credit: 'Original', blurb: 'Three minutes: two drops of wobble, growl and screech bass, a piano breakdown and a triplet switch-up.', make: halfstep },
  { id: 'rainy-window', name: 'Rainy Window', genre: 'Lo-fi hip-hop', credit: 'Original', blurb: 'Swung jazzy chords, an upright-style bass and vinyl hiss.', make: rainyWindow },
  { id: 'disco-lights', name: 'Disco Lights', genre: 'Disco funk', credit: 'Original', blurb: 'Octave bass, clav scratches, strings, cowbell and a hook.', make: discoLights },
  { id: 'tunnel-vision', name: 'Tunnel Vision', genre: 'Drum & bass', credit: 'Original', blurb: 'F#m pads and arps, a two-step break, reese bass and a soaring lead.', make: tunnelVision },
  { id: 'garage-anthem', name: 'Garage Anthem', genre: 'Rock', credit: 'Original', blurb: 'E–C–G–D power chords, a verse and a chorus with a guitar hook.', make: garageAnthem },
  { id: 'big-room', name: 'Big Room', genre: 'Festival EDM', credit: 'Original', blurb: 'An eight-bar snare-and-riser build into a supersaw drop.', make: bigRoom },
];
