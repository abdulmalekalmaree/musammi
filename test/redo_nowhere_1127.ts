// B5 (2026-12-15), «bug 5» of archive/campaign-2026-11-28/events-review.md: a «أعِد» played with nothing to point to.
// Session 2026-11-27 20:57 (build index-BFcY9nRn, Warsh, Luqman opened at 31:1), 44 s:
//   21 s  «ما خلقكم ولا بعثكم | نفس واحدة | إن الله على كل شيء قدير.» for 31:27 (Warsh; «…إلا كنفس واحدة إن الله سميع
//         بصير»): «أعِد», a real slip
//   ~25 s «ام», «مم، افتح.»: the fath from the recording at 26 s (askFath: no generation, so what he said stays «heard»)
//   26-41 s his voice, four stretches cut, Google wrote no word of them («unheard: 4 cuts, no word back»), a reconnect
//   44 s  the teacher's «أعِد», PLAYED, the event saying `«أعِد» on «»: nothing of the mushaf left unread`
// The owner's rule: «أعد» only on a real mushaf word unread or misread, never on silence or nothing. The «heard» words were
// his request, already answered by the fath; the stretches the «أعِد» judged hold no word, so nothing is behind him.
// Also seen (same event, same kind): 12-05 03:21, 20 s «أعِد» on «أنزله بعلمه والملائكة» (4:166 read right, X6 truth:
// «every «أعد» is false»); 11-26 23:55, 199 s (now muted by rereadRight). No such event in the sessions of 12-06 → 12-14.
// Checks: at 44 s the app notes `would mute: nothing to point to`; the 21 s one (a real slip) is played at once, names
// its word and is not noted so; a real slip read after the fath gets its «أعِد», not noted either.
// LOG ONLY (B5 after Codex's review, 12-15): when the «أعِد» comes, «no word written» may be «not written YET» (Google's
// input transcription has no end marker and no ordering with the model's output; a pinned replay has the transcript of
// the stretch judged 3 s after a played «أعِد»). So the 44 s «أعِد» is still played: its «not played» checks print OPEN
// (judge_1205_J1's convention: known open, the suite does not fail; XPASS when the code mutes it).
// Build/run: scripts/run_tests.sh redo_nowhere_1127
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const surahs: any[] = load('warsh', 'surahs.json');
const diffs = load('warsh', 'diff.json');

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const open = (label: string, ok: boolean, info: unknown) => console.log(`${ok ? 'XPASS' : 'OPEN'} ${label} (log only: would mute) ${JSON.stringify(info)}`);
const would = (x: { events: string[] }) => x.events.filter((e) => e.startsWith('would mute: nothing to point to'));

/** A session with Luqman just opened at 31:1 (his place not known yet), as at 20:57. Harness of test/study_1127.ts. */
function live() {
  const events: string[] = [], teacher: string[] = [], word: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs, toHafs: {} } } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, close() {}, send: () => {} };
  s.ready = true;
  s.everFollowed = true;
  s.reciting = true;
  s.lastActiveAt = now;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.sayWord = (w: string) => (word.push(w), true);
  s.tracker = new PositionTracker();
  s.tracker.setRange(rangeFrom(quran, 31, 1), false, diffs);
  s.current = { s: 31, a: 1 };
  let fath = 0;
  s.askFath = () => fath++;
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
  /** a stretch: 2 s of his voice, the cut, `pause` ms more quiet then his voice again (null: silent), its transcript
   *  (null: Google wrote nothing of it) */
  const read = (words: string | null, pause: number | null = null) => {
    voice(2000);
    quiet(200);
    if (pause !== null) {
      quiet(pause);
      voice(400);
    }
    if (words !== null) hear(words);
  };
  const say = (text: string) => {
    const before = teacher.length, w0 = word.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { outputTranscription: { text } } });
    const atOnce = word.length > w0; // played on its first piece: no wait added
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    return { played: teacher.length > before, atOnce, muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  return { s, events, read, say, quiet, fath: () => fath };
}
const on = (x: { events: string[] }) => x.events.filter((e) => e.startsWith('«أعِد» on'));

// ── the session: 21 s, then the fath, then voice Google wrote nothing of, then 44 s ─────────────────────────────────
{
  const x = live();
  x.read('ما خلقكم ولا بعثكم', 0);
  x.read('نفس واحدة', 0);
  x.read('إن الله على كل شيء قدير.');
  const r21 = x.say('أعِد');
  check('21 s: the «أعِد» on «…نفس واحدة إن الله على كل شيء قدير» (31:27) is played at once', r21.played && r21.atOnce, { r21, on: on(x) });
  check('21 s: it names a word of 31:27 to go back to', on(x).length === 1 && /back to «.+» \(سورة لُقمَان، الآية 27\)/.test(on(x)[0]), on(x));
  check('21 s: not noted as pointing to nothing', would(x).length === 0, would(x));
  x.quiet(2000);
  x.read('ام', 300);
  x.read('مم، افتح.');
  check('his «افتح»: the fath from the recording', x.fath() === 1, { fath: x.fath() });
  for (let i = 0; i < 3; i++) x.read(null, 400); // his voice, no word written
  x.read(null);
  const r44 = x.say('أعِد');
  check('44 s: noted `would mute: nothing to point to`', would(x).length === 1, x.events.slice(-6));
  open('44 s: the «أعِد» with no word to point to is not played', !r44.played, { r44, on: on(x).slice(1) });
  open('44 s: no «أعِد» event on nothing', !x.events.some((e) => /^«أعِد» on «»/.test(e) || /nothing of the mushaf left unread/.test(e)), on(x));
}

// ── RV 12-15 #6: the log-only check runs after the «أعِد» starts playing, never before it ─────────────────────────
{
  const x = live();
  x.read('ما خلقكم ولا بعثكم', 0);
  x.read('نفس واحدة', 0);
  x.read('إن الله على كل شيء قدير.');
  x.say('أعِد');
  x.quiet(2000);
  x.read('ام', 300);
  x.read('مم، افتح.');
  for (let i = 0; i < 3; i++) x.read(null, 400);
  x.read(null);
  let runs = 0, runsAtWord = -1, wouldAtWord = -1, tWord = 0;
  const run0 = x.s.redoRun.bind(x.s), say0 = x.s.sayWord;
  x.s.redoRun = () => (runs++, run0());
  x.s.sayWord = (w: string) => ((tWord = performance.now()), (runsAtWord = runs), (wouldAtWord = would(x).length), say0(w));
  const t0 = performance.now();
  x.s.handle({ serverContent: { outputTranscription: { text: 'أعِد' } } });
  const ms = tWord - t0;
  x.s.handle({ serverContent: { generationComplete: true } });
  x.s.handle({ serverContent: { turnComplete: true } });
  check('RV#6 44 s: no redoRun (log-only pointsNowhere) before the word plays', runsAtWord === 0, { runsAtWord, runs });
  check('RV#6 44 s: the note is still written, after the word', wouldAtWord === 0 && would(x).length === 1, { wouldAtWord, would: would(x) });
  console.log(`INFO RV#6 piece → the recorded «أعِد» starts (sayWord): ${ms.toFixed(2)} ms`);
}

// ── control: after the fath he reads 31:27 with its real slip: «أعِد» played, at once ───────────────────────────────
{
  const x = live();
  x.read('ما خلقكم ولا بعثكم', 0);
  x.read('نفس واحدة', 0);
  x.read('إن الله على كل شيء قدير.');
  x.say('أعِد');
  x.quiet(2000);
  x.read('ام', 300);
  x.read('مم، افتح.');
  x.read('ما خلقكم ولا بعثكم إلا كنفس', 0);
  x.read('واحدة إن الله على كل شيء قدير');
  const r = x.say('أعِد');
  check('control: «…إلا كنفس واحدة إن الله على كل شيء قدير» after the fath: the «أعِد» is played at once', r.played && r.atOnce, { r, on: on(x).slice(1) });
  check('control: it names «سميع» of 31:27', /back to «سَمِيعُ/.test(on(x).at(-1) ?? ''), on(x).slice(1));
  check('control: not noted as pointing to nothing', would(x).length === 0, would(x));
}

// ── a stretch written only in Latin is written: not «nothing» (Codex review point 3) ────────────────────────────────
{
  const x = live();
  x.read('ما خلقكم ولا بعثكم', 0);
  x.read('نفس واحدة', 0);
  x.read('إن الله على كل شيء قدير.');
  x.say('أعِد');
  x.quiet(2000);
  x.read('ام', 300);
  x.read('مم، افتح.');
  x.read('ma khalqukum wala baathukum');
  x.say('أعِد');
  check('a stretch written in Latin: not noted as pointing to nothing', would(x).length === 0, would(x));
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
