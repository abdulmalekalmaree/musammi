// A quiet voice outside salat (user 2026-11-09: whispering, a low voice, a weak mic) is raised, as salat's gain stage
// does, for the segmenter (so a whisper is cut at his pauses and judged); for Gemini only with QUIET.toGemini. Pure (no DOM): 100 ms Float32 frames, raised in place.
//
// The thresholds come from his recorded sessions (archive/campaign-2026-11-10/N5-quiet-voice.md): his normal voice's
// voiced frames have a median RMS of 0.035–0.19, the quiet sessions (Fajr, late night, whispering) 0.006–0.025, and in
// those the segmenter's 0.012 floor missed 13–87 % of his voiced frames (stretches never cut, so never judged).
// - Only his voiced frames are measured and raised (plus a 400 ms hold, so the quiet ends of syllables go with them):
//   the room between stretches stays as heard.
// - Nothing is measured or raised while something plays (the teacher, «أعد», the mushaf, the fath, his own voice):
//   the echo canceller lets the teacher back at up to 0.07 RMS, which ×8 would reach Gemini as loud «speech».
// - A slow level (a log-average over about 5 s of voice) with hysteresis: on under ENGAGE, off over RELEASE, so a
//   soft phrase in a normal session does not switch it (simulated over every session: on for 7 % of a normal session's
//   voice, about one switch in 4 min; on for 87 % of a quiet one's).
export const QUIET = {
  voice: 0.004, // a frame above this and 3× the floor is voice (the segmenter's own 0.012 misses a whisper)
  floorX: 3,
  alpha: 0.02, // per voiced frame: about 5 s of voice
  warm: 50, // voiced frames (5 s) before it may switch on: a normal session's soft start switched it on at 4 s (n-2310)
  engage: 0.022, // his level under this: on
  release: 0.04, // over this: off
  target: 0.07, // his normal level (the median of his normal sessions' voiced frames is 0.04–0.12)
  max: 8, // as in salat
  hold: 4, // frames after a voiced one still raised
  limit: 0.95, // no sample over this: a loud frame lowers the gain at once
  // The raised voice goes to Gemini too? Live harness 11-10 (N5): no better words on his quiet audio and twice no word
  // at all (the 11-09 campaign's gain experiment found the same): off, the segmenter alone hears it raised.
  toGemini: false,
};

export class QuietGain {
  private floor = 0.004;
  private n = 0; // voiced frames measured
  private lg = 0; // log-average of their RMS
  on = false;
  private want = 1; // the gain for his voice now (rises slowly, falls at once)
  private applied = 1; // the gain on the last sample sent (ramped across a frame: no click)
  private hold = 0;

  /** His voice's slow level (RMS), 0 before any. */
  get level(): number {
    return this.n ? Math.exp(this.lg) : 0;
  }

  /** The gain his voice would get now. */
  get gain(): number {
    return this.want;
  }

  /** The gain on the last sample sent. */
  get last(): number {
    return this.applied;
  }

  /** Raises one frame in place. `audible`: something is playing, so the mic hears its echo. Returns 'on' / 'off' when
   *  it just switched. */
  process(f32: Float32Array, audible: boolean): 'on' | 'off' | null {
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < f32.length; i++) {
      const v = Math.abs(f32[i]);
      sum += v * v;
      if (v > peak) peak = v;
    }
    const rms = Math.sqrt(sum / Math.max(1, f32.length));
    let flip: 'on' | 'off' | null = null;
    let target = 1;
    if (audible) {
      this.hold = 0;
      this.applied = 1; // at once, no ramp: the echo's first frame is not raised either
    } else {
      this.floor = rms < this.floor ? this.floor * 0.9 + rms * 0.1 : this.floor * 0.998 + rms * 0.002;
      const voiced = rms > Math.max(QUIET.voice, this.floor * QUIET.floorX);
      if (voiced) {
        this.n++;
        // a plain mean over the first 5 s of voice, then the slow average: the first breath alone decides nothing
        const a = Math.max(QUIET.alpha, 1 / this.n);
        this.lg = this.lg * (1 - a) + Math.log(rms) * a;
        const level = Math.exp(this.lg);
        if (this.n >= QUIET.warm) {
          if (!this.on && level < QUIET.engage) (this.on = true), (flip = 'on');
          else if (this.on && level > QUIET.release) (this.on = false), (flip = 'off');
        }
        const want = this.on ? Math.min(QUIET.max, Math.max(1, QUIET.target / level)) : 1;
        this.want = want < this.want ? want : this.want * 0.8 + want * 0.2;
        this.hold = QUIET.hold;
        target = this.want;
      } else if (this.hold > 0) {
        this.hold--;
        target = this.want;
      }
    }
    const lim = peak > 0 ? QUIET.limit / peak : Infinity;
    const from = Math.min(this.applied, lim);
    const to = Math.min(target, lim);
    if (from !== 1 || to !== 1) {
      const step = (to - from) / f32.length;
      for (let i = 0; i < f32.length; i++) f32[i] *= from + step * (i + 1);
    }
    this.applied = to;
    return flip;
  }

  /** In salat its own stage works: the next frame here starts from gain 1. */
  skip() {
    this.applied = 1;
    this.hold = 0;
  }
}
