// X3, 2026-12-06: the three points R4 left (archive/campaign-2026-12-05/R4-verify.md: B, rule 1b in salat, the answer
// in two breaths) were already closed at 78060ad by W8 (41568a1, test/w8_1205.ts). B's fix took the witness of rule 4
// only from an ear reading that ENDS on the head word; a long stretch whose reading runs on past it is no witness
// there, and the ear then calls a word he said «not read». Forced «أعِد» after every cut of the logged runs (78060ad
// against 78060ad without W8): 6 verdicts turned from «followed» to «not read», all on words the audio has.
// Here the real one of mine-a3 f2-najjayna (11-19 21:08's 26:165-170, ~30 s; whisper: «…لتكونن من المفرجين@17.8 قال
// إني…»): the four stretches with the live transcript's and the second ear's words as logged.
// Build: client/node_modules/.bin/esbuild test/x3_1206.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/x3.mjs
// Run:   node /tmp/hw/x3.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import type { Heard } from '../client/src/live/ear';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const mushaf = { key: 'warsh', quran: load('warsh', 'quran.json'), surahs: load('warsh', 'surahs.json'), diffs: load('warsh', 'diff.json'), toHafs: {} };

let fails = 0;
const check = (label: string, ok: boolean, info: unknown, open = false) => {
  console.log(`${ok ? 'OK  ' : open ? 'OPEN' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +(!ok && !open);
};
const tick = () => new Promise((r) => setTimeout(r, 0));
let now = 1_000_000;
Date.now = () => now;

/** w8_1205.ts's session, resumed at (s, a, w), with a second ear that answers what each `read` says. */
function session(at: [number, number, number?]) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  let next: Heard | null = null;
  const ear = { feed() {}, cut: () => Promise.resolve(next), warm() {}, close() {} };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 }, ear } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.askFath = () => {};
  s.play = () => {};
  s.sayWord = () => true;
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
      s.handle({ serverContent: { inputTranscription: { text: p + ' ' } } });
    }
    await tick();
  };
  const silent = () => s.handle({ serverContent: { generationComplete: true } });
  const reply = async (said: string) => {
    const m0 = events.filter((e) => e.startsWith('muted')).length, t0 = teacher.length;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    await tick();
    now += 600;
    await tick();
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    await tick();
    const muted = events.filter((e) => e.startsWith('muted'))[m0] ?? '';
    return { played: !muted && teacher.length > t0, muted, ear: events.filter((e) => e.startsWith('second ear: «')).at(-1) ?? '' };
  };
  return { s, events, read, silent, reply };
}
const heard = (text: string, stretches = 2): Heard => ({ text, stretches });

// ── rule 4's witness: the ear's reading of a stretch inside the window, at its own cut, runs on past the head word ──
// f2-najjayna, cuts at 12.2 / 18.1 / 25.6 / 29.5 s. The window of the last cut is the last two stretches; the ear's
// reading of it begins one word late, at «قال» (26:168): «المخرجين», the window's head word, is not in it. Its reading
// at 25.6 s holds «من المخرجين» and then the very words the window's reading begins with: he said it (the audio has it).
// 78060ad: «not read: «اَ۬لْمُخْرَجِينَۖ»», a «أعِد» there plays. Control: the same with «المخرجين» really left out (the
// live transcript fills it in, R3 §3; the ear's reading at 25.6 s has no «المخرجين»): no witness, the «أعِد» plays.
// (X5, int-1206: the live transcript's «…وأهلي من | ما يعملون» is «مِمَّا» split by the cut. Before X5 the tracker took
// that «من» for 26:168's «من القالين», a jump back, so the live transcript's guards did not vouch and the ear judged.
// Since X5 «مِمَّا» is followed and the live transcript reads the window right, so «breath» mutes the «أعِد» before the
// ear is asked, in both cases, as it did at 1597151 already when the transcript writes «مما» whole. The said case keeps
// its outcome (not played); the control is OPEN: a word left out that the live transcript fills in is vouched for by
// the live transcript's own guards, R3 §3's kind, not the ear's rule 4, which holdsBefore checks below.)
{
  const t0 = new PositionTracker();
  t0.setRange(rangeFrom(mushaf.quran, 26, 167), false, mushaf.diffs);
  for (const [said, label] of [[true, '«المخرجين» said, heard at the stretch\'s own cut: «followed», not played'], [false, 'control, «المخرجين» left out (the ear never heard it): played']] as [boolean, string][]) {
    const t = session([26, 166, 0]);
    await t.read(3, heard('بل انتم قوم عادون', 1), 'بل أنتم قوم عادون.');
    t.silent();
    await t.read(5, heard('بل انتم قوم عاد قالوا لئن لم تنته يا لوط لتكونن من'), 'قالوا لئن لم تنته يا لوط لتكونن من');
    t.silent();
    await t.read(7, heard(`قالوا لئن لم تنته يا لوط لتكونن من ${said ? 'المخرجين ' : ''}قال اني لعملكم من القالين رب نجني واهلي من`), 'المخرجين قال إني لعملكم من القالين رب نجني وأهلي من');
    t.silent();
    await t.read(4, heard('قال اني لعملكم من القالين رب نجني واهلي مما يعملون فنجيناه واهله'), 'ما يعملون فنجيناه وأهله');
    const r = await t.reply('أعِد');
    const live = /\(breath\)|\(followed\)/.test(r.muted); // (the live transcript's guards, before the ear: X5)
    check(`rule 4, 26:167 ${label}`, said ? !r.played && (live || /second ear/.test(r.muted)) : r.played, r, !said && live);
  }
  // the reference-level rule (holdsBefore): the word before and the head word, then the window's words one for one, the
  // last one cut short at its cut; not when the words after it differ (another place's «من المخرجين», another reading)
  const k = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((i) => t0.plainAt(i) === 'المخرجين') ?? -1;
  const next = 'قال اني لعملكم من القالين'.split(' ');
  check('holdsBefore: «…لتكونن من المخرجين قال اني لعم» holds «المخرجين» before «قال اني لعملكم…»', k > 0 && t0.holdsBefore('لتكونن من المخرجين قال اني لعم'.split(' '), k, next), { k });
  check('holdsBefore: «…من المخرجين» then other words: no', !t0.holdsBefore('لتكونن من المخرجين وقال ربي'.split(' '), k, next), {});
  check('holdsBefore: «من المخرجين» as the reading\'s last words (endsThrough\'s case, not this rule\'s): no', !t0.holdsBefore('لتكونن من المخرجين'.split(' '), k, next), {});
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
