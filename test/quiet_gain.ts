// The quiet-voice gain outside salat (user 2026-11-09, review page: whispering / a low voice / a weak mic → listen
// louder, as in salat). client/src/live/quiet.ts alone, then through RecitationSession.onMic() with 100 ms frames.
// Build: client/node_modules/.bin/esbuild test/quiet_gain.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/quiet.mjs
// Run:   node /tmp/hw/quiet.mjs   (from the repo root; exit 1 on a failure)
import { QuietGain, QUIET, SALAT_GAIN } from '../client/src/live/quiet';
import { RecitationSession } from '../client/src/live/session';
(globalThis as any).WebSocket = { OPEN: 1 };
(globalThis as any).document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const rms = (a: ArrayLike<number>, scale = 1) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] / scale) ** 2;
  return Math.sqrt(sum / a.length);
};
const peak = (a: ArrayLike<number>) => {
  let p = 0;
  for (let i = 0; i < a.length; i++) p = Math.max(p, Math.abs(a[i]));
  return p;
};
/** A 100 ms frame: a 200 Hz tone of this RMS (voice), or silence. */
let phase = 0;
const frame = (r: number) => {
  const f = Float32Array.from({ length: 1600 }, (_, i) => r * Math.SQRT2 * Math.sin((2 * Math.PI * 200 * (phase + i)) / 16000));
  phase += 1600;
  return f;
};
/** His recitation: 2 s of voice, 0.5 s pause, at this RMS (pauses at room level). */
function recite(q: QuietGain, r: number, seconds: number, room = 0.0005, audible = false) {
  const out: { inRms: number; outRms: number; flip: string | null; voiced: boolean }[] = [];
  for (let t = 0; t < seconds * 10; t++) {
    const voiced = t % 25 < 20;
    const f = frame(voiced ? r : room);
    const inRms = rms(f);
    const flip = q.process(f, audible);
    out.push({ inRms, outRms: rms(f), flip, voiced });
  }
  return out;
}

// 1. His normal voice (the median of his normal sessions, 0.05) for two minutes: never raised.
{
  const q = new QuietGain();
  const o = recite(q, 0.05, 120);
  check('a normal voice is never raised', !q.on && o.every((x) => Math.abs(x.outRms - x.inRms) < 1e-6), { level: q.level.toFixed(3) });
  // a soft phrase (0.03, between the thresholds) for 10 s does not switch it
  const o2 = recite(q, 0.03, 10);
  check('a soft phrase in a normal session does not switch it on', !q.on && o2.every((x) => !x.flip), { level: q.level.toFixed(3) });
}
// 1b. A normal session that starts softly (3 s at 0.01, then 0.05: n-2310 live, switched on at 4 s by the first build)
{
  const q = new QuietGain();
  const o = [...recite(q, 0.01, 3), ...recite(q, 0.05, 60)];
  check('a soft start of a normal session does not switch it on', o.every((x) => !x.flip), { level: q.level.toFixed(3) });
}
// 2. A quiet voice (0.01, his late-night sessions): switched on after the warm-up, raised towards his normal level.
{
  const q = new QuietGain();
  const o = recite(q, 0.01, 30);
  const at = o.findIndex((x) => x.flip === 'on');
  const last = o.filter((x) => x.voiced).at(-1)!;
  check('a quiet voice switches it on once, after the warm-up', at >= QUIET.warm && o.filter((x) => x.flip).length === 1, { at });
  check('his voice goes out near the target (×7: 0.01 → 0.07)', last.outRms > 0.06 && last.outRms < 0.075, { out: last.outRms.toFixed(4) });
  // the room in the pauses: raised only within the hold after his voice, then as heard
  // (a longer pause: the hold, one frame ramping down to ×1, then the room as heard)
  const pauses = recite(q, 0.0005, 2);
  const late = pauses.slice(QUIET.hold + 1);
  check('the room between stretches is not raised (after the hold)', late.length > 0 && late.every((x) => Math.abs(x.outRms - x.inRms) < 1e-7), { late: late.map((x) => x.outRms.toFixed(5)) });
  // a loud frame (a cough, «الله أكبر») is limited, never clipped
  const f = frame(0.5);
  q.process(f, false);
  check('a loud frame is limited, not clipped', peak(f) <= QUIET.limit + 1e-6, { peak: peak(f).toFixed(3) });
  // the gain changes inside a frame by a ramp: no step at the frame's start
  const q2 = new QuietGain();
  recite(q2, 0.01, 6);
  const g0 = q2.last;
  const f2 = frame(0.01);
  const raw = f2[0];
  q2.process(f2, false);
  check('the first sample of a frame keeps the last gain (no click)', Math.abs(f2[0] / (raw || 1) - g0) < 0.1 * g0 + 0.05 || raw === 0, { g0: g0.toFixed(2), first: (f2[0] / (raw || 1)).toFixed(2) });
}
// 3. Hysteresis: on, a voice of 0.03 keeps it on; louder than RELEASE for a while switches it off, once.
{
  const q = new QuietGain();
  recite(q, 0.01, 20);
  const o = recite(q, 0.03, 30);
  check('on: a voice between the thresholds keeps it on (no pumping)', q.on && o.every((x) => !x.flip), { level: q.level.toFixed(3) });
  const o2 = recite(q, 0.08, 30);
  check('his normal voice again: off, once', !q.on && o2.filter((x) => x.flip).length === 1 && o2.at(-3)!.outRms - o2.at(-3)!.inRms < 1e-6, { level: q.level.toFixed(3) });
}
// 4. The echo: while something plays, nothing is measured and nothing raised (the teacher back at up to 0.07 RMS).
{
  const q = new QuietGain();
  recite(q, 0.01, 20);
  const before = q.level;
  const o = recite(q, 0.07, 10, 0.0005, true);
  check('while the teacher plays: not raised', o.every((x) => Math.abs(x.outRms - x.inRms) < 1e-6), {});
  check('while the teacher plays: his level is not learned from the echo', Math.abs(q.level - before) < 1e-9 && q.on, { before: before.toFixed(4), after: q.level.toFixed(4) });
  // and the echo of «أعد» over a quiet session never comes out ×7: 1 s of echo at 0.07, then his voice again
  const o2 = recite(q, 0.01, 5);
  check('after the echo his quiet voice is raised again', o2.filter((x) => x.voiced).at(-1)!.outRms > 0.05, { out: o2.at(-6)!.outRms.toFixed(4) });
}
// 5. The room alone (no voice, 0.002): never switched on, never raised.
{
  const q = new QuietGain();
  const o: number[] = [];
  for (let t = 0; t < 600; t++) {
    const f = frame(0.002);
    const r0 = rms(f);
    q.process(f, false);
    o.push(rms(f) - r0);
  }
  check('room noise alone is never raised', !q.on && o.every((d) => Math.abs(d) < 1e-7), { level: q.level.toFixed(4) });
}

// ── through the session ──
function session() {
  const events: string[] = [], sent: Int16Array[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran: [], surahs: [], diffs: {} } } as any, ev);
  s.ws = {
    readyState: 1,
    bufferedAmount: 0,
    close() {},
    send: (x: string) => {
      const b64 = JSON.parse(x).realtimeInput?.audio?.data;
      if (b64) {
        const bytes = Buffer.from(b64, 'base64');
        sent.push(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2));
      }
    },
  };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.reciting = true;
  s.outCtx = { currentTime: 0 };
  s.reopen = () => {};
  s.reconnect = () => {};
  return { s, events, sent };
}
// 6. The default (QUIET.raise 'none', N5's live result): a whisper is named in the events, and Gemini and the segmenter
//    get the mic exactly as it was (no cut more, no frame raised).
{
  check('default: nothing raised', QUIET.raise === 'none', QUIET.raise);
  const { s, events, sent } = session();
  const mic: number[] = [];
  for (let t = 0; t < 400; t++) {
    s.lastActiveAt = Date.now();
    const f = frame(t % 25 < 20 ? 0.008 : 0.0005);
    mic.push(rms(f));
    s.onMic(f);
    s.closing = false;
  }
  const evq = events.filter((e) => e.startsWith('quiet voice'));
  check('default: the event names the quiet voice, not raised', evq.length === 1 && /^quiet voice: level 0\.00\d, not raised \(would be ×\d+\.\d\)$/.test(evq[0]), evq);
  const same = sent.length === mic.length && sent.every((a, i) => Math.abs(rms(a, 32767) - mic[i]) < 1e-4);
  check('default: Gemini hears every frame as the mic did', same, { sent: sent.length });
  check('default: no segmenter gain (no cut on a whisper, no seg-gain in the mic event)', !events.some((e) => e.startsWith('cut')) && !events.some((e) => /gain=×/.test(e)) && s.lifted === null, {});
}
// 6b. QUIET.raise 'segmenter': a whisper (0.008: under the segmenter's 0.012) was never «speaking», so never cut;
//    raised, it is cut at his pauses, and the event names the gain.
QUIET.raise = 'segmenter';
{
  const cuts = (raise: boolean) => {
    const { s, events, sent } = session();
    if (!raise) s.quiet.process = () => null; // the stage off: the build before
    for (let t = 0; t < 400; t++) {
      s.lastActiveAt = Date.now();
      s.onMic(frame(t % 25 < 20 ? 0.008 : 0.0005));
      s.closing = false;
    }
    return { cuts: events.filter((e) => e.startsWith('cut')).length, events, sent };
  };
  const off = cuts(false), on = cuts(true);
  check('a whisper: no cut without the gain, cuts at his pauses with it', off.cuts === 0 && on.cuts >= 10, { off: off.cuts, on: on.cuts });
  const evq = on.events.filter((e) => e.startsWith('quiet voice'));
  check('the event: «quiet voice: gain ×N»', evq.length === 1 && /^quiet voice: gain ×\d+\.\d \(level 0\.00\d\)$/.test(evq[0]), evq);
  const loud = on.sent.reduce((m, a) => Math.max(m, rms(a, 32767)), 0);
  check('Gemini hears the whisper as it is (QUIET.raise segmenter)', loud < 0.0085, { loud: loud.toFixed(4) });
  check('the mic event says the gain is the segmenter\'s', on.events.some((e) => /^mic max=.* seg-gain=×\d/.test(e)), on.events.filter((e) => e.startsWith('mic max')).slice(-1));
}
// 7. While the teacher's answer plays (playEnd ahead), the quiet session's mic is not raised: its echo is no voice.
//    The same for the recorded «أعد» (sayWord: no playEnd, its own wordEnd).
for (const what of ['answer', 'word']) {
  const { s, sent } = session();
  for (let t = 0; t < 200; t++) s.onMic(frame(t % 25 < 20 ? 0.01 : 0.0005)), (s.closing = false), (s.lastActiveAt = Date.now());
  for (let t = 0; t < 5; t++) s.onMic(frame(0.01)), (s.lastActiveAt = Date.now());
  if (what === 'answer') check('session: the quiet voice is on, raised for the segmenter', s.quiet.on && rms(s.lifted) > 0.05 && rms(sent.at(-1)!, 32767) < 0.011, { seg: rms(s.lifted).toFixed(3), sent: rms(sent.at(-1)!, 32767).toFixed(4) });
  s.outCtx.currentTime = 1;
  if (what === 'answer') (s.playEnd = 5), (s.spoken = { text: 'قال الشيخ كلاما طويلا', t0: 0 }); // a long answer
  else s.wordEnd = 1.6;
  const outs: number[] = [];
  for (let t = 0; t < 10; t++) s.onMic(frame(0.07)), (s.lastActiveAt = Date.now()), outs.push(rms(s.lifted ?? [0]));
  check(`session: the echo of ${what === 'answer' ? 'an answer' : '«أعد»'} reaches the segmenter as heard`, outs.length > 0 && outs.every((r) => Math.abs(r - 0.07) < 0.002), { outs: outs.map((r) => r.toFixed(3)) });
}
// 8. In salat the gain is off by default (N5 11-10: the raised prayer was heard less): Gemini gets the mic as it is.
//    With SALAT_GAIN.on the old stage still works (0.014 → about 0.1).
for (const on of [false, true]) {
  SALAT_GAIN.on = on;
  const { s, sent } = session();
  s.praying = true;
  for (let i = 0; i < 40; i++) s.onMic(frame(0.014));
  const r = rms(sent.at(-1)!, 32767);
  if (on) check('salat, SALAT_GAIN.on: its stage (0.014 → about 0.1)', r > 0.08 && r <= 0.115, { rms: r.toFixed(3) });
  else check('salat, default: not raised (0.014 stays 0.014)', Math.abs(r - 0.014) < 0.0005, { rms: r.toFixed(4) });
}
SALAT_GAIN.on = false;
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
