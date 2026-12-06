// J2, campaign 2026-12-06: the played «أعِد» #49–#87 of A1's list (11-26 23:55 → 11-29 18:20) judged again on the audio
// (archive/campaign-2026-12-06/J2.md). The false ones with a clear cause already have their cases (judge_1205_J3 J3-3,
// judge_1205_J4 A–E). Here are the three that had none (K1–K3) and one real «أعِد» sent to a wrong place (P3), on the sessions' own words (the live transcript's stretches and
// the second ear's words from its events), through the real RecitationSession as judge_1205_J4.ts runs it. In K1–K3
// BOTH of Google's hearings wrote words he did not say (or the second ear was not there), so nothing in the app can vouch
// for him: they are written as the owner's rule wants them («a word not really heard counts as read right») and are OPEN
// on 78060ad. The audio: tight clips through two Whisper models, two CTC models and a phoneme model (Muaalem), and the
// phoneme model's likelihood of each wording on the same clip (J2.md «How»; on 8 real slips of the same days the slip's
// wording won every time, by 10 to 307, the one-letter «فأما» by 10-12).
//  K1 11-27 23:05, 153 s  after the fath he asked for he read «بل هو الحق من ربك لتنذر قوما ما أتاهم…» (32:2, right; faint
//                         recording; 32:2's words fit best, the live transcript's ending 44-84 worse, the ear's 250-420);
//                         live transcript «الحق من ربك فلا تكونن من الممترين» (2:146), second ear 13:21's wording
//  K2 11-27 20:48, 33 s   «ووصينا الإنسان بوالديه حملته أمه وهنا على وهن» (31:13), «حملته» said low (with it 2-12 better
//                         than without), then he took the ayah from its head again at 32.1 s; live transcript «لا | على نفسه
//                         وهو هين على», second ear «انا لست مهنا على وهن.»
//  K3 11-27 15:50, 131 s  «ووصينا الإنسان بوالديه حسنا وإن جاهداك» (29:7) after a reconnect with a new context; live
//                         transcript «…بوالديه إحسانا…» (Hafs 46:15's wording; Warsh has «إحسانا» after «بوالديه» nowhere),
//                         no second-ear reading. Faint: «حسنا» fits better than «إحسانا» on all six clips (by 1.4-30).
//  P3 11-27 20:42, 81 s   a REAL «أعِد» («هدى وبشرى للمؤمنين» for 31:2) sent back to «الٓمٓ», 31:1 read right: the opening
//                         letters written «ألف لام ميم» are never followed. Still so on 78060ad (OPEN).
// Build: client/node_modules/.bin/esbuild test/judge_1206_J2.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/j2.mjs
// Run:   node /tmp/hw/j2.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import type { Heard } from '../client/src/live/ear';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const surahs: any[] = load('warsh', 'surahs.json');
const diffs = load('warsh', 'diff.json');
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);
const tick = () => new Promise<void>((r) => setImmediate(r));

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
// Known open (J2, 2026-12-06): false or doubtful «أعد» judged on the audio (archive/campaign-2026-12-06/J2.md) that the code still
// plays. The case stays as it is and runs; a failure here prints OPEN and does not fail the suite, so that the suite
// fails only on something new. A case that passes prints XPASS: take it out of this list.
const OPEN: [string, string][] = [
  ['K1 ', 'faint audio: both hearings wrote another ayah for his right «بل هو الحق من ربك لتنذر قوما»'],
  ['K2 ', 'a quiet word: both hearings wrote other words for «حملته أمه وهنا على وهن»'],
  ['K3 ', '«إحسانا» written for «حسنا» on faint audio, no second ear after the reconnect'],
  ['P3 ', 'a real «أعِد» sent to «الٓمٓ»: the letters written «ألف لام ميم» are never followed as «الٓمٓ» (opening letters, cf. W10)'],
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
  if (at) {
    t.matched = 6; // his place is known
    t.startAt(ayah(at[0], at[1]), at[2]);
  }
  return t;
}

/** study_1127.ts's session (the range opened at `open`, his place known at `at` when given), with a second ear that
 *  answers what the case says. `read(words, pause, heard)`: two seconds of his voice, the quiet that cuts it, `pause` ms
 *  more of quiet before his voice goes on (0: at once; null: he stays silent), then the stretch's live transcript;
 *  `heard`: what the second ear heard at that cut (undefined: no opinion). `say`: the teacher's reply. */
function live(open: [number, number], at?: [number, number, number]) {
  const events: string[] = [], teacher: string[] = [], word: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  let next: Heard | null = null;
  const ear = { feed() {}, cut: () => Promise.resolve(next), warm() {}, close() {} };
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs, toHafs: {} }, ear } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, close() {}, send() {} };
  s.ready = true;
  s.everFollowed = true;
  s.reciting = true;
  s.lastActiveAt = now;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.askFath = () => {};
  s.play = () => {};
  s.sayWord = (w: string) => (word.push(w), true);
  s.tracker = tracker(open, at);
  if (at) s.current = { s: at[0], a: at[1] };
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false;
    s.lastActiveAt = now;
    s.onMic(f.slice());
  };
  const voice = (ms: number) => { for (let i = 0; i < ms / 100; i++) frame(loud); };
  const quiet = (ms: number) => { for (let i = 0; i < ms / 100; i++) frame(new Float32Array(1600)); };
  const hear = (text: string) => {
    now += 60;
    s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
  };
  const read = async (words: string, pause: number | null = null, heard: Heard | null = null) => {
    const cuts = events.filter((e) => e.startsWith('cut lvl')).length;
    next = heard;
    voice(2000);
    quiet(200);
    if (events.filter((e) => e.startsWith('cut lvl')).length !== cuts + 1) throw new Error('no cut after 200 ms of quiet');
    await tick();
    if (pause !== null) {
      quiet(pause);
      voice(400);
    }
    hear(words);
  };
  const say = async (text: string) => {
    const before = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { outputTranscription: { text } } });
    await tick();
    now += 600; // (past the wait for the second ear, had there been one)
    await new Promise((r) => setTimeout(r, 600));
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    return { played: teacher.length > before, muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '', back: events.filter((e) => e.startsWith('«أعِد» on')).at(-1) ?? '' };
  };
  const pos = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
  };
  return { s, events, teacher, voice, quiet, hear, read, say, pos };
}
const ear = (text: string, stretches = 2): Heard => ({ text, stretches });
const earEv = (x: { events: string[] }) => x.events.filter((e) => e.startsWith('second ear'));

// ── K1. 11-27 23:05, 153 s ────────────────────────────────────────────────────────────────────────────────────────────
// 95 s open_mushaf {32, 1, announced}; he read 32:1 and 32:2 as far as «ما أتاهم» (120–133 s), said «افتح» (136 s), the
// recorded fath played «من نذير من قبلك لعلهم يهتدون» (138–145 s); then he took the ayah up from «بل هو الحق من ربك
// لتنذر قوما ما أتاهم» (145–152 s: the Quran-tuned Whisper, the small CTC model, the phoneme model). 153 s «أعِد»,
// «back to «اَلَٓمِّٓۖ تَنزِيلُ اُ۬لْكِتَٰبِ لَا» (الآية 1)».
{
  const x = live([32, 1]);
  await x.read('تنزيل الكتاب لا ريب فيه من رب العالمين أم يقولون افتراه بل هو الحق من ربك لتنذر قوما ما أتاهم', 0);
  now += 12000; // («افتح», the fath's seven seconds)
  await x.read('الحق من ربك فلا تكونن من الممترين', null, ear('أفمن يعلم أنما أنزل إليك من ربك الحق كمن هو أعمى إنما يتذكر أولو الألباب'));
  const r = await x.say('أعِد');
  check('K1 32:2 taken up again right, both hearings wrote another ayah: no «أعِد»', !r.played, { ...r, ear: earEv(x).at(-1), pos: x.pos() });
}

// ── K2. 11-27 20:48, 33 s ─────────────────────────────────────────────────────────────────────────────────────────────
// Resumed at 31:12; he read 31:12 and went on «ووصينا الإنسان بوالديه | حملته أمه وهنا على وهن» (23.4–32.1 s; «حملته» 10–15 dB
// under his voice, «وهنا على وه…» in every model, no other ayah's word in any; on 22.8–33.5 s both Whisper models write
// «…بوالديه حملت/عمله أمه وهنا على وهنا», the phoneme model «…ءَمَلفمءنننُهُ وَهنَن عَلَاا وَهن»), then took 31:13 from its head
// again at 32.1 s. 33 s «أعِد», «back to «حَمَلَتْهُ أُمُّهُۥ وَهْناً عَلَىٰ»». (His real slip «كرها ووضعته كرها» came at 42–47 s.)
{
  const x = live([31, 7], [31, 12, 0]);
  await x.read('وإذ قال لقمان لابنه وهو يعظه يا بني لا', 0);
  await x.read('بالله', 0);
  await x.read('إن الشرك لظلم عظيم. ووصينا الإنسان بوالديه', 0);
  await x.read('لا', 0);
  await x.read('على نفسه وهو هين على', null, ear('انا لست مهنا على وهن.'));
  const r = await x.say('أعِد');
  check('K2 «حملته أمه وهنا على وهن» said low, written «لا | على نفسه وهو هين على» / «انا لست مهنا على وهن»: no «أعِد»', !r.played, { ...r, ear: earEv(x).at(-1), pos: x.pos() });
}

// ── K3. 11-27 15:50, 131 s ────────────────────────────────────────────────────────────────────────────────────────────
// 79 s open_mushaf {29, 1}; he recited 29:1–6 while the connection wrote nothing (three reconnects); 127 s «reconnected
// (new context)»; the first stretch written is 29:7's. 131 s «أعِد», «back to «أَلَٓمِّٓۖ اَحَسِبَ اَ۬لنَّاسُ أَنْ» (الآية 1)».
// On the audio (faint): «ووصينا الانسن بولديه» (CTC), the word after it ~0.7 s long (125.4–126.1 s), and «حسنا» fits it
// better than «إحسانا» on all six clips (phoneme likelihood). Leans false, medium confidence.
{
  const x = live([29, 1]);
  x.s.connectionLost();
  await x.read('ووصينا الإنسان بوالديه إحسانا وإن جاهداك');
  const r = await x.say('أعِد');
  check('K3a the «أعِد», if played, sends him back to 29:7, not to 29:1', !r.played || /الآية 7\)/.test(r.back), { ...r, pos: x.pos() });
  check('K3 «إحسانا» in the live transcript alone for «حسنا» (faint audio, no second ear): no «أعِد»', !r.played, { ...r, pos: x.pos() });
}

// ── P3. 11-27 20:42, 81 s (a REAL «أعِد», wrong place) ────────────────────────────────────────────────────────────────
// 44 s open_mushaf {31, 1, announced}; isti'adha and basmala (not in the case), then «الٓمٓ» (63 s), «تلك آيات الكتاب الحكيم»
// (67.9–71.0 s) and «هدى وبشرى للمؤمنين» (76.6–79.9 s: 27:2's wording for 31:2's «هدى ورحمة للمحسنين»; all models). The live transcript wrote
// the letters «ألف لام | ميم», and none of the three stretches was followed; 81 s «أعِد», «back to «أَلَٓمِّٓۖ تِلْكَ ءَايَٰتُ
// اُ۬لْكِتَٰبِ» (الآية 1)», although 31:1 was read right: an «افتح» after it plays from «الٓمٓ».
{
  const x = live([31, 1]);
  await x.read('ألف لام ميم. تلك آيات الكتاب الحكيم.', 0); // (two stretches in the session: «. ألف لام» | «ميم. تلك آيات…»)
  await x.read('هدى وبشرى للمؤمنين.', null, ear('تلك ايات الكتاب الحكيم. هدى وبشرى للمؤمنين.'));
  const r = await x.say('أعِد');
  check('P3 «هدى وبشرى للمؤمنين» for 31:2 after 31:1 read right: the «أعِد» is played and sends him back into 31:2, not to «الٓمٓ»',
    r.played && /الآية 2\)/.test(r.back), { ...r, ear: earEv(x).at(-1), pos: x.pos() });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
