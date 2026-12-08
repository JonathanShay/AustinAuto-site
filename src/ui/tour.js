// Guided tour: opens a small practice song and walks through the studio one step at a time.
// Each step spotlights its control and waits for the user to do it; "Show me" has a ghost cursor do it.
import { state, emit, on, commit, newChannel, newPattern, uid, chById, curPattern, SYNTH_PRESETS, STEP, BAR, PPQ, COLORS } from '../state.js';
import { engine, play, stop } from '../audio.js';
import * as A from '../actions.js';
import { cellRect, scrollPlaylistHome } from './playlist.js';
import { scrollRollTo, noteScreenPos } from './pianoroll.js';
import { openProject, guard, openSongs, saveCurrent, close as closeSongs } from './songs.js';
import { $, esc, toast } from './widgets.js';

const ids = {};
function practiceSong() {
  const kick = newChannel({ name: 'Kick', color: COLORS[0], sample: 'builtin:0', vol: 0.86 });
  const clap = newChannel({ name: 'Clap', color: COLORS[1], sample: 'builtin:2', vol: 0.72, rev: 0.2 });
  const hat = newChannel({ name: 'Hi-hat', color: COLORS[2], sample: 'builtin:3', vol: 0.5, pan: 0.2, cut: true });
  const bass = newChannel({ name: 'Bass', color: COLORS[3], type: 'synth', oneshot: false, ...SYNTH_PRESETS['Pulse bass'], cutoff: 1400, vol: 0.72 });
  Object.assign(ids, { kick: kick.id, clap: clap.id, hat: hat.id, bass: bass.id });
  const p = newPattern(1, { name: 'My beat', color: COLORS[0] });
  p.notes[kick.id] = [0, 4, 8, 12].map((s) => ({ t: s * STEP, d: STEP, k: 60, v: 0.95 }));
  return {
    name: 'My first beat', bpm: 112, ppq: PPQ, mode: 'pattern', pattern: p.id, loop: { on: false, start: 0, end: BAR * 4 },
    channels: [kick, clap, hat, bass], patterns: [p],
    tracks: Array.from({ length: 10 }, (_, i) => ({ id: uid('t'), name: i === 0 ? 'Beat' : `Track ${i + 1}`, mute: false })),
    clips: [], samples: { 'builtin:0': { name: 'Kick' }, 'builtin:2': { name: 'Clap' }, 'builtin:3': { name: 'Closed hat' } },
    fx: { revSize: 0.78, revDamp: 0.4, rev: 0.9, dlyBeats: 0.75, dlyFb: 0.38, dly: 0.8, dlyTone: 0.5, master: 0.85, glue: 0.45 },
  };
}

// ---------- ghost cursor ----------
let ghost = null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function ensureGhost() {
  if (ghost) return ghost;
  ghost = document.createElement('div');
  ghost.className = 'ghost';
  ghost.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 3l14 8.5-6.2 1.3 3.6 7.4-2.7 1.3-3.6-7.4L5 18.5z"/></svg><i></i>';
  ghost.style.transform = `translate(${innerWidth / 2}px, ${innerHeight / 2}px)`;
  document.body.append(ghost);
  return ghost;
}
let gx = 0, gy = 0;
async function moveTo(x, y, ms) {
  const g = ensureGhost();
  ms = ms ?? Math.min(900, 250 + Math.hypot(x - gx, y - gy) * 0.7);
  g.style.transition = `transform ${ms}ms cubic-bezier(.45,.05,.25,1), opacity .2s`;
  g.style.opacity = '1';
  g.style.transform = `translate(${x}px, ${y}px)`;
  gx = x; gy = y;
  await wait(ms + 30);
}
const centre = (el) => { const r = (el.getBoundingClientRect ? el.getBoundingClientRect() : el); return [r.left + r.width / 2, r.top + r.height / 2]; };
async function moveToEl(el, ms) { const [x, y] = centre(el); await moveTo(x, y, ms); }
async function tap() { const g = ensureGhost(); g.classList.remove('tap'); void g.offsetWidth; g.classList.add('tap'); await wait(180); }
function hideGhost() { if (ghost) ghost.style.opacity = '0'; }

// ---------- helpers for steps ----------
const pat = () => curPattern();
const notesOf = (key) => (pat()?.notes[ids[key]] || []);
const tabOn = (t) => $(`#tab-${t}`)?.classList.contains('on');
const openTab = (t) => emit('openTab', t);
const row = (key) => document.querySelector(`.rrow[data-id="${ids[key]}"]`);
const stepEl = (key, i) => row(key)?.querySelector(`.step[data-i="${i}"]`);
let picked = false;
const memo = {}; // values a step records on entry to compare against
on('picked', () => { picked = true; });

const STEPS = [
  { title: 'Welcome to Austin Auto', body: 'A two-minute tour. You will build a beat, write a bassline, arrange it into a song and mix it. Each step lights up what to use; do it yourself, or press <b>Show me</b>.', center: true },
  {
    title: 'Press play', body: 'Press the play button or the <kbd>Space</kbd> bar. You will hear the kick drum the practice song starts with.',
    target: () => $('#btnPlay'), done: () => engine.playing,
    demo: async () => { await moveToEl($('#btnPlay')); await tap(); await play(); },
  },
  {
    title: 'Add a clap', body: 'This is the <b>channel rack</b>. Each row is an instrument, each square a sixteenth note. Click steps <b>5</b> and <b>13</b> on the Clap row to clap on beats two and four.',
    target: () => row('clap')?.querySelector('.steps'), enter: () => openTab('rack'),
    done: () => notesOf('clap').some((n) => n.t === 4 * STEP) && notesOf('clap').some((n) => n.t === 12 * STEP),
    demo: async () => { for (const i of [4, 12]) { if (notesOf('clap').some((n) => n.t === i * STEP)) continue; await moveToEl(stepEl('clap', i)); await tap(); A.toggleStep(ids.clap, i, true); } },
  },
  {
    title: 'Paint the hi-hats', body: 'Press and drag across the Hi-hat row to paint several steps at once. Right-click drag erases. Light up at least four.',
    target: () => row('hat')?.querySelector('.steps'), enter: () => openTab('rack'),
    done: () => notesOf('hat').length >= 4,
    demo: async () => { for (const i of [2, 6, 10, 14]) { await moveToEl(stepEl('hat', i), 260); await tap(); A.toggleStep(ids.hat, i, true); } },
  },
  {
    title: 'Pick the bass', body: 'Click the <b>Bass</b> name to select it. The panel on the right shows the selected instrument’s controls.',
    target: () => row('bass')?.querySelector('.chname'), enter: () => openTab('rack'),
    done: () => state.ui.selCh === ids.bass,
    demo: async () => { await moveToEl(row('bass').querySelector('.chname')); await tap(); A.selectChannel(ids.bass); },
  },
  {
    title: 'Shape the sound', body: 'Drag the <b>Cutoff</b> knob down to make the bass darker, up to brighten it. Hold Shift for fine moves; double-click resets.',
    target: () => document.querySelector('#kFlt .knob'), enter: () => { openTab('rack'); A.selectChannel(ids.bass); memo.cut0 = chById(ids.bass)?.cutoff; document.querySelector('#kFlt .knob')?.scrollIntoView({ block: 'nearest' }); },
    done: () => chById(ids.bass) && Math.abs(chById(ids.bass).cutoff - memo.cut0) > 30,
    demo: async () => {
      const k = document.querySelector('#kFlt .knob'); const [x, y] = centre(k);
      await moveTo(x, y - 6); await tap();
      const c = chById(ids.bass), from = c.cutoff, to = 480;
      const bind = A.paramBinding(c, 'cutoff', 'Cutoff'); bind.onStart();
      const g = ensureGhost(); g.style.transition = 'transform 700ms linear'; g.style.transform = `translate(${x}px, ${y + 50}px)`; gy = y + 50;
      const t0 = performance.now();
      await new Promise((res) => { const f = () => { const p = Math.min(1, (performance.now() - t0) / 700); bind.onInput(from * Math.pow(to / from, p)); p < 1 ? requestAnimationFrame(f) : res(); }; f(); });
      bind.onCommit();
    },
  },
  {
    title: 'Open the piano roll', body: 'Melodies live in the <b>piano roll</b>. Open its tab (or double-click a channel name).',
    target: () => $('[data-tab=roll]'), done: () => tabOn('roll'),
    demo: async () => { await moveToEl($('[data-tab=roll]')); await tap(); openTab('roll'); },
  },
  {
    title: 'Write a bassline', body: 'Click in the grid to draw notes for the bass. Drag a note to move it, drag its right edge to lengthen it, right-click to delete. Draw <b>three</b> or more.',
    target: () => $('#tab-roll canvas'), enter: () => { A.selectChannel(ids.bass); openTab('roll'); requestAnimationFrame(() => scrollRollTo(40)); },
    done: () => notesOf('bass').length >= 3,
    demo: async () => {
      const line = [[0, 36, 3], [4, 36, 2], [6, 43, 2], [8, 41, 3], [12, 39, 2], [14, 43, 2]];
      for (const [s, k, d] of line) {
        const { x, y } = noteScreenPos(s * STEP, k);
        await moveTo(x, y, 320); await tap();
        commit('Add note', () => { const p = pat(); (p.notes[ids.bass] ||= []).push({ t: s * STEP, d: d * STEP, k, v: 0.85 }); });
      }
    },
  },
  {
    title: 'Make it a song', body: 'The <b>playlist</b> arranges patterns in time. Click on the first track to paint your pattern onto it.',
    target: () => cellRect(0, 0, 2), enter: () => scrollPlaylistHome(),
    done: () => state.clips.some((c) => c.kind === 'pattern'),
    demo: async () => {
      const r = cellRect(0, 0, 1); await moveTo(r.left + 20, r.top + r.height / 2); await tap();
      const p = pat(); commit('Add clip', () => { state.clips.push({ id: uid('k'), kind: 'pattern', pat: p.id, track: state.tracks[0].id, start: 0, len: p.len, off: 0 }); state.mode = 'song'; }); emit('transport');
    },
  },
  {
    title: 'Stretch the clip', body: 'Drag the clip’s right edge out to bar 5. A pattern clip repeats as it gets longer, so four bars plays your beat four times.',
    target: () => cellRect(0, 0, 4), done: () => state.clips.some((c) => c.kind === 'pattern' && c.len >= BAR * 4),
    demo: async () => {
      const c = state.clips.find((x) => x.kind === 'pattern');
      const r = cellRect(0, 0, c.len / BAR); await moveTo(r.left + r.width - 3, r.top + r.height / 2); await tap();
      const e = cellRect(0, 0, 4); await moveTo(e.left + e.width - 3, e.top + e.height / 2, 600);
      commit('Resize clip', () => { c.len = BAR * 4; });
    },
  },
  {
    title: 'Hear the arrangement', body: 'Painting a clip switched the transport to <b>Song</b> mode. Press play to hear the playlist from the start.',
    target: () => $('#btnPlay'), enter: () => { if (engine.playing) stop(); stop(); },
    done: () => engine.playing && state.mode === 'song',
    demo: async () => { await moveToEl($('#btnPlay')); await tap(); if (state.mode !== 'song') { commit('Song mode', () => { state.mode = 'song'; }); emit('transport'); } await play(0); },
  },
  {
    title: 'Find sounds', body: 'The <b>browser</b> holds the built-in kit, synth presets, free online libraries and your own files. Click any sound to hear it.',
    target: () => $('#browser'), enter: () => { picked = false; document.body.classList.add('browser-open'); },
    done: () => picked,
    demo: async () => { const r = [...document.querySelectorAll('.b-row.file')].find((x) => x.dataset.key === 'builtin:9'); if (!r) return; r.scrollIntoView({ block: 'nearest' }); await moveToEl(r); await tap(); r.click(); },
  },
  {
    title: 'Add it as a channel', body: 'Drag a sound from the browser onto the <b>channel rack</b> to make a new channel from it.',
    target: () => $('#tab-rack'), enter: () => { openTab('rack'); memo.ch0 = state.channels.length; },
    done: () => state.channels.length > memo.ch0,
    demo: async () => {
      const r = [...document.querySelectorAll('.b-row.file')].find((x) => x.dataset.key === 'builtin:9');
      if (r) { await moveToEl(r); await tap(); }
      await moveToEl($('#rackList'), 800); await tap();
      document.body.classList.remove('browser-open');
      A.addSampleChannel({ key: 'builtin:9', name: 'Cowbell' });
    },
  },
  {
    title: 'Open the mixer', body: 'The <b>mixer</b> balances everything.',
    target: () => $('[data-tab=mixer]'), enter: () => document.body.classList.remove('browser-open'), done: () => tabOn('mixer'),
    demo: async () => { await moveToEl($('[data-tab=mixer]')); await tap(); openTab('mixer'); },
  },
  {
    title: 'Mix it', body: 'Every channel has a strip: a volume fader, pan, and sends to the shared reverb and delay. The master strip on the left glues the mix together; its bar shows how hard the compressor works.',
    target: () => $('.mixer'), enter: () => openTab('mixer'),
  },
  {
    title: 'Undo anything', body: 'Every change can be undone with <kbd>Ctrl</kbd>+<kbd>Z</kbd> and redone with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>, including knob moves.',
    target: () => $('#btnUndo'),
  },
  {
    title: 'Save your song', body: 'Press <kbd>Ctrl</kbd>+<kbd>S</kbd> or click the song name to open <b>Songs</b>, then save. Your songs and the starter songs live there.',
    target: () => $('#songBtn'), done: () => !!state.songId,
    demo: async () => { await moveToEl($('#songBtn')); await tap(); openSongs({ focusName: true }); await wait(700); await saveCurrent({ name: state.name || 'My first beat' }); await wait(500); closeSongs(); },
  },
  { title: 'You’re ready', body: 'That’s the whole loop: steps and notes into patterns, patterns into the playlist, then mix and save. Open <b>Songs</b> to explore the starter tracks, or keep building this one.', center: true, finish: true },
];

// ---------- tour UI ----------
let tour = null;

export async function startTour() {
  if (tour) return;
  if (!(await guard())) return;
  closeSongs();
  await openProject(practiceSong(), null);
  openTab('rack');
  tour = { i: 0, raf: 0, busy: false, doneAt: 0 };
  const hole = document.createElement('div'); hole.className = 'tour-hole';
  const card = document.createElement('section'); card.className = 'tour-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-live', 'polite');
  document.body.append(hole, card);
  document.body.classList.add('touring');
  Object.assign(tour, { hole, card });
  document.addEventListener('keydown', tourKeys, true);
  show(0);
  loop();
}

function tourKeys(e) { if (e.key === 'Escape' && tour && !document.querySelector('.modal-bg,.songs-bg')) { e.stopPropagation(); endTour(); } }

export function endTour(finished = false) {
  if (!tour) return;
  cancelAnimationFrame(tour.raf);
  tour.hole.remove(); tour.card.remove();
  document.body.classList.remove('touring', 'browser-open');
  document.removeEventListener('keydown', tourKeys, true);
  hideGhost();
  tour = null;
  if (!finished) toast('Tour closed. Restart it any time from the ⋯ menu.');
}

function show(i) {
  tour.i = i; tour.doneAt = 0; tour.busy = false;
  const s = STEPS[i];
  s.enter && s.enter();
  const actionable = !!s.done;
  const n = STEPS.length;
  tour.card.className = 'tour-card' + (s.center ? ' center' : '');
  tour.card.innerHTML = `
    <div class="tc-progress"><i style="transform:scaleX(${(i + 1) / n})"></i></div>
    <div class="tc-count">${i + 1} of ${n}</div>
    <h3>${esc(s.title)}</h3>
    <p>${s.body}</p>
    <div class="tc-actions">
      ${i === 0 ? '<button class="secondary" data-a="skip">Not now</button><button class="primary small" data-a="next">Start the tour</button>'
        : s.finish ? '<button class="secondary" data-a="songs">Open Songs</button><button class="primary small" data-a="finish">Finish</button>'
        : `<button class="tc-skip" data-a="skip">End tour</button><span class="spacer"></span>${actionable ? '<button class="secondary" data-a="demo">Show me</button>' : ''}<button class="${actionable ? 'tc-next' : 'primary small'}" data-a="next">${actionable ? 'Skip step' : 'Next'}</button>`}
    </div>`;
  tour.card.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => act(b.dataset.a, b); });
  // steps that wait for an action leave focus alone, so Space still reaches play
  if (!actionable) requestAnimationFrame(() => tour && tour.card.querySelector('[data-a=next],[data-a=finish]')?.focus({ preventScroll: true }));
  else if (document.activeElement && tour.card.contains(document.activeElement)) document.activeElement.blur();
}

async function act(a, b) {
  const s = STEPS[tour.i];
  if (a === 'skip') endTour();
  else if (a === 'finish') { endTour(true); toast('Tour complete. Have fun!'); }
  else if (a === 'songs') { endTour(true); openSongs(); }
  else if (a === 'next') { if (tour.i < STEPS.length - 1) show(tour.i + 1); }
  else if (a === 'demo' && !tour.busy) {
    tour.busy = true; b.disabled = true; b.textContent = 'Watch…';
    try { await s.demo(); } catch (e) { console.warn(e); }
    await wait(250); hideGhost();
    if (tour) { tour.busy = false; b.disabled = false; b.textContent = 'Show me'; }
  }
}

// one frame loop: follow the target, place the card, and check whether the step is done
function loop() {
  if (!tour) return;
  const s = STEPS[tour.i];
  const el = s.target && s.target();
  const r = el ? (el.getBoundingClientRect ? el.getBoundingClientRect() : el) : null;
  place(r, s.center);
  if (s.done && !tour.doneAt && s.done()) {
    tour.doneAt = performance.now();
    tour.card.classList.add('done');
    const nb = tour.card.querySelector('[data-a=next]');
    if (nb) { nb.textContent = 'Done ✓'; nb.className = 'primary small'; }
  }
  if (tour.doneAt && !tour.busy && performance.now() - tour.doneAt > 900) { show(tour.i + 1); }
  tour.raf = requestAnimationFrame(loop);
}

function place(r, centered) {
  const { hole, card } = tour;
  const vw = innerWidth, vh = innerHeight;
  if (!r || centered) {
    hole.style.transform = `translate(${vw / 2}px, ${vh / 2}px)`; hole.style.width = '0px'; hole.style.height = '0px';
    card.style.transform = `translate(${Math.round((vw - card.offsetWidth) / 2)}px, ${Math.round((vh - card.offsetHeight) / 2)}px)`;
    return;
  }
  const pad = 6;
  const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
  const w = Math.min(vw - x - 4, r.width + pad * 2), h = Math.min(vh - y - 4, r.height + pad * 2);
  const key = `${x}|${y}|${w}|${h}`;
  if (hole._key !== key) { hole._key = key; hole.style.transform = `translate(${x}px, ${y}px)`; hole.style.width = `${w}px`; hole.style.height = `${h}px`; }
  // card: beside the target where it fits, else below, else above
  const cw = card.offsetWidth, ch = card.offsetHeight, gap = 14;
  let cx, cy;
  if (x + w + gap + cw < vw - 8) { cx = x + w + gap; cy = y; }
  else if (x - gap - cw > 8) { cx = x - gap - cw; cy = y; }
  else if (y + h + gap + ch < vh - 8) { cx = x; cy = y + h + gap; }
  else { cx = x; cy = y - gap - ch; }
  cx = Math.max(8, Math.min(vw - cw - 8, cx)); cy = Math.max(8, Math.min(vh - ch - 8, cy));
  const ck = `${Math.round(cx)}|${Math.round(cy)}`;
  if (card._key !== ck) { card._key = ck; card.style.transform = `translate(${Math.round(cx)}px, ${Math.round(cy)}px)`; }
}
