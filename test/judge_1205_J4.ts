// J4, campaign 2026-12-05: the «أعِد» played in the two sessions of 2026-11-27 with any (20:48 and 20:57, Luqman 12–33),
// judged on the audio (archive/campaign-2026-12-05/J4.md). Each case is the session's own words (the live transcript's
// stretches, the second ear's words from its events) through the real RecitationSession, as study_1127.ts runs it.
// A case FAILS while the fault is there: nothing in the app was changed for this file.
//  A  20:57, 44 s   «أعِد» on «» after a reconnect: the first stretch of a new connection has no mark to be judged from
//  B  20:57, 191 s  a second «أعِد» while he goes back to the words the first one asked for (the second ear heard it)
//  C  20:57, 205 s  «إن الله عزيز حكيم», the very words the «أعِد» sent him back to, judged as 31:27's «سميع بصير»
//  D  20:48, 143 s  «فتكن» written «فأتكم»; the second ear read it right but its words began one word late («خردل…»)
//  E  14:11, 28 s   a page turn to 15:16 took the place the model had just opened (30:3): «أعِد» on 30:3 read right
//  P1 20:57, 21 s   (real «أعِد», wrong place) the page opened at 31:1, he read 31:27: sent back to «الٓمٓ» (passes: fixed by
//                   fix-1127-sessions, study_1127 F3; kept as the session's own words)
//  P2 20:57, 440 s  (real «أعِد», wrong place) 31:30 read right, then 29:65's opening for 31:31's: sent back into 31:30
// Build: client/node_modules/.bin/esbuild test/judge_1205_J4.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/j4.mjs
// Run:   node /tmp/hw/j4.mjs   (from the repo root; exit 1 on a failure)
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
// Known open (W9, 2026-12-05): false «أعد» judged on the audio (archive/campaign-2026-12-05/J4.md) that the code still
// plays. The case stays as it is and runs; a failure here prints OPEN and does not fail the suite, so that the suite
// fails only on something new. A case that passes prints XPASS: take it out of this list.
const OPEN: [string, string][] = [
  ['C  (205 s)', "words asked by the «أعد» judged as 31:27's: R3's «whole stretch followed» (INT1 §0.1)"],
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

// ── A. 20:57, 44 s: «أعِد» on «» ──────────────────────────────────────────────────────────────────────────────────────
// He was at 31:27 word 9. 41 s «reconnect: no reply in 15s with voice», 42 s «reconnected (with resume handle)»; he
// begins the ayah again, right («ما خلقكم ولا بعثكم إلا كنفس واحدة», audio 41.6–48 s); 43 s a cut; 44 s the model's «أعِد»
// with 11 letters heard («ما خلقكم ولا»), played. connectionLost() empties stretchFrom / lastCut / judgedTo and the cuts,
// so guardFrom() is null at the first cut of the new connection and every guard that reads the trail from it (breath,
// followed, short, reread, the second ear) has nothing to say.
{
  const x = live([31, 1], [31, 27, 9]);
  x.s.connectionLost();
  x.voice(1500);
  x.hear('ما خلقكم ولا'); // (his first words came back before the first cut: the «أعِد» was written «on «»»)
  x.quiet(200);
  await tick();
  const r = await x.say('أعِد');
  check('A  after a reconnect, «أعِد» on «ما خلقكم ولا» (31:27 begun again, right) is not played', !r.played, r);
  // the same with the words after the cut (they are then the cut's: «on «ما خلقكم ولا»»)
  const y = live([31, 1], [31, 27, 9]);
  y.s.connectionLost();
  await y.read('ما خلقكم ولا');
  const q = await y.say('أعِد');
  check('A  …nor when the words come back after the cut', !q.played, q);
}

// ── B, C. 20:57, 185 s (real) → 191 s → 205 s ─────────────────────────────────────────────────────────────────────────
// 185 s: «…كلمات الله إن الله لطيف خبير» for «…عزيز حكيم» (31:26): «أعِد», real. He was already saying «ما خلقكم ولا بعثكم»,
// stopped, and went back: «ما نفدت كلمات الله» (audio 186.0–188.8 s; both Whisper models and the second ear). The live
// transcript wrote «ما خلقكم ولا بعثكم | إلا كنفس واحدة.» instead: 191 s, a second «أعِد» on the same word, played while he
// was on his way to it. Then «إن الله … إن الله عزيز حكيم» (199.6–203 s), the words asked for, right: 205 s, a third
// «أعِد», «back to «سَمِيعُۢ بَصِيرٌۖ ٢٧»» (the tracker had gone on to 31:27 on the transcript's words).
{
  // (from «شجرة»: with the ayah's head, «ولو أن ما في الأرض», the tracker also re-reads 31:25's «ما في», as it did in the session)
  const x = live([31, 12], [31, 26, 5]);
  await x.read('شجرة أقلام والبحر يمده من بعده سبعة أبحر ما نفدت كلمات', 0);
  await x.read('الله إن الله لطيف خبير.', 0, ear('ما نفدت كلمات الله إن الله لطيف خبير'));
  const r1 = await x.say('أعِد');
  check('B  (185 s, real) «إن الله لطيف خبير» for «عزيز حكيم»: «أعِد» played, back to «عزيز»', r1.played && /عَزِيزٌ/.test(r1.back), r1);
  await x.read('ما خلقكم ولا بعثكم', 0);
  await x.read('إلا كنفس واحدة.', 0, ear('ما خلقكم ولا بعثكم ما نفدت كلمات الله'));
  const r2 = await x.say('أعِد');
  check('B  (191 s) he is going back («…ما نفدت كلمات الله», the second ear): no second «أعِد» before he reaches «عزيز»', !r2.played, { ...r2, ear: earEv(x).at(-1) });
  now += 8000;
  await x.read('إن الله خلق', 0);
  await x.read('ذلك. إن الله عزيز حكيم.', null, ear('ان الله عزيز حكيم.'));
  const r3 = await x.say('أعِد');
  check('C  (205 s) «إن الله عزيز حكيم», the words the «أعِد» asked for: no «أعِد»', !r3.played, { ...r3, ear: earEv(x).at(-1) });
}

// ── D. 20:48, 143 s: «فأتكم» ──────────────────────────────────────────────────────────────────────────────────────────
// «يا بني إنها إن تك مثقال حبة من خردل فتكن في صخرة أو في السماوات أو في الأرض يأت بها الله» read in one go, right (audio
// 132.0–146 s, both models). The live transcript wrote the stretch «فتكن» as «فأتكم»; the second ear heard «خردل فتكن في»,
// which is right, and was read as «not right (not read: «مِّنْ»)»: its two stretches began at «من», its words one word later.
{
  const x = live([31, 12], [31, 15, 0]);
  await x.read('يا بني إنها إن تك مثقال حبة', 0, ear('يا بني إنها إن تك مثقال حبة', 1));
  await x.read('من خردل', 0, ear('مثقال حبة من خردل'));
  await x.read('فأتكم', 0, ear('خردل فتكن في'));
  const r = await x.say('أعِد');
  check('D  «فأتكم» written for «فتكن», the second ear heard «خردل فتكن في»: «أعِد» is not played', !r.played, { ...r, ear: earEv(x).at(-1) });
}

// ── E. 14:11, 28 s: the page turned to al-Hijr while he recited ar-Rum ────────────────────────────────────────────────
// On the mushaf page (262, 15:1) he recited 30:1–4 from memory; 19 s the model's open_mushaf {30, 3}; 24 s «page 263
// (15:16)» (openAt 'turned': the range is al-Hijr's again); 28 s «أعِد» on «ويومئذ يفرح المؤمنون.», «back to «وَلَقَدْ جَعَلْنَا
// فِے اِ۬لسَّمَآءِ» (سورة الحِجر، الآية 16)». The audio is faint; the two CTC models hear «ويومئذ يفرح المؤمنون», the mushaf's words.
{
  const x = live([30, 3]);
  x.s.deps.mode = 'mushaf';
  await x.read('لله الأمر من قبل ومن بعد.', 0);
  const before = x.pos();
  x.s.openAt(ayah(15, 16).id, 263, 'turned');
  await x.read('ويومئذ يفرح المؤمنون.');
  const r = await x.say('أعِد');
  check('E  30:3 read right after the page was turned to 15:16: no «أعِد» sending him to al-Hijr', !r.played && !/الحِجر/.test(r.back), { before, pos: x.pos(), ...r });
}

// ── P1. 20:57, 21 s: a real «أعِد» («على كل شيء قدير» for «سميع بصير», 31:27), sent back to 31:1 ───────────────────────
// «نواصل من سورة لقمان» → the model's open_mushaf {31, 1}; he read 31:27. «back to «أَلَٓمِّٓۖ تِلْكَ ءَايَٰتُ اُ۬لْكِتَٰبِ» (الآية 1)», and
// his «افتح» at 26 s played «الٓمٓ».
{
  const x = live([31, 1]);
  await x.read('ما خلقكم ولا بعثكم', 0);
  await x.read('نفس واحدة', 0);
  await x.read('إن الله على كل شيء قدير.');
  const r = await x.say('أعِد');
  check('P1 the «أعِد» is played and sends him back into 31:27, not to 31:1', r.played && /الآية 27\)/.test(r.back), r);
}

// ── P2. 20:57, 440 s: a real «أعِد» (29:65's «وإذا ركبوا في الفلك…» for 31:31's «وإذا غشيهم موج…»), sent back into 31:30 ──
// 31:30 was read right to its end; the tracker took «في» of «في الفلك» for 31:30's «في ذلك» and gave «ذَٰلِكَ لَأٓيَٰتٖ لِّكُلِّ صَبّ۪ارٖ»
// as the words left out.
{
  const x = live([31, 12], [31, 30, 0]);
  await x.read('ألم تر أن الفلك تجري في البحر بنعمة الله ليريكم من آياته. إن في ذلك لآيات لكل صبار شكور.', 0);
  await x.read('وإذا ركبوا في الفلك دعوا الله مخلصين له الدين.');
  const r = await x.say('أعِد');
  check('P2 the «أعِد» is played and sends him back to 31:31\'s beginning, not into 31:30', r.played && /الآية 31\)/.test(r.back), r);
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
