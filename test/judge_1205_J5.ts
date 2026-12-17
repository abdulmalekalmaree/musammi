// J5, campaign 2026-12-05: the «أعِد» the app MUTED on a real slip (archive/campaign-2026-12-05/J5.md). Each case is the
// session's own words (the live transcript's lines, checked on the audio with the general Whisper model and two CTC Quran
// models) through the real RecitationSession, with second_ear.ts's harness. The cases FAIL on the branch as it stands:
// they say what the owner wants (a «أعِد» on a real slip is played), not what the app does. No app code was changed.
//  M1  26:214 → al-Hijr 15:89-90 «وقل إني أنا النذير المبين | كما أنزلنا على المقتسمين» (11-23 07:47, 259-267 s):
//      two «أعِد», muted «followed» then «talk»; he stood silent 24 s and found his way back alone
//  M2  31:14 «فلا تطعهما | إلي مرجعكم» (29:8's wording; «وصاحبهما في الدنيا معروفا واتبع سبيل من أناب إلي ثم» left out),
//      15 s after a played «أعِد»: muted «repeat» (11-27 20:48, 104 s)
//  M3  31:14 again, his second pass: «…فلا تطعهما» … «واتبع سبيل من أناب إلي ثم إلي مرجعكم…», «وصاحبهما في الدنيا
//      معروفا» never said: muted «second ear: followed» (11-27 20:48, 131 s)
//  M4  26:170 «فنجيناه» said «فأنجيناه» (26:119's word): muted «followed» (11-22 23:35, 70 s)
//  M5  26:186 «وإن نظنك لمن الكاذبين» said «وإنا لنظنك»: muted «second ear: followed, +1 at the cut» (11-23 01:22, 85 s)
// Build: client/node_modules/.bin/esbuild test/judge_1205_J5.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/j5.mjs
// Run:   node /tmp/hw/j5.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import type { Heard } from '../client/src/live/ear';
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

// ── M1. 11-23 07:47, 254-271 s: 26:214 read right, then al-Hijr's «وقل إني أنا النذير المبين | كما أنزلنا على المقتسمين» ──
// for 26:215 «فَإِنْ عَصَوْكَ فَقُلِ اِنِّے بَرِےٓءٞ مِّمَّا تَعْمَلُونَ». The session: «أعِد» muted (followed) at 266 s, muted (talk) at 271 s.
{
  const t = session([26, 213]);
  await t.read(8, null, 'وأنذر عشيرتك الأقربين');
  t.silent();
  await t.read(4, null, 'واخفض جناحك لمن اتبعك من المؤمنين');
  t.silent();
  await t.read(4, null, 'وقل إني أنا النذير المبين.');
  const a = await t.reply('أعِد');
  check('M1 «وقل إني أنا النذير المبين» after 26:214 (al-Hijr 15:89): the «أعِد» is played', a.played, a);
  await t.read(4, null, 'كما أنزلنا على المقتسمين.');
  const b = await t.reply('أعِد');
  check('M1 …and with «كما أنزلنا على المقتسمين» after it, one «أعِد» at least was played (the session: none)', a.played || b.played, { first: a, second: b });
}

// ── M2. 11-27 20:48, 77-104 s: 31:14, «فلا تطعهما | واتبع سبيل من أناب إلي» got «أعِد» (89 s, played); he read the ayah ──
// again and went «فلا تطعهما | إلي مرجعكم» (29:8's wording). The session: muted (repeat) at 104 s.
{
  const t = session([31, 14]);
  await t.read(9, null, 'وإن جاهداك على أن تشرك بي ما ليس لك به علم فلا تطعهما');
  t.silent();
  await t.read(3, null, 'واتبع سبيل من أناب إلي');
  const a = await t.reply('أعِد');
  check('M2 (as in the session) «فلا تطعهما | واتبع سبيل من أناب إلي»: the «أعِد» is played', a.played, a);
  await t.read(8, null, 'وإن جاهداك على أن تشرك بي ما ليس لك به علم فلا تطعهما');
  t.silent();
  await t.read(2, null, 'إلي مرجعكم');
  const b = await t.reply('أعِد');
  check('M2 «فلا تطعهما | إلي مرجعكم» on his second pass, 12 s after the first «أعِد»: a new slip, played', b.played, b);
}

// ── M3. 11-27 20:48, 97-131 s: the same ayah read to its end with «وصاحبهما في الدنيا معروفا» never said. The session: ──
// muted (second ear: followed) at 131 s on «واتبع سبيل من أناب إلي ثم إلي مرجعكم فأنبئكم بما كنتم تعملون».
{
  const t = session([31, 14], true);
  await t.read(8, null, 'وإن جاهداك على أن تشرك بي ما ليس لك به علم فلا تطعهما');
  t.silent();
  await t.read(2, null, 'إلي مرجعكم');
  t.silent();
  await t.read(6, null, 'ثم إلي مرجعكم فأنبئكم بما كنتم تعملون');
  t.silent();
  await t.read(4, null, 'واتبع سبيل من أناب إلي');
  t.silent();
  await t.read(6, two('واتبع سبيل من أناب إلي ثم إلي مرجعكم فأنبئكم بما كنتم تعملون'), 'ثم إلي مرجعكم فأنبئكم بما كنتم تعملون');
  const a = await t.reply('أعِد');
  check('M3 31:14 ended with «وصاحبهما في الدنيا معروفا» never said: the «أعِد» is played', a.played, a);
}

// ── M4. 11-22 23:35, 62-70 s: 26:170 «فَنَجَّيْنَٰهُ وَأَهْلَهُۥٓ أَجْمَعِينَ» said «فأنجيناه وأهله أجمعين» (26:119's word; the live ──
// transcript, both Whisper models and both CTC models write it so). The session: muted (followed) at 70 s.
{
  const t = session([26, 168]);
  await t.read(8, null, 'قال إني لعملكم من القالين رب نجني وأهلي مما يعملون');
  t.silent();
  await t.read(3, null, 'وأهلي مما يعملون');
  t.silent();
  await t.read(6, null, 'فأنجيناه وأهله أجمعين إلا عجوزا في الغابرين.');
  const a = await t.reply('أعِد');
  check('M4 «فأنجيناه وأهله أجمعين» for 26:170 «فنجيناه»: the «أعِد» is played', a.played, a);
}

// ── M5. 11-23 01:22, 80-85 s: 26:186 «وَإِن نَّظُنُّكَ لَمِنَ اَ۬لْكَٰذِبِينَ» said «وإنا لنظنك» (7:66's wording), then silence. ──
// The session: second ear «وما أنت إلا بشر مثلنا وإنا لنظنك» «followed, +1 at the cut», muted at 85 s.
{
  const t = session([26, 185], true);
  await t.read(6, null, 'قالوا إنما أنت من المسحرين');
  t.silent();
  await t.read(5, null, 'وما أنت إلا بشر مثلنا.');
  t.silent();
  await t.read(3, two('وما أنت إلا بشر مثلنا وإنا لنظنك'), 'وإنا لنظن');
  const a = await t.reply('أعِد');
  check('M5 «وإنا لنظنك» for 26:186 «وإن نظنك لمن الكاذبين»: the «أعِد» is played', a.played, a);
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
