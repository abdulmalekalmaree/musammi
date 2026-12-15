// Crediting the words he said before the teacher's open_mushaf (heardBeforeOpen), three open points of the 12-06 review
// (archive/campaign-2026-12-06/X21.md): X12#1 (fixed here), X12#2 and X7#1 (left, pinned as they stand).
// Build/run as test/first_phrase_1205.ts. The harness above is first_phrase_1205.ts's.
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json') as any[], surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
g.fetch = async (url: string) => {
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')), arrayBuffer: async () => new ArrayBuffer(8) } : { ok: false, status: 404 };
};
// (8:20 has the same number in both counts)
const fromHafs = async (s: number, a: number) => (({ s, a }));

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

function session(mode?: 'mushaf') {
  const events: string[] = [], sent: any[] = [], teacher: string[] = [];
  const you: { text: string; done: boolean; words?: { t: string; ok: boolean; at?: number }[] }[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onEvent' ? (e: string) => events.push(e)
      : k === 'onTeacher' ? (t: string) => teacher.push(t)
      : k === 'onYou' ? (text: string, done: boolean, _m?: string, words?: any[]) => you.push({ text, done, words })
      : () => {},
  });
  const s: any = new RecitationSession({ mushaf, fromHafs, mode } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send: (x: string) => sent.push(JSON.parse(x)), close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.playFath = () => {};
  s.outCtx = { currentTime: 100 };
  s.closing = false;
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false; // the turn is open again (no reopen timer in a test)
    s.onMic(f.slice());
  };
  const say = (sec: number) => {
    for (let i = 0; i < sec * 10; i++) frame(loud);
  };
  const stop = (frames = 6) => {
    for (let i = 0; i < frames; i++) frame(new Float32Array(1600));
  };
  const hear = (...pieces: string[]) => {
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p } } });
    }
  };
  const reply = (said: string) => {
    const before = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    s.handle({ serverContent: { generationComplete: true } });
    return { played: teacher.length > before, muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  const silent = () => s.handle({ serverContent: { generationComplete: true } });
  const tool = async (name: string, args: Record<string, unknown>) => {
    const k = sent.length;
    s.handle({ toolCall: { functionCalls: [{ id: String(k), name, args }] } });
    for (let i = 0; i < 200 && !sent.slice(k).some((x) => x.toolResponse); i++) await new Promise((r) => setTimeout(r, 2));
    const r = sent.slice(k).find((x) => x.toolResponse)?.toolResponse.functionResponses[0].response ?? {};
    return String(r.result ?? r.error ?? '');
  };
  const notes = () => sent.filter((m) => m.realtimeInput?.text).map((m) => m.realtimeInput.text as string);
  const at = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : null;
  };
  const has = (start: string) => events.filter((e) => e.startsWith(start));
  return { s, events, you, notes, hear, say, stop, reply, silent, tool, at, has, teacher };
}
const known = (label: string, ok: boolean, info: unknown) => console.log(`${ok ? 'XPASS' : 'OPEN'} ${label} ${JSON.stringify(info)}`);
async function opened(said: string[], s: number, a: number) {
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear(...said);
  const at0 = t.at();
  await t.tool('open_mushaf', { surah: s, ayah: a, numbering: 'hafs' });
  const where = (t.s.tracker.hits as number[]).map((k) => { const x = t.s.tracker.ayahAt(k); return `${x?.s}:${x?.a}`; });
  return { t, at0, where, info: [at0, t.at(), where, t.events.filter((e) => e.startsWith('open'))] };
}
const all = (where: string[], n: number, ref: string) => where.length === n && where.every((w) => w === ref);

// X12#1 An ayah that holds a request word («اقرأ», «اتل»), recited on into the next one, and the teacher opens the next:
// the request guard saw «اقرأ» before the next ayah's words and counted none of them. The app does not place such a
// stretch by itself (a chunk with a request word is taken back), so the teacher's open is what places him.
{
  const { t, at0, where, info } = await opened(['اقرأ باسم ربك الذي خلق خلق الإنسان من علق '], 96, 2);
  check('X12#1 96:1-2 recited, open_mushaf 96:2: 96:2\'s four words read there', at0 === null && t.at() === '96:3:0' && all(where, 4, '96:2'), info);
  t.silent();
  t.say(3);
  t.stop();
  t.hear('اقرأ وربك الأكرم ');
  const h = t.s.tracker.hits as number[];
  check('X12#1 …he reads on «اقرأ وربك الأكرم»: followed from 96:3\'s first word, nothing passed over', t.at() === '96:4:0' && h.length === 7 && h.every((k, i) => i === 0 || k === h[i - 1] + 1) && !t.s.tracker.skipped, [t.at(), h]);
}
{
  // his own line of 11-26 23:55 (29:45 «اتل ما أوحي إليك…» on into 29:46)
  const { t, where, info } = await opened(['اتل ما أوحي إليك من الكتاب وأقم الصلاة إن الصلاة تنهى عن الفحشاء والمنكر ولذكر الله أكبر والله يعلم ما تصنعون ولا تجادلوا أهل الكتاب إلا بالتي هي أحسن '], 29, 46);
  check('X12#1 29:45 whole then 29:46\'s head, open_mushaf 29:46: its eight words read there', t.at() === '29:46:8' && all(where, 8, '29:46'), info);
}
{
  const { t, where, info } = await opened(['اقرأ باسم ربك الذي خلق ', 'خلق الإنسان من علق '], 96, 2);
  // (placed by the app on the second piece: the teacher's open is of the ayah he has just read, his place kept)
  check('X12#1 96:1 | 96:2 in two pieces, open_mushaf 96:2: his place stays after 96:2', t.at() === '96:3:0' && where.at(-1) === '96:2', info);
}
// ...controls: a request word that is not the end of the ayah before still keeps the words after it uncounted
for (const [label, said] of [
  ['«اقرأ لي» then 96:2\'s words', 'اقرأ لي خلق الإنسان من علق '],
  ['«سأقرأ من قوله تعالى» then 96:1-2', 'سأقرأ من قوله تعالى اقرأ باسم ربك الذي خلق خلق الإنسان من علق '],
  ['«اقرأ» then 96:1-2 (the ayah\'s end read, the request before it)', 'من فضلك اقرأ باسم ربك الذي خلق خلق الإنسان من علق '],
]) {
  const { t, where, info } = await opened([said], 96, 2);
  check(`X12#1 control ${label}, open_mushaf 96:2: nothing counted`, t.at() === '96:2:0' && where.length === 0, info);
}
{
  const { t, where, info } = await opened(['سأقرأ من قوله تعالى اتل ما أوحي إليك من الكتاب '], 29, 45);
  check('X12#1 control «سأقرأ من قوله تعالى اتل ما أوحي إليك من الكتاب», open_mushaf 29:45: nothing counted', t.at() === '29:45:0' && where.length === 0, info);
}

// X12#2 The quote before the request in one line («يا أيها الذين آمنوا، افتح عند هذه الآية»): not counted as it stands,
// the request's own words after the quote are not followed (at most one may be). Pinned, no change.
{
  const { t, where, info } = await opened(['يا أيها الذين آمنوا، افتح عند هذه الآية '], 8, 20);
  check('X12#2 «يا أيها الذين آمنوا، افتح عند هذه الآية», open_mushaf 8:20: nothing counted', t.at() === '8:20:0' && where.length === 0, info);
}
{
  // ...while his own «… افتح» (words he recited, then «give me what follows»: 11-22 23:10, 11-27) keeps them read: the
  // fath is to start after them
  const { t, where, info } = await opened(['يا أيها الذين آمنوا افتح '], 8, 20);
  check('X12#2 «يا أيها الذين آمنوا افتح» (his fath request), open_mushaf 8:20: the words he recited stay read', t.at() === '8:20:3' && all(where, 3, '8:20'), info);
}

// X7#1 The end of 8:62 and the teacher opens 26:219 «إنه هو السميع العليم»: four words counted there (left: the teacher's
// wrong call; see X21.md). Shown for the record; first_phrase_1205.ts §1 holds the placed case.
{
  const { t, where, info } = await opened(['على الله إنه هو السميع العليم '], 26, 219);
  known('X7#1 «على الله إنه هو السميع العليم» unplaced, open_mushaf 26:219: none counted there (Codex)', where.length === 0, info);
  void t;
}
process.exit(fails ? 1 : 0);
