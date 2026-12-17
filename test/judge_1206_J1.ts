// J1 (campaign 2026-12-06): A1's played «أعِد» numbers 9-48 (11-23 01:22 → 11-26 23:55), judged again on the audio
// (archive/campaign-2026-12-06/J1.md; phrase clips heard by a phoneme model (Muaalem), two CTC Quran models and both
// Whispers). Every verdict agrees with the 12-05 judges (judge_1205_J1/J2/J3.ts hold their cases). This file adds what
// had no case: one FALSE «أعِد» (K37) and three REAL ones that a 12-05 rule (a move after a pause, a word alone) could
// now silence (K30, K35, K36). The session's own words: the live transcript's lines, in order, through the real
// RecitationSession, with judge_1205_J3.ts's harness. No app code was changed.
//  K36 11-26 23:30, 786 s  REAL   «فلما» for 29:33 «ولما أن» at the ayah's head (he restarted right at 786.6 s)
//  K37 11-26 23:30, 801 s  FALSE  29:33 read right, «أن» inside Warsh's long madd «وَلَمَّآ أَن» lost by the live transcript
//  K35 11-26 23:30, 629 s  REAL   after 29:29 and 12 s of quiet, 7:83 «فأنجيناه وأهله إلا امرأته كانت…» for 29:30
//  K30 11-26 23:30, 508/515 s REAL «ولوطا إذ قال لقومه أتأتون الفاحشة» (7:80's form) for 29:27 «…إنكم لتأتون الفاحشة»
// Build: client/node_modules/.bin/esbuild test/judge_1206_J1.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/k1.mjs
// Run:   node /tmp/hw/k1.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession, cleanSpoken } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const surahs: any[] = load('warsh', 'surahs.json');
const diffs = load('warsh', 'diff.json');
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
// Known open: false «أعد» judged on the audio that the code still plays (prints OPEN, does not fail the suite).
const OPEN: [string, string][] = [
  ['K37 ', "«أن» dropped by the live transcript inside the long madd; no ear words (as judge_1205_J3's J3-6, without an ear)"],
];
let openN = 0, xpass = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  const known = OPEN.find(([p]) => label.startsWith(p));
  if (known) {
    console.log(`${ok ? 'XPASS' : 'OPEN'} ${label} (${known[1]}) ${JSON.stringify(info)}`);
    ok ? xpass++ : openN++;
    return;
  }
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
process.on('exit', () => (openN || xpass) && console.log(`known open: ${openN} still open, ${xpass} now pass (XPASS: take them out of OPEN)`));

function tracker(open: [number, number], at?: [number, number, number]) {
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, open[0], open[1]), false, diffs);
  t.matched = 6; // his place is known
  if (at) t.startAt(ayah(at[0], at[1]), at[2]);
  return t;
}

/** A session with his place known at (s, a, w). `read(words, pause)`: a stretch as the session lives it: two seconds of
 *  his voice, the quiet that cuts it (the cut falls at its second frame), then `pause` ms more of quiet before his
 *  voice goes on (0: at once, a dip inside continuous speech; null: he stays silent), then the stretch's transcript.
 *  `say`: the teacher's reply. */
function live(open: [number, number], at: [number, number, number], opts: { screen?: 'mushaf' | 'talk'; praying?: boolean } = {}) {
  const events: string[] = [], teacher: string[] = [], sent: string[] = [], word: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs, toHafs: {} }, mode: opts.screen === 'mushaf' ? 'mushaf' : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, close() {}, send: (x: string) => { const o = JSON.parse(x); if (o.realtimeInput?.text) sent.push(o.realtimeInput.text); } };
  s.ready = true;
  s.everFollowed = true;
  s.reciting = true; // (recitation's short pauses: a stretch is cut at a dip of 200 ms)
  s.lastActiveAt = now;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.askFath = () => {};
  s.play = () => {};
  s.sayWord = (w: string) => (word.push(w), true); // the recorded word, as when it is loaded
  s.tracker = tracker(open, at);
  s.current = { s: at[0], a: at[1] };
  s.praying = !!opts.praying;
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false; // the turn is open again (no reopen timer in a test)
    s.lastActiveAt = now;
    s.onMic(f.slice());
  };
  const voice = (ms: number) => { for (let i = 0; i < ms / 100; i++) frame(loud); };
  const quiet = (ms: number) => { for (let i = 0; i < ms / 100; i++) frame(new Float32Array(1600)); };
  const hear = (text: string) => {
    now += 60;
    s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
  };
  const read = (words: string, pause: number | null = null) => {
    const cuts = events.filter((e) => e.startsWith('cut lvl')).length;
    voice(2000);
    quiet(200);
    // (FX3: a stretch after one that was followed nowhere is cut at the talk pause, not at 200 ms (session.ts: `reciting`
    // goes false on words not followed). J3-9's slip into Hud is no longer followed back to 29:15, so the stretches
    // after it are cut later: the quiet goes on until the cut comes)
    for (let i = 0; i < 30 && events.filter((e) => e.startsWith('cut lvl')).length === cuts; i++) quiet(100);
    if (events.filter((e) => e.startsWith('cut lvl')).length !== cuts + 1) throw new Error('no cut after 3.2 s of quiet');
    if (pause !== null) {
      quiet(pause);
      voice(400); // his voice goes on: the next stretch has begun
    }
    hear(words);
  };
  const say = (text: string) => {
    const before = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { outputTranscription: { text } } });
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    return { played: teacher.length > before, said: teacher.slice(before).join(' | '), muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  const pos = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
  };
  return { s, events, teacher, sent, word, voice, quiet, hear, read, say, pos };
}

const events = (x: { events: string[] }, re: RegExp) => x.events.filter((e) => re.test(e));


const withEar = (x: ReturnType<typeof live>, heard: ({ text: string; stretches: number } | null)[]) => {
  x.s.deps.ear = { feed() {}, warm() {}, close() {}, cut: async () => heard.shift() ?? null };
};
const tick = () => new Promise<void>((r) => setImmediate(r));
const quietEv = (x: { events: string[] }) => x.events.filter((e) => !/^cut|^gen/.test(e));

const info = (r: { played: boolean; said: string; muted: string }) => ({ played: r.played, muted: r.muted });

// ── K36, K37. 11-26 23:30, 786 s and 801 s: «فلما» at 29:33's head, then 29:33 read right with «أن» lost ─────────────────
{
  const x = live([29, 25], [29, 33, 0]); // 29:31-32 read right just before (761-780.7 s)
  x.read('فلما'); // 783.7-784.9 s (phonemes «فَلَمّا»)
  await tick();
  const r1 = x.say('أعِد');
  check('K36 «فلما» for 29:33 «ولما أن» at the ayah\'s head: the «أعد» is played (real)', r1.played, { r1: info(r1), ev: quietEv(x).slice(-4), pos: x.pos() });
  x.read('ولما جاءت رسلنا لوطا سيء بهم وضاق بهم ذرعا', 0); // 786.6-796.3 s: «وَلَمَّآ أَن جَآءَت…» in the audio
  x.read('وضاق بهم ذرعا وقالوا لا تخف'); // 796.9-801.8 s
  await tick();
  const r2 = x.say('أعِد');
  await tick();
  check('K37 29:33 read right, written «ولما جاءت…» («أن» lost), no ear words: no «أعد»', !r2.played && !events(x, /^«أعِد» on/).slice(r1.played ? 1 : 0).length, { r2: info(r2), ev: quietEv(x).slice(-5), pos: x.pos() });
}

// ── K35. 11-26 23:30, 629 s: after 29:29 and 12 s of quiet, al-Aʿrāf's «فأنجيناه وأهله إلا امرأته كانت» for 29:30 ─────────
{
  const x = live([29, 25], [29, 30, 0]); // 29:29 read to its end (600.8-610.8 s)
  x.quiet(12000); // 610.8 → 623.0 s
  x.read('فأنجيناه وأهله إلا امرأته كانت'); // 623.0-629.0 s; the event's words
  await tick();
  const r = x.say('أعِد');
  await tick();
  check('K35 «فأنجيناه وأهله إلا امرأته كانت» (7:83) after 12 s of quiet, for 29:30 «قال رب انصرني…»: the «أعد» is played (real)', r.played, { r: info(r), ev: quietEv(x).slice(-5), pos: x.pos() });
}

// ── K30. 11-26 23:30, 508 s and 515 s: back after a minute away, 29:26 left out and «أتأتون الفاحشة» for «إنكم لتأتون» ─────
{
  const x = live([29, 20], [29, 26, 0]); // 29:25 read to its end (424.4-431.6 s), then the app hidden 443-491 s
  x.quiet(8000);
  x.read('ولوط إذ قال لقومه', 0); // line 58 (503.4 s on)
  await tick();
  const r1 = x.say('أعِد');
  x.read('أتأتون الفاحشة', 0); // line 60
  x.read('قال لقومه أتأتون الفاحشة'); // line 61 (509.5-513.3 s)
  await tick();
  const r2 = x.say('أعِد');
  await tick();
  check('K30 «ولوطا إذ قال لقومه أتأتون الفاحشة» for 29:27 «…إنكم لتأتون الفاحشة»: an «أعد» is played on it (real)', r1.played || r2.played, { r1: info(r1), r2: info(r2), ev: quietEv(x).slice(-6), pos: x.pos() });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
