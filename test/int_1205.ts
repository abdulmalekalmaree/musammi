// INT1, 2026-12-05: the four must-fix items of R3's review (archive/campaign-2026-12-05/R3-review.md), each on R3's own
// scenario. Each case fails on fx1-ear-1205 / fx2-guards-1205 merged as they were, and passes on int-1205.
// Build: client/node_modules/.bin/esbuild test/int_1205.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/int.mjs
// Run:   node /tmp/hw/int.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import * as S from '../client/src/live/session';
const { RecitationSession } = S;
const pairsReady = (q: any): boolean => !!(S as any).pairsReady?.(q); // (not exported before INT1: the check then fails)
import { secondOpinion, type Heard } from '../client/src/live/ear';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const mushaf = { key: 'warsh', quran: load('warsh', 'quran.json'), surahs: load('warsh', 'surahs.json'), diffs: load('warsh', 'diff.json'), toHafs: {} };

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
let now = 1_000_000;
Date.now = () => now;

/** A session resumed at (s, a). `read(sec, heard, …pieces)`: a stretch said for `sec` seconds and cut, what the second
 *  ear heard of it (null: it cannot tell), and the live transcript's pieces. `silent()`: the model let it pass.
 *  `reply('أعِد')`: the model's word; returns whether it was played and the guard that muted it. */
function session(at: [number, number, number?], withEar = false) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  let next: Heard | null = null;
  const ear = { feed() {}, cut: () => Promise.resolve(next), warm() {}, close() {} };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 }, ear: withEar ? ear : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.sayWord = () => true; // the recorded «أعِد», as when it is loaded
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
    const p0 = events.filter((e) => e.startsWith('«أعِد» on')).length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    await tick();
    now += 600; // (a «أعِد» waiting for the second ear is decided within EAR_WAIT_MS)
    await tick();
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    await tick();
    return { played: events.filter((e) => e.startsWith('«أعِد» on')).length > p0, muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  return { s, events, read, silent, reply, teacher };
}
const two = (text: string): Heard => ({ text, stretches: 2 });


/** secondOpinion as the session asks for it: his place at (s, a, w), the live transcript's pieces, the ear's words. */
function opinion(at: [number, number, number], pieces: string[], ear: string, how: (at: number) => any = () => ({})) {
  const t = new PositionTracker();
  t.setRange(rangeFrom(mushaf.quran, at[0], at[1]), false, mushaf.diffs);
  t.matched = 6;
  t.startAt(mushaf.quran.find((x: any) => x.s === at[0] && x.a === at[1]), at[2]);
  const m = t.mark();
  for (const p of pieces) t.feed(p + ' ');
  return secondOpinion(t.ayat, mushaf.diffs, m.at, ear, t.heardSince(m), how(m.at));
}


// ── R3 §4 (first: before any guard has run). The mushaf's word pairs are built when the session is given its mushaf ──
{
  const t = session([26, 1]);
  check('R3-4 the mushaf\'s word pairs are built with the session, before any «أعِد»', pairsReady(mushaf.quran), {});
  void t;
}

/** The plain words of ayat (s, a) … (s, b), as a transcript that wrote every word as the mushaf has it. */
function words(s: number, a: number, b = a): string[] {
  const t = new PositionTracker();
  t.setRange(rangeFrom(mushaf.quran, s, a), false, mushaf.diffs);
  const out: string[] = [];
  for (let k = 0; t.ayahAt(k) && t.ayahAt(k).s === s && t.ayahAt(k).a <= b; k++) out.push(t.plainAt(k));
  return out;
}
const lastAyah = (s: number) => Math.max(...mushaf.quran.filter((x: any) => x.s === s).map((x: any) => x.a));

// ── R3 §1. A surah read to its end, then the next surah's opening said wrong: the «أعِد» is not muted «surah ended» ──
for (const [s, said, label] of [[26, 'طسم', '«طسم» for 27:1 «طس»'], [26, 'طا سين ميم', '«طا سين ميم» for 27:1'], [27, 'طس', '«طس» for 28:1 «طسم»']] as [number, string, string][]) {
  const n = lastAyah(s);
  const t = session([s, n - 1]);
  await t.read(8, null, words(s, n - 1, n).join(' '));
  t.silent();
  await t.read(1, null, said);
  const a = await t.reply('أعِد');
  check(`R3-1 surah ${s} read to its end, then ${label}: the «أعِد» is played`, a.played, a);
}
{
  const t = session([26, 226]);
  await t.read(8, null, words(26, 226, 227).join(' '));
  t.silent();
  await t.read(1, null, 'قال أبي');
  const a = await t.reply('أعِد');
  check('R3-1 control (J21): two unclear words after the surah\'s end, nothing like 27:1: muted «surah ended»', !a.played && /surah ended/.test(a.muted), a);
}

// ── R3 §2. His answer to a played «أعِد» ends with the two words asked for, with a new slip before them ─────────────
{
  const w = words(26, 155);
  const i = w.indexOf('ولكم');
  const head = w.slice(0, i - 1).join(' '); // «قال هذه ناقة لها»
  for (const [answer, ok, label] of [[`${head} ولكم شرب`, false, 'the first «شرب» dropped this time: played'], [`${head} شرب ولكم شرب`, true, 'control: read right: not played']] as [string, boolean, string][]) {
    const t = session([26, 155]);
    await t.read(5, null, `${head} شرب ${w.slice(i + 2).join(' ')}`); // «ولكم شرب» left out
    const a = await t.reply('أعِد');
    now += 3000;
    await t.read(4, null, answer);
    const b = await t.reply('أعِد');
    check(`R3-2 26:155 «ولكم شرب» left out, «أعِد», then «${answer}»: ${label}`, a.played && b.played === !ok, { a, b, ev: t.events.filter((e) => e.startsWith('«أعِد» on')) });
  }
}
// (the word left out, «أعِد», then the word said one letter short: «فسيكفيكم» is 0.889 like «فسيكفيكهم» and ended the
// stretch with «الله»: answersRedo said «corrected». It no longer does. The «أعِد» is still muted in this run, by
// rereadRight's own «corrected», as on 270df0f: the tracker follows the near form at the word. Not this fix's.)
{
  const ay = mushaf.quran.find((x: any) => x.s === 2 && words(2, x.a).includes('فسيكفيكهم'));
  const w = words(2, ay.a);
  const i = w.indexOf('فسيكفيكهم');
  for (const [again, ok] of [['فسيكفيكم', false], ['فسيكفيكهم', true]] as [string, boolean][]) {
    const t = session([2, ay.a]);
    await t.read(6, null, [...w.slice(0, i), ...w.slice(i + 1, i + 4)].join(' '));
    const a = await t.reply('أعِد');
    now += 3000;
    await t.read(3, null, `${w.slice(Math.max(0, i - 2), i).join(' ')} ${again} ${w[i + 1]}`);
    const ar = t.s.answersRedo();
    const b = await t.reply('أعِد');
    check(`R3-2 2:${ay.a} «فسيكفيكهم» left out, «أعِد», then «${again} الله»: ${ok ? 'control, the word read right: his answer, not played' : 'not taken as his answer (one letter short is not the word asked for)'}`, a.played && (ok ? ar === 'corrected' && !b.played : ar === ''), { a, b, ar });
  }
}

// ── R3 §3. The second ear and the live transcript's mushaf-filled words ───────────────────────────────────────────
{
  const w = words(26, 189);
  const right = w.join(' '), slip = w.map((x) => (x === 'كان' ? 'كانت' : x)).join(' ');
  let o = opinion([26, 189, 0], [right], slip);
  check('R3-3 26:189 «إنه كانت عذاب» in the ear, «كان» in the live transcript: not right', slip !== right && !o.right, o);
  o = opinion([26, 189, 0], [right], right);
  check('R3-3 control: «كان» in both: read right', o.right, o);
  // R4 A: a fa more at the head of a word («فقالوا أرجه» in the ear for 26:35 «قالوا أرجه») is his slip as likely
  {
    const v = words(26, 35), fa = ['ف' + v[0], ...v.slice(1)].join(' ');
    let p = opinion([26, 35, 0], [v.join(' ')], fa);
    check('R4-A 26:35 «فقالوا أرجه» in the ear, «قالوا» in the live transcript: not right', v[0] === 'قالوا' && !p.right, p);
    p = opinion([26, 35, 0], [v.join(' ')], v.join(' '));
    check('R4-A control: «قالوا» in both: read right', p.right, p);
  }
  // rule 4: «من» left out at the head of a stretch (31:16 in Hafs's count, «مثقال حبة من خردل فتكن في صخرة»)
  const a = mushaf.quran.find((x: any) => x.s === 31 && words(31, x.a).includes('خردل')).a;
  const u = words(31, a), k = u.indexOf('خردل') - 1;
  const o2 = opinion([31, a, k], ['من خردل', 'فأتكم'], u.slice(k + 1, k + 7).join(' '));
  check('R3-3 «من» left out at the head of the stretch, written by the live transcript alone: not right', u[k] === 'من' && !o2.right, o2);
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
