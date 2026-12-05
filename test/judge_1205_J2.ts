// J2, campaign 2026-12-05 (archive/campaign-2026-12-05/J2.md): the «أعِد» played in the sessions of 11-24 and 11-25,
// judged on the audio. One of the three is false with a clear cause; its case is below, on the session's own words, and
// it FAILS until the app is fixed (no app code was changed for it).
//
// 2026-11-24 20:00, 95 s, al-Qaṣaṣ 28:1 «طَسِٓمِّٓۖ تِلْكَ ءَايَٰتُ اُ۬لْكِتَٰبِ اِ۬لْمُبِينِۖ». He said the istiʿadha, the basmala, then «طا سين ميم»
// (Whisper-quran «طَصِيمٌ» / «طَاسِيلٍ», the CTC models «طس ين»; none has «طه»). Google's live transcript wrote «طه.», the
// teacher said «أعِد», and the second ear, which had written the letters right («بسم الله الرحمن الرحيم ط س م»), was not
// believed: events «second ear: «بسم الله الرحمن الرحيم ط س م» not right (no run of right words at the end)», then «أعِد»
// on «طه.»: back to «طَسِٓمِّٓۖ تِلْكَ ءَايَٰتُ اُ۬لْكِتَٰبِ». Two steps let it through:
//  - ear.ts secondOpinion counts the basmala's four words as words of the stretch (it is not in the surah's range, so
//    they are «said» words that fit nowhere) and then asks for a run of min(3, words) = 3 right words at the end; a
//    stretch that ends on the opening letters has one. Without the basmala it would be «too short» (one word): the
//    second ear can never vouch for opening letters said alone, although they are a whole waqf here.
//  - session.ts has no guard of its own for it: «طه» is another surah's opening, and review2's M3 rule leaves opening
//    letters written as another opening's to the teacher.
// Build: client/node_modules/.bin/esbuild test/judge_1205_J2.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/j2.mjs
// Run:   node /tmp/hw/j2.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { secondOpinion, type Heard } from '../client/src/live/ear';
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
/** A session resumed at (s, a, w) with a second ear that answers what the test says (test/second_ear.ts's own). */
function session(at: [number, number, number?]) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}),
  });
  let next: Heard | null = null;
  const ear = { feed() {}, cut: () => Promise.resolve(next), warm() {}, close() {} };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 }, ear } as any, ev);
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
  const read = async (sec: number, heard: Heard | null, ...pieces: string[]) => {
    next = heard;
    for (let i = 0; i < sec * 10; i++) frame(loud);
    for (let i = 0; i < 6; i++) frame(new Float32Array(1600));
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p } } });
    }
    await tick();
  };
  const reply = (said: string) => {
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    s.handle({ serverContent: { generationComplete: true } });
  };
  const muted = () => events.filter((e) => e.startsWith('muted')).at(-1) ?? '';
  return { s, events, read, reply, teacher, muted };
}

// ── 11-24 20:00, 95 s: «طسم» read right, written «طه.» by the live transcript and «ط س م» by the second ear ─────────
{
  // the second ear's verdict alone, as the session asked for it: his place is the surah's first word
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 28, 1), false, mushaf.diffs);
  t.matched = 6;
  t.startAt(quran.find((x) => x.s === 28 && x.a === 1), 0);
  const m = t.mark();
  t.feed('بسم الله الرحمن الرحيم طه ');
  const o = secondOpinion(t.ayat, mushaf.diffs, m.at, 'بسم الله الرحمن الرحيم ط س م', t.heardSince(m));
  check('28:1, the second ear wrote «بسم الله الرحمن الرحيم ط س م»: the opening letters are read right after the basmala', o.right, o);
}
{
  // What opened the way: before any recitation, with Ṣād's page open (38:1), he SPOKE to the teacher: «كن مستعدا للسورة
  // جيدا كلها حتى لا تخطئ في شيء.» (23 → 28 s). Its «في» was followed as 38:1's «فِے» (the session's line: words
  // [{t:«فِے», ok, at 3965007}]), so «a word of his followed» (everFollowed) was true from then on, and the guard
  // «nothing followed yet», which mutes a «أعِد» before any recitation was followed, no longer held at 95 s.
  const t = session([38, 1]);
  await t.read(4, null, 'كن مستعدا للسورة جيدا كلها حتى لا تخطئ في شيء. ');
  check('38:1 open, he says «كن مستعدا للسورة جيدا كلها حتى لا تخطئ في شيء.»: talk, no word of it is followed', t.s.everFollowed === false && !t.s.tracker.matched, { everFollowed: t.s.everFollowed, matched: t.s.tracker.matched });
}
for (const stretches of [1, 2]) {
  // the session: the basmala and the letters in one stretch (the ear heard them as one), the live transcript in the
  // session's own two lines «بسم الله الرحمن الرحيم.» then «طه.», then the teacher's «أعِد»
  const t = session([28, 1]);
  t.s.everFollowed = true; // (as it was in the session, from the «في» above)
  await t.read(6, { text: 'بسم الله الرحمن الرحيم ط س م', stretches }, 'بسم الله الرحمن الرحيم. ', 'طه. ');
  t.reply('أعِد');
  await tick();
  check(`28:1 «طسم» written «طه.», the second ear «…ط س م» (${stretches} stretch${stretches > 1 ? 'es' : ''}): «أعد» is not played`, !t.teacher.length && t.muted().startsWith('muted'), {
    teacher: t.teacher,
    muted: t.muted(),
    ear: t.events.filter((e) => e.startsWith('second ear')),
  });
}
{
  // the control, which must stay as it is: the ear too heard another opening («ط ه»): the «أعِد» is the teacher's
  const t = session([28, 1]);
  t.s.everFollowed = true;
  await t.read(6, { text: 'بسم الله الرحمن الرحيم ط ه', stretches: 1 }, 'بسم الله الرحمن الرحيم. ', 'طه. ');
  t.reply('أعِد');
  await tick();
  check('…control: the second ear wrote «ط ه» too: «أعد» is played', t.teacher.length === 1 && !t.muted(), { teacher: t.teacher, muted: t.muted() });
}

console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
