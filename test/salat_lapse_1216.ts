// The salat lapse fath when his voice went on under the pause line (owner 12-16, review-1215 s-lapse lean 1; X24b §3.1,
// P2 §2): b111 68.1 s and d32 23.4 s played words he had just said, because his quiet stretch was never cut, so never
// written, and the fath was chosen from the place before it. Now: voice since the last cut → cut first, then the lapse
// rule again on the place its words give (first words + 100 ms, the held turn's end, or 500 ms: then from the old
// place, as before). A stretch already cut gets its fath on the very frame it got it before; outside salat, on the
// page, and «افتح» nothing changes. Drives RecitationSession.onMic() with 100 ms frames and handle() with the real tracker.
// Build: client/node_modules/.bin/esbuild test/salat_lapse_1216.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/lapse.mjs
// Run:   node /tmp/hw/lapse.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
(globalThis as any).document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

/** A 100 ms frame: a 200 Hz tone at this amplitude (RMS = amp/√2), or silence. */
const frame = (amp: number) => Float32Array.from({ length: 1600 }, (_, i) => amp * Math.sin((2 * Math.PI * 200 * i) / 16000));
const VOICE = 0.05, MURMUR = 0.008; // RMS 0.035 (over the 0.012 line), 0.0057 (under it, over the room's quiet)

/** A session in salat (or not) on the talk screen (or the page), at S:A from its first ayah `from`, the real tracker;
 *  what went out (activityEnd, notes), the events, and the faths asked (playFath stubbed: no recording is fetched). */
function session({ praying = true, page = false, S = 111, from = 1 } = {}) {
  const events: string[] = [], out: { k: string; t: number }[] = [], faths: { what: string; next: string; t: number }[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {} }, mode: page ? 'mushaf' : 'talk' } as any, ev);
  s.ws = {
    readyState: 1, bufferedAmount: 0, close() {},
    send: (m: string) => {
      const x = JSON.parse(m)?.realtimeInput;
      if (x?.activityEnd) out.push({ k: 'end', t: Date.now() });
      if (x?.activityStart) out.push({ k: 'start', t: Date.now() });
    },
  };
  s.ready = true;
  s.praying = praying;
  s.reciting = true;
  s.lastActiveAt = Date.now();
  s.outCtx = { currentTime: 0 };
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.reconnect = () => {};
  s.reopen = () => { s.closing = false; }; // (the turn reopens; the real one also replays the held frames)
  s.playFath = (what: string, next: string) => faths.push({ what, next, t: Date.now() });
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, S, from));
  s.tracker = t;
  return { s, t, events, out, faths };
}
type X = ReturnType<typeof session>;
/** His words come back for the stretch just cut, then the turn's end; the turn is open again. */
function words(x: X, text: string, end = true) {
  x.s.handle({ serverContent: { inputTranscription: { text } } });
  if (end) {
    x.s.handle({ serverContent: { generationComplete: true } });
    x.s.handle({ serverContent: { turnComplete: true } });
  }
  x.s.closing = false;
}
/** A stretch of his voice (n frames), then the 400 ms that cut it, then its words back and the turn open. */
function stretch(x: X, text: string, n = 8) {
  for (let i = 0; i < n; i++) x.s.onMic(frame(VOICE));
  for (let i = 0; i < 4; i++) x.s.onMic(frame(0));
  words(x, text);
}
/** Frames until the first `fath?` or lapse event (at most `max`): how many were fed. */
function until(x: X, amp: number, max = 60) {
  const e0 = x.events.length;
  for (let i = 1; i <= max; i++) {
    x.s.onMic(frame(amp));
    if (x.events.slice(e0).some((e) => e.startsWith('fath?') || e.startsWith('lapse:'))) return i;
  }
  return -1;
}
const ends = (x: X) => x.out.filter((o) => o.k === 'end').length;

// 111:1–4 read and written, 111:5 begun: «في جيد…»
function b111() {
  const x = session();
  stretch(x, 'تبت يدا ابي لهب وتب ');
  stretch(x, 'ما اغنى عنه ماله وما كسب ');
  stretch(x, 'سيصلى نارا ذات لهب ');
  stretch(x, 'وامراته حماله الحطب ');
  stretch(x, 'في جيدها ');
  return x;
}

async function main() {
  // 0. The setup: 111:5 begun, mid-ayah with 3 words left (the deployed rule's place for a fath)
  {
    const x = b111();
    check('setup: at 111:5 mid-ayah, 3 words left, on track', x.t.current()?.a === 5 && x.t.midAyah() && x.t.leftInAyah() === 3 && x.t.onTrack, { at: x.t.current()?.a, left: x.t.leftInAyah() });
  }

  // 1. b111's shape: two frames over the line after the cut, his murmur under it, then silence. At 3.5 s: no fath, the
  //    stretch is cut; its words «حبل من مسد» come back and end the ayah → no fath.
  {
    const x = b111();
    const e0 = ends(x);
    x.s.onMic(frame(VOICE));
    x.s.onMic(frame(VOICE)); // 200 ms: under the 300 ms a cut needs
    for (let i = 0; i < 14; i++) x.s.onMic(frame(MURMUR));
    const n = until(x, 0);
    const at = Date.now();
    check('b111 shape: at the lapse, no fath yet, the stretch cut (one activityEnd), «cut first» logged',
      x.faths.length === 0 && ends(x) === e0 + 1 && x.events.some((e) => /^lapse: voice since the last cut \(200 ms, murmur 1400 ms\): cut first/.test(e)) && x.s.closing, { n, ends: ends(x) - e0, ev: x.events.filter((e) => e.startsWith('lapse')) });
    check('b111 shape: the lapse comes on the same frame as before (3.5 s after his last frame over the line)', n === 21, { n });
    await sleep(150);
    words(x, 'حبل من مسد ');
    await sleep(200);
    const hold = x.events.find((e) => e.startsWith('lapse hold'));
    check('b111 shape: his words end the ayah → no fath', x.faths.length === 0 && /dropped, his place is now 112:1, not mid-ayah/.test(hold ?? ''), { hold, at: x.t.current()?.a, mid: x.t.midAyah() });
    check('b111 shape: decided within 500 ms of the lapse', !!hold && Number(hold.match(/hold (\d+) ms/)?.[1]) <= 500 && Date.now() - at < 600, { hold });
    await sleep(500);
    check('b111 shape: nothing more later (no timeout fath)', x.faths.length === 0 && ends(x) === e0 + 1, { faths: x.faths, ends: ends(x) - e0 });
  }

  // 1b. The same with the words in two pieces, no turn end yet: decided 100 ms after the first piece, on both pieces.
  {
    const x = b111();
    x.s.onMic(frame(VOICE));
    for (let i = 0; i < 14; i++) x.s.onMic(frame(MURMUR));
    until(x, 0);
    const at = Date.now();
    await sleep(100);
    x.s.handle({ serverContent: { inputTranscription: { text: 'حبل ' } } });
    await sleep(40);
    x.s.handle({ serverContent: { inputTranscription: { text: 'من مسد ' } } });
    await sleep(150);
    const hold = x.events.find((e) => e.startsWith('lapse hold')) ?? '';
    check('words in pieces: decided on «words» after the settle, all pieces in → no fath', x.faths.length === 0 && /\(words\): dropped, his place is now 112:1, not mid-ayah/.test(hold) && Date.now() - at < 500, { hold });
  }

  // 2. A murmured stretch whose words leave him mid-ayah with ≥ 2 to go: the fath from the NEW place, ≤ 500 ms later.
  {
    const x = session({ S: 2, from: 255 });
    stretch(x, 'لا اكراه في الدين ');
    stretch(x, 'قد تبين الرشد من الغي ');
    const before = x.t.nextPhrase();
    x.s.onMic(frame(VOICE));
    for (let i = 0; i < 10; i++) x.s.onMic(frame(MURMUR));
    until(x, 0);
    const at = Date.now();
    check('mid-ayah: held, no fath at the lapse', x.faths.length === 0 && x.events.some((e) => e.startsWith('lapse: voice')), { ev: x.events.filter((e) => e.startsWith('lapse')) });
    await sleep(200);
    const e0 = ends(x);
    words(x, 'فمن يكفر بالطاغوت ');
    await sleep(50);
    const f = x.faths[0];
    check('mid-ayah: the fath from the new place (after «بالطاغوت»), not the old one', !!f && f.what === 'توقّف المصلي' && f.next !== before && /يُومِن|يومن|وَيُومِن/.test(f.next), { before, next: f?.next });
    check('mid-ayah: within 500 ms of the lapse, decided at the turn end', !!f && f.t - at <= 500 && x.events.some((e) => /^lapse hold \d+ ms \(turn end\): fath/.test(e)), { ms: f && f.t - at, ev: x.events.filter((e) => e.startsWith('lapse hold')) });
    check('mid-ayah: the turn was open again → askFath sent its own activityEnd (as the deployed lapse does)', ends(x) === e0 + 1, { ends: ends(x) - e0 });
  }

  // 3. The usual stop (istitʿam): the stretch was cut at his pause and written, then silence → the fath on the very
  //    frame it came before (3.5 s after his last voiced frame), no hold, no wait.
  {
    const x = b111();
    const n = until(x, 0);
    // (b111() ended with the stretch's 4 silent frames: 400 ms of the 3.5 s are already counted)
    check('true stop: the fath at once, on the frame the deployed rule gives it (3.5 s of silence)', x.faths.length === 1 && n === 31 && !x.events.some((e) => e.startsWith('lapse')), { n, faths: x.faths.length });
    check('true stop: from the place its words gave («حبل من مسد»)', /حَبْلٞ/.test(x.faths[0]?.next ?? ''), { next: x.faths[0]?.next });
  }

  // 3b. Room noise under the murmur line after a cut (quiet, 0.0007) is no voice: the fath at once as before.
  {
    const x = b111();
    for (let i = 0; i < 6; i++) x.s.onMic(frame(0.001));
    const n = until(x, 0.0007);
    check('true stop in a near-silent room: no hold', x.faths.length === 1 && !x.events.some((e) => e.startsWith('lapse')), { n, ev: x.events.slice(-3) });
  }

  // 4. Nothing comes back within 500 ms (Google wrote nothing of the quiet stretch): the fath from the old place, as
  //    before (P2's open choice taken conservatively: no fath lost), with no second activityEnd (the turn is closed).
  {
    const x = b111();
    x.s.onMic(frame(VOICE));
    for (let i = 0; i < 10; i++) x.s.onMic(frame(MURMUR));
    const before = x.t.nextPhrase();
    until(x, 0);
    const at = Date.now(), e0 = ends(x);
    await sleep(350);
    check('no words: still held at 350 ms', x.faths.length === 0, { faths: x.faths.length });
    await sleep(250);
    const f = x.faths[0];
    check('no words: the fath at the 500 ms cap, from the old place', !!f && f.next === before && f.t - at >= 480 && f.t - at <= 560 && x.events.some((e) => /^lapse hold \d+ ms \(timeout, no words\): fath/.test(e)), { ms: f && f.t - at, next: f?.next, before });
    check('no words: no second activityEnd (the hold\'s cut already sent it)', ends(x) === e0, { ends: ends(x) - e0 });
  }

  // 5. He speaks again during the hold: no fath.
  {
    const x = b111();
    x.s.onMic(frame(VOICE));
    for (let i = 0; i < 10; i++) x.s.onMic(frame(MURMUR));
    until(x, 0);
    await sleep(100);
    for (let i = 0; i < 3; i++) x.s.onMic(frame(VOICE)); // held: the turn is closed
    await sleep(500);
    check('he speaks during the hold: no fath', x.faths.length === 0 && x.events.some((e) => /lapse hold .*dropped, he speaks again/.test(e)), { ev: x.events.filter((e) => e.startsWith('lapse')) });
  }

  // 5b. A stale turn end (the turn stays closed): not taken as the held stretch's answer; the words decide.
  {
    const x = b111();
    x.s.onMic(frame(VOICE));
    for (let i = 0; i < 10; i++) x.s.onMic(frame(MURMUR));
    until(x, 0);
    x.s.reopen = () => {}; // (a stale end reopens nothing)
    x.s.handle({ serverContent: { generationComplete: true } });
    await sleep(50);
    check('a turn end that leaves the turn closed: still held', x.faths.length === 0 && !x.events.some((e) => e.startsWith('lapse hold')), { ev: x.events.filter((e) => e.startsWith('lapse')) });
    x.s.handle({ serverContent: { inputTranscription: { text: 'حبل من مسد ' } } });
    await sleep(150);
    check('…then its words decide', x.events.some((e) => /^lapse hold \d+ ms \(words\): dropped/.test(e)) && x.faths.length === 0, { ev: x.events.filter((e) => e.startsWith('lapse')) });
  }

  // 6. On the page (no fath of its own) and outside salat: no hold, no lapse fath, no cut made by it.
  for (const o of [{ page: true }, { praying: false }]) {
    const x = session(o);
    stretch(x, 'تبت يدا ابي لهب وتب ');
    stretch(x, 'ما اغنى عنه ماله وما كسب ');
    stretch(x, 'سيصلى نارا ذات لهب ');
    stretch(x, 'وامراته حماله الحطب ');
    stretch(x, 'في جيدها ');
    const e0 = ends(x);
    x.s.onMic(frame(VOICE));
    for (let i = 0; i < 14; i++) x.s.onMic(frame(MURMUR));
    for (let i = 0; i < 50; i++) x.s.onMic(frame(0));
    await sleep(600);
    check(`${o.page ? 'on the page' : 'outside salat'}: no lapse, no fath, no cut`, x.faths.length === 0 && ends(x) === e0 && !x.events.some((e) => e.startsWith('lapse')), { faths: x.faths.length, ends: ends(x) - e0 });
  }

  // 6b. «افتح» outside salat: askFath sends its activityEnd and asks the fath in the same call, as before.
  {
    const x = session({ praying: false });
    stretch(x, 'تبت يدا ابي لهب وتب ');
    const e0 = ends(x), t0 = Date.now();
    x.s.askFath('طلب القارئ الفتح');
    check('askFath outside salat: activityEnd and the fath at once', ends(x) === e0 + 1 && x.faths.length === 1 && x.faths[0].t - t0 < 5 && x.s.closing, { ends: ends(x) - e0, faths: x.faths.length });
  }

  console.log(fails ? `${fails} FAILED` : 'all passed');
  // RV16b F1: one stray frame (a knock) in the hold drops it; the rule is armed again, so a real stop still gets its fath
  {
    const x = b111();
    x.s.onMic(frame(VOICE));
    for (let i = 0; i < 10; i++) x.s.onMic(frame(MURMUR));
    until(x, 0);
    await sleep(100);
    x.s.onMic(frame(VOICE)); // one knock while the turn is closed
    await sleep(500);
    x.s.closing = false; // the held turn's answer came, the turn is open again
    for (let i = 0; i < 80; i++) x.s.onMic(frame(0));
    await sleep(600);
    check('RV16b F1: a knock in the hold, then 8 s of silence mid-ayah: the fath still comes', x.faths.length > 0, { faths: x.faths.length, ev: x.events.filter((e) => e.startsWith('lapse') || e.startsWith('fath')) });
  }
  // RV16b F2: an «أعِد» already played for the held stretch: no fath after it
  {
    const x = b111();
    x.s.onMic(frame(VOICE));
    for (let i = 0; i < 10; i++) x.s.onMic(frame(MURMUR));
    until(x, 0);
    await sleep(50);
    x.s.redoPlayedAt = Date.now();
    await sleep(550);
    const hold = x.events.find((e) => e.startsWith('lapse hold')) ?? '';
    check('RV16b F2: an «أعِد» played in the hold: no fath', x.faths.length === 0 && /dropped, an answer came for it/.test(hold), { hold, faths: x.faths.length });
  }
  process.exit(fails ? 1 : 0);
}
main();
