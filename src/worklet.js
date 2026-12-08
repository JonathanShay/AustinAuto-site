// Audio-thread half of Austin Auto: hosts the WASM DSP core and runs the sequencer.
// Note events are scheduled here, sample-accurately, so UI jank can never make the groove drift.
const NP = 32;
const PREVIEW_SLOT = 63;
const WAM_AHEAD = 0.06; // seconds of look-ahead for plugin notes

class OstinatoProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions || {};
    const mod = new WebAssembly.Module(o.wasm);
    this.w = new WebAssembly.Instance(mod, { env: { abort: () => { throw new Error('dsp abort'); } } }).exports;
    this.w.init(sampleRate);
    this.clickId = this.w.genDrum(6, 99); // metronome click
    this.setParams(62, [0.7, 0, 0, 0, 1, 0.001, 0.2, 1, 0.02, 20000, 0, 0]);
    this.samples = new Map(); // key -> wasm id
    this.song = null;
    this.ev = { pat: new Map(), song: [], audio: [], songEnd: 0 };
    this.playing = false;
    this.tick = 0;
    this.blockCount = 0;
    this.seq = 0;
    this.lo = 0; this.hi = 384; this.list = [];
    this.meterBuf = new Float32Array(128);
    this.masterBuf = new Float32Array(4);
    this.metro = false; this.clickId = 0;
    this.inSlots = null; this.hasWam = false; this.wamTick = 0; this.wamEvs = [];
    this.chById = new Map();
    this.offline = !!o.offline;
    this.port.onmessage = (e) => this.onMsg(e.data);
    for (const s of o.samples || []) this.addSample(s);
    if (o.song) this.setSong(o.song);
    if (o.fx) this.setFx(o.fx);
    for (const [slot, vals] of o.params || []) this.setParams(slot, vals);
    if (o.autoplay) this.start(o.from || 0);
  }

  // ------- memory helpers (views must be recreated: memory can grow) -------
  f32() { return new Float32Array(this.w.memory.buffer); }

  addSample({ key, L, R }) {
    if (this.samples.has(key)) return;
    const stereo = R && R !== L ? 1 : 0;
    const id = this.w.allocSample(L.length, stereo);
    if (!id) return;
    const m = this.f32();
    m.set(L, this.w.samplePtrL(id) >> 2);
    if (stereo) m.set(R, this.w.samplePtrR(id) >> 2);
    this.samples.set(key, id);
  }

  setParams(slot, vals) {
    const m = this.f32();
    const base = (this.w.chParams() >> 2) + slot * NP;
    for (let i = 0; i < vals.length; i++) if (vals[i] != null) m[base + i] = vals[i];
  }

  setFx(fx) {
    const m = this.f32();
    const b = this.w.fxParams() >> 2;
    for (let i = 0; i < fx.length; i++) if (fx[i] != null) m[b + i] = fx[i];
  }

  onMsg(d) {
    if (d.seq != null) this.seq = d.seq;
    switch (d.type) {
      case 'sample': this.addSample(d); break;
      case 'free': { const id = this.samples.get(d.key); if (id) { this.w.freeSample(id); this.samples.delete(d.key); } break; }
      case 'song': this.setSong(d.song); break;
      case 'params': this.setParams(d.slot, d.vals); break;
      case 'fx': this.setFx(d.fx); break;
      case 'play': this.start(d.from ?? this.tick); break;
      case 'stop': this.playing = false; this.w.allNotesOff(0); this.tick = d.rewind ? (d.to ?? 0) : this.tick; this.postPos(); break;
      case 'seek': this.tick = d.tick; if (this.playing) { this.w.allNotesOff(0); this.startAudioClipsAt(this.tick, 0); if (this.hasWam) { this.wamTick = this.tick; this.scanWam(Math.round(WAM_AHEAD * sampleRate), currentTime, this.tpf()); } } this.postPos(); break;
      case 'inputs': this.inSlots = d.slots; break;
      case 'noteOn': this.live(d); break;
      case 'noteOff': this.w.noteOff(d.tag); break;
      case 'audition': {
        this.w.noteOff(-7);
        const id = this.samples.get(d.key);
        // preview volume rides on the note, not the channel fader, so it applies from the very first sample
        if (id) { this.setParams(PREVIEW_SLOT, [1, 0, 0, 0, 1, 0.001, 1, 1, 0.03, 20000, 0, 0]); this.w.noteOnSample(PREVIEW_SLOT, id, d.rate || 1, d.gain ?? 0.8, 0, 0, 0x7fffffff, -7, 0, 0); }
        break;
      }
      case 'auditionStop': this.w.noteOff(-7); break;
      case 'panic': this.w.allNotesOff(1); break;
      case 'metro': this.metro = !!d.on; break;
    }
  }

  // ------- song compilation -------
  setSong(song) {
    this.song = song;
    this.chById = new Map(song.channels.map((c) => [c.id, c]));
    this.hasWam = song.channels.some((c) => c.type === 'wam');
    const pat = new Map();
    for (const p of song.patterns) {
      const list = [];
      for (const [chId, notes] of Object.entries(p.notes)) for (const n of notes) list.push({ t: n.t, d: n.d, k: n.k, v: n.v, ch: chId });
      list.sort((a, b) => a.t - b.t);
      pat.set(p.id, { len: p.len, list });
    }
    const songEv = [];
    const audio = [];
    let end = 0;
    for (const c of song.clips) {
      const ce = c.start + c.len;
      end = Math.max(end, ce);
      if (c.kind === 'audio') {
        const e = { t: c.start, d: c.len, ch: c.ch, off: c.off || 0, audio: true };
        songEv.push(e); audio.push(e);
        continue;
      }
      const p = pat.get(c.pat);
      if (!p || !p.len) continue;
      const off = c.off || 0;
      // a clip longer than its pattern loops it, like a playlist pattern clip
      for (let rep = Math.floor(off / p.len) * p.len; rep < off + c.len; rep += p.len) {
        for (const n of p.list) {
          const tt = rep + n.t;
          if (tt < off || tt >= off + c.len) continue;
          const d = Math.min(n.d, off + c.len - tt);
          songEv.push({ t: c.start + tt - off, d, k: n.k, v: n.v, ch: n.ch });
        }
      }
    }
    songEv.sort((a, b) => a.t - b.t);
    this.ev = { pat, song: songEv, audio, songEnd: end };
    this.refreshBounds();
  }

  // loop bounds and the active event list, cached so the audio callback allocates nothing
  refreshBounds() {
    const [a, b] = this.loopBounds();
    this.lo = a; this.hi = b;
    this.list = this.events();
  }

  loopBounds() {
    const s = this.song;
    if (!s) return [0, 384];
    if (s.mode === 'pattern') {
      const p = this.ev.pat.get(s.pattern);
      return [0, p && p.len ? p.len : s.ppq * 4];
    }
    if (s.loop && s.loop.on && s.loop.end > s.loop.start) return [s.loop.start, s.loop.end];
    const bar = s.ppq * 4;
    return [0, Math.max(bar, Math.ceil(this.ev.songEnd / bar) * bar)];
  }

  events() {
    const s = this.song;
    if (s.mode === 'pattern') { const p = this.ev.pat.get(s.pattern); return p ? p.list : []; }
    return this.ev.song;
  }

  start(from) {
    if (!this.song) return;
    this.refreshBounds();
    const a = this.lo, b = this.hi;
    this.tick = from >= a && from < b ? from : a;
    this.playing = true;
    this.startAudioClipsAt(this.tick, 0);
    if (this.hasWam && !this.offline) { this.wamTick = this.tick; this.scanWam(Math.round(WAM_AHEAD * sampleRate), currentTime, this.tpf()); }
    this.postPos();
  }

  // when playback starts inside an audio clip, start it mid-file
  startAudioClipsAt(tick, offFrames) {
    if (!this.song || this.song.mode !== 'song') return;
    const tpf = this.tpf();
    for (const e of this.ev.audio) {
      if (tick > e.t && tick < e.t + e.d) this.trigger(e, offFrames, tpf, tick - e.t);
    }
  }

  tpf() { return (this.song.bpm * this.song.ppq) / (60 * sampleRate); }

  lowerBound(list, t) {
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].t < t) lo = m + 1; else hi = m; }
    return lo;
  }

  trigger(e, offFrames, tpf, intoTicks = 0, tag = 0) {
    const ch = this.chById.get(e.ch);
    if (!ch || ch.slot == null || ch.type === 'wam') return;
    const delay = Math.max(0, Math.round(offFrames));
    const durF = Math.min(0x7fffffff, Math.max(1, Math.round((e.d - intoTicks) / tpf)));
    const vel = e.v ?? 0.8;
    const gain = vel * vel * 1.25;
    if (e.audio) {
      const id = this.samples.get(ch.sample);
      if (!id) return;
      const ratio = (ch.sr || sampleRate) / sampleRate;
      const startPos = (((e.off || 0) + intoTicks) / tpf) * ratio;
      this.w.noteOnSample(ch.slot, id, ratio, 1, 0, delay, durF, tag, startPos, 0);
      return;
    }
    if (ch.type === 'synth') {
      const f = 440 * Math.pow(2, (e.k - 69 + (ch.pitch || 0)) / 12);
      if (ch.mono) this.w.chokeChannel(ch.slot);
      this.w.noteOnSynth(ch.slot, f, gain * 0.6, 0, delay, durF, tag);
      return;
    }
    let key = ch.sample, root = ch.root ?? 60, sr = ch.sr;
    if (ch.zones && ch.zones.length) {
      let best = ch.zones[0], bd = 1e9;
      for (const z of ch.zones) { const dd = Math.abs(z.k - e.k); if (dd < bd) { bd = dd; best = z; } }
      key = best.key; root = best.k; sr = best.sr;
    }
    const id = this.samples.get(key);
    if (!id) return;
    const rate = Math.pow(2, (e.k - root + (ch.pitch || 0)) / 12) * ((sr || sampleRate) / sampleRate);
    if (ch.cut) this.w.chokeChannel(ch.slot);
    const dur = ch.oneshot ? 0x7fffffff : durF;
    this.w.noteOnSample(ch.slot, id, rate, gain, 0, delay, dur, tag, 0, 0);
  }

  live(d) {
    if (!this.chById.has(d.ch)) return;
    this.trigger({ k: d.k, v: d.v ?? 0.8, d: 1e12, ch: d.ch }, 0, this.song ? this.tpf() : 1, 0, d.tag);
  }

  // Position of the first frame of the block about to render, at that block's context time.
  postPos() {
    const m = this.f32();
    const cm = this.w.chMeters() >> 2;
    this.meterBuf.set(m.subarray(cm, cm + 128));
    const mm = this.w.mMeters() >> 2;
    this.masterBuf.set(m.subarray(mm, mm + 4));
    this.port.postMessage({ type: 'pos', seq: this.seq, tick: this.tick, playing: this.playing, time: currentTime, meters: this.meterBuf, master: this.masterBuf });
  }

  // metronome: a rim click on every beat, pitched up on the downbeat
  clicks(cur, segEnd, frame, tpf) {
    const ppq = this.song.ppq;
    for (let b = Math.ceil(cur / ppq) * ppq; b < segEnd; b += ppq) {
      const down = Math.round(b / ppq) % 4 === 0;
      this.w.noteOnSample(62, this.clickId, down ? 1.5 : 1, down ? 0.9 : 0.6, 0, Math.round(frame + (b - cur) / tpf), 0x7fffffff, -9, 0, 0);
    }
  }

  // Walk the song from tick `cur` across `frames` frames, wrapping at the loop end.
  // onEvent(e, frameOffset) fires for each event; onSegment(cur, segEnd, frame) for each straight run;
  // onWrap(frame) at each loop point. Returns where the cursor ends up.
  scan(cur, frames, tpf, onEvent, onSegment, onWrap) {
    const a = this.lo, b = this.hi, list = this.list;
    if (cur >= b || cur < a) cur = a;
    let frame = 0, guard = 0;
    while (frame < frames && guard++ < 16) {
      const segEnd = Math.min(cur + (frames - frame) * tpf, b);
      for (let i = this.lowerBound(list, cur); i < list.length && list[i].t < segEnd; i++) onEvent(list[i], frame + (list[i].t - cur) / tpf);
      if (onSegment) onSegment(cur, segEnd, frame);
      frame += (segEnd - cur) / tpf;
      cur = segEnd;
      if (cur >= b - 1e-9) { cur = a; if (onWrap) onWrap(frame); }
    }
    return cur;
  }

  // Web Audio Module channels are scheduled WAM_AHEAD seconds early with exact context times, so the
  // plugin renders each note on time no matter when its message is handled on the main thread.
  scanWam(frames, baseTime, tpf) {
    const evs = this.wamEvs;
    evs.length = 0;
    this.wamTick = this.scan(this.wamTick, frames, tpf, (e, f) => {
      const ch = this.chById.get(e.ch);
      if (!ch || ch.type !== 'wam') return;
      evs.push(e.ch, e.k, e.v ?? 0.8, baseTime + f / sampleRate, e.d / tpf / sampleRate);
    });
    if (evs.length) this.port.postMessage({ type: 'wam', ev: evs.slice() });
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const n = out[0].length;
    // audio from Web Audio Module instruments joins its channel's bus before mixing
    if (this.inSlots) {
      const m = this.f32();
      for (let i = 0; i < inputs.length; i++) {
        const slot = this.inSlots[i];
        const inp = inputs[i];
        if (slot == null || !inp || !inp.length) continue;
        const L = inp[0], R = inp[1] || inp[0];
        const pl = this.w.extInL(slot) >> 2, pr = this.w.extInR(slot) >> 2;
        for (let j = 0; j < n; j++) { m[pl + j] += L[j]; m[pr + j] += R[j]; }
      }
    }
    if (this.playing && this.song) {
      const tpf = this.tpf();
      if (this.tick >= this.hi || this.tick < this.lo) this.tick = this.lo;
      if (!this.offline && ++this.blockCount % 4 === 0) this.postPos();
      this.tick = this.scan(this.tick, n, tpf,
        (e, f) => this.trigger(e, f, tpf),
        this.metro ? (cur, segEnd, frame) => this.clicks(cur, segEnd, frame, tpf) : null,
        (frame) => this.startAudioClipsAt(this.lo, frame)); // strict '>' there: clips starting at the loop start fire from the list
      if (this.hasWam && !this.offline) this.scanWam(n, currentTime + WAM_AHEAD, tpf);
    }
    this.w.process(n);
    const m = this.f32();
    out[0].set(m.subarray(this.w.outL() >> 2, (this.w.outL() >> 2) + n));
    if (out[1]) out[1].set(m.subarray(this.w.outR() >> 2, (this.w.outR() >> 2) + n));
    if (!this.playing && !this.offline && ++this.blockCount % 8 === 0) this.postPos(); // meters while stopped
    return true;
  }
}

registerProcessor('ostinato', OstinatoProcessor);
