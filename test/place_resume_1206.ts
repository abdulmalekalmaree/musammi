// X16 2026-12-06: his own first words decide his place over a resume or page place that is only a guess
// (archive/campaign-2026-12-06/X16.md). The false «أعِد» judged on the audio by J1/J2 (12-06) that came from the app
// placing him in the wrong ayah, on the sessions' own words through the real RecitationSession (judge_1205_J1's harness):
//  R1 (#44) 11-26 23:51, 15 s: resumed at Hud 11:85 w2, he reads al-ʿAnkabut 29:36 «وإلى مدين أخاهم شعيبا | فقال يا قوم
//     اعبدوا الله وارجوا اليوم الآخر», right (J1: 3.9-13.6 s, every model). The shared opening «وإلى مدين أخاهم شعيبا»
//     was followed at 11:83 (inside the resume's range), the rest judged there: «أعِد» back to Hud 11:83.
//  R2 (#45) the same session, 24 s: the next stretch.
//  #9 (11-23 01:22, page at 26:160, he began at 26:176), #22 (11-23 07:57, resumed at 31:1, he read 26:224) and #54 (a page
//     turn) are already placed right at 78060ad (judge_1205_J1 J9/J22, judge_1205_J4 E); the page case is kept here as a
//     control of the place, not of the «أعد» (J9's two words «كذبت … ليلة» are the transcript's, not the place's).
// Controls: the resume place's own ayah read with the shared opening stays there; a slip into its twin after he was
// followed at the resume place for a while still gets its «أعد»; a stretch that holds only the shared opening moves nothing.
// Build/run: scripts/run_tests.sh place_resume_1206
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { type Heard } from '../client/src/live/ear';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';

const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
g.fetch = async () => ({ ok: false, status: 404 });
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json') as any[], surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
const quran = mushaf.quran;
const tick = () => new Promise<void>((r) => setImmediate(r));

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

let now = 1_000_000;
Date.now = () => now;
/** A session resumed at (s, a, w): `read(sec, heard, …pieces)` is a stretch said and cut, what the ear heard of it, and
 *  its transcript in pieces (judge_1205_J1's harness). */
function session(at: [number, number, number?] | null, withEar = true) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}),
  });
  const waiting: ((h: Heard | null) => void)[] = [];
  let next: Heard | null | undefined;
  const ear = {
    feed() {},
    cut: () => new Promise<Heard | null>((done) => (next === undefined ? waiting.push(done) : done(next))),
    warm() {},
    close() {},
  };
  const s: any = new RecitationSession({ mushaf, resume: at ? { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 0 } : undefined, ear: withEar ? ear : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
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
    s.closing = false;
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
  const aed = () => {
    const n0 = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length, b0 = events.filter((e) => e.startsWith('«أعِد» on')).length;
    s.voiced = false;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: 'أعِد' } } });
    s.handle({ serverContent: { generationComplete: true } });
    return { played: teacher.length > n0 || s.voiced === true, back: events.filter((e) => e.startsWith('«أعِد» on'))[b0] ?? '', muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  const pos = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
  };
  const placeEv = () => events.filter((e) => /^(his words|moved|slip|open|skip|resumed|guess|placed)/.test(e));
  return { s, events, read, silent, aed, pos, placeEv };
}
/** The place was opened (a page) and nothing of it is followed yet. */
const opened = (t: ReturnType<typeof session>, s: number, a: number) => {
  t.s.tracker = new PositionTracker();
  t.s.tracker.setRange(rangeFrom(quran, s, a), false, mushaf.diffs);
};

// ── R1/R2 (#44, #45). 11-26 23:51: resumed at Hud 11:85 w2, he reads al-ʿAnkabut 29:36 ─────────────────────────────────
{
  const t = session([11, 85, 2]);
  await t.read(4, null, 'وإلى مدين أخاهم شعيبا.');
  t.silent();
  await t.read(6, null, 'شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر.');
  const r1 = t.aed();
  check('R1 (#44) 29:36 read right after a resume at 11:85: no «أعد» back to Hud, his place is 29:36', !r1.played && !/هُود/.test(r1.back) && /^29:36:/.test(t.pos()), { r1, pos: t.pos(), ev: t.placeEv() });
  await t.read(6, null, 'قال يا قوم اعبدوا الله وارجوا يوم الآخر ولا تعثوا في الأرض مفسدين.');
  const r2 = t.aed();
  // (as said here, «قال» for «فقال», it can still get a «أعد» inside 29:36: in the session he dropped the «ف» after the
  // false «أعد» #44 named Hud's «قال يا قوم»; with #44 gone this stretch would not have been said)
  check('R2 (#45) the rest of 29:36 said again: no «أعد» sending him to Hud', !/هُود/.test(r2.back) && t.pos().startsWith('29:'), { r2, pos: t.pos(), ev: t.placeEv() });
}

// ── R3 (control). Resumed at 11:83, he reads 11:83 itself: the shared opening and Hud's own words, he stays ──────────────
{
  const t = session([11, 83, 0]);
  await t.read(4, null, 'وإلى مدين أخاهم شعيبا.');
  t.silent();
  await t.read(6, null, 'قال يا قوم اعبدوا الله ما لكم من إله غيره');
  const r = t.aed();
  check('R3 (control) 11:83 read right after a resume at 11:83: no «أعد», his place stays in Hud', !r.played && /^11:83:/.test(t.pos()), { r, pos: t.pos(), ev: t.placeEv() });
}

// ── R4 (control). Resumed at 11:85, only the shared opening said so far: no move yet (it reads in 7:85, 11:83, 29:36) ──────
{
  const t = session([11, 85, 2]);
  await t.read(4, null, 'وإلى مدين أخاهم شعيبا.');
  check('R4 (control) the shared opening alone after a resume: his place is not moved out of Hud', t.pos().startsWith('11:'), { pos: t.pos(), ev: t.placeEv() });
}

// ── R5 (control). He was followed at his resume place for two stretches, then slips into the twin: «أعد» is played ────────
{
  const t = session([29, 34, 0]);
  await t.read(6, null, 'إنا منزلون على أهل هذه القرية رجزا من السماء بما كانوا يفسقون');
  t.silent();
  await t.read(5, null, 'ولقد تركنا منها آية بينة لقوم يعقلون');
  t.silent();
  await t.read(4, null, 'وإلى مدين أخاهم شعيبا.');
  t.silent();
  await t.read(6, null, 'قال يا قوم اعبدوا الله ما لكم من إله غيره');
  const r = t.aed();
  check('R5 (control) followed at 29:34-35, then Hud 11:83\'s wording for 29:36: the «أعد» is played, his place stays in 29', r.played && t.pos().startsWith('29:'), { r, pos: t.pos(), ev: t.placeEv() });
}

// ── R6 (control). Resumed at 29:36 (his place known from before), he reads Hud's wording for it: «أعد» as before ──────────
// (the resume note tells the teacher a mutashabih read on from the resume place is a slip; a resume place that his words
// read in, word for word up to where they part, stays his place)
{
  const t = session([29, 36, 0]);
  await t.read(4, null, 'وإلى مدين أخاهم شعيبا.');
  t.silent();
  await t.read(6, null, 'قال يا قوم اعبدوا الله ما لكم من إله غيره');
  const r = t.aed();
  check('R6 (control) resumed at 29:36, Hud\'s wording read from it: the «أعد» is played, his place stays 29:36', r.played && /^29:36:/.test(t.pos()), { r, pos: t.pos(), ev: t.placeEv() });
}

// ── PG1. No resume: the page at 11:85 shown before he read anything (its range holds 11:80-84), he reads 29:36 ───────────
{
  const t = session(null);
  const at = quran.find((x) => x.s === 11 && x.a === 85);
  t.s.openAt(at.id, 231, 'remembered');
  await t.read(4, null, 'وإلى مدين أخاهم شعيبا.');
  t.silent();
  await t.read(6, null, 'فقال يا قوم اعبدوا الله وارجوا اليوم الآخر.');
  const r = t.aed();
  check('PG1 a page shown at 11:85, he begins 29:36: no «أعد» back to Hud, his place is 29:36', !r.played && !/هُود/.test(r.back) && /^29:36:/.test(t.pos()), { r, pos: t.pos(), ev: t.placeEv() });
}

// ── PG2 (control). The page at 11:85 shown, he reads 11:83 (in the page's range): no move, no «أعد» ─────────────────────
{
  const t = session(null);
  const at = quran.find((x) => x.s === 11 && x.a === 85);
  t.s.openAt(at.id, 231, 'remembered');
  await t.read(4, null, 'وإلى مدين أخاهم شعيبا.');
  t.silent();
  await t.read(6, null, 'قال يا قوم اعبدوا الله ما لكم من إله غيره');
  const r = t.aed();
  check('PG2 (control) a page shown at 11:85, he reads 11:83 right: no «أعد», his place stays in Hud', !r.played && /^11:83:/.test(t.pos()), { r, pos: t.pos(), ev: t.placeEv() });
}

// ── P9 (#9's place). 11-23 01:22: the page at 26:160 «كذبت قوم لوط المرسلين», he begins at 26:176 ─────────────────────────
{
  const t = session([26, 160]);
  opened(t, 26, 160);
  await t.read(3, null, 'كذبت أصحاب ليلة المرسلين.');
  const r = t.aed();
  check('P9 (#9) he begins at 26:176 with the page at 26:160: no «أعد» back to 26:160', !/الآية 160\)/.test(r.back), { r, pos: t.pos(), ev: t.placeEv() });
}

// ── R7 (X14's rule in guessPlace). Resumed at 11:85, the guess is given 29:36-29:38 in one long chunk (30 words): it
// keeps them all, as remember() does, and places him at 29:36 from its first word «وإلى», not from its seventh: the guess
// kept only the last 24 words (X19). (guessPlace called on the chunk directly: through the transcript the tracker follows
// this one long chunk at scattered words of 11:84-85 first, «ولا تعثوا في الأرض مفسدين» is 11:85's too, and the guess is
// taken as confirmed there: open, X19.md)
{
  const t = session([11, 85, 2]);
  const ok0 = !!t.s.guess;
  t.s.locator = undefined;
  t.s.guessPlace('وإلى مدين أخاهم شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر ولا تعثوا في الأرض مفسدين فكذبوه فأخذتهم الرجفة فأصبحوا في دارهم جاثمين وعادا وثمودا وقد تبين لكم من مساكنهم', 0);
  const T = t.s.tracker, id = quran.find((x) => x.s === 29 && x.a === 36).id, hits = new Set<number>(T.hits);
  const ks: number[] = [];
  for (let k = 0; T.ayahAt(k); k++) if (T.ayahAt(k).id === id) ks.push(k);
  const missed = ks.filter((k) => !hits.has(k)).map((k) => ks.indexOf(k));
  check('R7 a long chunk (29:36-38, 30 words) for the guess after a resume at 11:85: placed at 29, every word of 29:36 followed', ok0 && ks.length === 16 && !missed.length && t.pos().startsWith('29:'), { missed, n: ks.length, pos: t.pos(), ev: t.placeEv() });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
