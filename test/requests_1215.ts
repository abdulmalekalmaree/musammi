// V1 items of 2026-12-15 (FB): the owner's spoken requests from his screen recordings, on the request path.
// - #13 «شغّل الآية التي فيها «إنما يخشى»… من بدايتها» (12-08 12:15, 02:43-04:00): that ayah wherever it is, from its head;
// - #24 «اقرأ الآية التالية» with nothing played yet: the ayah after the one he read last (12-10 16:18 at 225 s);
// - #15 «أكمل» right after a fath or a playback: that recording goes on (12-07 21:12, 02:23-02:47).
// Drives RecitationSession.handle() with tool calls and transcripts the way the Live socket delivers them (harness of
// test/lesson_loop.ts).
// Build: client/node_modules/.bin/esbuild test/requests_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/req1215.mjs
// Run:   node /tmp/hw/req1215.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession, type MushafData } from '../client/src/live/session.ts';
import { asked, askedRange, ayahWith } from '../client/src/live/requests.ts';
import { ayahSpan, marksOf } from '../client/src/live/audio.ts';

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


const bare = (t: string) => t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
const last = () => events.filter((e) => e.startsWith('mushaf ')).at(-1) ?? '';
const reset = () => {
  S.stopMushaf();
  S.lastPlayed = null;
  S.heardLast = null;
  S.lastRead = null;
  S.lesson = null;
  S.current = null;
  events.length = 0;
};

// ── #13 ──
check('ayahWith: «شغل الآيات التي فيها إنما يخشى.»', ayahWith('شغل الآيات التي فيها إنما يخشى.')?.phrase === 'انما يخشي', JSON.stringify(ayahWith('شغل الآيات التي فيها إنما يخشى.')));
check('ayahWith: «… العلماء من بدايتها» keeps the words, not «من بدايتها»', ayahWith('شغل الآية اللي فيها إنما يخشى الله من عباده العلماء من بدايتها')?.phrase === 'انما يخشي الله من عباده العلماء', JSON.stringify(ayahWith('شغل الآية اللي فيها إنما يخشى الله من عباده العلماء من بدايتها')));
check('ayahWith: «من بداية الآية.» → from the head, no words', JSON.stringify(ayahWith('من بداية الآية.')) === '{"head":true}');
for (const t of ['اقرأ سورة يس من بدايتها', 'اقرأ الصفحة من أولها', 'أسمعني من قوله تعالى ولقد زينا السماء الدنيا', 'اقرأ لي سورة الملك'])
  check(`ayahWith: «${t}» → null`, ayahWith(t) === null, JSON.stringify(ayahWith(t)));

reset();
S.current = { s: 39, a: 9 }; // the surah open (Zumar), as in 12-17-23
let r: any = await call('play_recitation', { from_ayah: 28, to_ayah: 28 }, 'شغل الآيات التي فيها إنما يخشى.');
check('12-17-23 77 s: {from_ayah:28} in Zumar for «…التي فيها إنما يخشى»: 35:28 (Fatir), from its head', /سورة فَاطِر 28$/.test(last()) && plays.at(-1) === (await span(35, 28, 28)), `${last()} | ${String(r.result ?? r.error).slice(0, 90)}`);
await played();
reset();
r = await call('play_recitation', { surah: 35, to_ayah: 28, from_words: 'إنما يخشى الله من عباده العلماء' }, 'شغل الآيات التي فيها إنما يخشى الله من عباده العلماء.');
check('12-19-06: from_words with «التي فيها»: from the ayah\'s head', /سورة فَاطِر 28$/.test(last()) && plays.at(-1) === (await span(35, 28, 28)), last());
await played();
reset();
r = await call('play_recitation', { from_words: 'إنما يخشى الله من عباده العلماء', start_at: 'word', surah: 35 }, 'من بدايتها شغل آية إنما يخشى الله من عباده العلماء من بدايتها.');
check('12-19-23: «… من بدايتها» with start_at word: from the ayah\'s head', /سورة فَاطِر 28$/.test(last()) && plays.at(-1) === (await span(35, 28, 28)), last());
await played();
reset();
r = await call('play_recitation', { surah: 67, from_words: 'وجعلناها رجوما للشياطين' }, 'أسمعني من قوله تعالى وجعلناها رجوما للشياطين');
check('«أسمعني من قوله تعالى…» (a phrase, not «the ayah that has»): from the words, as before', /سورة المُلك 5 «/.test(last()) && plays.at(-1) !== (await span(67, 5, 5)), last());
await played();
reset();
S.current = { s: 39, a: 9 };
r = await call('play_recitation', { surah: 35 }, 'شغل الآية التي فيها إنما يخشى في سورة فاطر');
check('a surah named with it: looked for there (the model\'s surah), from the ayah\'s head', /سورة فَاطِر 28$/.test(last()), last());
await played();

// ── #24 ──
reset();
S.current = { s: 40, a: 35 };
S.lastRead = { s: 40, from: 30, to: 35 }; // (no place in the tracker here: the one after the last he read in)
r = await call('play_recitation', { surah: 40, from_ayah: 46, to_ayah: 46 }, 'اقرأ الآية التالية.');
check('12-10 16:18 225 s: «اقرأ الآية التالية.», nothing played, he read up to 40:35: 40:36, not the model\'s 46', /سورة غَافِر 36$/.test(last()), last());
await played();
r = await call('play_recitation', { surah: 40, from_ayah: 40 }, 'التالية');
check('then «التالية» after that playback: 40:37', /سورة غَافِر 37$/.test(last()), last());
await played();

// ── #15 ──
const hear = async (text: string) => {
  S.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
  await sleep(700);
  S.finishYou?.();
  S.you = '';
};
const ayah = (s: number, a: number) => mushaf.quran.find((x) => x.s === s && x.a === a)!;
const words = (s: number, a: number) => ayah(s, a).t.split(' ').filter((w: string) => !/^[٠-٩۝]+$/.test(w));
// 12-07 21:12:57: the fath on «أعِد» in 33:24 ran to «عليهم»; his «أكمل.» 13 s later got nothing
const fathAt = (s: number, a: number, w: number) => {
  reset();
  S.heardLast = { kind: 'fath', span: {}, words: '', at: Date.now() - 13000 };
  S.fathEnd = { s, a, w };
  S.cutCount++;
};
const k = words(33, 24).findIndex((w: string) => w.startsWith('عَلَيْهِمُ'));
fathAt(33, 24, k);
await hear('أكمل.');
check('12-07 21:12: «أكمل.» 13 s after the fath (33:24 to «عليهم»): the rest of 33:24, from «إن الله»', bare(last()).includes('الأحزاب 24 «إن الله') && [...sent.map((m) => m.realtimeInput?.text ?? ''), S.noteOnReopen ?? ''].some((t) => /طلب القارئ أن يكمل التسجيل/.test(t)), `${last()} k=${k}`);
await played();
fathAt(33, 24, words(33, 24).length - 1);
await hear('واصل');
check('a fath that ended at the ayah\'s end: «واصل» plays the next ayah (33:25)', /سورة الأحزَاب 25$/.test(last()), last());
await played();
reset();
S.lastPlayed = { s: 67, from: 1, to: 3 };
S.heardLast = { kind: 'ayat', s: 67, from: 1, to: 3, at: Date.now() - 30000 };
S.mushafEndAt = Date.now() - 5000;
S.cutCount++;
await hear('زيد');
check('«زيد» 5 s after 67:1–3 played: 67:4–6', /سورة المُلك 4–6$/.test(last()), last());
await played();
fathAt(33, 24, k);
S.heardLast.at = Date.now() - 25000;
await hear('أكمل');
check('25 s after the fath: nothing', last() === '', last());
fathAt(33, 24, k);
S.lastRecitedAt = Date.now() - 2000;
await hear('أكمل');
check('he recited since the fath: nothing (his own «أكمل» is not the recording\'s)', last() === '', last());
S.lastRecitedAt = 0;
fathAt(33, 24, k);
S.cuts.push({ at: Date.now(), said: '', ear: { heard: { text: 'إن الله كان غفورا رحيما' } } });
await hear('أكمل');
check('the second ear heard recitation, not «أكمل»: nothing (made up)', last() === '' && events.some((e) => /no request: not played/.test(e)), events.slice(-2).join(' | '));
S.cuts.pop();
fathAt(33, 24, k);
await hear('أكمل قراءتك');
check('more than the word («أكمل قراءتك»): left to the model', last() === '', last());
fathAt(33, 24, k);
S.praying = true;
await hear('أكمل');
check('in salat: nothing', last() === '', last());
S.praying = false;
// RV 12-15 #8: he says «أكمل» of himself and goes on reciting while the app looks at it: nothing plays over him
fathAt(33, 24, k);
S.handle({ serverContent: { inputTranscription: { text: 'أكمل ' } } });
S.lastRecitedAt = Date.now() + 1; // (his recitation followed again, before the span is ready)
await sleep(700);
S.finishYou?.();
S.you = '';
check('RV#8 he went on reciting after «أكمل» while it was checked: no recording over him', last() === '' && events.some((e) => /went on reciting meanwhile, not played/.test(e)), `${last()} | ${events.slice(-2).join(' | ')}`);
S.lastRecitedAt = 0;
fathAt(33, 24, k);
S.handle({ serverContent: { inputTranscription: { text: 'أكمل ' } } }); // the model's call comes while the app looks at it
r = await call('play_recitation', { surah: 33, from_ayah: 25 }, 'أكمل');
check('the model calls play_recitation on the same «أكمل» after the app went on: not run', bare(last()).includes('الأحزاب 24 «إن الله') && events.some((e) => /went on with the recording/.test(e)), last());
await played();

// ── #7 ── every page setting by voice, on a clear request only (12-07 00:40 12:27-12:50)
const setCalls: string[] = [];
S.deps.setOption = (n: string, v: string, save: boolean) => setCalls.push(`${n}=${v}${save ? ' saved' : ''}`);
const setOpt = async (name: string, value: string, said: string) => {
  reset();
  setCalls.length = 0;
  S.lastAskedAt = 0;
  return call('set_option', { name, value }, said);
};
for (const [name, value, said, want] of [
  ['tone', 'paper', 'اجعل لون الصفحة ورقياً', 'tone=paper saved'],
  ['tone', 'أسود', 'أريد الصفحة سوداء', 'tone=black saved'],
  ['tone', 'night', 'ارجع إلى الوضع الليلي', 'tone=night saved'],
  ['zoom', 'on', 'كبّر الصفحة', 'zoom=on saved'],
  ['zoom', 'إلغاء', 'ألغِ تكبير الصفحة', 'zoom=off saved'],
  ['repeat', '3', 'اجعل الاستماع ثلاث مرات', 'repeat=3 saved'],
  ['repeat', 'خمس', 'كرر الآية خمس مرات في استمع', 'repeat=5 saved'],
  ['ear', 'off', 'أطفئ السمع الثاني', 'ear=off saved'],
  ['ear', 'on', 'شغّل السمع الثاني', 'ear=on saved'],
] as const) {
  const r = await setOpt(name, value, said);
  check(`«${said}» → set_option ${name}=${value}: ${want}`, setCalls.join() === want && !r.error, `${setCalls.join()} | ${String(r.result ?? r.error).slice(0, 70)}`);
}
let o = await setOpt('repeat', '4', 'اجعل الاستماع أربع مرات');
check('repeat 4: not one of 1/2/3/5/10, nothing changed', !setCalls.length && /لم يتغيّر|لم يتم/.test(String(o.result ?? o.error)), String(o.result ?? o.error).slice(0, 60));
o = await setOpt('tone', 'paper', 'وجعلنا الليل لباسا');
check('words of an ayah naming no setting (78:10 «الليل» is no «ليلي»): not run', !setCalls.length && /لم يطلب القارئ هذا الإعداد/.test(String(o.result)), String(o.result).slice(0, 60));
o = await setOpt('ear', 'off', 'لا تقل شيئا');
check('talk that names no setting: not run', !setCalls.length, String(o.result).slice(0, 60));
// his recitation of 2:187 («…من الخيط الأسود») followed at his place, and the model calls tone=black on it
reset();
setCalls.length = 0;
S.tracker.setRange(mushaf.quran.filter((x) => x.s === 2 && x.a >= 186 && x.a <= 188));
S.youMatched = S.tracker.matched;
S.handle({ serverContent: { inputTranscription: { text: 'حتى يتبين لكم الخيط الأبيض من الخيط الأسود من الفجر ' } } });
sent.length = 0;
S.handle({ toolCall: { functionCalls: [{ id: String(++n), name: 'set_option', args: { name: 'tone', value: 'black' } }] } });
for (let i = 0; i < 100 && !sent.some((m) => m.toolResponse); i++) await sleep(5);
o = sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response ?? {};
check('2:187 recited («…من الخيط الأسود») and followed: tone=black not run', !setCalls.length && /لم يطلب القارئ هذا الإعداد/.test(String(o.result)), `matched ${S.tracker.matched - S.youMatched} | ${String(o.result).slice(0, 50)}`);
S.finishYou?.();
S.you = '';
o = await setOpt('voice', 'low', 'وجعلنا الليل لباسا');
check('the voice settings as before (no new check on them)', setCalls.join() === 'voice=low', setCalls.join());

// ── S3 point 5 / 7a (session 12-14 23:21, Luqman by a named reciter) ──
const c31 = () => 33;
const all = 'شغّل من البداية بارك الله فيك، واذهب مع السورة كلها آية آية إلى الأخير';
let f = askedRange({ surah: 31, from_ayah: 1, to_ayah: 34 }, asked(all), null, c31, 31);
check('164 s: «…السورة كلها آية آية إلى الأخير»: no one-ayah step, the model\'s 1–34 kept (it was cut to 1–1)', !asked(all).chunk && f.args.to_ayah === 34 && !f.fixed.length, JSON.stringify(f));
check('«حفّظني آية آية»: still a lesson of one ayah a step', asked('حفظني سورة الملك آية آية').chunk === 1, JSON.stringify(asked('حفظني سورة الملك آية آية')));
// RV 12-15 #7: the talqin word keeps the one-ayah step, «كلها» or not (the whole surah, one ayah at a time)
check('«حفّظني السورة كلها آية آية»: talqin, one ayah a step (RV 12-15 #7)', asked('حفظني السورة كلها اية اية').talqin === true && asked('حفظني السورة كلها اية اية').chunk === 1, JSON.stringify(asked('حفظني السورة كلها اية اية')));
check('«حفّظني السورة كلها آية آية» (as written, with hamza and shadda): one ayah a step', asked('حفّظني السورة كلها آية آية').chunk === 1, JSON.stringify(asked('حفّظني السورة كلها آية آية')));
check('«واصل آية آية» (241 s): no step', !asked('نعم، واصل آية آية').chunk);
reset();
S.current = { s: 31, a: 33 };
r = await call('play_recitation', { surah: 31, from_ayah: 34 }, 'واصل تشغيل سورة لقمان حيث انتهينا');
check('474 s: ayah 34 of Luqman (Hafs\'s count; Warsh has 33): 33 played, the count said, not «missing»', /سورة لُقمَان 33$/.test(last()) && /من عدّ حفص/.test(String(r.result)) && events.some((e) => /Hafs's count → 33/.test(e)), `${last()} | ${String(r.result ?? r.error).slice(0, 80)}`);
await played();
reset();
r = await call('play_recitation', { surah: 31, from_ayah: 7, to_ayah: 34 }, 'أكمل جميع الآيات على التوالي إلى أن تنتهي السورة');
check('341 s: 7–34 → 7–33', /سورة لُقمَان 7–33$/.test(last()), last());
S.stopMushaf();
await played();
reset();
r = await call('play_recitation', { surah: 31, from_ayah: 20 }, 'شغل الآية العشرين من سورة لقمان');
check('a number within the count stays as it is', /سورة لُقمَان 20$/.test(last()) && !events.some((e) => /Hafs's count/.test(e)), last());
await played();

S.stopMushaf();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
