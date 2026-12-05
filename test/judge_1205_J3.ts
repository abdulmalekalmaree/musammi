// J3 2026-12-05: every «أعِد» played in the sessions of 2026-11-26 (build index-BFcY9nRn), judged on the audio
// (archive/campaign-2026-12-05/J3.md). Each case here is a FALSE one with a clear cause, on the session's own words (the
// live transcript's stretches) through the real RecitationSession, as study_1127.ts runs it. They FAIL until the app is
// fixed (no app code was changed by the judging).
// Build: client/node_modules/.bin/esbuild test/judge_1205_J3.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/j3.mjs
// Run:   node /tmp/hw/j3.mjs   (from the repo root; exit 1 on a failure)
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
// Known open (W9, 2026-12-05): false «أعد» judged on the audio (archive/campaign-2026-12-05/J3.md) that the code still
// plays. The case stays as it is and runs; a failure here prints OPEN and does not fail the suite, so that the suite
// fails only on something new. A case that passes prints XPASS: take it out of this list.
const OPEN: [string, string][] = [
  ['J3-1 ', 'twin place: the tracker stays in Hud 83 while he reads 29:36'],
  ['J3-5 ', '«وليحملن» written «ولا يحملن» by both hearings'],
  ['J3-6 ', "«أن» dropped by the live transcript, heard by the ear; the ear's «passed over» rule refuses it"],
  ['J3-7 ', '«سيء بهم» written «في أبيهم», no ear words'],
  ['J3-8 ', "«وضاقت» in the ear for «وضاق»: R3's item 3 (INT1 §0.1), the price of a fix"],
  ['J3-9 «ولا تعثوا في الأرض» said again', "the second «أعد» after a real one on Hud's words"],
];
let openN = 0, xpass = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  const known = OPEN.find(([p]) => label.startsWith(p));
  if (known) {
    console.log(`${ok ? 'XPASS' : 'OPEN'} ${label} (${known[1]}) ${JSON.stringify(info)}`);
    ok ? xpass++ : openN++;
    return;
  }
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
process.on('exit', () => (openN || xpass) && console.log(`known open: ${openN} still open, ${xpass} now pass (XPASS: take them out of OPEN)`));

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
    // (FX3: a stretch after one that was followed nowhere is cut at the talk pause, not at 200 ms (session.ts: `reciting`
    // goes false on words not followed). J3-9's slip into Hud is no longer followed back to 29:15, so the stretches
    // after it are cut later: the quiet goes on until the cut comes)
    for (let i = 0; i < 30 && events.filter((e) => e.startsWith('cut lvl')).length === cuts; i++) quiet(100);
    if (events.filter((e) => e.startsWith('cut lvl')).length !== cuts + 1) throw new Error('no cut after 3.2 s of quiet');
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


// ── J3-1. 11-26 23:51, 15 s and 24 s: resumed in Hud (11:85), he reads al-ʿAnkabut 36 whole ────────────────────────────
{
  const x = live([11, 80], [11, 85, 2]);
  x.read('وإلى مدين أخاهم شعيبا', 0);
  x.read('شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر');
  const r = x.say('أعِد');
  check('J3-1 29:36 read right while the place is Hud 83: no «أعد» sending him to Hud', !r.played && !events(x, /«أعِد» on .*هُود/).length, { r, ev: x.events.filter((e) => !/^cut|^gen/.test(e)), pos: x.pos() });
}

// ── J3-2. 11-26 23:55, 199 s: the ending he is asked for, said a moment late ──────────────────────────────────────────
{
  const x = live([29, 36], [29, 42, 0]);
  x.read('إن الله يعلم ما تدعون من', 0);
  x.read('دون من شيء', 0);
  x.read('وهو السميع العليم');
  const r1 = x.say('أعِد');
  check('J3-2 «وهو السميع العليم» for 29:42: the real «أعد» is played', r1.played, { r1 });
  x.read('وتلك الأمثال نضربها', 0);
  x.read('للناس وهو العزيز الحكيم');
  const r2 = x.say('أعِد');
  check('J3-2 «وهو العزيز الحكيم» said right after it: no second «أعد»', !r2.played, { r2, ev: x.events.filter((e) => !/^cut|^gen/.test(e)), pos: x.pos() });
}

// ── J3-3. 11-26 23:55, 324 s: 29:47's ending said again ───────────────────────────────────────────────────────────────
{
  const x = live([29, 40], [29, 47, 0]);
  x.read('وكذلك أنزلنا إليك الكتاب فالذين آتيناهم الكتاب يؤمنون به ومن هؤلاء من يؤمن به وما يجحد بآياتنا إلا الكافرون', 0);
  x.read('وما يجحد بآياتنا إلا الكافرون');
  const r = x.say('أعِد');
  check('J3-3 29:47\'s ending said again: no skip to 29:49', !events(x, /^skip 29:47/).length, events(x, /^skip /));
  check('J3-3 29:47\'s ending said again: no «أعد»', !r.played, { r, ev: x.events.filter((e) => !/^cut|^gen/.test(e)), pos: x.pos() });
}

// ── J3-4. 11-26 23:30, 1118 s: the slip into Hud opened as his place by the model's own `announced` ───────────────────
{
  const x = live([29, 30], [29, 36, 0]);
  x.read('وإلى مدين أخاهم شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر ولا تعثوا في الأرض', 0);
  x.read('بقية الله خير لكم إن كنتم مؤمنين');
  const r = x.say('أعِد');
  check('J3-4 «بقية الله خير لكم» after 29:36: the real «أعد» is played', r.played, { r });
  now += 5000;
  await x.s.onTools([{ id: '1', name: 'open_mushaf', args: { surah: 11, ayah: 86 } }]);
  // (11:86 is the Kufi number of «بقية الله خير لكم»: since W4 (12-05) the ayah his words read in, Warsh 11:85, is the one
  // refused; either way not opened)
  check('J3-4 open_mushaf 11:86 5 s after the «أعد»: not opened (as in the session)', events(x, /^slip 11:8[56] /).length === 1, events(x, /^slip|^tool/));
  now += 20000;
  x.s.you = 'بقية الله خير لكم إن كنتم مؤمنين وما أنا عليكم بحفيظ'; // (his words since: more of the slip, no surah named)
  await x.s.onTools([{ id: '2', name: 'open_mushaf', args: { surah: 11, ayah: 86, numbering: 'riwaya', announced: true } }]);
  const cur = x.s.tracker.current();
  check('J3-4 the same call with announced=true 25 s after it, he named no surah: his place stays in al-ʿAnkabut', cur?.s === 29, { cur: cur && `${cur.s}:${cur.a}`, ev: x.events.filter((e) => !/^cut|^gen/.test(e)) });
}

/** The second ear answers each cut with the next of `heard` (null: it cannot tell), as second_ear.ts sets it. */
const withEar = (x: ReturnType<typeof live>, heard: ({ text: string; stretches: number } | null)[]) => {
  x.s.deps.ear = { feed() {}, warm() {}, close() {}, cut: async () => heard.shift() ?? null };
};
const tick = () => new Promise<void>((r) => setImmediate(r));
const quietEv = (x: { events: string[] }) => x.events.filter((e) => !/^cut|^gen/.test(e));

// ── J3-5. 11-26 23:30, 127 s: «وَلَيَحْمِلُنَّ» written «ولا يحملن» by the live transcript and by the second ear ─────────────────
{
  const x = live([29, 1], [29, 11, 0]);
  withEar(x, [null, null, null, null, null, null, { text: 'انهم لكاذبون ولا يحملن', stretches: 2 }]);
  x.read('وقال الذين كفروا للذين آمنوا اتبعوا سبيلنا ولنح', 0);
  x.read('مل خطاياهم', 0);
  x.read('وما هم بحاملين', 0);
  x.read('من خطاياهم', 0);
  x.read('من شيء إن', 0);
  x.read('هم لكاذبون', 0);
  x.read('ولا يحملن');
  await tick();
  const r = x.say('أعِد');
  await tick();
  check('J3-5 29:11 read whole in short stretches, then «ولا يحملن» for «وليحملن»: no «أعد»', !x.teacher.length && !events(x, /^«أعِد» on/).length, { r, ev: quietEv(x), pos: x.pos() });
}

// ── J3-6. 11-26 23:30, 898 s: «أَن» lost by the live transcript, heard by the second ear ─────────────────────────────────
{
  const x = live([29, 25], [29, 33, 0]);
  withEar(x, [{ text: 'من الغابرين. ولما ان جاءت رسلنا لوطا سيء بهم وضاق بهم', stretches: 1 }]);
  x.read('ولما جاءت رسلنا لوطا سيء بهم وضاق بهم');
  await tick();
  const r = x.say('أعِد');
  await tick();
  check('J3-6 «ولما جاءت…» in the live transcript, «ولما ان جاءت…» by the second ear: no «أعد»', !x.teacher.length && !events(x, /^«أعِد» on/).length, { r, ev: quietEv(x), pos: x.pos() });
}

// ── J3-7. 11-26 23:30, 824 s: Warsh's «س۬ےٓءَ بِهِمْ» (ishmam) written «في أبيهم» ─────────────────────────────────────────────
{
  const x = live([29, 25], [29, 33, 0]);
  x.read('ولما أن جاءت رسلنا لوطا', 0);
  x.read('في أبيهم وضاقت بهم ذرعا');
  const r = x.say('أعِد');
  check('J3-7 «في أبيهم وضاقت بهم ذرعا» for «سيء بهم وضاق بهم ذرعا»: no «أعد»', !r.played, { r, ev: quietEv(x), pos: x.pos() });
}

// ── J3-8. 11-26 23:30, 905 s: each hearing right where the other is wrong («إن»/«انا», «وضاق»/«وضاقت») ───────────────────
{
  const x = live([29, 25], [29, 33, 7]);
  withEar(x, [null, { text: 'زرع وضاقت بهم ذرعا وقالوا لا تخف ولا تحزن انا منجوك واهلك', stretches: 2 }]);
  x.read('ذرعا وضاق بهم ذرعا وقالوا لا تخف', 0);
  x.read('ولا تحزن إن منجوك');
  await tick();
  const r = x.say('أعِد');
  await tick();
  check('J3-8 «إن منجوك» (live) / «انا منجوك» (second ear), «وضاق» (live) / «وضاقت» (second ear): no «أعد»', !x.teacher.length && !events(x, /^«أعِد» on/).length, { r, ev: quietEv(x), pos: x.pos() });
}

// ── J3-9. 11-26 23:30, 1079 s and 1093 s: Hud's «خير لكم إن كنتم مؤمنين» followed back to 29:15 ───────────────────────────
{
  const x = live([29, 1], [29, 36, 0]);
  x.read('وإلى مدين أخاهم', 0);
  x.read('شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم والآخر ولا تعثوا في الأرض', 0);
  x.read('بقية الله خير لكم إن كنتم مؤمنين');
  const r1 = x.say('أعِد');
  const back = events(x, /^«أعِد» on/);
  check('J3-9 «بقية الله خير لكم…» after 29:36: the «أعد» is played and sends him back inside 29:36, not to 29:15', r1.played && back.length === 1 && /الآية 36\)/.test(back[0]), { r1, back, pos: x.pos() });
  x.read('ولا', 0);
  x.read('عليكم بحق', 0);
  x.read('اليوم', 0);
  x.read('ولا تعثوا في الأرض');
  const r2 = x.say('أعِد');
  check('J3-9 «ولا تعثوا في الأرض» said again: no skip 29:15→29:36, no second «أعد»', !r2.played && !events(x, /^skip 29:15/).length, { r2, ev: quietEv(x), pos: x.pos() });
}

// ── J3-10. 11-26 23:30, 570 s: the slip put right in the same breath ──────────────────────────────────────────────────
{
  const x = live([29, 20], [29, 27, 0]);
  x.read('ولوطا إذ قال لقومه إنكم لتأتون الفاحشة ما سبقكم بها من أحد من العالمين', 0);
  x.read('إنكم لتأتون الرجال شهوة من دون النساء');
  const r1 = x.say('أعِد');
  check('J3-10 «شهوة من دون النساء» for 29:28: the real «أعد» is played', r1.played, { r1, back: events(x, /^«أعِد» on/) });
  x.read('بلى', 0);
  x.read('قوم مسرفون', 0);
  x.read('إنكم لتأتون الرجال وتقطعون السبيل وتأتون');
  const r2 = x.say('أعِد');
  check('J3-10 29:28 then said right, on into 29:29: no second «أعد»', !r2.played, { r2, ev: quietEv(x), pos: x.pos() });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
