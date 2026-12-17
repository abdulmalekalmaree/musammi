// The app keeps the requests' counts and the lesson loop, not the model (campaign 2026-11-09, agent C):
// - «حفّظني ثلاث آيات ثلاث آيات» plays 1–3 even when the model asks for one ayah, then waits for his repetition (the
//   tracker on the step, the teacher given its text), plays 4–6 itself when he read 1–3 to the end with no «أعد», holds
//   after a «أعد» until a whole right reading, and ends at «يكفي»;
// - «أقرئني ثلاث آيات خمس مرات» plays 1–3 five times from one call; «التالية» goes on after the last played, same count;
// - a request («اقرأ لي ثلاثة آيات من سورة الشعراء») is never written as his recitation (2026-11-08 23:04).
// Drives RecitationSession.handle() with tool calls and transcripts the way the Live socket delivers them.
// Build: client/node_modules/.bin/esbuild test/lesson_loop.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/lesson.mjs
// Run:   node /tmp/hw/lesson.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { cleanSpoken, RecitationSession, type MushafData } from '../client/src/live/session.ts';
import { askedRange, asked, partRange } from '../client/src/live/requests.ts';
import { ayahSpan, marksOf } from '../client/src/live/audio.ts';
import { normalizeTranscript } from '../client/src/utils/arabic.ts';

const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf: MushafData = { key: 'warsh', quran: j('quran.json'), surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {}, athman: j('athman.json') };
const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = (f: () => void) => setTimeout(f, 50);
g.fetch = async (url: string) => {
  if (url.startsWith('https://www.mp3quran.net/api/v3/ayat_timing')) {
    const s = Number(new URL(url).searchParams.get('surah'));
    const ayat = mushaf.quran.filter((x) => x.s === s);
    return { ok: true, json: async () => ayat.map((x, i) => ({ ayah: x.a, start_time: 1000 * i + 500, end_time: 1000 * i + 1500 })) };
  }
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')), arrayBuffer: async () => new ArrayBuffer(8) } : { ok: false, status: 404 };
};
// the recorded mushaf: plays 10× faster; each play() is one playback
const plays: string[] = [];
g.Audio = class {
  src = '';
  crossOrigin = '';
  currentTime = 0;
  l: Record<string, (() => void)[]> = {};
  timer: any;
  addEventListener(e: string, f: () => void) {
    (this.l[e] ??= []).push(f);
  }
  removeAttribute() {}
  fire(e: string) {
    for (const f of this.l[e] ?? []) f();
  }
  play() {
    const m = this.src.match(/#t=([\d.]+),([\d.]+)/)!;
    const [a, b] = [Number(m[1]), Number(m[2])];
    this.currentTime = a;
    plays.push(`${a}-${b}`);
    this.timer = setInterval(() => {
      this.currentTime += 1;
      this.fire('timeupdate');
    }, 100);
    return Promise.resolve();
  }
  pause() {
    clearInterval(this.timer);
    this.fire('pause');
  }
};
const ctx = {
  currentTime: 0,
  destination: {},
  createBuffer: (_c: number, n: number, r: number) => ({ duration: n / r, getChannelData: () => new Float32Array(n) }),
  createBufferSource: () => ({ connect: (x: any) => x, start() {}, stop() {} }),
  createGain: () => ({ gain: { value: 1, setTargetAtTime() {} }, connect: (x: any) => x }),
  createMediaElementSource: () => ({ connect: (x: any) => x }),
};

const sent: any[] = [];
const events: string[] = [];
const lines: { text: string; words?: unknown[] }[] = [];
const S: any = new RecitationSession(
  {
    getToken: async () => ({ token: '', model: '' }),
    getListenToken: async () => Promise.reject(new Error('none')),
    mushaf,
    switchRiwaya: async () => mushaf,
    fromHafs: async () => null,
    pastSessions: () => '',
    tafsir: async () => ({}),
    library: async () => ({}),
    nextExamQuestion: async () => ({ n: 1, title: '', cue: '', question: '', expected: '', ayat: [] }),
  },
  new Proxy({} as any, {
    get: (_, k) =>
      k === 'onEvent' ? (e: string) => events.push(e) : k === 'onYou' ? (text: string, done: boolean, _m: unknown, words?: unknown[]) => done && lines.push({ text, words }) : () => {},
  }),
);
S.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)) };
S.ready = true;
S.outCtx = ctx;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let n = 0;
async function call(name: string, args: Record<string, unknown>, said: string) {
  S.you = said;
  sent.length = 0;
  S.handle({ toolCall: { functionCalls: [{ id: String(++n), name, args }] } });
  for (let i = 0; i < 100 && !sent.some((m) => m.toolResponse); i++) await sleep(5);
  S.you = '';
  return sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response ?? {};
}
/** Wait until no playback runs (each lasts ~0.3–2 s here). */
async function played(max = 15000) {
  const t = Date.now();
  await sleep(200);
  while (S.mushafAudio && Date.now() - t < max) await sleep(50);
  await sleep(100);
}
/** He reads these ayat (their text as the transcript), the stretch is cut and judged (said: the teacher's reply). */
async function reads(s: number, from: number, to: number, said = '', drop = 0) {
  let words = mushaf.quran.filter((x) => x.s === s && x.a >= from && x.a <= to).map((x) => x.c).join(' ').split(' ');
  if (drop) words = [...words.slice(0, words.length - drop - 2), ...words.slice(-2)];
  S.closing = true;
  S.handle({ serverContent: { inputTranscription: { text: words.join(' ') + ' ' } } });
  if (said) S.handle({ serverContent: { outputTranscription: { text: said } } });
  S.handle({ serverContent: { generationComplete: true } });
}

let fails = 0;
const check = (what: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${detail ? '  — ' + detail : ''}`);
  if (!ok) fails++;
};
// where the app plays these ayat from: the recording's words file (its ayah bounds, on to the reciter's stops; K1
// 11-13), as the fake element reads them from the address (#t=a,b)
const span = async (s: number, a: number, b: number) => {
  const r: any = await ayahSpan('warsh', s, a, b, undefined, marksOf(mushaf.quran, s));
  return `${r.start}-${r.end}`;
};

// 0. pure: the count and the range from his words
{
  const count = (s: number) => mushaf.surahs.find((x) => x.no === s)!.ayah_count;
  const r1 = askedRange({ surah: 67, from_ayah: 1, to_ayah: 1 }, asked('حفظني ثلاث آيات ثلاث آيات من سورة الملك'), null, count);
  check('«ثلاث آيات ثلاث آيات», model 1–1 → 1–3', r1.args.from_ayah === 1 && r1.args.to_ayah === 3, JSON.stringify(r1));
  const r2 = askedRange({ surah: 26, from_ayah: 1, to_ayah: 2 }, asked('اتل ثلاث آيات من سورة الشعراء'), null, count);
  check('«اتلُ ثلاث آيات», model 1–2 → 1–3 (Warsh count)', r2.args.to_ayah === 3);
  const r3 = askedRange({ surah: 67, from_ayah: 7 }, asked('التالية'), { s: 67, from: 4, to: 6 }, count);
  check('«التالية» after 4–6 → 7–9', r3.args.from_ayah === 7 && r3.args.to_ayah === 9, JSON.stringify(r3.args));
  const r4 = askedRange({ surah: 67, from_ayah: 1, to_ayah: 3 }, asked('أقرئني ثلاث آيات خمس مرات'), null, count);
  check('«خمس مرات» → times 5', r4.times === 5 && r4.args.to_ayah === 3);
  const r5 = askedRange({ surah: 67, from_ayah: 15, to_ayah: 20 }, asked('اقرأ لي سورة الملك من الآية الخامسة عشرة إلى الآية العشرين'), null, count);
  check('a named range is left alone', r5.args.from_ayah === 15 && r5.args.to_ayah === 20 && !r5.fixed.length);
  const r6 = askedRange({ surah: 67, from_ayah: 29, to_ayah: 29 }, asked('شغل خمس آيات'), null, count);
  check('…clamped to the surah (67 has 31 in Warsh)', r6.args.to_ayah === 31, JSON.stringify(r6));
  const r7 = askedRange({ from_words: 'ولقد زينا السماء الدنيا' }, asked('أسمعني ثلاث آيات من قوله ولقد زينا السماء الدنيا'), null, count);
  check('a phrase is left alone', !r7.fixed.length);
}

check('cleanSpoken: an unclosed «<! السكوت» is no speech', cleanSpoken('<! السكوت') === '' && cleanSpoken('أعِد <!-- x -->') === 'أعِد');

// 1. «أقرئني ثلاث آيات خمس مرات»: one call, five playbacks of 1–3
let r = await call('play_recitation', { surah: 67, from_ayah: 1, to_ayah: 3 }, 'أقرئني ثلاث آيات من أول سورة الملك خمس مرات');
check('×5: one call', /5 مرات متتالية/.test(r.result ?? ''), r.result ?? r.error);
await sleep(200);
const t5 = Date.now();
while (plays.length < 5 && Date.now() - t5 < 20000) await sleep(100);
await played();
const s13 = await span(67, 1, 3);
check('×5: five playbacks of 1–3', plays.length === 5 && plays.every((p) => p === s13), plays.join(' '));
check('…logged', events.includes('mushaf again 5/5'), events.filter((e) => e.startsWith('mushaf')).join(' | '));
check('…no lesson', !S.lesson);

// 1b. a remark while the recording plays is neither played nor written
{
  r = await call('play_recitation', { surah: 67, from_ayah: 1, to_ayah: 3 }, 'شغل ثلاث آيات من سورة الملك');
  await sleep(100);
  S.closing = true;
  S.handle({ serverContent: { outputTranscription: { text: 'إلى أن ينتهي القارئ من التلاوة.' } } });
  S.handle({ serverContent: { generationComplete: true } });
  check('a remark over the recording is muted', events.some((e) => e.startsWith('muted (recording)')), events.slice(-2).join(' | '));
  S.stopMushaf();
}

// 2. «التالية» after it: 4–6
plays.length = 0;
r = await call('play_recitation', { surah: 67, from_ayah: 4 }, 'التالية');
await played();
check('«التالية» → 4–6 once', plays.join() === (await span(67, 4, 6)), plays.join(' '));

// 3. the lesson
plays.length = 0;
events.length = 0;
r = await call('play_recitation', { surah: 67, from_ayah: 1, to_ayah: 1 }, 'احفظني ثلاث ايات ثلاث آيات من سورة الملك.');
check('lesson: the model asked 1–1, 1–3 plays', /الآيات 1–3/.test(r.result) && /درس تلقين/.test(r.result), r.result);
await played();
check('…one playback', plays.join() === (await span(67, 1, 3)), plays.join(' '));
const note = sent.map((m) => m.realtimeInput?.text ?? '').find((t) => /وهو يعيدها الآن/.test(t)) ?? S.noteOnReopen;
check('…his turn: the teacher gets the step text', /وهو يعيدها الآن/.test(note) && /تَبَٰرَكَ/.test(note), note.slice(0, 120));
check('…the tracker on 67:1', S.tracker.current()?.a === 1 && S.lesson?.waiting);
S.closing = true;
S.afterTool = false; // the tool's own answer came long ago
S.handle({ serverContent: { outputTranscription: { text: 'تبارك الذي بيده الملك وهو' } } });
S.handle({ serverContent: { generationComplete: true } });
check('…the teacher reciting the step over his turn is muted', events.some((e) => e.startsWith('muted (unasked fath)')), events.slice(-2).join(' | '));
S.closing = true;
S.handle({ serverContent: { inputTranscription: { text: 'تبارك الذي بيده الملك ' } } });
S.handle({ serverContent: { outputTranscription: { text: 'أحسن' } } });
S.handle({ serverContent: { generationComplete: true } });
check('…and any remark but «أعد» while he recites it', events.some((e) => e.startsWith('muted (lesson: he recites)')), events.slice(-2).join(' | '));
S.lessonListen(false); // back to the step's start for what follows
plays.length = 0;
await reads(67, 1, 2);
await sleep(2500);
check('half the step read: nothing plays', plays.length === 0);
await reads(67, 3, 3);
await sleep(2500);
await played();
check('…his line for the step is written from the mushaf', !!lines.at(-1)?.words?.length && !JSON.stringify(lines.at(-1)).includes('لم أتابعها'), JSON.stringify(lines.at(-1)).slice(0, 120));
check('the step read to its end, no «أعد»: 4–6 plays', plays.join() === (await span(67, 4, 6)), plays.join(' ') + ' | ' + events.join(' | '));
plays.length = 0;
await reads(67, 4, 6, 'أعِد', 3);
await sleep(2500);
check('a «أعد» on the step: nothing plays', plays.length === 0, events.join(' | '));
await reads(67, 4, 6);
await sleep(2500);
await played();
check('then read right: 7–9 plays', plays.join() === (await span(67, 7, 9)), plays.join(' '));
// «يكفي» ends it
S.closing = false;
S.handle({ serverContent: { inputTranscription: { text: 'يكفي جزاك الله خيرا ' } } });
check('«يكفي» ends the lesson', !S.lesson && events.some((e) => e.startsWith('lesson ended')));
plays.length = 0;
await reads(67, 7, 9);
await sleep(2500);
check('…and nothing plays after it', plays.length === 0);

// 3c. after a «أعد» he goes back only to the ayah's start (as the prompt says he usually does)
plays.length = 0;
r = await call('play_recitation', { surah: 78, from_ayah: 1, to_ayah: 3 }, 'حفظني سورة النبأ ثلاث آيات في كل مرة');
await played();
await reads(78, 1, 3);
await sleep(5000); // the tool's answer is awaited 2.5 s first (afterTool), then the step's 1.8 s
await played();
plays.length = 0;
await reads(78, 4, 6, 'أعِد', 1);
await sleep(2500);
check('78: «أعد» on 4–6, nothing plays', plays.length === 0);
await reads(78, 6, 6);
await sleep(2500);
await played();
check('…he reads 6 again from its start: 7–9 plays', plays.join() === (await span(78, 7, 9)), plays.join(' ') + ' | ' + events.slice(-14).join(' | '));
S.endLesson('test');

// 3d. user 2026-11-09 (C's question 5: «يوقف»): words of the step left out and no «أعد»: the step is held until he
// reads them, the teacher told which; read again, the next step plays
{
  plays.length = 0;
  r = await call('play_recitation', { surah: 78, from_ayah: 1, to_ayah: 3 }, 'حفظني سورة النبأ ثلاث آيات في كل مرة');
  await played();
  plays.length = 0;
  sent.length = 0;
  S.noteOnReopen = '';
  await reads(78, 1, 3, '', 2); // «الذي هم» of 78:3 left out, the teacher silent
  await sleep(5000);
  const told = [...sent.map((m) => m.realtimeInput?.text ?? ''), S.noteOnReopen].find((t) => /لم يُكتب مما أعاده/.test(t)) ?? '';
  check('78: two words of 1–3 left out, no «أعد»: held, nothing plays', plays.length === 0 && events.some((e) => e.startsWith('lesson: held 78:1–3 (1/3)')), plays.join(' ') + ' | ' + events.slice(-4).join(' | '));
  check('…the teacher told which words', /الذي هم/.test(normalizeTranscript(told)), told.slice(0, 120));
  S.finishYou(); // the stretch is cut: his line is written
  check('…his line shows them in doubt', lines.some((l) => l.words?.some((w: any) => !w.ok && normalizeTranscript(w.t) === 'الذي')), JSON.stringify(lines.slice(-2).map((l) => l.words?.filter((w: any) => !w.ok))));
  await reads(78, 3, 3);
  await sleep(2500);
  await played();
  check('…he reads 78:3 again whole: 4–6 plays', plays.join() === (await span(78, 4, 6)), plays.join(' ') + ' | ' + events.slice(-6).join(' | '));
  S.endLesson('test');
  // the transcript never writes the words: after three held readings the step goes on
  r = await call('play_recitation', { surah: 78, from_ayah: 1, to_ayah: 3 }, 'حفظني سورة النبأ ثلاث آيات في كل مرة');
  await played();
  plays.length = 0;
  for (let i = 0; i < 4 && !plays.length; i++) {
    await reads(78, i ? 3 : 1, 3, '', 2);
    await sleep(i ? 2500 : 5000);
    await played();
  }
  check('…three readings held, the fourth goes on', plays.join() === (await span(78, 4, 6)) && events.some((e) => e.startsWith('lesson: held 78:1–3 (3/3)')), plays.join(' ') + ' | ' + events.filter((e) => e.startsWith('lesson')).slice(-5).join(' | '));
  S.endLesson('test');
}

// 3a. «من أول الصفحة»: the page he has open (mushaf mode), from its first ayah to its last
{
  const p = mushaf.quran.find((x) => x.s === 67 && x.a === 13)!.p;
  const on = mushaf.quran.filter((x) => x.p === p && x.s === 67);
  S.shownPage = p;
  plays.length = 0;
  r = await call('play_recitation', { surah: 67, from_ayah: 13 }, 'اقرأ لي من أول الصفحة.');
  await played();
  check(`«من أول الصفحة» → page ${p}: 67:${on[0].a}–${on.at(-1)!.a}`, plays.join() === (await span(67, on[0].a, on.at(-1)!.a)), plays.join(' '));
  S.shownPage = 0;
}

// 3c. the hizb and its parts, from the mushaf's division (athman.json; user 2026-11-09)
{
  const A = mushaf.athman!;
  const count = (s: number) => mushaf.surahs.find((x) => x.no === s)?.ayah_count ?? 0;
  check('athman.json: 480 athman, 60 ahzab, hizb 2 at 2:75, hizb 60 at 87:1', A.length === 480 && A[8].join() === '2,75,1' && A[472].join() === '87,1,1');
  const p1 = partRange(A, 'rub', { at: { s: 2, a: 84 } }, count);
  check('the rub\' he is in at 2:84: 2:75–2:90 (two athman), hizb 2\'s first', p1?.s === 2 && p1.from_ayah === 75 && !p1.from_word && p1.to_ayah === 90 && !p1.to_word && p1.hizb === 2 && p1.nth === 1, JSON.stringify(p1));
  const p0 = partRange(A, 'thumn', { at: { s: 2, a: 84 } }, count);
  check('the thumn he is in at 2:84 (its start): 2:75 to 2:84 before its «۞» (word 14)', p0?.from_ayah === 75 && p0.to_ayah === 84 && p0.to_word === 14 && p0.nth === 1, JSON.stringify(p0));
  const p2 = partRange(A, 'thumn', { at: { s: 2, a: 84 }, next: true }, count);
  check('the next thumn: from 2:84 word 15 «وَإِنْ يَّاتُوكُمُ» to 2:90', p2?.from_ayah === 84 && p2.from_word === 15 && p2.to_ayah === 90 && !p2.to_word && p2.nth === 2, JSON.stringify(p2));
  const p3 = partRange(A, 'thumn', { at: { s: 2, a: 195 } }, count);
  check('the thumn at 2:195 ends before «فَمَن لَّمْ يَجِدْ» (word 44)', p3?.from_ayah === 188 && p3.to_ayah === 195 && p3.to_word === 44, JSON.stringify(p3));
  const p4 = partRange(A, 'hizb', { hizb: 60 }, count);
  check('hizb 60: 87:1 to 87\'s end, then 88–114 in rest', p4?.s === 87 && p4.from_ayah === 1 && p4.to_ayah === count(87) && p4.rest?.length === 27 && p4.rest.at(-1)!.s === 114 && p4.rest.at(-1)!.to_ayah === count(114), JSON.stringify({ ...p4, rest: p4?.rest?.length }));
  const p5 = partRange(A, 'nisf', { hizb: 5 }, count);
  check('«نصف الحزب الخامس»: the first half of hizb 5, 2:251–2:281 (athman 33–36)', p5?.s === 2 && p5.from_ayah === A[32][1] && p5.to_ayah === A[36][1] - 1 && p5.hizb === 5, JSON.stringify(p5));
  check('no athman (another riwaya): null', partRange([], 'hizb', { hizb: 5 }, count) === null && partRange(A, 'rub', {}, count) === null);

  // in the session: «حفظني ربع الحزب» at 2:84 → a lesson over the rub' 2:75–84, steps of 3
  S.current = { s: 2, a: 84 };
  events.length = 0;
  plays.length = 0;
  r = await call('play_recitation', { surah: 2, from_ayah: 84 }, 'حفظني ربع الحزب ثلاث آيات ثلاث آيات');
  check('«حفظني ربع الحزب» at 2:84: the rub\' 2:75–2:90, first step 75–77', events.some((e) => e.startsWith('asked rub → hizb 2 #1: 2:75–90')) && /ربع 1 من الحزب 2/.test(r.result ?? '') && /الآيات 75–77/.test(r.result ?? ''), (r.result ?? r.error) + ' | ' + events.filter((e) => e.startsWith('asked')).join(' | '));
  check('…the lesson ends at the rub\'s end (90), not the surah\'s', S.lesson?.s === 2 && S.lesson.from === 75 && S.lesson.to === 77 && S.lesson.end === 90, JSON.stringify(S.lesson && { s: S.lesson.s, from: S.lesson.from, to: S.lesson.to, end: S.lesson.end }));
  S.stopMushaf();
  S.endLesson('test');
  // «اقرأ الحزب 60»: al-A'la plays, the teacher is told the hizb goes on in 88–114
  events.length = 0;
  r = await call('play_recitation', { surah: 87, from_ayah: 1 }, 'اقرأ الحزب 60');
  check('«اقرأ الحزب 60»: 87 whole, the rest named', events.some((e) => /^asked hizb 60 → hizb 60 #1: 87:1–19 \+88,/.test(e)) && /الحزب 60/.test(r.result ?? '') && normalizeTranscript(r.result ?? '').includes('ويتم في السور من الغاشيه الي الناس'), (r.result ?? r.error) + ' | ' + events.filter((e) => e.startsWith('asked')).join(' | '));
  S.stopMushaf();
  // «الثمن التالي» after 2:75–84: from inside 2:84
  S.lastPlayed = { s: 2, from: 75, to: 84 };
  events.length = 0;
  r = await call('play_recitation', { surah: 2, from_ayah: 85 }, 'شغل التمن التالي');
  check('«التمن التالي» after 75–84: 2:84 from word 15 to 2:90, no error', !r.error && events.some((e) => e.startsWith('asked thumn → hizb 2 #2: 2:84@15–90')), (r.result ?? r.error) + ' | ' + events.filter((e) => e.startsWith('asked')).join(' | '));
  await played();
  S.current = null;
  S.lastPlayed = null;
}

// 3b. a tap (or «حسبك») during a step: his turn to repeat it
S.stopMushaf(); // (the thumn above is still playing: a request made over a recording is not run, session.ts, 11-21)
r = await call('play_recitation', { surah: 78, from_ayah: 1, to_ayah: 1 }, 'حفظني سورة النبأ آية آية');
await sleep(150);
S.stopMushaf(true);
await sleep(50);
check('a tap during a step: his turn', S.lesson?.waiting === true && S.lesson.size === 1 && !S.mushafAudio, JSON.stringify(S.lesson));
S.endLesson('test');

// 4. a lesson to the surah's end: 67 has 31 ayat in Warsh, steps of 3 from 29
r = await call('play_recitation', { surah: 67, from_ayah: 29, to_ayah: 31, talqin: true }, 'حفظني آخر السورة');
await played();
plays.length = 0;
await reads(67, 29, 31);
await sleep(5000);
check('the last step read: the lesson is done', !S.lesson && events.some((e) => e.startsWith('lesson done')) && plays.length === 0, events.slice(-3).join(' | '));

// 5. a request is not written as recitation (tracker open at 26:1, «آيات» and «من» are in the text)
{
  S.tracker.setRange(mushaf.quran.filter((x) => x.s === 26 && x.a <= 6), false, mushaf.diffs);
  S.closing = false;
  S.youFrom = -1;
  S.you = '';
  S.handle({ serverContent: { inputTranscription: { text: 'اقرأ لي ثلاثة آيات من سورة الشعراء. ' } } });
  lines.length = 0;
  S.finishYou();
  check('a request is his words, not the mushaf\'s', lines.length === 1 && !lines[0].words, JSON.stringify(lines[0]));
}

// 6. a request met with an empty generation: the model is reminded once (11-09: 2 of 6 runs)
{
  S.afterTool = false;
  S.toolPending = false;
  const nudge = () => {
    sent.length = 0;
    S.closing = true;
    S.handle({ serverContent: { inputTranscription: { text: 'احفظ لي سورة الملك ثلاثة الايات ثلاثة الايات. ' } } });
    S.handle({ serverContent: { generationComplete: true } });
    return sent.map((m) => m.realtimeInput?.text ?? '').find((t) => /لم تُجبه/.test(t)) ?? (/لم تُجبه/.test(S.noteOnReopen) ? S.noteOnReopen : '');
  };
  const first = nudge();
  check('an unanswered request: the model is told to do it', /play_recitation مع talqin=true/.test(first), first.slice(0, 100));
  S.noteOnReopen = '';
  check('…once', !nudge());
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
