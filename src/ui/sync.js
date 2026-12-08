// Playhead sync: Austin Auto corrects for the delay the audio device reports, but some outputs
// (Bluetooth especially) report less than they add. This dialog plays a click on every beat with a
// light on the beat. Tap along to what you hear and it measures the real offset on this setup;
// the slider fine-tunes it by eye.
import { state } from '../state.js';
import { engine, currentTick, measuredLatency, setAvOffset, setMetronome, play, stop, tickHeardAt, beginFrame, endFrame } from '../audio.js';
import { $, modal } from './widgets.js';

export function openSync() {
  if (!engine.ready) return;
  const wasPlaying = engine.playing, wasMetro = !!engine.metro;
  const startMs = Math.round(engine.avOffset * 1000);
  let raf = 0;
  modal(`<h2>Playhead sync</h2>
    <p>Your audio output reports <b id="syLat">…</b> of delay, and the playhead already allows for it. Wireless headphones and some audio drivers add more than they report.</p>
    <div class="sync-stage"><div class="sync-orb" id="syOrb"></div><div class="sync-beats" id="syBeats"><i></i><i></i><i></i><i></i></div></div>
    <div class="sync-tap"><button class="primary" id="syTap">Tap on each click</button><span id="syTapInfo">Tap along to what you hear (or press T) about 8 times to measure your setup.</span></div>
    <label class="sync-row" for="syRange"><span>Earlier</span><input id="syRange" type="range" min="-400" max="400" step="5" value="${startMs}" aria-label="Playhead offset in milliseconds"><span>Later</span></label>
    <div class="sync-val"><b id="syVal">${startMs > 0 ? '+' : ''}${startMs} ms</b><button class="chip" id="syZero">Reset to 0</button></div>
    <div class="row"><button class="secondary" id="syCancel">Cancel</button><button class="primary" id="syOk">Done</button></div>`, (m, close) => {
    const range = $('#syRange', m), val = $('#syVal', m), orb = $('#syOrb', m), beats = [...$('#syBeats', m).children];
    const info = $('#syTapInfo', m);
    $('#syLat', m).textContent = `${Math.round(measuredLatency() * 1000)} ms`;
    const show = (ms) => { val.textContent = `${ms > 0 ? '+' : ''}${ms} ms`; setAvOffset(ms); };
    range.oninput = () => show(+range.value);
    range.onkeydown = (e) => e.stopPropagation();
    // ---- tap along: where was the beat, by our clock, when you heard it? ----
    const errs = [];
    const ppq = state.ppq;
    const tap = (atMs) => {
      if (!engine.playing) return;
      const tk = tickHeardAt(atMs);
      const ph = ((tk % ppq) + ppq) % ppq;
      const errTicks = ph < ppq / 2 ? ph : ph - ppq; // > 0: our clock was past the beat when you heard it
      const errMs = (errTicks / ((state.bpm * ppq) / 60)) * 1000;
      if (Math.abs(errMs) > 250) { info.textContent = 'That tap was far from a click; keep tapping on the beat.'; return; }
      errs.push(errMs);
      if (errs.length > 16) errs.shift();
      if (errs.length < 6) { info.textContent = `${errs.length} of 6 taps…`; return; }
      const sorted = [...errs].sort((a, b) => a - b);
      const med = sorted[sorted.length >> 1];
      const spread = sorted[Math.floor(sorted.length * 0.75)] - sorted[Math.floor(sorted.length * 0.25)];
      const ms = Math.max(-400, Math.min(400, Math.round(med / 5) * 5));
      range.value = ms; show(ms);
      info.textContent = `Measured ${ms > 0 ? '+' : ''}${ms} ms from ${errs.length} taps (taps vary by about ${Math.round(spread)} ms). Fine-tune with the slider if the light still looks early or late.`;
    };
    $('#syZero', m).onclick = () => { range.value = 0; show(0); errs.length = 0; info.textContent = 'Tap along to what you hear (or press T) about 8 times to measure your setup.'; };
    $('#syTap', m).addEventListener('pointerdown', (e) => { e.preventDefault(); tap(e.timeStamp); });
    const keys = (e) => { if ((e.key === 't' || e.key === 'T') && !e.repeat) { e.preventDefault(); tap(e.timeStamp); } };
    document.addEventListener('keydown', keys, true);

    setMetronome(true);
    if (!engine.playing) play();
    let lastBeat = -1;
    const loop = (ts) => {
      beginFrame(ts);
      const t = currentTick();
      endFrame();
      const phase = (t % state.ppq) / state.ppq;
      const beat = Math.floor((t % (state.ppq * 4)) / state.ppq);
      const k = Math.exp(-phase * 7);
      orb.style.transform = `scale(${0.72 + 0.28 * k})`;
      orb.style.opacity = String(0.25 + 0.75 * k);
      if (beat !== lastBeat) { beats.forEach((b, i) => b.classList.toggle('on', i === beat)); lastBeat = beat; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    let done = false;
    const finish = (keep) => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', keys, true);
      if (!keep) setAvOffset(startMs);
      setMetronome(wasMetro);
      if (!wasPlaying && engine.playing) stop();
    };
    $('#syOk', m).onclick = () => { finish(true); close(); };
    $('#syCancel', m).onclick = () => { finish(false); close(); };
    // closing with Esc or the backdrop keeps the setting, like Done
    const obs = new MutationObserver(() => { if (!document.body.contains(m)) { obs.disconnect(); finish(true); } });
    obs.observe(document.body, { childList: true });
  });
}
