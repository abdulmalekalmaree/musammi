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
import { ayahWith } from '../client/src/live/requests.ts';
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
S.lastRead = { s: 40, from: 30, to: 35 };
r = await call('play_recitation', { surah: 40, from_ayah: 46, to_ayah: 46 }, 'اقرأ الآية التالية.');
check('12-10 16:18 225 s: «اقرأ الآية التالية.», nothing played, he read up to 40:35: 40:36, not the model\'s 46', /سورة غَافِر 36$/.test(last()), last());
await played();
r = await call('play_recitation', { surah: 40, from_ayah: 40 }, 'التالية');
check('then «التالية» after that playback: 40:37', /سورة غَافِر 37$/.test(last()), last());
await played();

S.stopMushaf();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
