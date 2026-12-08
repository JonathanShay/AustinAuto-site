// Starter songs shown in the song library. Every one uses only the built-in kit and the WebAssembly synths,
// so they open instantly and play offline. The melodies of the classical pieces are in the public domain;
// the arrangements are original to Austin Auto.
import { STEP, BAR } from './state.js';
import { midi, mel, hits, block, arp, build, join, shiftBars, form } from './compose.js';
import { MORE } from './songs-more.js';
import { FAUST_SONGS } from './songs-faust.js';
import { makeDemo } from './demo.js';

// ---------- In the Hall of the Mountain King (Edvard Grieg, 1875) as rock ----------
function mountainKing() {
  const riffA = 'B3/2 C#4/2 D4/2 E4/2 F#4/2 D4/2 F#4/4 F4/2 C#4/2 F4/4 E4/2 C4/2 E4/4 B3/2 C#4/2 D4/2 E4/2 F#4/2 D4/2 F#4/2 B4/2 A4/2 F#4/2 D4/2 F#4/2 A4/8';
  // harmony under the riff, half a bar each: Bm Bm | C# C | Bm Bm | D D
  const chugRoots = ['B2', 'B2', 'C#3', 'C3', 'B2', 'B2', 'D3', 'D3'];
  const chug = (shift) => chugRoots.flatMap((r, i) => [0, 2, 4, 6].map((s) => ({ t: (i * 8 + s) * STEP, d: STEP * 1.2, k: midi(r) + shift, v: s ? 0.62 : 0.85 })))
    .flatMap((n) => [n, { ...n, k: n.k + 7 }]); // power chord: root + fifth
  const beat = { kick: hits('x.......x.x.....'), snare: hits('....x.......x...'), hat: hits('x.o.x.o.x.o.x.o.') };
  const drive = { kick: hits('x.x.x.x.x.x.x.x.'), snare: hits('....x.......x...'), hat: hits('x.x.x.x.x.x.x.x.') };
  const fill = { kick: hits('x...............'), snare: hits('....x.x.oooxxxxX'), tom: join(hits('........x.x.....', 67), hits('............x.x.', 62)) };
  return build({
    name: 'Mountain King', bpm: 138,
    channels: [
      ['kick', 'Kick', { sample: 'builtin:0', vol: 0.88 }],
      ['snare', 'Snare', { sample: 'builtin:1', vol: 0.8, rev: 0.25 }],
      ['hat', 'Hi-hat', { sample: 'builtin:3', vol: 0.5, pan: 0.2, cut: true }],
      ['crash', 'Crash', { sample: 'builtin:4', vol: 0.55, pan: -0.25, pitch: -4, rev: 0.3 }],
      ['tom', 'Toms', { sample: 'builtin:5', vol: 0.75, pan: -0.1 }],
      ['bass', 'Bass guitar', { preset: 'Pulse bass', wave: 0, cutoff: 900, drive: 0.5, vol: 0.72, real: 'bass-electric', realOver: { rel: 0.08 } }],
      ['rhythm', 'Rhythm guitar', { preset: 'Fuzz guitar', vol: 0.55, pan: -0.3, real: 'guitar-electric', realOver: { drive: 0.85, cutoff: 6500, rel: 0.08 } }],
      ['lead', 'Lead guitar', { preset: 'Fuzz lead', vol: 0.55, pan: 0.15, real: 'guitar-electric', realOver: { drive: 0.7, rel: 0.15, dly: 0.18, rev: 0.2 } }],
    ],
    patterns: [
      ['riffA', 'Riff in B minor', 4, 7, { lead: mel(riffA, { gate: 0.85, shift: 12 }), bass: mel(riffA, { gate: 0.8, shift: -24 }) }],
      ['riffB', 'Riff in F# minor', 4, 4, { lead: mel(riffA, { gate: 0.85, shift: 19 }), bass: mel(riffA, { gate: 0.8, shift: -17 }) }],
      ['quiet', 'Intro riff', 4, 3, { bass: mel(riffA, { gate: 0.6, shift: -12, v: 0.7 }) }],
      ['chugA', 'Power chords B', 4, 6, { rhythm: chug(0) }],
      ['chugB', 'Power chords F#', 4, 5, { rhythm: chug(7) }],
      ['beat', 'Rock beat', 1, 0, beat],
      ['drive', 'Driving beat', 1, 1, drive],
      ['fill', 'Drum fill', 1, 8, fill],
      ['crash', 'Crash', 1, 2, { crash: hits('x...............'), kick: hits('x...............') }],
      ['tick', 'Hi-hat count-in', 1, 0, { hat: hits('~.o.~.o.~.o.~.o.') }],
      ['end', 'Final hit', 2, 9, { rhythm: block(['B2 F#3 B3'], 32, { v: 0.95 }), bass: mel('B1/32', { v: 0.95 }), lead: mel('B4/32', { v: 0.9 }), crash: hits('x'), kick: hits('x'), snare: hits('x') }],
      ['tribal', 'Tribal toms', 1, 8, { tom: join(hits('x.x.....x.x.....', 55), hits('....x.x.....x.x.', 62)), kick: hits('x.......x.......') }],
    ],
    arrangement: form([
      [8, { Bass: 'quiet', Drums: 'tick' }],
      [8, { Lead: 'riffA', Bass: 'riffA', Drums: ['beat', 0, 7], Fills: ['fill', 7, 1], Cymbals: ['crash', 0, 1] }],
      [8, { Lead: 'riffB', Bass: 'riffB', Guitar: 'chugB', Drums: ['beat', 0, 7], Fills: ['fill', 7, 1], Cymbals: ['crash', 0, 1] }],
      [8, { Lead: 'riffA', Bass: 'riffA', Guitar: 'chugA', Drums: ['drive', 0, 7], Fills: ['fill', 7, 1], Cymbals: ['crash', 0, 1] }],
      [8, { Lead: 'riffB', Bass: 'riffB', Guitar: 'chugB', Drums: ['drive', 0, 7], Fills: ['fill', 7, 1] }],
      [8, { Bass: 'quiet', Drums: 'tribal' }],
      [4, { Build: 'build:4', Bass: ['quiet', 0, 3] }],
      [16, { Lead: 'riffA', Bass: 'riffA', Guitar: 'chugA', Drums: ['drive', 0, 15], Fills: ['fill', 15, 1], Impact: ['impact', 0, 1] }],
      [8, { Lead: 'riffA+2', Bass: 'riffA+2', Guitar: 'chugA+2', Drums: ['drive', 0, 7], Fills: ['fill', 7, 1], Cymbals: ['crash', 0, 1] }],
      [8, { Lead: 'riffB+2', Bass: 'riffB+2', Guitar: 'chugB+2', Drums: ['drive', 0, 7], Fills: ['fill', 7, 1] }],
      [8, { Lead: 'riffA+4', Bass: 'riffA+4', Guitar: 'chugA+4', Drums: ['drive', 0, 7], Fills: ['fill', 7, 1], Cymbals: ['crash', 0, 1] }],
      [8, { Lead: 'riffB+4', Bass: 'riffB+4', Guitar: 'chugB+4', Drums: ['drive', 0, 7], Fills: ['fill', 7, 1] }],
      [2, { Guitar: 'end+4' }],
    ]),
    order: ['Drums', 'Fills', 'Cymbals', 'Bass', 'Guitar', 'Lead'],
    fx: { revSize: 0.6, rev: 0.7, dlyBeats: 0.5, dlyFb: 0.25, glue: 0.55 },
  });
}

// ---------- Canon in D (Johann Pachelbel, c. 1700) as synthwave ----------
function canon() {
  const prog = ['D4 F#4 A4', 'C#4 E4 A4', 'B3 D4 F#4', 'C#4 F#4 A4', 'B3 D4 G4', 'A3 D4 F#4', 'B3 D4 G4', 'A3 C#4 E4'];
  const roots = ['D2', 'A1', 'B1', 'F#1', 'G1', 'D2', 'G1', 'A1'];
  const pulse = roots.flatMap((r, i) => [0, 2, 4, 6].map((s, j) => ({ t: (i * 8 + s) * STEP, d: STEP * 1.4, k: midi(r) + (j === 2 ? 12 : 0), v: j === 0 ? 0.9 : 0.7 })));
  const theme1 = mel('F#5/8 E5/8 D5/8 C#5/8 B4/8 A4/8 B4/8 C#5/8', { v: 0.75 });
  const theme2 = mel('D5/4 F#5/4 A5/4 G5/4 F#5/4 D5/4 F#5/4 E5/4 D5/4 B4/4 D5/4 A5/4 G5/4 B5/4 A5/4 G5/4', { v: 0.8, gate: 0.9 });
  return build({
    name: 'Canon in D', bpm: 100,
    channels: [
      ['kick', 'Kick', { sample: 'builtin:0', vol: 0.85 }],
      ['snare', 'Snare', { sample: 'builtin:1', vol: 0.7, rev: 0.55 }],
      ['clap', 'Clap', { sample: 'builtin:2', vol: 0.55, rev: 0.5 }],
      ['hat', 'Hats', { sample: 'builtin:3', vol: 0.42, pan: 0.25, cut: true }],
      ['tom', 'Toms', { sample: 'builtin:5', vol: 0.7, rev: 0.35 }],
      ['bass', 'Pulse bass', { preset: 'Pulse bass', vol: 0.7 }],
      ['pad', 'Pad', { preset: 'Warm pad', vol: 0.45 }],
      ['lead', 'Lead', { preset: 'Supersaw lead', vol: 0.5 }],
      ['arp', 'Arp', { preset: 'Glass pluck', vol: 0.42, pan: -0.2 }],
    ],
    patterns: [
      ['pad', 'Chords', 4, 5, { pad: block(prog, 8, { v: 0.7 }) }],
      ['pulse', 'Bass pulse', 4, 3, { bass: pulse }],
      ['theme1', 'Theme in halves', 4, 9, { lead: theme1 }],
      ['theme2', 'Theme in quarters', 4, 4, { lead: theme2 }],
      ['arp', 'Arpeggio', 4, 6, { arp: arp(prog, 8, [0, 1, 2, 3, 2, 1, 0, 1], { v: 0.7 }) }],
      ['beat', 'Synthwave beat', 1, 0, { kick: hits('x.......x.......'), snare: hits('....x.......x...'), clap: hits('....x.......x...'), hat: hits('~.o.~.o.~.o.~.oo') }],
      ['fill', 'Tom fill', 1, 8, { kick: hits('x.......x.......'), snare: hits('....x...........'), tom: join(hits('........o.o.....', 67), hits('............x.x.', 60)), clap: hits('....x...........') }],
    ],
    arrangement: form([
      [8, { Chords: 'pad', Arp: ['arp', 4, 4] }],
      [8, { Chords: 'pad', Bass: 'pulse', Lead: 'theme1' }],
      [8, { Chords: 'pad', Bass: 'pulse', Lead: 'theme1', Drums: ['beat', 0, 7], Fills: ['fill', 7, 1] }],
      [8, { Chords: 'pad', Bass: 'pulse', Lead: 'theme2', Arp: 'arp', Drums: ['beat', 0, 7], Fills: ['fill', 7, 1] }],
      [8, { Chords: 'pad', Arp: 'arp', Lead: 'theme1' }],
      [4, { Build: 'build:4', Chords: ['pad', 0, 4] }],
      [16, { Chords: 'pad', Bass: 'pulse', Lead: 'theme2', Arp: 'arp', Drums: ['beat', 0, 15], Fills: ['fill', 15, 1], Impact: ['impact', 0, 1] }],
      [8, { Chords: 'pad+2', Bass: 'pulse+2', Lead: 'theme2+2', Arp: 'arp+2', Drums: ['beat', 0, 7], Fills: ['fill', 7, 1], Impact: ['impact', 0, 1] }],
      [8, { Chords: 'pad+2', Lead: 'theme1+2', Arp: 'arp+2' }],
    ]),
    order: ['Drums', 'Bass', 'Chords', 'Arp', 'Lead'],
    fx: { revSize: 0.9, revDamp: 0.35, rev: 1, dlyBeats: 0.75, dlyFb: 0.45, glue: 0.5 },
  });
}

// ---------- Ode to Joy (Ludwig van Beethoven, Symphony No. 9, 1824) as trance ----------
function odeToJoy() {
  const A1 = 'F#4/4 F#4/4 G4/4 A4/4 A4/4 G4/4 F#4/4 E4/4 D4/4 D4/4 E4/4 F#4/4 F#4/6 E4/2 E4/8';
  const A2 = 'F#4/4 F#4/4 G4/4 A4/4 A4/4 G4/4 F#4/4 E4/4 D4/4 D4/4 E4/4 F#4/4 E4/6 D4/2 D4/8';
  const B = 'E4/4 E4/4 F#4/4 D4/4 E4/4 F#4/2 G4/2 F#4/4 D4/4 E4/4 F#4/2 G4/2 F#4/4 E4/4 D4/4 E4/4 A3/8';
  const D = 'D4 F#4 A4', Am = 'C#4 E4 A4';
  const chordsA = [D, Am, D, Am, D, Am, D, Am];
  const chordsB = [Am, D, Am, Am, D, Am, D, D];
  const roots = (cs) => cs.map((c) => (c === D ? 'D2' : 'A1'));
  const offbass = (cs) => roots(cs).flatMap((r, i) => [2, 6, 10, 14].map((s) => ({ t: (i * 16 + s) * STEP, d: STEP * 1.6, k: midi(r), v: 0.85 })));
  const drums = { kick: hits('x...x...x...x...'), clap: hits('....x.......x...'), ohat: hits('..x...x...x...x.'), hat: hits('~~o~~~o~~~o~~~oo') };
  const roll = {
    snare: join(hits('x...x...x...x...'), shiftBars(hits('x.x.x.x.x.x.x.x.'), 1), shiftBars(hits('xxxxxxxxxxxxxxxx'), 2), shiftBars(hits('XXXXXXXXXXXXXXXX'), 3)).map((n) => ({ ...n, v: 0.3 + 0.7 * (n.t / (4 * BAR)) })),
  };
  return build({
    name: 'Ode to Joy', bpm: 132,
    channels: [
      ['kick', 'Kick', { sample: 'builtin:0', vol: 0.9 }],
      ['clap', 'Clap', { sample: 'builtin:2', vol: 0.65, rev: 0.3 }],
      ['hat', 'Closed hat', { sample: 'builtin:3', vol: 0.42, pan: 0.2, cut: true }],
      ['ohat', 'Open hat', { sample: 'builtin:4', vol: 0.48, pan: -0.15 }],
      ['snare', 'Snare roll', { sample: 'builtin:1', vol: 0.6, rev: 0.4 }],
      ['bass', 'Offbeat bass', { preset: 'Sub bass', wave: 0, cutoff: 700, fenv: 1.6, fdec: 0.12, vol: 0.72 }],
      ['pluck', 'Pluck', { preset: 'Trance pluck', vol: 0.45 }],
      ['pad', 'Pad', { preset: 'Warm pad', vol: 0.42 }],
      ['lead', 'Supersaw', { preset: 'Supersaw lead', vol: 0.52 }],
    ],
    patterns: [
      ['padA', 'Pad A', 8, 5, { pad: block(chordsA, 16, { v: 0.7 }) }],
      ['padB', 'Pad B', 8, 5, { pad: block(chordsB, 16, { v: 0.7 }) }],
      ['themeA', 'Theme A', 8, 9, { lead: mel(A1 + ' ' + A2, { shift: 12, gate: 0.9 }) }],
      ['themeB', 'Theme B', 8, 4, { lead: mel(B + ' ' + A2, { shift: 12, gate: 0.9 }) }],
      ['groovA', 'Bass and pluck A', 8, 3, { bass: offbass(chordsA), pluck: arp(chordsA, 16, [0, 1, 2, 3, 4, 2, 1, 2], { v: 0.65 }) }],
      ['groovB', 'Bass and pluck B', 8, 6, { bass: offbass(chordsB), pluck: arp(chordsB, 16, [0, 1, 2, 3, 4, 2, 1, 2], { v: 0.65 }) }],
      ['beat', 'Four on the floor', 1, 0, drums],
      ['kickonly', 'Intro kick', 1, 1, { kick: hits('x...x...x...x...'), hat: hits('~~o~~~o~~~o~~~o~') }],
      ['roll', 'Snare build', 4, 8, roll],
    ],
    arrangement: form([
      [8, { Drums: 'kickonly', Pad: 'padA' }],
      [8, { Drums: 'beat', Groove: 'groovA', Pad: 'padB' }],
      [8, { Pad: 'padA', Lead: 'themeA' }],
      [4, { Build: 'build:4', Pad: ['padA', 0, 4] }],
      [8, { Drums: 'beat', Groove: 'groovA', Lead: 'themeA', Pad: 'padA', Impact: ['impact', 0, 1] }],
      [8, { Drums: 'beat', Groove: 'groovB', Lead: 'themeB', Pad: 'padB' }],
      [8, { Drums: 'beat', Groove: 'groovA', Pad: 'padA' }],
      [8, { Pad: 'padB', Lead: 'themeB' }],
      [8, { Pad: 'padA', Build: 'build:8' }],
      [8, { Drums: 'beat', Groove: 'groovA+2', Lead: 'themeA+2', Pad: 'padA+2', Impact: ['impact', 0, 1] }],
      [8, { Drums: 'beat', Groove: 'groovB+2', Lead: 'themeB+2', Pad: 'padB+2' }],
      [8, { Drums: 'beat', Groove: 'groovA+2', Lead: 'themeA+2', Pad: 'padA+2' }],
      [4, { Drums: 'kickonly', Pad: 'padA+2' }],
    ]),
    order: ['Drums', 'Build', 'Groove', 'Pad', 'Lead'],
    fx: { revSize: 0.85, rev: 1, dlyBeats: 0.75, dlyFb: 0.45, dly: 0.85, glue: 0.55 },
  });
}

export const STARTERS = [
  { id: 'night-drive', name: 'Night drive', genre: 'Deep house', credit: 'Original', blurb: 'Rolling hats, an acid bassline and glassy chord stabs.', make: () => ({ ...makeDemo(), mode: 'song' }) },
  { id: 'mountain-king', name: 'Mountain King', genre: 'Rock', credit: 'Edvard Grieg, 1875 · public domain', blurb: 'The famous riff on fuzz guitars, climbing from B minor to F# minor with tom fills.', make: mountainKing },
  { id: 'canon-in-d', name: 'Canon in D', genre: 'Synthwave', credit: 'Johann Pachelbel, c. 1700 · public domain', blurb: 'The eight-chord ground under pulsing bass, gated drums and a supersaw theme.', make: canon },
  { id: 'ode-to-joy', name: 'Ode to Joy', genre: 'Trance', credit: 'Ludwig van Beethoven, 1824 · public domain', blurb: 'Offbeat bass, rolling plucks, a snare build and the theme on a supersaw.', make: odeToJoy },
  ...MORE,
  ...FAUST_SONGS,
];
