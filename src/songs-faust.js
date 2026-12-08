// Ten starter songs played by the Faust physical-model instruments (clarinet, violin, nylon and electric
// guitar, all measured in tune within a few cents), with the recorded piano where a piano leads.
// Every composition is original. A song is a short spec; songFrom() turns it into patterns and a form.
// Harmony is consonant by construction: melodies put chord tones on strong beats, chords are voiced
// root-up, and melodies stay at or below B5 (the Faust models' 1000 Hz ceiling).
import { midi, mel, build, form, BAR, PPQ, STEP } from './compose.js';

const T8 = PPQ / 3; // a triplet eighth

// ---------- harmony ----------
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9] };
const pc = (n) => midi(n + '4') % 12;
function chord(sym) {
  const m = /^([A-G][#b]?)(maj7|m7|m6|m|7|6)?(?:\/([A-G][#b]?))?$/.exec(sym);
  if (!m) throw new Error(`Bad chord ${sym}`);
  return { root: pc(m[1]), iv: QUAL[m[2] || ''], bass: m[3] ? pc(m[3]) : pc(m[1]) };
}
// root-up close voicing starting at or above `lo`
function voicing(sym, lo = 55) {
  const c = chord(sym);
  let r = lo; while (r % 12 !== c.root) r++;
  // maj7 chords drop the root (the bass plays it), so the seventh never sits a semitone under the octave
  const iv = c.iv.length === 4 && c.iv[3] === 11 ? c.iv.slice(1) : c.iv;
  return iv.map((i) => r + i);
}
const bassNote = (sym, lo = 33) => { const c = chord(sym); let b = lo; while (b % 12 !== c.bass) b++; return b; };
const fifthAbove = (sym, lo = 33) => { const c = chord(sym); let b = lo; while (b % 12 !== c.root) b++; return b + 7; };

// ---------- melodies ----------
function tmel(str, { v = 0.8, gate = 0.95, shift = 0 } = {}) { // triplet-eighth units, 12 per bar
  let t = 0; const out = [];
  for (const tok of str.trim().split(/\s+/)) {
    const [n, l] = tok.split('/'); const len = +(l || 3);
    if (n !== '-') out.push({ t, d: Math.round(len * T8 * gate), k: midi(n) + shift, v });
    t += len * T8;
  }
  return out;
}

// ---------- accompaniment, one chord per bar ----------
const ev = (t, d, k, v) => ({ t: Math.round(t), d: Math.max(6, Math.round(d)), k, v });
const ACC = {
  // guitar strums on every eighth, down-strokes louder, strings a few ms apart
  strum8: (prog, v = 0.45) => prog.flatMap((s, b) => { const vc = [bassNote(s, 40), ...voicing(s, 52)]; return [...Array(8).keys()].flatMap((e) => vc.map((k, i) => ev(b * BAR + e * PPQ / 2 + (e % 2 ? (vc.length - i) : i) * 5, PPQ / 2 - 10, k, (e % 2 ? 0.7 : 1) * v - i * 0.03))); }),
  // strums on beats two and four
  strum24: (prog, v = 0.55) => prog.flatMap((s, b) => { const vc = [bassNote(s, 40), ...voicing(s, 52)]; return [1, 3].flatMap((beat) => vc.map((k, i) => ev(b * BAR + beat * PPQ + i * 6, PPQ - 12, k, v - i * 0.03))); }),
  // bossa nova comping: syncopated chord stabs
  bossa: (prog, v = 0.3) => prog.flatMap((s, b) => [0, 3, 6, 10, 12].flatMap((st) => voicing(s, 55).map((k) => ev(b * BAR + st * STEP, STEP * 1.7, k, v)))),
  // finger-picked eighths over the chord
  pick: (prog, v = 0.5) => prog.flatMap((s, b) => { const vc = [bassNote(s, 40), ...voicing(s, 55)]; return [0, 2, 1, 3, 2, 1, 3, 2].map((o, e) => ev(b * BAR + e * PPQ / 2, PPQ * 0.9, vc[Math.min(o, vc.length - 1)], e === 0 ? v : v * 0.8)); }),
  // sixteenth arpeggios (clean electric)
  arp16: (prog, v = 0.42) => prog.flatMap((s, b) => { const vc = voicing(s, 57); const ord = [0, 1, 2, 1, 2, 1, 0, 1]; return [...Array(16).keys()].map((j) => ev(b * BAR + j * STEP, STEP * 1.5, vc[ord[j % 8]], j % 4 ? v * 0.8 : v)); }),
  // rolling triplet piano arpeggios
  roll: (prog, v = 0.55) => prog.flatMap((s, b) => { const vc = voicing(s, 55); return [0, 1, 2, 1, 2, 3, 2, 1, 0, 1, 2, 1].map((o, j) => ev(b * BAR + j * T8, T8 * (j === 11 ? 1 : 1.8), o === 3 ? vc[0] + 12 : vc[o], j % 3 ? v * 0.8 : v)); }),
  // piano chords on every eighth
  piano8: (prog, v = 0.45) => prog.flatMap((s, b) => [...Array(8).keys()].flatMap((e) => voicing(s, 57).map((k) => ev(b * BAR + e * PPQ / 2, PPQ / 2 - 12, k, e % 2 ? v * 0.75 : v)))),
  // piano chords on beats one and three (ballad comping)
  piano13: (prog, v = 0.5) => prog.flatMap((s, b) => [0, 2].flatMap((beat) => voicing(s, 55).map((k) => ev(b * BAR + beat * PPQ, PPQ * 1.9, k, beat ? v * 0.8 : v)))),
  pad: (prog, v = 0.45) => prog.flatMap((s, b) => voicing(s, 55).map((k) => ev(b * BAR, BAR - 8, k, v))),
};
const BASS = {
  half: (prog) => prog.flatMap((s, b) => [ev(b * BAR, PPQ * 1.9, bassNote(s), 0.85), ev(b * BAR + 2 * PPQ, PPQ * 1.9, fifthAbove(s) - 12 >= 28 ? fifthAbove(s) - 12 : fifthAbove(s), 0.75)]),
  eighth: (prog) => prog.flatMap((s, b) => [...Array(8).keys()].map((e) => ev(b * BAR + e * PPQ / 2, PPQ / 2 - 10, bassNote(s), e % 2 ? 0.65 : 0.85))),
  bossa: (prog) => prog.flatMap((s, b) => [ev(b * BAR, PPQ * 1.4, bassNote(s), 0.85), ev(b * BAR + 1.5 * PPQ, PPQ * 0.45, fifthAbove(s), 0.7), ev(b * BAR + 2 * PPQ, PPQ * 1.4, fifthAbove(s), 0.75), ev(b * BAR + 3.5 * PPQ, PPQ * 0.45, bassNote(s), 0.7)]),
  whole: (prog) => prog.map((s, b) => ev(b * BAR, BAR - 12, bassNote(s), 0.8)),
};
const H = (str, k = 60) => [...str].flatMap((c, i) => (c === '.' ? [] : [ev(i * STEP, STEP, k, c === 'x' ? 0.85 : c === 'o' ? 0.55 : 0.32)]));
const DRUMS = {
  ballad: { kick: H('x.......x.......'), snare: H('....o.......o...'), shaker: H('~.~.~.~.~.~.~.~.') },
  pop: { kick: H('x.......x.x.....'), snare: H('....x.......x...'), chat: H('~.o.~.o.~.o.~.o.') },
  rock: { kick: H('x.....x.x.......'), snare: H('....x.......x...'), chat: H('x.x.x.x.x.x.x.x.') },
  bossa: { kick: H('x.....x.x.....x.'), rim: H('..o..o....o..o..'), shaker: H('~o~~~o~~~o~~~o~~') },
  folk: { djembe: H('x..o..o.x.o.o...', 48), shaker: H('~.~.~.~.~.~.~.~.') },
  reel: { kick: H('x.......x.......'), tom: H('..o...o...o...o.', 55), shaker: H('~o~o~o~o~o~o~o~o') },
  swing: { kick: H('x...............'), snare: H('....~.......~...'), chat: [0, 1, 1.67, 2, 3, 3.67].map((b) => ev(b * PPQ, STEP, 60, b % 1 ? 0.3 : 0.5)) },
  shuffle: { kick: H('x.......x.......'), snare: H('....o.......o...'), shaker: [...Array(12).keys()].map((j) => ev(j * T8, 18, 60, j % 3 ? 0.22 : 0.4)) },
};

const KIT = {
  kick: ['kick', 'Kick', { sample: 'builtin:0', vol: 0.45 }], snare: ['snare', 'Snare', { sample: 'builtin:1', vol: 0.45, rev: 0.3 }],
  chat: ['chat', 'Hi-hat', { sample: 'builtin:3', vol: 0.42, pan: 0.2, cut: true }], rim: ['rim', 'Rim', { sample: 'builtin:6', vol: 0.5, pan: 0.25 }],
  shaker: ['shaker', 'Shaker', { sample: 'builtin:7', vol: 0.45, pan: -0.3 }], tom: ['tom', 'Bodhran', { sample: 'builtin:5', vol: 0.62, rev: 0.2 }],
};
const FAUST = { clarinet: 'Clarinet', violin: 'Violin', nylon: 'Nylon Guitar', electric: 'Electric Guitar', djembe: 'Djembe' };
const FID = { clarinet: 'clarinet', violin: 'violin', nylon: 'nylon-guitar', electric: 'electric-guitar', djembe: 'djembe' };
const faustCh = (key, inst, over = {}, label = FAUST[inst]) => [key, label, { type: 'wam', oneshot: false, wam: { url: `faust:${FID[inst]}`, name: FAUST[inst], vendor: 'Faust', state: null }, vol: 0.55, rev: 0.3, ...over }];

// spec: { name, bpm, triplet, prog: {A, B, C}, mel: {A, B, C}, comp: [inst, style], comp2?, bass, upright, drums,
//         leads: { key: [inst, over] }, form: [[bars, section, { lead, lead2: [key, octaveDown], comp, drums, bass, up }]], fx }
function songFrom(spec) {
  const channels = [];
  const add = (c) => { if (!channels.some((x) => x[0] === c[0])) channels.push(c); };
  const style = spec.drums ? DRUMS[spec.drums] : null;
  if (style) for (const k of Object.keys(style)) add(k === 'djembe' ? faustCh('djembe', 'djembe', { vol: 0.35, rev: 0.15 }) : KIT[k]);
  const [compInst, compStyle] = spec.comp;
  add(compInst === 'piano' ? ['comp', 'Grand piano', { preset: 'Soft keys', vol: 0.8, rev: 0.35, real: 'piano', realOver: { rel: 0.8, rev: 0.35 } }] : faustCh('comp', compInst, { vol: 0.5, pan: -0.25 }));
  if (spec.comp2) add(spec.comp2[0] === 'piano' ? ['comp2', 'Piano', { preset: 'Soft keys', vol: 0.6, rev: 0.35, real: 'piano', realOver: { rel: 0.8 } }] : faustCh('comp2', spec.comp2[0], { vol: 0.4, pan: 0.25 }));
  if (spec.bass) add(['bass', 'Bass', spec.upright ? { preset: 'Sub bass', wave: 2, sub: 0.3, cutoff: 800, vol: 0.5, real: 'contrabass', realOver: { rel: 0.2 } } : { preset: 'Sub bass', wave: 0, cutoff: 900, fenv: 1, fdec: 0.15, vol: 0.68 }]);
  for (const [key, [inst, over = {}]] of Object.entries(spec.leads)) add(inst === 'piano' ? [key, 'Piano lead', { preset: 'Soft keys', vol: 0.5, rev: 0.35, real: 'piano', realOver: { rel: 0.6 } }] : faustCh(key, inst, { vol: 0.6, rev: 0.35, ...over }, inst === compInst || inst === spec.comp2?.[0] ? `${FAUST[inst]} solo` : FAUST[inst]));
  // every accompaniment note stops at its own bar line, so nothing rings over the next chord
  const inBar = (list) => list.map((n) => ({ ...n, d: Math.max(6, Math.min(n.d, (Math.floor(n.t / BAR) + 1) * BAR - n.t - 4)) }));
  const melOf = (str, o = {}) => (spec.triplet ? tmel(str, o) : mel(str, { gate: 0.92, ...o }));
  const patterns = [];
  for (const [sec, prog] of Object.entries(spec.prog)) {
    const bars = prog.length;
    patterns.push([`comp${sec}`, `Chords ${sec}`, bars, 5, { comp: inBar(ACC[compStyle](prog)), ...(spec.comp2 ? { comp2: inBar(ACC[spec.comp2[1]](prog)) } : {}) }]);
    if (spec.bass) patterns.push([`bass${sec}`, `Bass ${sec}`, bars, 3, { bass: inBar(BASS[spec.bass](prog)) }]);
    if (spec.mel[sec]) for (const key of Object.keys(spec.leads)) {
      patterns.push([`${key}${sec}`, `${spec.leads[key][0]} melody ${sec}`, bars, 9, { [key]: melOf(spec.mel[sec]) }]);
      patterns.push([`${key}${sec}lo`, `${spec.leads[key][0]} melody ${sec}, octave down`, bars, 9, { [key]: melOf(spec.mel[sec], { shift: -12, v: 0.65 }) }]);
    }
  }
  if (style) patterns.push(['drums', 'Drums', 1, 0, style]);
  const sections = spec.form.map(([bars, sec, o = {}]) => {
    const up = o.up ? `+${o.up}` : '';
    const s = sec === 'intro' ? spec.intro || 'A' : sec === 'outro' ? spec.outro || 'A' : sec;
    const parts = {};
    if (o.comp !== false) parts.Chords = spec.prog[s].length > bars ? [`comp${s}${up}`, 0, bars] : `comp${s}${up}`;
    if (spec.bass && o.bass !== false && sec !== 'intro') parts.Bass = spec.prog[s].length > bars ? [`bass${s}${up}`, 0, bars] : `bass${s}${up}`;
    if (style && o.drums !== false && sec !== 'intro' && sec !== 'outro') parts.Drums = 'drums';
    if (o.lead) parts.Lead = `${o.lead}${s}${up}`;
    if (o.lead2) parts['Lead 2'] = `${o.lead2[0]}${s}${o.lead2[1] ? 'lo' : ''}${up}`;
    return [bars, parts];
  });
  return build({
    name: spec.name, bpm: spec.bpm, channels, patterns, arrangement: form(sections),
    order: ['Drums', 'Bass', 'Chords', 'Lead', 'Lead 2'],
    fx: { revSize: 0.8, revDamp: 0.45, rev: 0.9, glue: 0.35, dlyBeats: 0.75, dlyFb: 0.3, ...spec.fx },
  });
}

// ---------- the ten songs ----------
const SONGS = [
  { id: 'lantern-street', name: 'Lantern Street', genre: 'Piano ballad', blurb: 'Rolling piano triplets, nylon guitar, and a clarinet and violin that trade the melody.',
    spec: { name: 'Lantern Street', bpm: 80, triplet: true, intro: 'O', outro: 'O',
      prog: { A: ['C', 'G/B', 'Am', 'G', 'F', 'C/E', 'Dm7', 'G'], B: ['F', 'G', 'Em', 'Am', 'Dm7', 'G', 'C', 'C'], C: ['Am', 'F', 'C', 'G'], O: ['F', 'G', 'C', 'C'] },
      mel: { A: 'E4/3 G4/3 C5/6 D5/6 B4/3 G4/3 A4/3 C5/3 E5/4 C5/2 B4/9 -/3 A4/3 C5/3 F5/4 C5/2 E5/6 C5/3 G4/3 D5/3 F5/3 A5/3 F5/3 D5/6 B4/3 G4/3',
        B: 'C5/3 F5/6 A5/3 B4/3 D5/6 G5/3 G5/3 E5/6 B4/3 C5/6 A4/6 F5/3 D5/3 C5/3 A4/3 D5/9 B4/3 C5/12 -/12', C: 'E5/6 C5/6 F5/6 A5/6 G5/6 E5/6 D5/12' },
      comp: ['piano', 'roll'], comp2: ['nylon', 'strum24'], bass: 'half', drums: 'shuffle', leads: { cl: ['clarinet'], vn: ['violin'] },
      form: [[4, 'intro'], [8, 'A', { lead: 'cl', drums: false }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'vn', lead2: ['cl', true] }],
        [8, 'A', { lead: 'cl' }], [4, 'C', { lead: 'cl', drums: false }], [8, 'B', { lead: 'vn', lead2: ['cl', true], up: 2 }], [4, 'outro', { up: 2 }]], fx: { rev: 1 } } },
  { id: 'harbor-lights', name: 'Harbor Lights', genre: 'Bossa nova', blurb: 'Nylon-guitar bossa comping, a clarinet and violin melody, and a cross-stick groove.',
    spec: { name: 'Harbor Lights', bpm: 132,
      prog: { A: ['Fmaj7', 'Fmaj7', 'Gm7', 'C7', 'Am7', 'D7', 'Gm7', 'C7'], B: ['Bbmaj7', 'Am7', 'Gm7', 'C7', 'Fmaj7', 'Dm7', 'Gm7', 'C7'] },
      mel: { A: 'A4/6 G4/2 A4/8 C5/6 A4/2 E4/8 D5/6 C5/2 Bb4/8 G4/12 -/4 E5/6 D5/2 C5/8 A4/6 C5/2 F#4/8 G4/6 A4/2 Bb4/8 C5/12 -/4',
        B: 'D5/8 F5/8 E5/8 C5/8 Bb4/6 D5/2 F5/8 E5/12 -/4 A5/8 G5/4 F5/4 F5/6 E5/2 D5/8 D5/8 Bb4/8 C5/16' },
      comp: ['nylon', 'bossa'], bass: 'bossa', upright: true, drums: 'bossa', leads: { cl: ['clarinet'], vn: ['violin'], gt: ['nylon', { vol: 0.35, pan: 0.2 }] },
      form: [[4, 'intro'], [8, 'A', { lead: 'cl' }], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'cl' }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'gt' }], [8, 'A', { lead: 'cl' }],
        [8, 'B', { lead: 'vn', lead2: ['cl', true] }], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'cl' }], [8, 'A', { lead: 'gt' }], [8, 'B', { lead: 'vn', lead2: ['cl', true] }], [4, 'outro']] } },
  { id: 'open-road', name: 'Open Road', genre: 'Country rock', blurb: 'Electric-guitar strums, a fiddle melody and a twangy guitar break in G.',
    spec: { name: 'Open Road', bpm: 112,
      prog: { A: ['G', 'G', 'C', 'G', 'D', 'C', 'G', 'D'], B: ['C', 'G', 'D', 'Em', 'C', 'G', 'D', 'G'], C: ['Em', 'C', 'G', 'D', 'Em', 'C', 'Am', 'D'] },
      mel: { A: 'B4/4 D5/4 G5/8 D5/8 B4/8 C5/4 E5/4 G5/8 D5/16 F#5/4 A5/4 D5/8 E5/8 G5/8 D5/4 B4/4 G4/8 A4/16',
        B: 'E5/8 G5/8 G5/8 D5/8 F#5/8 A5/8 G5/8 E5/8 C5/4 E5/4 G5/8 B4/4 D5/4 G5/8 A5/8 F#5/8 G5/16',
        C: 'G5/8 E5/8 E5/8 C5/8 D5/8 B4/8 A4/16 B4/8 E5/8 G5/16 A5/8 E5/8 F#5/16' },
      comp: ['electric', 'strum8'], bass: 'eighth', drums: 'rock', leads: { vn: ['violin'], eg: ['electric', { vol: 0.55, pan: 0.2, dly: 0.2 }] },
      form: [[4, 'intro'], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'eg' }], [8, 'B', { lead: 'vn' }], [8, 'C', { lead: 'vn' }], [8, 'B', { lead: 'vn', lead2: ['eg', true] }],
        [8, 'A', { lead: 'eg' }], [8, 'B', { lead: 'vn' }], [8, 'B', { lead: 'vn', lead2: ['eg', true], up: 2 }], [4, 'outro', { up: 2 }]] } },
  { id: 'morning-fields', name: 'Morning Fields', genre: 'Folk', blurb: 'Finger-picked nylon guitar, a violin tune, a clarinet line and a soft djembe.',
    spec: { name: 'Morning Fields', bpm: 96,
      prog: { A: ['D', 'A/C#', 'Bm', 'G', 'D', 'G', 'A', 'A'], B: ['G', 'D', 'A', 'Bm', 'G', 'D', 'A', 'D'] },
      mel: { A: 'F#5/8 A5/8 E5/8 C#5/8 D5/8 B4/8 B4/16 A4/4 D5/4 F#5/8 G5/8 D5/8 C#5/8 E5/8 A4/16',
        B: 'D5/8 G5/8 F#5/8 A5/8 E5/8 C#5/8 D5/8 F#5/8 B4/8 G5/8 A5/8 F#5/8 E5/4 C#5/4 A4/8 D5/16' },
      comp: ['nylon', 'pick'], bass: 'whole', drums: 'folk', leads: { vn: ['violin'], cl: ['clarinet'] },
      form: [[4, 'intro'], [8, 'A', { lead: 'vn', drums: false }], [8, 'A', { lead: 'vn', lead2: ['cl', true] }], [8, 'B', { lead: 'vn' }], [8, 'B', { lead: 'cl' }],
        [8, 'A', { lead: 'cl' }], [8, 'B', { lead: 'vn', lead2: ['cl', true] }], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'vn', lead2: ['cl', true] }], [4, 'outro']] } },
  { id: 'velvet-hour', name: 'Velvet Hour', genre: 'Jazz ballad', blurb: 'Late-night piano, upright bass and brushes, with clarinet and violin.',
    spec: { name: 'Velvet Hour', bpm: 72,
      prog: { A: ['Bbmaj7', 'Gm7', 'Cm7', 'F7', 'Dm7', 'G7', 'Cm7', 'F7'], B: ['Ebmaj7', 'D7', 'Gm7', 'C7', 'Cm7', 'F7', 'Bbmaj7', 'F7'] },
      mel: { A: 'D5/8 F5/8 G5/12 F5/4 Eb5/8 G5/8 A4/12 -/4 F5/8 A5/8 B4/8 D5/8 C5/8 Eb5/8 F5/16',
        B: 'G5/8 Bb5/8 A5/8 F#5/8 G5/8 D5/8 E5/8 G5/8 Eb5/8 C5/8 A4/8 C5/8 D5/16 C5/8 A4/8' },
      comp: ['piano', 'piano13'], bass: 'half', upright: true, drums: 'swing', leads: { cl: ['clarinet'], vn: ['violin'] },
      form: [[4, 'intro'], [8, 'A', { lead: 'cl' }], [8, 'A', { lead: 'cl' }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'cl' }], [8, 'B', { lead: 'vn', lead2: ['cl', true] }], [8, 'A', { lead: 'vn' }], [2, 'outro']], fx: { rev: 1 } } },
  { id: 'desert-caravan', name: 'Desert Caravan', genre: 'World folk', blurb: 'Djembe and nylon-guitar ostinato in D Dorian, with clarinet and violin.',
    spec: { name: 'Desert Caravan', bpm: 104,
      prog: { A: ['Dm', 'C', 'Dm', 'C', 'Bb', 'C', 'Dm', 'Dm'], B: ['F', 'C', 'Dm', 'Am', 'Bb', 'C', 'Dm', 'Dm'] },
      mel: { A: 'D5/4 F5/4 A5/8 G5/4 E5/4 C5/8 F5/8 D5/8 E5/8 G5/8 F5/8 D5/8 E5/4 G5/4 E5/8 A5/8 F5/8 D5/16',
        B: 'A5/8 F5/8 G5/8 E5/8 F5/8 A5/8 E5/8 C5/8 D5/8 F5/8 E5/8 G5/8 A5/4 F5/4 D5/8 D5/16' },
      comp: ['nylon', 'arp16'], bass: 'whole', drums: 'folk', leads: { cl: ['clarinet'], vn: ['violin'], gt: ['nylon', { vol: 0.35, pan: 0.2 }] },
      form: [[8, 'intro'], [8, 'A', { lead: 'cl' }], [8, 'A', { lead: 'cl' }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'gt' }], [8, 'B', { lead: 'vn', lead2: ['cl', true] }],
        [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'cl' }], [8, 'A', { lead: 'cl', lead2: ['vn', true] }], [6, 'outro']] } },
  { id: 'neon-strings', name: 'Neon Strings', genre: 'Synth-pop', blurb: 'Electric-guitar arpeggios and a soaring violin over a synth-pop groove in A minor.',
    spec: { name: 'Neon Strings', bpm: 118,
      prog: { A: ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G'], B: ['F', 'G', 'Am', 'Am', 'F', 'G', 'C', 'E'] },
      mel: { A: 'C5/4 E5/4 A5/8 A5/8 F5/8 G5/4 E5/4 C5/8 D5/8 B4/8 A4/4 C5/4 E5/8 F5/8 C5/8 E5/8 G5/8 D5/16',
        B: 'A5/8 F5/8 B4/8 D5/8 A5/8 E5/8 A5/16 A5/8 F5/8 G5/8 D5/8 E5/8 G5/8 G#5/8 B5/8' },
      comp: ['electric', 'arp16'], comp2: ['piano', 'pad'], bass: 'eighth', drums: 'pop', leads: { vn: ['violin'], eg: ['electric', { vol: 0.4, pan: 0.2, dly: 0.25 }] },
      form: [[8, 'intro'], [8, 'A', { lead: 'vn' }], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'eg' }], [8, 'B', { lead: 'vn' }],
        [8, 'A', { drums: false }], [8, 'B', { lead: 'vn', lead2: ['eg', true] }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'eg' }], [8, 'outro']] } },
  { id: 'kitchen-reel', name: 'Kitchen Reel', genre: 'Celtic reel', blurb: 'A running fiddle reel with strummed guitar and a bodhrán-style pulse.',
    spec: { name: 'Kitchen Reel', bpm: 120,
      prog: { A: ['D', 'G', 'D', 'A', 'D', 'G', 'A', 'D'], B: ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'A', 'D'] },
      mel: { A: 'D4/2 F#4/2 A4/2 F#4/2 D4/2 F#4/2 A4/4 B4/2 G4/2 D4/2 G4/2 B4/2 D5/2 B4/4 A4/2 F#4/2 D4/2 F#4/2 A4/2 D5/2 A4/4 E4/2 C#4/2 A3/2 C#4/2 E4/2 A4/2 E4/4 F#4/2 A4/2 D5/2 A4/2 F#4/2 D4/2 F#4/4 G4/2 B4/2 D5/2 B4/2 G4/2 D4/2 G4/4 A4/2 E4/2 C#4/2 E4/2 A4/2 C#5/2 E5/4 D5/8 -/8',
        B: 'B4/2 F#4/2 D4/2 F#4/2 B4/2 D5/2 B4/4 D5/2 B4/2 G4/2 B4/2 D5/2 G4/2 B4/4 A4/2 F#4/2 D4/2 F#4/2 A4/2 F#4/2 D4/4 C#5/2 A4/2 E4/2 A4/2 C#5/2 E5/2 C#5/4 D5/2 B4/2 F#4/2 B4/2 D5/2 F#4/2 D5/4 B4/2 G4/2 D4/2 G4/2 B4/2 D5/2 G4/4 E4/2 A4/2 C#5/2 A4/2 E4/2 C#4/2 A3/4 D4/8 -/8' },
      comp: ['nylon', 'strum8'], bass: 'half', drums: 'reel', leads: { vn: ['violin'], cl: ['clarinet'] },
      form: [[4, 'intro'], [8, 'A', { lead: 'vn' }], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'vn' }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'cl' }], [8, 'A', { lead: 'cl' }],
        [8, 'B', { lead: 'cl' }], [8, 'B', { lead: 'cl' }], [8, 'A', { lead: 'vn', lead2: ['cl'] }], [8, 'B', { lead: 'vn', lead2: ['cl'] }], [2, 'outro']] } },
  { id: 'lullaby-for-june', name: 'Lullaby for June', genre: 'Lullaby', blurb: 'A gentle lullaby on picked nylon guitar, piano, clarinet and violin.',
    spec: { name: 'Lullaby for June', bpm: 66,
      prog: { A: ['F', 'C/E', 'Dm', 'Bb', 'F', 'Bb', 'C', 'C'], B: ['Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'C', 'F'] },
      mel: { A: 'A4/8 C5/8 C5/8 G4/8 F4/8 A4/8 D5/16 C5/8 A4/8 Bb4/8 F4/8 G4/8 E4/8 C5/16',
        B: 'D5/8 F5/8 F5/8 C5/8 E5/8 G5/8 F5/8 D5/8 D5/8 Bb4/8 A4/8 C5/8 G4/8 E4/8 F4/16' },
      comp: ['nylon', 'pick'], comp2: ['piano', 'pad'], bass: null, drums: null, leads: { cl: ['clarinet'], vn: ['violin'], pn: ['piano'] },
      form: [[2, 'intro'], [8, 'A', { lead: 'cl' }], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'cl' }], [8, 'A', { lead: 'pn' }], [8, 'B', { lead: 'vn', lead2: ['cl', true] }], [8, 'A', { lead: 'cl' }]], fx: { rev: 1 } } },
  { id: 'sunday-parade', name: 'Sunday Parade', genre: 'Pop rock', blurb: 'Bright electric-guitar strums, piano and a violin hook in E.',
    spec: { name: 'Sunday Parade', bpm: 128,
      prog: { A: ['E', 'B', 'C#m', 'A', 'E', 'B', 'C#m', 'A'], B: ['A', 'B', 'E', 'C#m', 'A', 'B', 'E', 'E'] },
      mel: { A: 'G#4/4 B4/4 E5/8 D#5/8 F#5/8 E5/8 C#5/8 C#5/16 B4/4 E5/4 G#5/8 F#5/8 D#5/8 G#5/8 E5/8 A5/16',
        B: 'A5/8 E5/8 F#5/8 D#5/8 E5/8 G#5/8 G#5/8 C#5/8 C#5/8 E5/8 D#5/8 F#5/8 G#5/8 B5/8 E5/16' },
      comp: ['electric', 'strum8'], comp2: ['piano', 'piano8'], bass: 'eighth', drums: 'pop', leads: { vn: ['violin'], eg: ['electric', { vol: 0.55, pan: 0.2, dly: 0.2 }] },
      form: [[4, 'intro'], [8, 'A', { lead: 'vn' }], [8, 'A', { lead: 'vn' }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'eg' }], [8, 'B', { lead: 'vn' }], [8, 'A'],
        [8, 'B', { lead: 'vn', lead2: ['eg', true] }], [8, 'B', { lead: 'vn' }], [8, 'A', { lead: 'eg' }], [8, 'B', { lead: 'vn', lead2: ['eg', true] }], [4, 'outro']] } },
];

export const FAUST_SONGS = SONGS.map((s) => ({ id: s.id, name: s.name, genre: s.genre, credit: 'Original · Faust instruments', blurb: s.blurb, make: () => songFrom(s.spec) }));
