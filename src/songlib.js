// The user's saved songs, kept in this browser's IndexedDB: a small index for listing plus one record per song.
import { BAR } from './state.js';

const DB = 'ostinato-songs';
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('index', { keyPath: 'id' }); r.result.createObjectStore('songs'); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(new Error('This browser is blocking storage, so songs can’t be saved here.'));
    });
    dbp.catch(() => { dbp = null; });
  }
  return dbp;
}
function tx(stores, mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction(stores, mode);
    let out;
    Promise.resolve(fn(t)).then((v) => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error || new Error('Storage error'));
    t.onabort = () => rej(t.error || new Error('Saving was cancelled. The browser may be out of space.'));
  }));
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// A thumbnail of the arrangement: [trackIndex, startBar, bars, colour] per clip.
export function previewOf(data) {
  const tIdx = new Map((data.tracks || []).map((t, i) => [t.id, i]));
  const colour = (c) => (c.kind === 'audio' ? data.channels.find((x) => x.id === c.ch)?.color : data.patterns.find((p) => p.id === c.pat)?.color) || '#888888';
  const clips = (data.clips || []).slice(0, 200).map((c) => [tIdx.get(c.track) ?? 0, c.start / BAR, c.len / BAR, colour(c)]);
  const bars = Math.max(1, ...clips.map((c) => c[1] + c[2]));
  return { clips, bars };
}

export function metaOf(data) {
  const { clips, bars } = previewOf(data);
  return { bpm: data.bpm, bars: Math.ceil(bars), channels: data.channels.length, preview: clips };
}

export async function listSongs() {
  const rows = await tx(['index'], 'readonly', (t) => req(t.objectStore('index').getAll()));
  return rows.sort((a, b) => b.savedAt - a.savedAt);
}

export async function getSong(id) {
  const json = await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(id)));
  if (!json) throw new Error('That song is no longer in this browser.');
  return JSON.parse(json);
}

export async function saveSong({ id, name, json }) {
  const data = JSON.parse(json);
  const row = { id, name, savedAt: Date.now(), ...metaOf(data) };
  await tx(['index', 'songs'], 'readwrite', (t) => { t.objectStore('index').put(row); t.objectStore('songs').put(json, id); });
  return row;
}

export async function renameSong(id, name) {
  return tx(['index', 'songs'], 'readwrite', async (t) => {
    const ix = t.objectStore('index'), so = t.objectStore('songs');
    const row = await req(ix.get(id));
    const json = await req(so.get(id));
    if (!row || !json) return;
    row.name = name;
    const data = JSON.parse(json); data.name = name;
    ix.put(row); so.put(JSON.stringify(data), id);
  });
}

export async function deleteSong(id) {
  await tx(['index', 'songs'], 'readwrite', (t) => { t.objectStore('index').delete(id); t.objectStore('songs').delete(id); });
}

export async function savedJson(id) {
  if (!id) return null;
  try { return await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(id))); } catch { return null; }
}
