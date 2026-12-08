// A playhead the GPU compositor moves. While playing it is one infinite, linear Web Animation across
// the loop (the keyframes are the loop's start and end), so the browser animates it on its own thread
// at the display's refresh rate with sub-pixel precision, unaffected by main-thread work.
// Each frame we only compare the animation's phase with the audio clock and nudge its startTime
// when they disagree by more than a millisecond and a half.
import { engine, playheadClock, currentTick } from '../audio.js';

export class Playhead {
  constructor(host, cls = '') {
    this.clip = document.createElement('div');
    this.clip.className = 'ph-clip ' + cls;
    this.line = document.createElement('div');
    this.line.className = 'ph-line';
    this.clip.append(this.line);
    host.append(this.clip);
    this.anim = null; this.key = ''; this.staticX = null;
  }

  place(left, top, right, bottom) {
    const k = `${left}|${top}|${right}|${bottom}`;
    if (k === this.box) return;
    this.box = k;
    Object.assign(this.clip.style, { left: left + 'px', top: top + 'px', right: right + 'px', bottom: bottom + 'px' });
  }

  stopAnim() { if (this.anim) { this.anim.cancel(); this.anim = null; this.key = ''; } }

  setStatic(x) {
    this.stopAnim();
    if (x !== this.staticX) { this.staticX = x; this.line.style.transform = `translate3d(${x}px,0,0)`; }
  }

  // g: { show, x(tick) -> px inside the clip box, lo, hi }
  update(g) {
    this.clip.hidden = !g.show;
    this.clip.classList.toggle('playing', engine.playing);
    if (!g.show) { this.stopAnim(); return; }
    if (!engine.playing || !engine.ctx) { this.setStatic(g.x(currentTick())); return; }
    const c = playheadClock();
    if (c.gated) { this.setStatic(g.x(c.startTick)); return; } // the first note is not audible yet
    const len = g.hi - g.lo;
    const dur = (len / c.tps) * 1000;
    const x0 = g.x(g.lo), x1 = g.x(g.hi);
    const key = `${x0.toFixed(3)}|${x1.toFixed(3)}|${dur.toFixed(3)}`;
    if (key !== this.key || !this.anim) {
      this.stopAnim();
      this.staticX = null;
      this.anim = this.line.animate([{ transform: `translate3d(${x0}px,0,0)` }, { transform: `translate3d(${x1}px,0,0)` }], { duration: dur, iterations: Infinity, easing: 'linear' });
      this.key = key;
    }
    // what is heard when this frame reaches the screen decides the phase
    const T = document.timeline.currentTime;
    const tick = c.tickAt(T + c.frameMs);
    const phaseMs = ((((tick - g.lo) % len) + len) % len) / c.tps * 1000;
    const want = T - phaseMs;
    const cur = this.anim.startTime;
    if (cur == null) { this.anim.startTime = want; return; }
    let d = (want - cur) % dur;
    if (d > dur / 2) d -= dur; else if (d < -dur / 2) d += dur; // whole loops apart are the same phase
    if (Math.abs(d) > 1.5) this.anim.startTime = cur + d;
  }
}
