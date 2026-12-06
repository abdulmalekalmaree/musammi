// FX1, campaign 2026-12-05: the second ear (client/src/live/ear.ts secondOpinion, session.ts earOpinion) on the judges'
// cases (archive/campaign-2026-12-05/J2.md, J3.md, J4.md, J5.md, FX1.md), each with the control that must stay.
//  1  the basmala before the surah is no word of it; the opening letters alone after it are a whole stop (J2 #1)
//  2  a word both hearings wrote alike with a letter more than the mushaf's is what he said (J5 M5)
//  3  each hearing is taken on the words it wrote as the mushaf has them (J3 #16)
//  4  head words its text lacks, which the first hearing wrote as the mushaf has them, are not left out (J4 #4)
//  5  words left out just before its window, in no stretch it heard, are not its to vouch for (J5 M3)
// Build: client/node_modules/.bin/esbuild test/fx1_ear_1205.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/fx1.mjs
// Run:   node /tmp/hw/fx1.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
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

// ── 1. 11-24 20:00, 95 s, 28:1 «طَسِٓمِّٓۖ تِلْكَ ءَايَٰتُ اُ۬لْكِتَٰبِ اِ۬لْمُبِينِۖ» ─────────────────────────────────────────────────────
{
  const live = ['بسم الله الرحمن الرحيم طه'];
  let o = opinion([28, 1, 0], live, 'بسم الله الرحمن الرحيم ط س م');
  check('1 the basmala then «ط س م» at 28:1: read right', o.right, o);
  o = opinion([28, 1, 0], live, 'أعوذ بالله من الشيطان الرجيم بسم الله الرحمن الرحيم ط س م');
  check('1 …with the istiʿadha before it: read right', o.right, o);
  o = opinion([28, 1, 0], live, 'بسم الله الرحمن الرحيم ط ه');
  check('1 control: the ear too wrote «ط ه»: not right', !o.right, o);
  o = opinion([28, 1, 0], live, 'بسم الله الرحمن الرحيم طه');
  check('1 control: «طه» in one word: not right', !o.right, o);
  o = opinion([27, 1, 0], ['بسم الله الرحمن الرحيم طسم'], 'بسم الله الرحمن الرحيم ط س م');
  check('1 control: «ط س م» at 27:1 «طس»: not right', !o.right, o);
  o = opinion([28, 1, 0], ['بسم الله الرحمن الرحيم تلك آيات الكتاب'], 'بسم الله الرحمن الرحيم تلك آيات الكتاب المبين');
  check('1 control: the basmala then «تلك آيات الكتاب المبين», the letters not said: not right', !o.right, o);
  o = opinion([28, 1, 0], ['بسم الله الرحمن الرحيم طه تلك آيات الكتاب المبين'], 'بسم الله الرحمن الرحيم ط س م تلك آيات الكتاب المبين');
  check('1 the basmala then the whole ayah: read right', o.right, o);
}

// ── 2. 11-23 01:22, 85 s, 26:186 «وَإِن نَّظُنُّكَ لَمِنَ اَ۬لْكَٰذِبِينَ» said «وإنا لنظنك» ───────────────────────────────────────────────
{
  let o = opinion([26, 186, 0], ['وما أنت إلا بشر مثلنا.', 'وإنا لنظن'], 'وما أنت إلا بشر مثلنا وإنا لنظنك');
  check('2 «وإنا» in both hearings for «وإن»: not right', !o.right && /both hearings/.test(o.why), o);
  o = opinion([26, 186, 0], ['وما أنت إلا بشر مثلنا.', 'وإن نظن'], 'وما أنت إلا بشر مثلنا وإنا نظنك');
  check('2 control: «وإنا» in the ear alone (the live transcript «وإن»): read right, as before', o.right, o);
  o = opinion([26, 61, 0], ['فلما تراءى الجمعان قال أبو موسى'], 'فلما تراءى الجمعان قال أصحاب موسى إنا لمدركون');
  check('2 control: «تراءى» in both for «تَرَٰٓءَا» (the transcription\'s spelling): read right', o.right, o);
}

// ── 3. 11-26 23:30, 905 s, 29:33 «…وَضَاقَ بِهِمْ ذَرْعاٗ وَقَالُواْ لَا تَخَفْ وَلَا تَحْزَنِ اِنَّا مُنَجُّوكَ وَأَهْلَكَ» ───────────────────────────
{
  let o = opinion([29, 33, 7], ['وضاق بهم ذرعا وقالوا لا تخف', 'ولا تحزن إن منجوك'], 'وضاقت بهم ذرعا وقالوا لا تخف ولا تحزن انا منجوك واهلك');
  // (INT1, after R3 §3: a ta more at a word's end is his own slip as likely as the ear's spelling, «كانت» for «كان»; the
  // ear's «وضاقت» is held against him again, and J3-8 fails again)
  check('3 «وضاق … إن منجوك» (live) / «وضاقت … انا منجوك» (ear): not right since INT1 (a ta more at the end)', !o.right && /وَضَاقَ/.test(o.why), o);
  o = opinion([29, 33, 7], ['وضاقت بهم ذرعا وقالوا لا تخف', 'ولا تحزن إن منجوك'], 'وضاقت بهم ذرعا وقالوا لا تخف ولا تحزن انا منجوك واهلك');
  check('3 control: «وضاقت» in both: not right', !o.right, o);
  // (X26, 12-06: «تَحْزَنِ اِنَّا» is said with Warsh's naql, «تحزنِنّا»; «تحزن إن» is how the transcript writes those sounds
  // (the hamza moved, the final long «ا» lost: reference.ts naqlSpellings), and J1 #41 heard «إنّا» on the audio where
  // the live transcript wrote «إن». A real slip there changes another letter: «إنه», «تحزنوا»)
  o = opinion([29, 33, 7], ['وضاق بهم ذرعا وقالوا لا تخف', 'ولا تحزن إن منجوك'], 'وضاق بهم ذرعا وقالوا لا تخف ولا تحزن إن منجوك واهلك');
  check('3 «إن منجوك» in both: the naql of «تَحْزَنِ اِنَّا» as the transcript writes it, read right (X26)', o.right, o);
  o = opinion([29, 33, 7], ['وضاق بهم ذرعا وقالوا لا تخف', 'ولا تحزن إنه منجوك'], 'وضاق بهم ذرعا وقالوا لا تخف ولا تحزن إنه منجوك واهلك');
  check('3 control: «إنه منجوك» in both: not right', !o.right, o);
}

// ── 4. 11-27 20:48, 143 s, 31:15 «…مِثْقَالَ حَبَّةٖ مِّنْ خَرْدَلٖ فَتَكُن فِے صَخْرَةٍ» ────────────────────────────────────────────────────
{
  const at = (() => {
    const t = new PositionTracker();
    t.setRange(rangeFrom(mushaf.quran, 31, 15), false, mushaf.diffs);
    t.startAt(mushaf.quran.find((x: any) => x.s === 31 && x.a === 15), 0);
    for (let k = 0; k < 20; k++) if (t.plainAt(k) === 'خردل') return k - 1;
    return -1;
  })();
  // (INT1, after R3 §3: only with the ear's own witness that «من» was said, its reading of an earlier stretch)
  let o = opinion([31, 15, at], ['من خردل', 'فأتكم'], 'خردل فتكن في', (k) => ({ headHeard: [k] }));
  check('4 the ear\'s words begin at «خردل», the live transcript has «من» before it and the ear heard «من» in an earlier stretch: read right', o.right, o);
  o = opinion([31, 15, at], ['من خردل', 'فأتكم'], 'خردل فتكن في');
  check('4 control (INT1): «من» in the live transcript alone, no earlier stretch of the ear holds it: not right', !o.right, o);
  o = opinion([31, 15, at], ['خردل', 'فأتكم'], 'خردل فتكن في');
  check('4 control: «من» in neither hearing: not right', !o.right, o);
  o = opinion([31, 15, at], ['من خردل', 'فأتكم'], 'خردل فأتكم في');
  check('4 control: «فأتكم» in the ear too: not right', !o.right, o);
}

// ── 5. 11-27 20:48, 97-131 s, 31:14: «وصاحبهما في الدنيا معروفا» never said ─────────────────────────────────────────────
// (INT1: FX2's own guard for this case, session.ts leftOut, comes before the ear is asked: with it left out the ear's rule
// is what is tried, as FX1 wrote it; with it in, the two together: the «أعِد» plays when nobody heard the phrase, and the
// ear vouches when it heard it)
for (const [heardIt, both] of [[false, false], [true, false], [false, true], [true, true]]) {
  const t = session([31, 14], true);
  if (!both) t.s.leftOut = () => '';
  // (the guards on the live transcript, which mute it before the second ear is asked, are FX2's: left out here)
  t.s.followedNotSlip = () => false;
  t.s.rereadRight = () => '';
  t.s.breathNotSlip = () => false;
  await t.read(8, null, 'وإن جاهداك على أن تشرك بي ما ليس لك به علم فلا تطعهما');
  t.silent();
  // (control: the ear heard the words the live transcript lost at that cut)
  await t.read(2, heardIt ? two('فلا تطعهما وصاحبهما في الدنيا معروفا واتبع سبيل من أناب إلي ثم إلي مرجعكم') : null, 'إلي مرجعكم');
  t.silent();
  await t.read(6, null, 'ثم إلي مرجعكم فأنبئكم بما كنتم تعملون');
  t.silent();
  await t.read(4, null, 'واتبع سبيل من أناب إلي');
  t.silent();
  await t.read(6, two('واتبع سبيل من أناب إلي ثم إلي مرجعكم فأنبئكم بما كنتم تعملون'), 'ثم إلي مرجعكم فأنبئكم بما كنتم تعملون');
  const a = await t.reply('أعِد');
  const ear = t.events.filter((e) => e.startsWith('second ear: «')).at(-1) ?? '';
  if (both && !heardIt) check('5 with FX2\'s guard: the «أعِد» is played, «left out behind him» written', a.played && t.events.some((e: string) => e.startsWith('left out behind him')), { ...a, ear });
  else if (heardIt) check(`5 control${both ? " (with FX2's guard)" : ''}: the ear heard «وصاحبهما في الدنيا معروفا» where the live transcript lost it: it vouches`, !a.played && / followed$/.test(ear), { ...a, ear });
  else check('5 31:14 ended, «وصاحبهما في الدنيا معروفا» said in no stretch: the second ear does not take the «أعِد» back', a.played && /left out before/.test(ear), { ...a, ear });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
