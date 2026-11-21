// The second review of the 2026-11-21 campaign (archive/campaign-2026-11-21/R2-review.md) found that some of the guards
// added for the 11-17 → 11-21 sessions take a real slip as read. The owner's rule: a real mistake gets its «أعد» (in
// salat «سبحان الله»), and salat's rules are never loosened. Each case below is a row of that review, run through the
// real RecitationSession the way a session runs: the mic's frames make the cuts (onMic: the marks, tracker.cut(), the
// pause measured), the words come in as Google's transcript does, then the teacher's word.
//  M1  in salat no tolerance vouches for a stretch (a last word cut short, a first word missing its first letter, the
//      opening letters of another surah, a short word dropped as a clipped word's tail)
//  M2  a «أعد» taken back and said again is the same «أعد» only when every word since is the mushaf's own at its place
//  M3  out of salat a last word cut short is read only when the cut was a dip inside continuous speech; opening letters
//      written as another opening's do not overrule the teacher
//  S1  a page he looked at is forgotten once he reads on at his own place
//  S2  a short word that opens the stretch after a clipped word is that word's tail only when it holds the tail's sound
//  S3  praise at the end of a passage he named is played on the page
// Build: client/node_modules/.bin/esbuild test/review2_fixes.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/r2f.mjs
// Run:   node /tmp/hw/r2f.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { secondOpinion } from '../client/src/live/ear';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { namedPassage } from '../client/src/live/passage';
import { systemInstruction } from '../client/src/live/prompt';
import { riwayaOf } from '../client/src/live/riwayat';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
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
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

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
    if (events.filter((e) => e.startsWith('cut lvl')).length !== cuts + 1) throw new Error('no cut after 200 ms of quiet');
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

// ── M1. Salat: no tolerance vouches for a stretch ─────────────────────────────────────────────────────────────────
// Every row of the review's table (probe1, probe4): the classic mutashabih slips, said in salat, the model's «سبحان
// الله». On d257fa6 each was muted as «breath».
{
  const salat = (open: [number, number], at: [number, number, number], words: string, pause: number | null = null, before?: string) => {
    const x = live(open, at, { praying: true });
    if (before) x.read(before, 0);
    x.read(words, pause);
    return x.say('سبحان الله');
  };
  const rows: [string, [number, number], [number, number, number], string, (number | null)?][] = [
    ['«ولم يسيروا في الأرض فينظروا كيف» for «أولم…» (30:8)', [30, 1], [30, 8, 0], 'ولم يسيروا في الأرض فينظروا كيف'],
    ['«فمن يعلم أنما أنزل إليك من ربك» for «أفمن» (13:21)', [13, 18], [13, 21, 0], 'فمن يعلم أنما أنزل إليك من ربك'],
    ['«فلا يتدبرون القرآن ولو كان» for «أفلا» (4:81)', [4, 78], [4, 81, 0], 'فلا يتدبرون القرآن ولو كان'],
    ['«ذلك يبين الله لكم» for «كذلك» (2:240)', [2, 238], [2, 240, 0], 'ذلك يبين الله لكم'],
    ['«…كتب عليك» for «عليكم», then a pause (2:182)', [2, 180], [2, 182, 0], 'يا أيها الذين آمنوا كتب عليك'],
    ['«…كتب عليك» for «عليكم», his voice going on at once (2:182)', [2, 180], [2, 182, 0], 'يا أيها الذين آمنوا كتب عليك', 0],
    ['«…في الأرض قال» for «قالوا», then a pause (2:10)', [2, 8], [2, 10, 0], 'وإذا قيل لهم لا تفسدوا في الأرض قال'],
    ['«طسم تلك آيات القرآن» for «طس» (27:1)', [27, 1], [27, 1, 0], 'طسم تلك آيات القرآن'],
    ['«الم كتاب أنزل إليك» for «المص» (7:1)', [7, 1], [7, 1, 0], 'الم كتاب أنزل إليك'],
  ];
  for (const [label, open, at, words, pause] of rows) {
    const r = salat(open, at, words, pause ?? null);
    check(`salat: ${label}: «سبحان الله» is played`, r.played && r.said === 'سبحان الله' && !r.muted, r);
  }
  // a short word added after a word the cut clipped is no tail of it in salat (the review's S2 case, praying)
  let r = salat([26, 130], [26, 135, 0], 'من عذاب يوم', null, 'إني أخاف عليك');
  check('salat: «إني أخاف عليك | من عذاب يوم» («من» added, 26:135): «سبحان الله» is played', r.played && !r.muted, r);
  // the guard itself is as it was: a stretch the transcript wrote as the mushaf has it, up to a breath
  r = salat([30, 1], [30, 8, 0], 'أولم يسيروا في الأرض فينظروا كيف');
  check('salat: «أولم يسيروا في الأرض فينظروا كيف» read right up to a breath: not played, as before', !r.played && r.muted.startsWith('muted (breath)'), r);
  r = salat([27, 1], [27, 1, 0], 'طس تلك آيات القرآن');
  check('salat: «طس تلك آيات القرآن» read right: not played, as before', !r.played && r.muted.startsWith('muted (breath)'), r);
  // the second ear vouches for nothing of the kind either
  const t = tracker([2, 180], [2, 182, 0]);
  const m = t.mark();
  t.strict = true;
  t.feed('يا أيها الذين آمنوا كتب عليك ');
  const o = secondOpinion(t.ayat, diffs, m.at, 'يا أيها الذين آمنوا كتب عليك', t.heardSince(m), { strict: true, dip: true });
  check('salat: the second ear on «…كتب عليك» for «عليكم»: not right', !o.right, o);
}

// ── M2. A «أعد» taken back and said again: the same one only on words that are the mushaf's own ───────────────────
// The review's probe2: 2:182 read right up to «كما» (the model's «أعد» taken back as a breath), then «كتب عليهم» for
// «كتب على الذين», «أعد» again within 8 s. «عليهم» is followed at a place, as a word changed: it «fits», and on d257fa6
// the second «أعد» was muted as a repeat of the first, in talk and in salat: the real slip got nothing.
{
  for (const praying of [false, true]) {
    const where = praying ? 'salat' : 'talk';
    const word = praying ? 'سبحان الله' : 'أعِد';
    let x = live([2, 180], [2, 182, 0], { praying });
    x.read('يا أيها الذين آمنوا كتب عليكم الصيام كما', 0);
    let first = x.say(word);
    x.read('كتب عليهم');
    let second = x.say(word);
    check(`${where}: 2:182 right up to «كما» (taken back), then «كتب عليهم» for «كتب على الذين»: the second is played`, !first.played && first.muted.startsWith('muted (breath)') && second.played && !second.muted, { first, second });
    // the words that fit nowhere, as before (F's case, R2's 12:41 runs)
    x = live([7, 110], [7, 112, 0], { praying });
    x.read('وجاء السحرة فرعون قالوا', 0);
    first = x.say(word);
    x.read('إن لنا أجر');
    second = x.say(word);
    check(`${where}: 7:112 right (taken back), then «إن لنا أجر» for «إن لنا لأجرا»: the second is played`, !first.played && second.played, { first, second });
    // …and what the rule is for: the same «أعد» said again on a word or two more that are the mushaf's own
    x = live([2, 180], [2, 182, 0], { praying });
    x.read('يا أيها الذين آمنوا كتب عليكم الصيام كما', 0);
    first = x.say(word);
    x.read('كتب على', 0);
    second = x.say(word);
    check(`${where}: …then «كتب على» (the mushaf's own two words): the same one, not played`, !first.played && !second.played && second.muted.startsWith('muted'), { first, second });
  }
}

// ── M3a. Out of salat: a last word cut short is read only when the cut was a dip inside continuous speech ─────────
// The review's probe1/probe4, talk screen: «…كتب عليك» (pause) for «عليكم» and «…في الأرض قال» (pause) for «قالوا» were
// muted as a breath on d257fa6. The cut that clipped «عليـ|ـكم» in his session (11-19 21:08, 183 s) fell inside one
// breath: his voice was back in the next frame. The quiet around the cut tells the two apart (session HEAD_DIP_MS).
{
  for (const screen of ['talk', 'mushaf'] as const) {
    const at = (open: [number, number], place: [number, number, number], words: string, pause: number | null, before?: string) => {
      const x = live(open, place, { screen });
      if (before) x.read(before, 0);
      x.read(words, pause);
      const r = x.say('أعِد');
      x.read('ثم', 0); // (the next cut: what it says of the word)
      return { ...r, ev: x.events.filter((e) => e.includes('clipped')).join(' | ') };
    };
    let r = at([2, 180], [2, 182, 0], 'يا أيها الذين آمنوا كتب عليك', null);
    check(`${screen}: «…كتب عليك» for «عليكم», then he stays silent (2:182): «أعد» is played`, r.played && !r.muted, r);
    r = at([2, 180], [2, 182, 0], 'يا أيها الذين آمنوا كتب عليك', 1000);
    check(`${screen}: …then a pause of a second and he reads on: played, and the session says why`, r.played && !r.muted && /«عليك» for «[^»]+» before a pause of 1200 ms: not read as clipped/.test(r.ev), r);
    r = at([2, 180], [2, 182, 0], 'يا أيها الذين آمنوا كتب عليك', 400);
    check(`${screen}: …a pause of 600 ms: played`, r.played && !r.muted, r);
    r = at([2, 8], [2, 10, 0], 'وإذا قيل لهم لا تفسدوا في الأرض قال', null);
    check(`${screen}: «…في الأرض قال» for «قالوا», then a pause (2:10): played`, r.played && !r.muted, r);
    r = at([26, 160], [26, 165, 0], 'أتأتون الذكران من العالمين وتذرون ما خلق لكم رب', null);
    check(`${screen}: «…ما خلق لكم رب» for «ربكم», then a pause (26:166): played`, r.played && !r.muted, r);
    // the app's own cut inside the word, his voice going on: read, as since 11-21 (his sessions' three cases)
    r = at([26, 128], [26, 134, 0], 'إني أخاف عليك', 0, 'وجنات وعيون');
    check(`${screen}: «إني أخاف عليـ|ـكم» in one breath (11-19 21:08, 183 s): not played`, !r.played && r.muted.startsWith('muted (breath)') && /^clipped «[^»]+»: «عليك» heard, his voice back after 200 ms of quiet: read/.test(r.ev), r);
    r = at([27, 60], [27, 64, 5], 'ويجعل', 0, 'ويكشف السوء');
    check(`${screen}: «ويكشف السوء | ويجعلـ|ـكم» in one breath (22:13, 14 s): not played`, !r.played && r.muted.startsWith('muted'), r);
    r = at([26, 160], [26, 165, 0], 'أتأتون الذكران من العالمين وتذرون ما خلق لكم رب', 0);
    check(`${screen}: «…ما خلق لكم ربـ|ـكم» in one breath (21:08, 386 s): not played`, !r.played && r.muted.startsWith('muted'), r);
    r = at([2, 180], [2, 182, 0], 'يا أيها الذين آمنوا كتب عليك', 300);
    check(`${screen}: a quiet of 500 ms around the cut is still a dip: not played`, !r.played && r.muted.startsWith('muted'), r);
  }
  // the second ear's reading ends at the same cut: it vouches for the clipped word only when the cut was a dip
  const t = tracker([2, 180], [2, 182, 0]);
  const m = t.mark();
  t.feed('يا أيها الذين آمنوا كتب عليك ');
  let o = secondOpinion(t.ayat, diffs, m.at, 'يا أيها الذين آمنوا كتب عليك', t.heardSince(m), { dip: false });
  check('the second ear on «…كتب عليك» before a pause: not right', !o.right, o);
  t.dip = true;
  o = secondOpinion(t.ayat, diffs, m.at, 'يا أيها الذين آمنوا كتب عليك', t.heardSince(m), { dip: true });
  check('…at a dip in his voice: right', o.right, o);
  // a word he stopped on is no clipped word: what opens the next stretch is no tail of it, and the stretch after it is
  // judged by itself («followed» is not lost to the stretch before)
  const u = tracker([26, 160], [26, 165, 0]);
  const mu = u.mark();
  u.feed('أتأتون الذكران من العالمين وتذرون ما خلق لكم رب ');
  u.cut();
  const next = u.mark();
  u.feed('كم من أزواجكم بل أنتم قوم عادون ');
  check('«…لكم رب» (a pause) then «كم من أزواجكم…»: «كم» is a word he said, not the tail of «ربكم»', u.since(mu).brk >= 0 && u.seen - next.seen === 7, { r: u.since(mu), seen: u.seen - next.seen });
  check('…and the word he stopped on is a word changed in its own stretch, not in the next', next.odd === mu.odd + 1 && u.odd === next.odd, { before: mu.odd, atCut: next.odd, now: u.odd });
}

// ── M3b. Out of salat: opening letters written as another opening's do not overrule the teacher ────────────────────
// The review's probe4: «طسم» for «طس» at 27:1 (the known slip of al-Naml: al-Shuʿarāʾ and al-Qaṣaṣ open «طسم») and «الم»
// for «المص» at 7:1 were muted on d257fa6. The one session finding behind the rule (11-19 21:08, 733 s) is a «طس» said
// right that both hearings wrote «طسم»: the transcript cannot tell the two, so the teacher decides
// (reference.ts OPENINGS_VOUCH = false). That false «أعد» is played again.
{
  for (const screen of ['talk', 'mushaf'] as const) {
    const at = (open: [number, number], words: string, pause: number | null = null) => {
      const x = live(open, [open[0], open[1], 0], { screen });
      x.read(words, pause);
      const r = x.say('أعِد');
      return { ...r, pos: x.pos(), back: x.events.find((e) => e.startsWith('«أعِد» on')) ?? '' };
    };
    let r = at([27, 1], 'طسم');
    check(`${screen}: «طسم» alone for «طس» at 27:1: «أعد» is played`, r.played && !r.muted, r);
    r = at([27, 1], 'طسم تلك آيات القرآن');
    check(`${screen}: «طسم تلك آيات القرآن» at 27:1: played`, r.played && !r.muted, r);
    check(`${screen}: …his place is followed all the same (after «القرآن»), and the word to go back to is «طس»`, r.pos === '27:1:4' && /back to «طس/.test(r.back.replace(/[ً-ٰٟۖ-ۭ]/g, '')), r);
    r = at([27, 1], 'طسم ، تلك آيات القرآن وكتاب مبين.', 0);
    check(`${screen}: 27:1 written «طسم ، تلك آيات القرآن وكتاب مبين.» (his «طس» said right, 733 s): played again (the teacher's)`, r.played && !r.muted, r);
    r = at([7, 1], 'الم كتاب أنزل إليك');
    check(`${screen}: «الم كتاب أنزل إليك» for «المص» (7:1): played`, r.played && !r.muted, r);
    r = at([26, 1], 'طس تلك آيات الكتاب');
    check(`${screen}: «طس تلك آيات الكتاب» for «طسم» (26:1): played`, r.played && !r.muted, r);
    r = at([27, 1], 'طس تلك آيات القرآن');
    check(`${screen}: «طس تلك آيات القرآن» as the mushaf has it: not played, as before`, !r.played && r.muted.startsWith('muted'), r);
    r = at([7, 1], 'المص كتاب أنزل إليك');
    check(`${screen}: «المص كتاب أنزل إليك» as the mushaf has it: not played`, !r.played && r.muted.startsWith('muted'), r);
    r = at([26, 1], 'طسم');
    check(`${screen}: «طسم» alone at 26:1 (a whole short ayah read right): not played, as before`, !r.played && r.muted.startsWith('muted'), r);
  }
  // the second ear wrote the same letters: it cannot vouch for them either
  let t = tracker([27, 1], [27, 1, 0]);
  let m = t.mark();
  t.feed('ط س م تلك آيات القرآن وكتاب مبين ');
  let o = secondOpinion(t.ayat, diffs, m.at, 'ط س م تلك آيات القرآن وكتاب مبين', t.heardSince(m));
  check('the second ear on «ط س م تلك آيات القرآن وكتاب مبين» at 27:1: not right', !o.right, o);
  // …and where the first transcript dropped a letter name that the second ear wrote, the ear's reading is right as it
  // stands: that direction needs no rule
  t = tracker([26, 1], [26, 1, 0]);
  m = t.mark();
  t.feed('طس تلك آيات الكتاب المبين لعلك ');
  o = secondOpinion(t.ayat, diffs, m.at, 'طسم تلك آيات الكتاب المبين لعلك', t.heardSince(m));
  check('26:1 written «طس…» by the first hearing and «طسم…» by the second ear: the ear reads it right', o.right, o);
}

// ── S2. A short word after a clipped word is that word's tail only when it holds the tail's sound ─────────────────
// The review's probe5, 26:135: «إني أخاف عليـ|ـكم» cut in one breath (read, M3a), then «من عذاب يوم عظيم» with a «من» he
// added. Any word of three letters at most was dropped as «what the transcript made of the tail»: «من» was gone, the
// stretch read right, and the «أعد» was muted as «followed».
{
  for (const screen of ['talk', 'mushaf'] as const) {
    const after = (open: [number, number], at: [number, number, number], head: string, next: string) => {
      const x = live(open, at, { screen });
      x.read(head, 0);
      x.read(next, null);
      return x.say('أعِد');
    };
    let r = after([26, 130], [26, 135, 0], 'إني أخاف عليك', 'من عذاب يوم عظيم');
    check(`${screen}: «إني أخاف عليـ|ـكم» then «من عذاب يوم عظيم» («من» added): «أعد» is played`, r.played && !r.muted, r);
    r = after([26, 130], [26, 135, 0], 'إني أخاف عليك', 'لا عذاب يوم');
    check(`${screen}: …then «لا عذاب يوم» («لا» added): played`, r.played && !r.muted, r);
    r = after([26, 130], [26, 135, 0], 'إني أخاف عليك', 'عذاب يوم عظيم');
    check(`${screen}: …then «عذاب يوم عظيم», as he read it in the session: not played`, !r.played && r.muted.startsWith('muted'), r);
    // the tail as the transcript wrote it in the 11-21 live runs: still the word's own
    r = after([26, 160], [26, 165, 0], 'أتأتون الذكران من العالمين وتذرون ما خلق لكم رب', 'وكن من أزواجكم بل أنتم قوم');
    check(`${screen}: «…لكم ربـ|ـكم» then «وكن من أزواجكم بل أنتم قوم» («وكن» for the tail «كم»): not played`, !r.played && r.muted.startsWith('muted'), r);
    r = after([26, 160], [26, 165, 0], 'أتأتون الذكران من العالمين وتذرون ما خلق لكم رب', 'كم من أزواجكم بل أنتم قوم');
    check(`${screen}: …then «كم من أزواجكم…» (the tail itself): not played`, !r.played && r.muted.startsWith('muted'), r);
    r = after([26, 160], [26, 165, 0], 'أتأتون الذكران من العالمين وتذرون ما خلق لكم رب', 'له من أزواجكم بل أنتم قوم');
    check(`${screen}: …then «له من أزواجكم…» (a word with nothing of «كم»): played`, r.played && !r.muted, r);
  }
}

// ── S1. A page he looked at is forgotten once he reads on at his own place ────────────────────────────────────────
// The review's scenario: near the bottom of a page he slides to the next one to look and back (his place kept), reads
// on at his place, then leaves out his page's last ayah and goes on with the next page's first. For two minutes after
// the look, any skip that landed on that page was «moved … (he turned to page N)»: silent.
{
  const text = (s: number, a: number) => n(ayah(s, a).c);
  const first = quran.find((x) => x.s === 27 && x.p === 382); // the next page's first ayah
  const lastA = first.a - 1; // his page's last ayah
  const peek = (readOn: boolean) => {
    const x = live([27, 45], [27, lastA - 2, 0], { screen: 'mushaf' });
    x.s.openAt(first.id, 382); // he slides to 382 and back
    const kept = x.pos();
    if (readOn) {
      x.hear(text(27, lastA - 2)); // …and reads on at his place
      x.hear(text(27, lastA - 1));
    }
    x.hear(`${text(27, first.a)} ${text(27, first.a + 1).split(' ').slice(0, 3).join(' ')}`); // the page's last ayah left out
    return { kept, pos: x.pos(), ev: x.events.filter((e) => /^(moved|skip|page)/.test(e)), notes: x.sent.filter((t) => t.includes(`الآية ${first.a}`)).length };
  };
  let r = peek(true);
  check(`page 382 looked at with his place at 27:${lastA - 2} (page 381): kept`, r.kept === `27:${lastA - 2}:0` && r.ev.some((e) => /^page 382 .*kept/.test(e)), r);
  check(`…he reads 27:${lastA - 2}–${lastA - 1} at his place, then leaves out 27:${lastA} and reads 27:${first.a}: a skip, the teacher is told`,
    r.ev.some((e) => e.startsWith(`skip 27:${lastA - 1}→27:${first.a}`)) && !r.ev.some((e) => e.includes('he turned to page')) && r.notes === 1, r);
  // what the rule is for stays: he turns the page and reads on from it at once
  r = peek(false);
  check(`…he reads from page 382 right after turning to it: a move, as before`, r.ev.some((e) => /^moved 27:\d+→27:\d+ \(he turned to page 382\)/.test(e)) && r.notes === 0, r);
  // …also when its first words come two a piece and a common one of them matches near his old place («إن», 26:121)
  const y = live([26, 112], [26, 120, 3], { screen: 'mushaf' });
  y.s.tracker.feed('إن في ذلك لآية ');
  y.s.openAt(ayah(26, 137).id, 373);
  for (const piece of ['إن هذا', 'إلا خلق', 'الأولين وما نحن', 'بمعذبين فكذبوه فأهلكناهم']) y.hear(piece);
  const ev = y.events.filter((e) => /^(moved|skip|page)/.test(e));
  check('he turns to 373 before his page\'s end and reads on from it, the words in small pieces: a move', y.pos().startsWith('26:139') && ev.some((e) => /^moved 26:\d+→26:137 \(he turned to page 373\)/.test(e)) && !y.sent.some((t) => /ترك ما بينهما/.test(t)), { pos: y.pos(), ev });
}

// ── S3. On the page: praise at the end of a passage he named is played ─────────────────────────────────────────────
// prompt.ts and the skill: «إذا أتممتُ السورة أو المقطع الذي ذكرته فبارك لي». The page's praise guard kept only the surah's
// end: «سأقرأ من الآية 208 إلى الآية 209» … «أحسنت، بارك الله فيك» at 209 was muted as «unasked praise».
{
  const praise = (said: string | null, read: string[], opts: { screen?: 'mushaf' | 'talk' } = {}) => {
    const x = live([26, 200], [26, 208, 0], { screen: opts.screen ?? 'mushaf' });
    const cut = () => { x.voice(2000); x.quiet(1500); }; // (a stretch of his ends, by talk's pause too: the words that follow are the next one's)
    if (said) {
      cut();
      x.hear(said);
    }
    for (const words of read) {
      cut();
      x.hear(words);
    }
    const r = x.say('أحسنت، بارك الله فيك.');
    return { ...r, ev: x.events.filter((e) => e.startsWith('passage')).join(' | ') };
  };
  const a208 = 'وما أهلكنا من قرية إلا لها منذرون', a209 = 'ذكرى وما كنا ظالمين', a210 = 'وما تنزلت به الشياطين';
  let r = praise(null, [`${a208} ${a209}`]);
  check('the page, 26:208–209 read right with no passage named: praise is not played, as before', !r.played && r.muted.startsWith('muted (unasked praise)'), r);
  r = praise('سأقرأ من الآية 208 إلى الآية 209', [`${a208} ${a209}`]);
  check('«سأقرأ من الآية 208 إلى الآية 209», then both read right: «أحسنت، بارك الله فيك» is played', r.played && !r.muted && r.ev === 'passage named: to ayah 209 from 208', r);
  r = praise('سأقرأ من الآية 208 إلى الآية 209', ['وما أهلكنا من قرية', 'إلا لها منذرون']);
  check('…at the end of 208 (the passage is not over): not played', !r.played && r.muted.startsWith('muted (unasked praise)'), r);
  r = praise('سأقرأ من الآية 208 إلى الآية 209', [`${a208} ${a209}`, a210]);
  check('…after he read on past it, in the middle of 210: not played', !r.played && r.muted.startsWith('muted (unasked praise)'), r);
  r = praise('سأقرأ آيتين', [a208, a209]);
  check('«سأقرأ آيتين» from 26:208: praise at the end of 209 is played', r.played && !r.muted && r.ev === 'passage named: 2 ayat', r);
  r = praise('سأقرأ آيتين', ['وما أهلكنا من قرية', 'إلا لها منذرون']);
  check('…at the end of 208, the first of the two: not played', !r.played && r.muted.startsWith('muted (unasked praise)'), r);
  r = praise('اقرأ من الآية 208 إلى الآية 209', [`${a208} ${a209}`]);
  check('«اقرأ من الآية 208 إلى الآية 209» is a request to the teacher, no passage of his: not played', !r.played && r.ev === '', r);
  const forms: [string, unknown][] = [
    ['سأقرأ من الآية الأولى إلى الآية العاشرة', { from: 1, to: 10 }],
    ['سأقرأ من الآية ١ إلى ١٠', { from: 1, to: 10 }],
    ['أريد أن أقرأ إلى الآية الخامسة والعشرين', { to: 25 }],
    ['غادي نقرا حتى للآية 20', { to: 20 }],
    ['سأتلو خمس آيات من سورة النمل', { count: 5 }],
    ['سأراجع من الآية 30 عشر آيات', { from: 30, count: 10 }],
    ['سأقرأ سورة النمل', null],
    ['اقرأ لي ثلاث آيات', null],
    ['شغّل من الآية 1 إلى الآية 5', null],
    ['وما تنزلت به الشياطين', null],
  ];
  for (const [said, want] of forms) check(`namedPassage «${said}»`, JSON.stringify(namedPassage(said)) === JSON.stringify(want), namedPassage(said));
  const about = systemInstruction(riwayaOf('warsh'), 'mushaf').split('## عن التطبيق')[1] ?? '';
  check('«عن التطبيق» on the page says where «أحسنت» is played: the end of a passage he named too', /«أحسنت» وأنا ماضٍ في القراءة لا يشغّلها التطبيق[^\n]*آخر المقطع الذي قلتُ إني سأقرؤه/.test(about), about.match(/- «أحسنت»[^\n]*/)?.[0]);
}

console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
