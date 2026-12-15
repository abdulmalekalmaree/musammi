// Words split over a cut (session 2026-12-05 23:36, the owner's phone, Warsh, build index-DB6a4giA). He read 12:110 →
// 12:111 to the end of Yusuf, was praised, and began 13:1.
// The audio (Whisper quran and general, the phoneme model, the level): «…لقد كان في قصصهم عبرة لأولي الألباب ما كان
// حديثا…» in one breath; the app cut at 43 s (session clock) at a dip of 0.16 s inside «لأولي» (his voice back at once),
// and Google wrote the stretch between that cut and the next (a real pause, 0.9 s) as «إلى الباب.». The tracker followed
// it nowhere: the line was «(تلاوة لم أتابعها)», the app took him for talking (his next 14 s were one stretch), and the
// two words stayed owed when «ما كان» was followed past them. At 59–64 s he said «ألف لام ميم» with no «را» (the 0.25 s
// sound at 63.8 s is the start of the teacher's own «أحسنت» coming through the mic as it began to play; the recording is
// silent right after it), then «تلك آيات الكتاب…». The «أعِد» at 66 s was right to sound (13:1 is «المر»), but it named
// 12:111's «لأولي الألباب» as the place to go back to.
// Now (reference.ts splitRest): a stretch that began at a cut inside his speech, three words at most and followed nowhere,
// that reads like the words due where it began, is read there (counted as read, like a word the cut clipped). The
// «أعِد» on «ألف لام ميم» stays, and names 13:1. A surah's whole opening («الم» for «المر») is never a word cut short.
// Through the real RecitationSession (mic frames make the cuts and measure the quiet around them), as review2_fixes.ts.
// Build: client/node_modules/.bin/esbuild test/cut_split_1205.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/cut_split_1205.mjs
// Run:   node /tmp/hw/cut_split_1205.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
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

type Line = { text: string; done: boolean; words?: { t: string; ok: boolean; at?: number }[] };
/** A session with his place known at (s, a, w). `read(words, pause, ms)`: a stretch as the session lives it: `ms` of his
 *  voice, the quiet that cuts it, then `pause` ms more of quiet before his voice goes on (0: at once, a dip inside
 *  continuous speech; null: he stays silent), then the stretch's transcript. `say`: the teacher's reply. */
function live(open: [number, number], at: [number, number, number], opts: { praying?: boolean } = {}) {
  const events: string[] = [], teacher: string[] = [], you: Line[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onEvent' ? (e: string) => events.push(e)
      : k === 'onTeacher' ? (t: string) => teacher.push(t)
      : k === 'onYou' ? (text: string, done: boolean, _m?: string, words?: any[]) => you.push({ text, done, words })
      : () => {},
  });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs, toHafs: {} } } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, close() {}, send() {} };
  s.ready = true;
  s.everFollowed = true;
  s.reciting = true; // (recitation's short pauses: a long stretch is cut at a dip of 200 ms)
  s.lastActiveAt = now;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.askFath = () => {};
  s.play = () => {};
  s.sayWord = () => true; // the recorded word, as when it is loaded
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
  const cuts = () => events.filter((e) => e.startsWith('cut lvl')).length;
  const hear = (text: string) => {
    now += 60;
    s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
  };
  let quietBefore = 0; // the quiet frames the last stretch needed to be cut (200 ms: recitation; 1.3 s: talk)
  const read = (words: string, pause: number | null = null, ms = 2000) => {
    const n = cuts();
    voice(ms);
    quietBefore = 0;
    while (cuts() === n && quietBefore < 2000) {
      quiet(100);
      quietBefore += 100;
    }
    if (cuts() !== n + 1) throw new Error('no cut');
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
  const silent = () => {
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
  };
  const pos = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
  };
  const line = (text: string) => you.filter((l) => l.done && l.text === text).at(-1);
  return { s, events, teacher, you, voice, quiet, hear, read, say, silent, pos, line, cutQuiet: () => quietBefore };
}

const plainWords = (l?: Line) => (l?.words ?? []).filter((w) => w.at === undefined || w.at % 1000 !== 999).map((w) => `${w.ok ? '' : '!'}${w.t}`);
const back = (events: string[]) => events.filter((e) => e.startsWith('«أعِد» on')).at(-1) ?? '';
const bare = (t: string) => t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/[أإآ]/g, 'ا').replace(/ے/g, 'ي');

// ── The session, as it ran (session clock; the transcript's own words) ─────────────────────────────────────────────
// 22–36 s «فلما استيأس الرسل وظنوا أنهم قد كذبوا جاءهم نصرنا فنجي من نشاء» (his first word «فلما» for 12:110's «حتى
// إذا»: the place was found from «الرسل»), 36–39 s «ولا يرد بأسنا عن القوم المجرمين», 39–43 s «لقد كان في قصصهم عبرة»
// cut at the dip, 43–44 s the fragment, a pause of 0.9 s, 45–59 s «ما كان … يؤمنون» («وهدى ورحمة» said twice), the
// praise, 59–63 s «ألف لام ميم», the «أعِد» at 66 s, then «تلك آيات الكتاب…».
function session(fragmentPause: number | null) {
  const x = live([12, 110], [12, 110, 3]);
  x.read('الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء.', 800, 8000);
  x.silent();
  x.read('ولا يرد باسنا عن القوم المجرمين.', 300, 3000);
  x.silent();
  x.read('لقد كان في قصصهم عبرة', fragmentPause, 3000);
  x.say('تفضّل، أسمعك.'); // (45 s: muted, an invitation over his recitation)
  return x;
}

{
  const x = session(0); // the cut after «عبرة» falls at a dip inside his voice
  x.read('إلى الباب.', 800, 900);
  check('23:36, 43–45 s: «إلى الباب.» after the cut inside «لأولي»: read at 12:111\'s «لأولي الألباب», his place after them', x.pos() === '12:111:7', { pos: x.pos() });
  check('…the session says so', x.events.some((e) => bare(e) === 'split by a cut inside his voice: «الي الباب» read as «لاولي الالبب»'), x.events.slice(-4));
  check('…and he is still reciting (his next stretch is cut at his breaths, not as talk)', x.s.reciting === true, { reciting: x.s.reciting });
  const MA = 'ما كان حديثا يفترى ولكن تصديق الذي بين يديه وتفصيل كل شيء وهدى ورحمة وهدى ورحمة لقوم يؤمنون.';
  x.read(MA, 300, 12000);
  check('…the stretch after it is cut at a dip (200 ms), as recitation', x.cutQuiet() === 200, { quiet: x.cutQuiet() });
  const frag = x.line('إلى الباب.');
  check('…its line is written with those two words, read', bare(plainWords(frag).join(' ')) === 'لاولي الالبب', frag);
  const p = x.say('أحسنت، بارك الله فيك.');
  check('64 s: the praise at the end of Yusuf is played, as it was', p.played, p);
  x.read('ألف لام ميم.', 2500, 4000);
  const next = x.line(MA);
  check('59 s: his line «ما كان … يؤمنون» begins at «مَا», no word of the mushaf in doubt at its head, all read', plainWords(next)[0] === 'مَا' && plainWords(next).every((w) => !w.startsWith('!')), plainWords(next));
  const r = x.say('أعِد.');
  check('66 s: «ألف لام ميم» for 13:1 «المر» (no «را» on the audio): the «أعِد» is played, as it was', r.played && !r.muted, r);
  const b = bare(back(x.events));
  check('…and it sends him back to 13:1, not to 12:111\'s «لأولي الألباب»', b.endsWith('(سورة الرعد، الاية 1)') && !b.includes('يوسف'), back(x.events));
}

// ── The same words after a real pause: no cut inside his speech, the old reading stands ────────────────────────────
{
  const x = session(800);
  x.read('إلى الباب.', 800, 900);
  x.read('ما كان حديثا', 300, 1500);
  check('«عبرة», a pause of a second, then «إلى الباب.»: not read (the transcript\'s own words, the teacher\'s to judge), as before',
    plainWords(x.line('إلى الباب.')).join(' ') === '!(تلاوة لم أتابعها)' && !x.s.tracker.hits.includes(24) && !x.events.some((e) => e.startsWith('split by a cut')), { pos: x.pos(), line: x.line('إلى الباب.') });
}

// ── A slip after a cut inside his speech is not read ─────────────────────────────────────────────────────────────
{
  // 3:13's wording «لعبرة لأولي الأبصار» for 12:111's «عبرة لأولي الألباب», said in the same breath
  let x = session(0);
  x.read('لأولي الأبصار', 800, 900);
  let r = x.say('أعِد.');
  check('«…عبرة | لأولي الأبصار» (3:13\'s wording) after the dip: the «أعِد» is played', r.played && !r.muted && !x.events.some((e) => e.startsWith('split by a cut')), { r, pos: x.pos() });
  x = session(0);
  x.read('إلى الأبصار', 800, 900);
  r = x.say('أعِد.');
  check('…written «إلى الأبصار» (both words followed nowhere): not read there, the «أعِد» is played', r.played && !r.muted && !x.events.some((e) => e.startsWith('split by a cut')), { r, pos: x.pos() });
  // a word changed at its end («قالوا» for «قال») after a dip: 26:22 «قال فرعون وما رب العالمين» (Warsh's count)
  const y = live([26, 18], [26, 21, 0]);
  y.read('وتلك نعمة تمنها علي أن عبدت بني إسرائيل', 0, 4000);
  y.read('قالوا', 800, 500);
  r = y.say('أعِد.');
  check('26:21 then «قالوا» for 26:22\'s «قال» after a dip: not read, the «أعِد» is played', r.played && !r.muted && !y.events.some((e) => e.startsWith('split by a cut')), { r, pos: y.pos(), ev: y.events.slice(-5) });
  // in salat nothing is read that the transcript did not write as the mushaf has it
  const z = live([12, 110], [12, 111, 0], { praying: true });
  z.read('لقد كان في قصصهم عبرة', 0, 3000);
  z.read('إلى الباب.', 800, 900);
  check('salat: the same fragment after the dip is not read there', z.pos() === '12:111:5' && !z.events.some((e) => e.startsWith('split by a cut')), { pos: z.pos() });
}

// ── A surah's whole opening is no word cut short ─────────────────────────────────────────────────────────────────
// «الم» (the opening of 2, 3, 29–32) for 13:1's «المر» or 7:1's «المص», his voice going on at once: before, a dip after it
// took it for «المر» clipped by the cut, read, and the «أعِد» was muted as a breath
{
  for (const [label, open, at, words] of [
    ['13:1 «الم» for «المر»', [12, 111], [13, 1, 0], 'الم'],
    ['7:1 «الم» for «المص»', [7, 1], [7, 1, 0], 'الم'],
  ] as [string, [number, number], [number, number, number], string][]) {
    const x = live(open, at);
    x.read(words, 0, 2500);
    const r = x.say('أعِد.');
    check(`${label}, his voice going on at once: the «أعِد» is played`, r.played && !r.muted, { r, ev: x.events.filter((e) => e.includes('clipped')) });
  }
  // a word clipped by a cut inside his voice is read as before (11-19 21:08, 183 s: «إني أخاف عليـ|ـكم»)
  const x = live([26, 128], [26, 134, 0]);
  x.read('وجنات وعيون', 0);
  x.read('إني أخاف عليك', 0);
  const r = x.say('أعِد');
  check('«إني أخاف عليـ|ـكم» in one breath: still read as clipped, not played', !r.played && r.muted.startsWith('muted'), r);
}

process.exit(fails ? 1 : 0);
