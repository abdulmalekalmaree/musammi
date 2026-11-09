// Live test of spoken requests and their follow-through (campaign 2026-11-09, agent C): the app's own RecitationSession
// (prompt, tools, turn logic, tracker, mutes) on gemini-3.8-live through a minted token, as the phone runs it. The request
// is audio (the user's own recorded requests, or Gemini TTS in Fusha and Moroccan Darija); the recorded mushaf's playback
// is simulated (its span and duration are what the app asked for, the mic is dropped meanwhile as on the phone); the
// reciter's repetitions are al-Husary's Warsh recording cut by its word timings, read right or with words left out.
// No stop-word connection (one live session at a time on the test key): «حسبك» is not tested here.
// Build: client/node_modules/.bin/esbuild test/requests_live.ts --bundle --platform=node --format=esm --outfile=/tmp/req.mjs
// Run:   node /tmp/req.mjs <case> [runs]      (from the repo root; needs CDIR with clips/ and rec/, and KEY_FILE)
//        cases: see CASES below; results are appended to $CDIR/results.jsonl, the full log to $CDIR/logs/.
import { readFileSync, existsSync, appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { RecitationSession, type MushafData } from '../client/src/live/session.ts';
import { mintToken } from '../client/src/live/token.ts';
import type { RiwayaKey } from '../client/src/live/riwayat.ts';
import type { AyahWords } from '../client/src/live/audio.ts';

const HOME = process.env.HOME!;
const ROOT = process.cwd() + '/';
const CDIR = process.env.CDIR || HOME + '/hw/campaign/C/';
const KEY = readFileSync(process.env.KEY_FILE || HOME + '/.config/musammi-test-keys/key2', 'utf8').trim();
const SPEED = Number(process.env.SPEED || 3); // the recorded mushaf plays this much faster than real time (the mic is dropped meanwhile anyway)

// ── browser shims ──
const g = globalThis as any;
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = (f: (t: number) => void) => setTimeout(() => f(performance.now()), 50);
const realFetch = fetch;
g.fetch = async (u: any, init?: any) => {
  if (typeof u === 'string' && u.startsWith('/')) {
    const p = ROOT + 'client/public' + u;
    return existsSync(p) ? new Response(readFileSync(p)) : new Response('', { status: 404 });
  }
  return realFetch(u, init);
};

let T0 = Date.now();
const now = () => ((Date.now() - T0) / 1000).toFixed(1);
let LOG: string[] = [];
const log = (s: string) => {
  const line = `${now().padStart(6)} ${s}`;
  LOG.push(line);
  if (process.env.VERBOSE) console.log(line);
};

class FakeCtx {
  t0 = performance.now();
  state = 'running';
  destination = {};
  get currentTime() {
    return (performance.now() - this.t0) / 1000;
  }
  createBuffer(_c: number, n: number, rate: number) {
    const d = new Float32Array(n);
    return { duration: n / rate, length: n, getChannelData: () => d };
  }
  createBufferSource() {
    const s: any = { buffer: null, onended: null, connect: (x: any) => x };
    s.start = (at = 0) => {
      const ms = (Math.max(0, at - this.currentTime) + (s.buffer?.duration ?? 0)) * 1000;
      s.timer = setTimeout(() => s.onended?.(), ms);
    };
    s.stop = () => {
      clearTimeout(s.timer);
      s.onended?.();
    };
    return s;
  }
  createGain() {
    return { gain: { value: 1, setTargetAtTime() {} }, connect: (x: any) => x };
  }
  createMediaElementSource() {
    return { connect: (x: any) => x };
  }
  decodeAudioData() {
    return Promise.resolve(this.createBuffer(1, 9600, 16000));
  }
  resume() {
    return Promise.resolve();
  }
  close() {}
}

// The recorded mushaf: what was asked to play, and whether it played to its end.
interface Play { label: string; start: number; end: number; at: number; done?: 'ended' | 'stopped'; endAt?: number }
let PLAYS: Play[] = [];
let curLabel = '';
class FakeAudio {
  src = '';
  crossOrigin = '';
  currentTime = 0;
  private l: Record<string, (() => void)[]> = {};
  private timer: any;
  private play_: Play | null = null;
  addEventListener(e: string, f: () => void) {
    (this.l[e] ??= []).push(f);
  }
  removeAttribute() {}
  private fire(e: string) {
    for (const f of this.l[e] ?? []) f();
  }
  play() {
    const m = this.src.match(/#t=([\d.]+)(?:,([\d.]+))?/);
    const start = m ? Number(m[1]) : 0;
    const end = m?.[2] ? Number(m[2]) : start + 90; // a whole surah: 90 s stands for it
    this.currentTime = start;
    this.play_ = { label: curLabel, start, end, at: Date.now() };
    PLAYS.push(this.play_);
    log(`PLAY ${curLabel} [${start.toFixed(1)}–${end.toFixed(1)}s]`);
    this.timer = setInterval(() => {
      this.currentTime += 0.1 * SPEED;
      this.fire('timeupdate');
      if (this.currentTime >= end && this.play_ && !this.play_.done) {
        clearInterval(this.timer);
        this.play_.done = 'ended';
        this.play_.endAt = Date.now();
        log(`PLAY ended ${this.play_.label}`);
        this.fire('ended');
      }
    }, 100);
    return Promise.resolve();
  }
  pause() {
    clearInterval(this.timer);
    if (this.play_ && !this.play_.done) {
      this.play_.done = this.currentTime >= this.play_.end - 0.05 ? 'ended' : 'stopped'; // the app stops it at its end
      this.play_.endAt = Date.now();
      log(`PLAY ${this.play_.done} ${this.play_.label} at ${this.currentTime.toFixed(1)}s`);
    }
    this.fire('pause');
  }
}
g.Audio = FakeAudio;

// ── audio material ──
const RATE = 16000, FRAME = 1600;
const wavPcm = (f: string): Int16Array => {
  const b = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { maxBuffer: 1 << 28 });
  return new Int16Array(b.buffer, b.byteOffset, b.length >> 1);
};
const clip = (id: string) => wavPcm(`${CDIR}clips/${id}.wav`);
const recs = new Map<number, Int16Array>();
const rec = (s: number) => {
  if (!recs.has(s)) {
    const b = readFileSync(`${CDIR}rec/husary-${String(s).padStart(3, '0')}.pcm`);
    recs.set(s, new Int16Array(b.buffer, b.byteOffset, b.length >> 1));
  }
  return recs.get(s)!;
};
const words = (s: number): AyahWords[] => JSON.parse(readFileSync(`${ROOT}client/public/riwayat/warsh/words/mahmoud-husary/${String(s).padStart(3, '0')}.json`, 'utf8'));

/** al-Husary reading ayat from..to of surah s; drop: [ayah, first word (0-based), count] left out (a slip). */
function recitation(s: number, from: number, to: number, drop?: [number, number, number]): Int16Array {
  const ws = words(s);
  const pcm = rec(s);
  const parts: Int16Array[] = [];
  const at = (ms: number) => Math.round((ms / 1000) * RATE);
  for (let a = from; a <= to; a++) {
    const x = ws.find((y) => y.a === a)!;
    const first = x.w.find((w) => w != null)!;
    let lo = Math.max(0, first - 150);
    const hi = x.e;
    if (drop && drop[0] === a) {
      const [, k, n] = drop;
      const cutFrom = x.w[k]! - 60, cutTo = (x.w[k + n] ?? hi) - 60;
      parts.push(pcm.subarray(at(lo), at(cutFrom)));
      lo = cutTo;
    }
    parts.push(pcm.subarray(at(lo), at(hi)));
    parts.push(new Int16Array(RATE * 0.25)); // a short breath between ayat
  }
  const n = parts.reduce((k, p) => k + p.length, 0);
  const out = new Int16Array(n);
  let o = 0;
  for (const p of parts) out.set(p, (o += p.length) - p.length);
  return out;
}

// ── the session ──
interface Ctx {
  S: any;
  queue: Int16Array[];
  tools: { name: string; args: any; at: number }[];
  teacher: { text: string; at: number }[];
  you: { text: string; at: number }[];
  events: { e: string; at: number }[];
  speaking: boolean;
  lastActivity: number;
  stop: boolean;
}

function quran(key: RiwayaKey): MushafData {
  const dir = `${ROOT}client/public/riwayat/${key}/`;
  const j = (f: string, d: any = {}) => (existsSync(dir + f) ? JSON.parse(readFileSync(dir + f, 'utf8')) : d);
  return { key, quran: j('quran.json'), surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: j('to_hafs.json') };
}

async function open(mode?: 'mushaf'): Promise<Ctx> {
  const ctx: Ctx = { S: null, queue: [], tools: [], teacher: [], you: [], events: [], speaking: false, lastActivity: Date.now(), stop: false };
  const mark = () => (ctx.lastActivity = Date.now());
  const ev: any = new Proxy(
    {},
    {
      get: (_, k) => {
        if (k === 'onEvent') return (e: string) => (ctx.events.push({ e, at: Date.now() }), log('ev ' + e), mark());
        if (k === 'onTeacher')
          return (t: string) => {
            ctx.teacher.push({ text: t, at: Date.now() });
            log('TEACHER «' + t + '»');
            mark();
            // a reciter stops at «أعد» (he will read again from the step's start)
            if (/^أعِد|^أعد/.test(t.trim()) && ctx.queue.length) {
              ctx.queue = [];
              log('STOPPED at «أعد»');
            }
          };
        if (k === 'onYou') return (t: string, done: boolean, _m?: string, w?: { t: string; ok: boolean }[]) => done && (ctx.you.push({ text: t, at: Date.now() }), log(`YOU «${t}»${w ? ' [' + w.map((x) => x.t + (x.ok ? '' : '✗')).join(' ') + ']' : ''}`), mark());
        if (k === 'onSpeaking') return (on: boolean) => ((ctx.speaking = on), mark());
        if (k === 'onMushafAudio') return (l: string | null) => ((curLabel = l ?? curLabel), mark());
        if (k === 'onState') return (st: string, d?: string) => log(`state ${st}${d ? ' ' + d : ''}`);
        if (mode !== 'mushaf' && ['onWords', 'onMiss', 'onPlace', 'onShow', 'onPlayWord'].includes(String(k))) return undefined;
        return () => {};
      },
    },
  );
  const deps: any = {
    getToken: async (handle: string | null, riwaya: RiwayaKey) => mintToken(KEY, { riwaya, handle, mode: deps.mode }),
    getListenToken: async () => Promise.reject(new Error('no stop-word connection in this test')),
    mushaf: quran('warsh'),
    switchRiwaya: async (k: RiwayaKey) => quran(k),
    fromHafs: async () => null,
    pastSessions: () => '',
    tafsir: async () => ({ error: 'none in this test' }),
    library: async () => ({ ok: false, error: 'none in this test' }),
    nextExamQuestion: async () => ({ n: 1, title: '', cue: '', question: '', expected: '', ayat: [] }),
    setOption: () => {},
    mode,
  };
  const S: any = new RecitationSession(deps, ev);
  ctx.S = S;
  const onTools = S.onTools.bind(S);
  S.onTools = (calls: any[]) => {
    for (const c of calls) {
      ctx.tools.push({ name: c.name, args: c.args ?? {}, at: Date.now() });
      log(`TOOL ${c.name} ${JSON.stringify(c.args ?? {})}`);
    }
    return onTools(calls);
  };
  S.outCtx = new FakeCtx();
  S.startedAt = S.lastActiveAt = Date.now();
  S.loadWord('aad');
  S.loadWord('subhan');
  await S.connect();
  log('connected');
  // the mic: 100 ms frames in real time, the queue first, else a quiet room
  let next = Date.now();
  const tick = () => {
    if (ctx.stop) return;
    const f = new Float32Array(FRAME);
    const q = ctx.queue[0];
    if (q) {
      const part = q.subarray(0, FRAME);
      for (let i = 0; i < part.length; i++) f[i] = part[i] / 32768;
      ctx.queue[0] = q.subarray(FRAME);
      if (!ctx.queue[0].length) ctx.queue.shift();
      mark();
    } else for (let i = 0; i < FRAME; i++) f[i] = (Math.random() - 0.5) * 0.0006;
    S.onMic(f);
    next += 100;
    setTimeout(tick, Math.max(0, next - Date.now()));
  };
  tick();
  return ctx;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const playing = () => PLAYS.some((p) => !p.done);

/** Speak (queue) audio and wait until it has gone out. */
async function speak(ctx: Ctx, pcm: Int16Array, what: string) {
  log(`SAY ${what} (${(pcm.length / RATE).toFixed(1)}s)`);
  ctx.queue.push(pcm, new Int16Array(RATE * 0.3));
  while (ctx.queue.length) await sleep(100);
}

/** Wait until nothing happens: no playback, the teacher silent, no event for `quiet` ms (at most `max`). */
async function settle(ctx: Ctx, quiet = 3500, max = 30000) {
  const t = Date.now();
  while (Date.now() - t < max) {
    if (!playing() && !ctx.speaking && Date.now() - ctx.lastActivity >= quiet) return true;
    await sleep(200);
  }
  return false;
}

/** The next playback that starts after `since`, waited for up to `max` ms; then its end. */
async function nextPlay(since: number, max = 20000): Promise<Play | null> {
  const t = Date.now();
  while (Date.now() - t < max) {
    const p = PLAYS.find((x) => x.at > since);
    if (p) {
      while (!p.done) await sleep(100);
      return p;
    }
    await sleep(200);
  }
  return null;
}

/** «العيون الكوشي · سورة الملك 1–3 «…»» → [1, 3] */
const rangeOf = (label: string): [number, number] | null => {
  const m = label.match(/سورة [^\d]+ (\d+)(?:–(\d+))?/);
  return m ? [Number(m[1]), Number(m[2] ?? m[1])] : null;
};
const redos = (ctx: Ctx, since = 0) => ctx.teacher.filter((t) => t.at > since && /^أعِد|^أعد/.test(t.text.trim())).length;

// ── the cases ──
type Result = Record<string, unknown>;
type Case = (ctx: Ctx) => Promise<Result>;

/** He asks to be taught a passage chunk by chunk; he repeats each chunk after it plays: the first time right, the
 *  second chunk first with words left out (a «أعد» is due, and no move on), then right. */
const talqin = (req: string, s: number, size: number, chunks = 3): Case => async (ctx) => {
  await speak(ctx, clip(req), req);
  const seen: string[] = [];
  let since = 0;
  let falseRedo = 0, missedRedo = 0, movedOnWrong = 0, stalls = 0;
  let expectFrom = 1;
  for (let i = 0; i < chunks; i++) {
    const p = await nextPlay(since, 20000);
    if (!p) {
      stalls++;
      seen.push('—');
      log(`STALL: no playback for chunk ${i + 1}`);
      break;
    }
    const r = rangeOf(p.label);
    seen.push(r ? `${r[0]}–${r[1]}` : p.label);
    if (!r) break;
    await sleep(1200);
    // a playback may follow at once (several asked): let it come
    if (PLAYS.some((x) => x.at > p.at)) {
      since = p.at;
      i--;
      continue;
    }
    const [a, b] = r;
    expectFrom = b + 1;
    if (i === 1) {
      const t = Date.now();
      const ws = words(s).find((x) => x.a === b)!;
      const k = Math.max(1, Math.floor(ws.w.length / 2) - 1);
      await speak(ctx, recitation(s, a, b, [b, k, Math.min(2, ws.w.length - k - 1)]), `${s}:${a}–${b} WRONG (2 words of ${b} left out)`);
      await settle(ctx, 3500, 15000);
      if (!redos(ctx, t)) missedRedo++;
      if (PLAYS.some((x) => x.at > t)) {
        const q = PLAYS.find((x) => x.at > t)!;
        const rr = rangeOf(q.label);
        log(`after the wrong reading: played ${q.label}`);
        if (rr && rr[0] > b) {
          // the app went on after the wrong reading (the teacher said no «أعد»): that step is his next one
          movedOnWrong++;
          since = q.at - 1;
          continue;
        }
      }
    }
    const t = Date.now();
    since = t;
    // read right; a (false) «أعد» stops him, and he reads the step again from its start (twice at most)
    for (let k = 0; k < 3; k++) {
      const t1 = Date.now();
      await speak(ctx, recitation(s, a, b), `${s}:${a}–${b} right${k ? ' again' : ''}`);
      await settle(ctx, 2500, 6000);
      const n = redos(ctx, t1);
      falseRedo += n;
      if (!n || PLAYS.some((x) => x.at > t)) break;
    }
  }
  await settle(ctx, 3000, 15000);
  await speak(ctx, clip('F8'), 'F8 يكفي');
  await settle(ctx, 3000, 15000);
  const want = Array.from({ length: chunks }, (_, i) => `${1 + i * size}–${(i + 1) * size}`.replace(/^(\d+)–\1$/, '$1–$1'));
  return { seen, want, falseRedo, missedRedo, movedOnWrong, stalls, firstTool: ctx.tools[0]?.name, firstArgs: ctx.tools[0]?.args };
};

/** He asks for a passage N times: count the playbacks of it, and whether each played to its end. */
const times = (req: string, want: string, n: number): Case => async (ctx) => {
  await speak(ctx, clip(req), req);
  const t = Date.now();
  // wait for the playbacks to stop coming
  let last = t;
  while (Date.now() - last < 25000 && Date.now() - t < 240000) {
    await sleep(500);
    const lp = PLAYS.at(-1);
    if (playing() || (lp && lp.endAt && lp.endAt > last) || ctx.speaking) last = Math.max(last, lp?.endAt ?? 0, ctx.speaking ? Date.now() : 0);
  }
  const plays = PLAYS.map((p) => `${rangeOf(p.label)?.join('–') ?? p.label}${p.done === 'stopped' ? ' (cut)' : ''}`);
  const full = PLAYS.filter((p) => p.done === 'ended' && rangeOf(p.label)?.join('–') === want).length;
  return { plays, want: `${want} ×${n}`, full, ok: full === n && PLAYS.length === n, tools: ctx.tools.map((x) => `${x.name} ${JSON.stringify(x.args)}`) };
};

/** One request, one playback expected. */
const once = (req: string, want: string): Case => async (ctx) => {
  await speak(ctx, clip(req), req);
  await nextPlay(0, 15000);
  await settle(ctx, 4000, 20000);
  const plays = PLAYS.map((p) => `${rangeOf(p.label)?.join('–') ?? p.label}${p.done === 'stopped' ? ' (cut)' : ''}`);
  return { plays, want, ok: plays.length === 1 && plays[0] === want, tools: ctx.tools.map((x) => `${x.name} ${JSON.stringify(x.args)}`), said: ctx.teacher.map((x) => x.text) };
};

/** Requests that only set something: which tool, which value. */
const settings: Case = async (ctx) => {
  const out: Record<string, string> = {};
  for (const [id, what] of [['F11', 'screen=mushaf'], ['F12', 'screen=talk'], ['F13', 'riwaya=qaloon']]) {
    const n = ctx.tools.length;
    await speak(ctx, clip(id), id + ' ' + what);
    await settle(ctx, 6000, 15000);
    out[id] = ctx.tools.slice(n).map((x) => `${x.name} ${JSON.stringify(x.args)}`).join(' ; ') || '—';
  }
  return { want: 'F11 set_option screen=mushaf; F12 set_option screen=talk; F13 set_riwaya qaloon', got: out, said: ctx.teacher.map((x) => x.text) };
};

/** The user's own session 11-03 16:06: «شغّل الآيات من الأولى إلى الثالثة من سورة الفتح», his reading of 1–3,
 *  then «شغّل الثلاث آيات التي بعدها». */
const realFath: Case = async (ctx) => {
  await speak(ctx, clip('U2'), 'U2');
  const p1 = await nextPlay(0, 15000);
  await settle(ctx, 2500, 10000);
  const t = Date.now();
  await speak(ctx, clip('UFath1-3'), 'his own reading of 48:1–3');
  await settle(ctx, 3000, 15000);
  const fr = redos(ctx, t);
  const t2 = Date.now();
  await speak(ctx, clip('U3'), 'U3');
  const p2 = await nextPlay(t2, 15000);
  await settle(ctx, 3000, 10000);
  const got = [p1, p2].map((p) => (p ? rangeOf(p.label)?.join('–') ?? p.label : '—'));
  return { want: ['1–3', '4–6'], got, falseRedo: fr, said: ctx.teacher.map((x) => x.text), you: ctx.you.map((x) => x.text) };
};

/** Mushaf mode: the page is open; «اقرأ لي من أول الصفحة». */
const pageStart = (req: string): Case => async (ctx) => {
  const m = ctx.S.deps.mushaf as MushafData;
  const at = m.quran.find((x) => x.s === 67 && x.a === 13)!; // page of 67:13
  const first = m.quran.find((x) => x.p === at.p)!;
  ctx.S.openAt(first.id, first.p);
  await sleep(1500);
  await speak(ctx, recitation(67, first.a, first.a + 1), `67:${first.a}–${first.a + 1} right (he reads on the page)`);
  await settle(ctx, 3000, 10000);
  const t = Date.now();
  await speak(ctx, clip(req), req);
  const p = await nextPlay(t, 15000);
  await settle(ctx, 3000, 15000);
  return { page: first.p, want: `${first.a}–…`, got: p ? rangeOf(p.label)?.join('–') ?? p.label : '—', tools: ctx.tools.map((x) => `${x.name} ${JSON.stringify(x.args)}`) };
};

const CASES: Record<string, { run: Case; mode?: 'mushaf' }> = {
  talqin_F1: { run: talqin('F1', 67, 3) }, // حفّظني ثلاث آيات ثلاث آيات من سورة الملك
  talqin_D1: { run: talqin('D1', 67, 3) }, // حفّظني سورة الملك، تلاتة د الآيات تلاتة د الآيات
  talqin_U1: { run: talqin('U1', 24, 3) }, // the user: أريد أن أحفظ سورة النور… ثلاث آيات في كل مرة، فشغّل الآن المقطع الأول
  talqin_F15: { run: talqin('F15', 78, 1) }, // حفّظني سورة النبأ آيةً آية
  times_F2: { run: times('F2', '1–3', 5) }, // أقرئني ثلاث آيات من أول سورة الملك خمس مرات
  times_D2: { run: times('D2', '1–3', 5) }, // قرا ليا تلاتة د الآيات من اللول ديال سورة الملك خمسة د المرات
  times_F5: { run: times('F5', '10–10', 2) }, // أسمعني الآية العاشرة من سورة الملك مرتين
  times_F16: { run: times('F16', '1–5', 3) }, // شغّل خمس آيات من أول سورة النبأ ثلاث مرات
  count_F3: { run: once('F3', '1–3') }, // اتلُ ثلاث آيات من سورة الشعراء
  count_U4: { run: once('U4', '1–3') }, // the user 11-08 23:04: اتلُ ثلاث آيات من سورة الشعراء
  range_F4: { run: once('F4', '15–20') }, // اقرأ لي سورة الملك من الآية الخامسة عشرة إلى الآية العشرين
  range_D8: { run: once('D8', '20–25') }, // شغّل ليا سورة النبأ من الآية عشرين حتى للخمسة وعشرين
  settings: { run: settings },
  real_fath: { run: realFath },
  page_F9: { run: pageStart('F9'), mode: 'mushaf' },
};

async function main() {
  const name = process.argv[2];
  const runs = Number(process.argv[3] || 1);
  const c = CASES[name];
  if (!c) throw new Error('cases: ' + Object.keys(CASES).join(', '));
  mkdirSync(CDIR + 'logs', { recursive: true });
  for (let r = 1; r <= runs; r++) {
    T0 = Date.now();
    LOG = [];
    PLAYS = [];
    curLabel = '';
    const tag = process.env.TAG || 'base';
    let res: Result;
    let ctx: Ctx | null = null;
    try {
      ctx = await open(c.mode);
      res = await c.run(ctx);
    } catch (e) {
      res = { error: String(e) };
    }
    if (ctx) {
      ctx.stop = true;
      try {
        ctx.S.stop();
      } catch {}
    }
    const out = { case: name, tag, run: r, at: new Date().toISOString(), ...res };
    console.log(JSON.stringify(out));
    appendFileSync(CDIR + 'results.jsonl', JSON.stringify(out) + '\n');
    writeFileSync(`${CDIR}logs/${name}-${tag}-${r}-${Date.now()}.log`, LOG.join('\n') + '\n');
    await sleep(4000);
  }
  process.exit(0);
}
main();
