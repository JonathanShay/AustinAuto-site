// Sample sources: the built-in kit, free online repositories (fetched live, cached by the browser),
// Freesound search, and the user's own files and folders.
import { registerSource } from './audio.js';
import { idbPut, SYNTH_PRESETS } from './state.js';

export const BUILTIN = ['Kick', 'Snare', 'Clap', 'Closed hat', 'Open hat', 'Tom', 'Rim', 'Shaker', '808 boom', 'Cowbell']
  .map((name, i) => ({ key: `builtin:${i}`, name }));

export const REPOS = [
  { id: 'dirt', name: 'Dirt-Samples', blurb: '2,038 drums, breaks, voices and FX in 218 folders', url: 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/strudel.json', home: 'https://github.com/tidalcycles/Dirt-Samples' },
  { id: 'machines', name: 'Classic drum machines', blurb: '2,348 hits from 71 vintage drum machines', url: 'https://raw.githubusercontent.com/felixroos/dough-samples/main/tidal-drum-machines.json', home: 'https://github.com/ritchse/tidal-drum-machines', group: true },
  { id: 'vcsl', name: 'VCSL orchestral', blurb: '128 acoustic instruments, 73 playable across the keyboard', url: 'https://raw.githubusercontent.com/felixroos/dough-samples/main/vcsl.json', home: 'https://github.com/sgossner/VCSL' },
  { id: 'piano', name: 'Grand piano', blurb: 'Acoustic grand, 29 multisampled zones', url: 'https://raw.githubusercontent.com/felixroos/dough-samples/main/piano.json', home: 'https://github.com/felixroos/dough-samples' },
];

const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export function noteToMidi(s) {
  const m = /^([A-Ga-g])(s|#|b)?(-?\d)$/.exec(s);
  if (!m) return null;
  let n = NOTE[m[1].toLowerCase()] + (m[2] === 's' || m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return n + (+m[3] + 1) * 12;
}
export const midiName = (k) => ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][((k % 12) + 12) % 12] + (Math.floor(k / 12) - 1);

const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
// Manifests mix pre-encoded paths (%20) with raw ones (spaces, a literal %): encode each segment once.
const encodePath = (p) => p.split('/').map((seg) => (/%[0-9A-Fa-f]{2}/.test(seg) ? seg : encodeURIComponent(seg))).join('/');
const prettyFile = (p) => safeDecode(p.split('/').pop()).replace(/\.(wav|mp3|ogg|flac|aif+)$/i, '').replace(/[_-]+/g, ' ');

// Turns a strudel-style manifest ({_base, name: [files] | {note: file|[files]}}) into browser folders.
export function parseManifest(repo, json) {
  const base = json._base || '';
  const folders = [];
  for (const [name, val] of Object.entries(json)) {
    if (name.startsWith('_')) continue;
    const url = (p) => (/^https?:/.test(p) ? p : base + encodePath(p));
    if (Array.isArray(val)) {
      folders.push({ id: `${repo.id}/${name}`, name, items: val.map((p) => ({ key: 'url:' + url(p), name: prettyFile(p) })) });
    } else if (val && typeof val === 'object') {
      const zones = [];
      const items = [];
      for (const [note, f] of Object.entries(val)) {
        const k = noteToMidi(note);
        const file = Array.isArray(f) ? f[0] : f;
        if (!file) continue;
        const key = 'url:' + url(file);
        items.push({ key, name: note.replace('s', '♯') });
        if (k != null) zones.push({ k, key });
      }
      zones.sort((a, b) => a.k - b.k);
      folders.push({ id: `${repo.id}/${name}`, name, items, zones: zones.length ? zones : null });
    }
  }
  if (repo.group) {
    // drum machines: "RolandTR808_bd" -> machine "RolandTR808" containing "bd"
    const machines = new Map();
    for (const f of folders) {
      const i = f.name.lastIndexOf('_');
      const mName = i > 0 ? f.name.slice(0, i) : f.name;
      const part = i > 0 ? f.name.slice(i + 1) : 'hits';
      if (!machines.has(mName)) machines.set(mName, { id: `${repo.id}/${mName}`, name: mName.replace(/([a-z])([A-Z0-9])/g, '$1 $2'), children: [] });
      machines.get(mName).children.push({ ...f, name: part });
    }
    return [...machines.values()];
  }
  return folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

const manifestCache = new Map();
export function loadRepo(repo) {
  if (!manifestCache.has(repo.id)) {
    const p = fetch(repo.url).then((r) => { if (!r.ok) throw new Error(`${repo.name}: ${r.status}`); return r.json(); }).then((j) => parseManifest(repo, j));
    p.catch(() => manifestCache.delete(repo.id));
    manifestCache.set(repo.id, p);
  }
  return manifestCache.get(repo.id);
}

// ---------- Freesound ----------
export const freesound = {
  get token() { try { return localStorage.getItem('ostinato.freesound') || ''; } catch { return ''; } },
  set token(v) { try { localStorage.setItem('ostinato.freesound', v); } catch { /* ignore */ } },
  async search(q) {
    const u = new URL('https://freesound.org/apiv2/search/text/');
    u.searchParams.set('query', q);
    u.searchParams.set('fields', 'id,name,previews,duration,username');
    u.searchParams.set('page_size', '40');
    u.searchParams.set('filter', 'duration:[0 TO 30]');
    u.searchParams.set('token', this.token);
    const r = await fetch(u);
    if (r.status === 401) throw new Error('Freesound rejected the API key.');
    if (!r.ok) throw new Error(`Freesound search failed (${r.status}).`);
    const j = await r.json();
    return j.results.map((s) => ({ key: 'url:' + s.previews['preview-hq-mp3'], name: s.name.replace(/\.(wav|mp3|aif+|flac|ogg)$/i, ''), meta: `${s.duration.toFixed(1)}s · ${s.username}` }));
  },
};

// ---------- the user's own files ----------
export const local = { folders: [] };
const AUDIO_RX = /\.(wav|mp3|ogg|oga|flac|aif|aiff|m4a|webm|opus)$/i;

export function localKey(file) { return `local:${file.name}:${file.size}:${file.lastModified}`; }

export function addLocalFiles(files) {
  const byFolder = new Map();
  let added = 0;
  for (const f of files) {
    if (!AUDIO_RX.test(f.name)) continue;
    const rel = f.webkitRelativePath || f.name;
    const parts = rel.split('/');
    const folder = parts.length > 1 ? parts.slice(0, -1).join(' / ') : 'Dropped files';
    const key = localKey(f);
    registerSource(key, async () => { const buf = await f.arrayBuffer(); idbPut(key, new Blob([buf])); return buf; });
    if (!byFolder.has(folder)) byFolder.set(folder, []);
    byFolder.get(folder).push({ key, name: prettyFile(f.name), file: f });
    added++;
  }
  for (const [name, items] of byFolder) {
    const ex = local.folders.find((x) => x.name === name);
    if (ex) { for (const it of items) if (!ex.items.some((i) => i.key === it.key)) ex.items.push(it); }
    else local.folders.push({ id: `local/${name}`, name, items });
  }
  return added;
}

export const SYNTHS = Object.keys(SYNTH_PRESETS).map((name) => ({ synth: name, name }));

// ---------- recorded, multisampled instruments ----------
// Samples by Nicholas Brosowsky (tonejs-instruments), CC-BY 3.0. The manifest ships with the app.
export const REAL_NAMES = {
  piano: 'Grand piano', 'guitar-acoustic': 'Acoustic guitar', 'guitar-electric': 'Electric guitar', 'guitar-nylon': 'Nylon guitar',
  'bass-electric': 'Electric bass', contrabass: 'Double bass', violin: 'Violin', cello: 'Cello', harp: 'Harp',
  saxophone: 'Saxophone', trumpet: 'Trumpet', trombone: 'Trombone', 'french-horn': 'French horn', tuba: 'Tuba',
  flute: 'Flute', clarinet: 'Clarinet', bassoon: 'Bassoon', organ: 'Pipe organ', harmonium: 'Harmonium', xylophone: 'Xylophone',
};
export const REAL_CREDIT = 'Recorded instruments: tonejs-instruments by Nicholas Brosowsky, CC-BY 3.0';
export const real = new Map(); // id -> { id, name, zones: [{ k, key }] }
let realP = null;
export function loadRealInstruments() {
  if (!realP) {
    realP = fetch(new URL('../instruments.json', import.meta.url)).then((r) => r.json()).then((j) => {
      for (const [id, files] of Object.entries(j)) {
        if (id.startsWith('_')) continue;
        const zones = files.map((f) => ({ k: noteToMidi(f.replace('.mp3', '')), key: `url:${j._base}${id}/${f}` })).filter((z) => z.k != null).sort((a, b) => a.k - b.k);
        real.set(id, { id, name: REAL_NAMES[id] || id, zones });
      }
      return real;
    }).catch(() => real);
  }
  return realP;
}
