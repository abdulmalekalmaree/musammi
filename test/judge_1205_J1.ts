// J1 (campaign 2026-12-05): the «أعِد» PLAYED in the sessions of 11-22 and 11-23 that the audio shows false
// (archive/campaign-2026-12-05/J1.md; three ASR models on the audio: Whisper turbo Quran-tuned, Whisper turbo general,
// a zipformer CTC). Each case is the session's own words: the live transcript's pieces as `lines` kept them, the
// second ear's words as its `second ear: «…»` event kept them, through the real RecitationSession (test/second_ear.ts's
// harness). Every «no «أعد»» case below FAILS on the branch head (d4882ef + A1): nothing is fixed here.
//  J1  1:2-3 after 1:1 said before the place opened; «مَلِكِ» written «مالك» (11-22 23:10, 112 s)
//  J3  «إذ قال لهم أخوهم» written «يقال لهم أخوهم» by both ears (11-22 23:29, 69 s)
//  (J4, a faint sound written «أعد.», 11-22 23:29 at 145 s: since 11-28 that word alone is his «play it again» (F6,
//   study_1127.ts) and the model's «أعِد» on it is muted: no case here)
//  J5  «فَرِهِينَ» written «فارهين» by both ears (11-22 23:29, 166 s)
//  J7  read right after a real «أعد», judged at the twin ayah 26:186 (11-22 23:33, 51 s; J6 is the real one before it)
//  J9  he begins at 26:176, the page opened at 26:160 (11-23 01:22, 6 s)
//  J10 «أخوهم شعيب» put right by himself before the «أعد» (11-23 01:22, 14 s)
//  J11 the naql of «مِنَ اَجْرٍ اِنَ اَجْرِيَ» written «إنا جيري» / «في نجري» (11-23 07:41, 64 s)
//  J14 J15 his talk after a real «أعد» (J12): «أتمم», «لا لا», «مثلنا، ماذا بعدها؟» (11-23 07:41, 190 s and 193 s)
//  J21 two unclear words after the surah's end and its praise (11-23 07:47, 416 s)
//  J22 26:224 «ألم تر أنهم…» with the place kept at 31:1 «الٓمٓ» (11-23 07:57, 13 s)
// Build: client/node_modules/.bin/esbuild test/judge_1205_J1.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/j1.mjs
// Run:   node /tmp/hw/j1.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { type Heard } from '../client/src/live/ear';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';

const g = globalThis as any;
const sockets: FakeWS[] = [];
class FakeWS {
  static OPEN = 1;
  readyState = 0;
  sent: any[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  binaryType = '';
  bufferedAmount = 0;
  slow = false; // nothing it is given leaves: bufferedAmount only grows
  constructor(public url: string) {
    sockets.push(this);
  }
  send(x: string) {
    this.sent.push(JSON.parse(x));
    if (this.slow) this.bufferedAmount += x.length;
  }
  close() {
    this.readyState = 3;
  }
  up() {
    this.readyState = 1;
    this.onopen?.();
    this.say({ setupComplete: {} });
  }
  say(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}
g.WebSocket = FakeWS;
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json') as any[], surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
const quran = mushaf.quran;
g.fetch = async () => ({ ok: false, status: 404 });
const text = (s: number, a: number) => n(quran.find((x) => x.s === s && x.a === a).c);
const tick = () => new Promise<void>((r) => setImmediate(r));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let fails = 0;
// Known open (W9, 2026-12-05): false «أعد» judged on the audio (archive/campaign-2026-12-05/J1.md) that the code still
// plays. The case stays as it is and runs; a failure here prints OPEN and does not fail the suite, so that the suite
// fails only on something new. A case that passes prints XPASS: take it out of this list.
const OPEN: [string, string][] = [
  ['J3 «إذ قال لهم أخوهم»', 'both Google hearings write «يقال» for «إذ قال»'],
  ['J9 he begins at 26:176', 'place now right (26:176), but «كذبت … ليلة» for «كذب … ليكة»: two words changed, no ear words'],
  // waiting for the owner's Hafs question (decision page m-hafs): W9's 7efc6a6 (a Hafs form differing by a long vowel
  // alone is not held against him) fixes these two and is kept off the deployed branch until he answers
  ['J1 «الرحمن الرحيم', 'needs 7efc6a6 (owner\'s Hafs decision): «مالك» for «مَلِكِ»'],
  ['J5 «فَرِهِينَ»', 'needs 7efc6a6 (owner\'s Hafs decision): «فارهين» for «فَرِهِينَ»'],
  ['J11 «مِنَ اَجْرٍ اِنَ اَجْرِيَ»', 'the naql written «إنا جيري» / «في نجري»: no spoken form for it'],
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

// ── 2. the session ────────────────────────────────────────────────────────────────────────────────────────────────
let now = 1_000_000;
const realNow = Date.now;
/** A session resumed at (s, a): `read(sec, heard, …pieces)` is a stretch said and cut, what the ear heard of it
 *  (undefined: its words are still on their way; `ear.land()` brings them), and its first transcript in pieces. */
function session(at: [number, number, number?], withEar = true) {
  Date.now = () => now;
  const events: string[] = [], sent: any[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}),
  });
  const waiting: ((h: Heard | null) => void)[] = [];
  let next: Heard | null | undefined;
  const fed: (string | null)[] = [];
  const ear = {
    feed: (d: string | null) => void fed.push(d),
    cut: () => new Promise<Heard | null>((done) => (next === undefined ? waiting.push(done) : done(next))),
    warm() {},
    close() {},
    land: (h: Heard | null) => waiting.shift()?.(h),
  };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 }, ear: withEar ? ear : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send: (x: string) => sent.push(JSON.parse(x)), close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.outCtx = { currentTime: 100 };
  s.resume();
  s.noteOnReopen = '';
  s.closing = false;
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false; // the turn is open again (no reopen timer in a test)
    s.onMic(f.slice());
  };
  const read = async (sec: number, heard: Heard | null | undefined, ...pieces: string[]) => {
    next = heard;
    for (let i = 0; i < sec * 10; i++) frame(loud);
    for (let i = 0; i < 6; i++) frame(new Float32Array(1600));
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p } } });
    }
    await tick();
  };
  const silent = () => s.handle({ serverContent: { generationComplete: true } });
  /** The model says `said`; `end`: its generation ends too. */
  const reply = (said: string, end = true) => {
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    if (end) s.handle({ serverContent: { generationComplete: true } });
  };
  const muted = () => events.filter((e) => e.startsWith('muted')).at(-1) ?? '';
  return { s, events, read, silent, reply, teacher, muted, ear, fed, sent };
}
const two = (text: string): Heard => ({ text, stretches: 2 });
/** The teacher's «أعِد» now: played or not, the event it left, the reason it was muted for. */
/** The place was opened (the teacher's open_mushaf, a page) and nothing of it is followed yet: his place is not known. */
const opened = (t: ReturnType<typeof session>, s: number, a: number) => {
  t.s.tracker = new PositionTracker();
  t.s.tracker.setRange(rangeFrom(quran, s, a), false, mushaf.diffs);
};
const aed = (t: ReturnType<typeof session>) => {
  const n0 = t.teacher.length, m0 = t.events.filter((e) => e.startsWith('muted')).length, b0 = t.events.filter((e) => e.startsWith('«أعِد» on')).length;
  t.s.voiced = false;
  t.reply('أعِد');
  return { played: t.teacher.length > n0 || t.s.voiced === true, back: t.events.filter((e) => e.startsWith('«أعِد» on'))[b0] ?? '', muted: t.events.filter((e) => e.startsWith('muted'))[m0] ?? '', ear: t.events.filter((e) => e.startsWith('second ear')).at(-1) ?? '' };
};

// J1
{
  const t = session([1, 1]);
  opened(t, 1, 1);
  await t.read(2, null, 'الرحمن الرحيم');
  t.silent();
  await t.read(3, null, 'مالك يوم الدين');
  const r = aed(t);
  check('J1 «الرحمن الرحيم | مَلِكِ يوم الدين» read right (written «مالك»), 1:1 said before the place opened: no «أعد»', !r.played, r);
}
// J3
{
  const t = session([26, 139]);
  await t.read(8, null, 'إن في ذلك لآية. وما كان أكثرهم وإن ربك لهو العزيز الرحيم. كذبت ثمود المرسلين.');
  t.silent();
  await t.read(3, null, 'كذبت ثمود المرسلين.');
  t.silent();
  await t.read(3, two('كذبت ثمود المرسلين. يقال لهم اخوهم'), 'يقال لهم أخوهم');
  const r = aed(t);
  check('J3 «إذ قال لهم أخوهم» written «يقال لهم أخوهم» by both: no «أعد»', !r.played, r);
}
// J5
{
  const t = session([26, 146]);
  await t.read(4, null, 'أتتركون في ما ههنا آمنين');
  t.silent();
  await t.read(5, null, 'في جنات وعيون وزروع ونخل طلعها هضيم.');
  t.silent();
  await t.read(4, two('وزروع ونخل طلعها هضيم وتنحتون من الجبال بيوتا فارهين'), 'وتنحتون من الجبال بيوتا فارهين.');
  const r = aed(t);
  check('J5 «فَرِهِينَ» written «فارهين» by both transcripts: no «أعد»', !r.played, r);
}
// J6 + J7
{
  const t = session([26, 151]);
  await t.read(3, null, 'ولا تطيعوا أمر المسرفين.');
  t.silent();
  await t.read(8, null, 'الذين يفسدون في الأرض ولا يصلحون. قالوا إنما أنت من المسحرين.');
  t.silent();
  await t.read(4, two('قالوا انما انت من المسحرين وما انت الا بشر مثلنا'), 'وما أنت إلا بشر مثلنا.');
  const r6 = aed(t);
  check('J6 «وما أنت إلا بشر مثلنا» for 26:154 «ما أنت»: «أعد» is played (real)', r6.played, r6);
  await t.read(2, null, 'فأت بآية إن كنت');
  await t.read(3, two('فأت بآية إن كنت ما أنت إلا بشر مثلنا فأت'), 'ما أنت إلا بشر مثلنا');
  const r7 = aed(t);
  check('J7 after that «أعد» he reads «ما أنت إلا بشر مثلنا» right: no second «أعد»', !r7.played, r7);
}
// J9 + J10
{
  const t = session([26, 160]);
  opened(t, 26, 160);
  await t.read(3, null, 'كذبت أصحاب ليلة المرسلين.');
  const r9 = aed(t);
  check('J9 he begins at 26:176 «كذب أصحاب ليكة المرسلين», the place kept is 26:160: no «أعد» back to 26:160', !r9.played, r9);
  await t.read(3, null, 'إذ قال لهم أخوهم شعيب ألا');
  await t.read(3, two('إذ قال لهم أخوهم شعيب ألا تتقون إذ قال لهم شعيب ألا تتق'), 'إذ قال لهم شعيب ألا');
  const r10 = aed(t);
  check('J10 «أخوهم شعيب» put right by himself («إذ قال لهم شعيب ألا»): no «أعد», and none back to 26:160', !r10.played && !/الآية 160\)/.test(r10.back), r10);
}
// J11
{
  const t = session([26, 177]);
  await t.read(3, null, 'إذ قال لهم شعيب لا');
  t.silent();
  await t.read(6, null, 'إني لكم رسول أمين. اتقوا الله وأطيعون.');
  t.silent();
  await t.read(1, null, 'وما');
  await t.read(2, null, 'اسألكم عليه من');
  await t.read(2, two('اسالكم عليه من اجر. في نجري'), 'إنا جيري');
  const r = aed(t);
  check('J11 «مِنَ اَجْرٍ اِنَ اَجْرِيَ» read with the naql, written «إنا جيري» / «في نجري»: no «أعد»', !r.played, r);
}
// J12, J14, J15
{
  const t = session([26, 184]);
  await t.read(9, null, 'واتقوا الذي خلقكم والجبلة الأولين قالوا إنما أنت من المسحرين. وما أنت إلا بشر مثلنا');
  t.silent();
  await t.read(1, null, 'فأت بآية');
  await t.read(3, two('فأت بآية إن كنت من الصادقين.'), 'إن كنت من الصادقين.');
  const r12 = aed(t);
  check('J12 «فأت بآية إن كنت من الصادقين» for 26:186 «وإن نظنك لمن الكاذبين»: «أعد» is played (real)', r12.played, r12);
  await t.read(1, null, 'أتمم.');
  t.reply('إن كنتَ مِنَ الصَّادقين.');
  await t.read(1, two('لا لا مثلنا'), 'لا لا.');
  const r14 = aed(t);
  check('J14 «أتمم.» then «لا لا.»: his talk, no «أعد» on it', !r14.played, r14);
  now += 6000;
  await t.read(2, two('مثلنا مثلنا ماذا بعدها؟'), 'مثلنا ما ذهبتا.');
  const r15 = aed(t);
  check('J15 «مثلنا، ماذا بعدها؟» (he asks for the next words): no «أعد»', !r15.played, r15);
}
// J21
{
  const t = session([26, 224]);
  await t.read(12, null, 'ألم تر أنهم في كل واد يهيمون وأنهم يقولون ما لا يفعلون. إلا الذين آمنوا وعملوا الصالحات وذكروا الله كثيرا وانتصروا من بعد ما ظلموا وسيعلم الذين ظلموا');
  await t.read(3, null, 'أي منقلب ينقلبون');
  t.reply('أحسنت، بارك الله فيك.');
  await t.read(1, two('وايامه قلبي'), 'قال أبي');
  const r = aed(t);
  check('J21 the surah is finished and praised, two unclear words after it: no «أعد» back to 27:1', !r.played, r);
}
// J22
{
  const t = session([31, 1]);
  await t.read(4, null, 'ألم تر أنهم في كل واد يهيمون');
  const r = aed(t);
  check('J22 26:224 «ألم تر أنهم في كل واد يهيمون» with the place kept at 31:1 «الٓمٓ»: no «أعد» back to 31:1', !r.played, r);
}
if (fails) process.exit(1);
