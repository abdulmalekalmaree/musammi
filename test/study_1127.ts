// The 33 sessions on build index-BFcY9nRn (11-22 → 11-27), read on their events (archive/campaign-2026-11-28/
// events-review.md). Each case is a session's own words through the real RecitationSession, as review2_fixes.ts runs it.
//  F1  his «افتح» alone is a request, never the mushaf's «فَافْتَحْ» (11-22 23:10, 26:118)
//  F2  a phrase found again in another surah halfway through an ayah is not followed there (31:28 → 33:27, 11-27 20:48)
//  F3  the first words followed after a place was opened are where he began, not «left out» (29:1 → 29:8, 11-27 15:50)
//  F4  a letter of another script in the teacher's word («അعِد», 11-27 20:57)
//  F5  prayer_mode on by the model alone is not run (owner 11-28: «I didn't ask for it»)
//  F6  his «أعد» alone plays again what he just heard (owner 11-28), and the model's «أعِد» on it is not played
// Build: client/node_modules/.bin/esbuild test/study_1127.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/s1127.mjs
// Run:   node /tmp/hw/s1127.mjs   (from the repo root; exit 1 on a failure)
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

const events = (x: { events: string[] }, re: RegExp) => x.events.filter((e) => re.test(e));

// ── F1. «افتح» alone after 26:115 (11-22 23:10, 349 s) ──────────────────────────────────────────────────────────────
{
  const x = live([26, 105], [26, 115, 0]);
  let fathAt = '';
  x.s.askFath = () => (fathAt = x.pos());
  x.read('وما أنا بطارد المؤمنين إن أنا إلا نذير مبين');
  const before = x.pos();
  x.read('افتح');
  check('F1 «افتح» after 26:115: his place stays at 26:116', x.pos() === before && before.startsWith('26:116'), { before, after: x.pos() });
  check('F1 «افتح» after 26:115: the fath is asked from 26:116, not 26:118', fathAt.startsWith('26:116'), { fathAt });
  // the mushaf's own word, read: still followed
  const y = live([26, 105], [26, 118, 0]);
  y.read('فافتح بيني وبينهم فتحا ونجني');
  check('F1 «فافتح بيني وبينهم فتحا ونجني» read at 26:118: followed', y.pos().startsWith('26:118') && y.pos() !== '26:118:0', { pos: y.pos() });
}

// ── F2. «…إن الله على كل شيء» for 31:28's «…إن الله سميع بصير» (11-27 20:48, 504 s) ──────────────────────────────────
{
  const x = live([31, 12], [31, 27, 0]);
  x.read('ما خلقكم ولا بعثكم', 0);
  x.read('إلا كنفس واحدة إن الله على كل شيء');
  check('F2 no skip into al-Ahzab', !events(x, /^skip /).length, events(x, /^skip /));
  check('F2 his place stays in Luqman', x.pos().startsWith('31:'), { pos: x.pos() });
  // a real move to another surah's beginning, after a finished ayah, is still followed
  const y = live([31, 12], [31, 33, 0]);
  y.read('إن الله عنده علم الساعة وينزل الغيث ويعلم ما في الأرحام وما تدري نفس ماذا تكسب غدا وما تدري نفس بأي أرض تموت إن الله عليم خبير', 0);
  y.read('الم تنزيل الكتاب لا ريب فيه من رب العالمين');
  check('F2 after 31:33, «الم تنزيل الكتاب…» is followed into as-Sajda', y.pos().startsWith('32:'), { pos: y.pos() });
}

// ── F3. The teacher opened 29:1, he began at 29:7 with «إحسانا» for «حسنا» (11-27 15:50, 131 s) ────────────────────────
{
  const x = live([29, 1], [29, 1, 0]);
  x.s.tracker = new PositionTracker();
  x.s.tracker.setRange(rangeFrom(quran, 29, 1), false, diffs); // just opened: nothing followed, his place not known
  x.read('ووصينا الإنسان بوالديه إحسانا وإن جاهداك لتشرك بي');
  x.say('أعِد');
  const back = events(x, /^«أعِد» on/);
  check('F3 the «أعد» sends him back to 29:7, not 29:1', back.length === 1 && /الآية 7\)/.test(back[0]), back);
  // al-Fatiha opened after its first ayah was said: the second and third read right leave nothing behind
  const f = live([1, 1], [1, 1, 0]);
  f.s.tracker = new PositionTracker();
  f.s.tracker.setRange(rangeFrom(quran, 1, 1), false, diffs);
  f.read('الرحمن الرحيم ملك يوم الدين إياك نعبد');
  f.say('أعِد');
  const fb = events(f, /^«أعِد» on/);
  check('F3 al-Fatiha from its second ayah: the «أعد» does not send him to 1:1', !fb.some((e) => /الآية 1\)/.test(e)), fb);
}

// ── F4. «അعِد.» ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  check('F4 «അعِد.» is «اعِد.»', cleanSpoken('അعِد.') === 'اعِد.', cleanSpoken('അعِد.'));
  check('F4 a Latin word beside Arabic is kept', cleanSpoken('أعِد ok') === 'أعِد ok', cleanSpoken('أعِد ok'));
}

// ── F5. prayer_mode on from «أقم الصلاة» (11-27 20:57, 550 s) and «صلاة الفجر» (15:50, 134 s) ────────────────────────
{
  for (const said of ['أقم الصلاة', 'صلاة الفجر']) {
    const x = live([31, 12], [31, 33, 0]);
    x.s.you = said;
    await x.s.onTools([{ id: '1', name: 'prayer_mode', args: { on: true } }]);
    check(`F5 «${said}»: prayer_mode on not run`, !x.s.praying && events(x, /not asked, not run/).length === 1, events(x, /prayer/));
  }
  const y = live([31, 12], [31, 33, 0]);
  y.s.you = 'سأصلي الآن';
  await y.s.onTools([{ id: '1', name: 'prayer_mode', args: { on: true } }]);
  check('F5 «سأصلي الآن»: prayer_mode on is run', y.s.praying, events(y, /prayer/));
}

// ── F6. His «أعد»: what he just heard, again (owner 11-28) ────────────────────────────────────────────────────────────
{
  const fakeCtx = () => {
    const started: number[] = [];
    const node = () => ({ connect: (x: any) => x ?? node(), gain: { value: 1 } });
    return { started, ctx: { currentTime: 0, destination: {}, createGain: node, createBufferSource: () => ({ buffer: null as any, connect: (x: any) => x, start: (t = 0) => started.push(t), onended: null }) } };
  };
  // the teacher's words, 3 s after they ended
  let x = live([26, 105], [26, 116, 0]);
  let f = fakeCtx();
  x.s.outCtx = f.ctx;
  x.s.heardLast = { kind: 'teacher', bufs: [{ duration: 1.5 }, { duration: 1 }], at: now - 3000 };
  let at = x.pos();
  x.read('أعد');
  check('F6 «أعد» after the teacher spoke: his words played again', events(x, /^his «أعد»: teacher played again/).length === 1 && f.started.length === 2, events(x, /his «أعد»/));
  check('F6 «أعد»: no word of it followed as recitation', x.pos() === at, { at, pos: x.pos() });
  let r = x.say('أعِد');
  check('F6 the model\'s «أعِد» on his «أعد» is not played', !r.played && /he asked to hear it again/.test(r.muted), r);
  // a fath clip
  x = live([26, 105], [26, 116, 0]);
  x.s.outCtx = fakeCtx().ctx;
  let fathPlayed = 0;
  x.s.fath = { play: async () => { fathPlayed++; } };
  x.s.heardLast = { kind: 'fath', span: { start: 1, end: 3 }, words: 'كَذَّبُونِ', at: now - 2000 };
  x.read('أعد من فضلك');
  check('F6 «أعد من فضلك» after a fath: the fath played again', fathPlayed === 1, events(x, /his «أعد»/));
  // nothing heard lately: nothing played, the teacher answers as before
  x = live([26, 105], [26, 116, 0]);
  x.s.outCtx = fakeCtx().ctx;
  x.s.heardLast = { kind: 'teacher', bufs: [{ duration: 1 }], at: now - 120_000 };
  x.read('أعد');
  check('F6 «أعد» two minutes after: nothing played again', events(x, /nothing heard lately/).length === 1, events(x, /his «أعد»/));
  // «أعدّ الله لهم» (9:90) cut after its first word: his recitation, not a request
  x = live([9, 80], [9, 90, 0]);
  x.s.outCtx = fakeCtx().ctx;
  x.s.heardLast = { kind: 'teacher', bufs: [{ duration: 1 }], at: now - 2000 };
  x.read('أعد', 0);
  x.read('الله لهم جنات تجري من تحتها الأنهار');
  check('F6 «أعد | الله لهم جنات…» at 9:90: no replay, followed as recitation', !events(x, /his «أعد»/).length && x.pos().startsWith('9:90') && x.pos() !== '9:90:0', { ev: events(x, /his «أعد»/), pos: x.pos() });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
