// The teacher that hears him and never answers (12-08 10:23, S2 bug B; archive/campaign-2026-12-15/FI.md). For 31
// minutes (1685 → 3553 s) his words were written and followed, 445 stretches were cut and no generation ended at all,
// through three handovers and a reconnect that resumed the same context: every slip went without «أعِد». The deaf
// check did not fire: words came back. Checked here with a fake clock and a fake Gemini Live that acknowledges every
// stretch and writes his words, and answers nothing (`mute`):
//  1. it is noticed: after MUTE_CUTS stretches of his words over two minutes with no generation, the next quiet moment hands
//     over into a NEW context (no resumption handle), and the context note goes with it;
//  2. a new context that answers ends it: no more new contexts while answers come;
//  3. a new context that is mute too: twice at most, then said once and left;
//  4. nothing changes while the teacher answers, even rarely (one stretch in sixteen): no new context, no extra hold;
//  5. stretches with no word written (the deaf check's case) do not count; nor does salat.
//  6. right recitation left unanswered (nothing to say) never arms it: only a likely slip unanswered does (RV 12-15 #1b);
//  7. armed, then he is answered before the handover: no new context, the connection's age given back (RV 12-15 #1a).
// Build: client/node_modules/.bin/esbuild test/mute_teacher_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/mt.mjs
// Run:   node /tmp/hw/mt.mjs   (from the repo root; exit 1 on a failure)
// Build: client/node_modules/.bin/esbuild test/reconnect_dead.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/rd.mjs
// Run:   node /tmp/hw/rd.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as norm } from '../client/src/utils/arabic';

// ── fake clock ──────────────────────────────────────────────────────────
const T0 = 1_000_000;
let now = T0;
let tid = 0;
const timers = new Map<number, { at: number; fn: () => void; every?: number }>();
let late = 0; // every timer fires this many ms late, as a browser's do (§12)
const realImmediate = setImmediate;
const g = globalThis as any;
g.setTimeout = (fn: () => void, ms = 0) => (timers.set(++tid, { at: now + Math.max(0, ms) + late, fn }), tid);
g.clearTimeout = (id: number) => void timers.delete(id);
g.setInterval = (fn: () => void, ms = 0) => (timers.set(++tid, { at: now + Math.max(1, ms), fn, every: Math.max(1, ms) }), tid);
g.clearInterval = g.clearTimeout;
Date.now = () => now;
const flush = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => realImmediate(r));
};
async function advance(ms: number) {
  const end = now + ms;
  for (;;) {
    await flush();
    let next: [number, { at: number; fn: () => void; every?: number }] | null = null;
    for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at || (e[1].at === next[1].at && e[0] < next[0]))) next = e;
    if (!next) break;
    if (next[1].every) next[1].at += next[1].every;
    else timers.delete(next[0]);
    now = Math.max(now, next[1].every ? next[1].at - next[1].every : next[1].at);
    next[1].fn();
  }
  now = end;
  await flush();
}

// ── fake page ───────────────────────────────────────────────────────────
const listeners = new Set<() => void>();
const doc = {
  visibilityState: 'visible' as 'visible' | 'hidden',
  addEventListener: (_t: string, f: () => void) => void listeners.add(f),
  removeEventListener: (_t: string, f: () => void) => void listeners.delete(f),
};
g.document = doc;
function page(state: 'visible' | 'hidden') {
  doc.visibilityState = state;
  for (const f of [...listeners]) f();
}

// ── fake Gemini Live ────────────────────────────────────────────────────
// net.down: the token request fails at once («Failed to fetch», a phone's hidden page) and a socket never opens.
// net.refuse: the setup is refused with this reason. answer: what the server does with a stretch (activityEnd).
// mute: the stretch is acknowledged and his words written, and no generation ever ends (12-08 10:23, 1685-3553 s)
type Answer = 'words' | 'gen' | 'ack' | 'none' | 'mute';
// net.hang: the token request never answers (a network that is there and carries nothing): the try runs to its timeout.
// net.heldUntil: Google still holds the handle's session for the old socket until then: a setup with a handle is refused
// «already connected», one without is not (as live: R7 2026-12-15).
const net = { down: false, hang: false, refuse: '' as string, heldUntil: 0, answer: 'words' as Answer, text: 'بسم الله الرحمن الرحيم' };
const HELD = 'BidiGenerateContent session is already connected to an existing client';
let tokens: { handle: string | null; at: number }[] = [];
let sockets: FakeWS[] = [];

class FakeWS {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = 0;
  bufferedAmount = 0;
  binaryType = '';
  sent: any[] = [];
  onopen: any = null;
  onmessage: any = null;
  onerror: any = null;
  onclose: any = null;
  n = sockets.length;
  constructor(public url: string) {
    sockets.push(this);
    setTimeout(() => {
      if (this.readyState !== 0) return;
      if (net.down) {
        this.readyState = 3;
        this.onerror?.();
        this.onclose?.({ code: 1006, reason: '' });
        return;
      }
      this.readyState = 1;
      this.onopen?.();
    }, 50);
  }
  send(x: string) {
    if (this.readyState !== 1) return;
    const m = JSON.parse(x);
    this.sent.push(m);
    if (m.setup) {
      setTimeout(() => {
        if (net.refuse) return this.drop(1008, net.refuse);
        if (now < net.heldUntil && tokens[Number(/access_token=T(\d+)/.exec(this.url)?.[1])]?.handle) return this.drop(1008, HELD);
        this.msg({ setupComplete: {} });
        this.msg({ sessionResumptionUpdate: { resumable: true, newHandle: 'H' + this.n } });
      }, 50);
    }
    if (m.realtimeInput?.activityEnd && net.answer !== 'none') {
      const how = net.answer, text = net.text;
      setTimeout(() => this.msg({ voiceActivity: { type: 'ACTIVITY_END' } }), 100);
      if (how === 'words' || how === 'mute') setTimeout(() => this.msg({ serverContent: { inputTranscription: { text } } }), 300);
      if (how !== 'ack' && how !== 'mute') setTimeout(() => (this.msg({ serverContent: { generationComplete: true } }), this.msg({ serverContent: { turnComplete: true } })), 600);
    }
  }
  close() {
    if (this.readyState >= 2) return;
    this.readyState = 3;
    setTimeout(() => this.onclose?.({ code: 1000, reason: '' }), 0);
  }
  msg(o: unknown) {
    if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(o) });
  }
  /** The server (or the network) ends the connection. */
  drop(code: number, reason = '') {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
  audio() {
    return this.sent.filter((m) => m.realtimeInput?.audio).length;
  }
}
g.WebSocket = FakeWS;
g.fetch = async () => ({ ok: false, status: 404 }); // nothing here goes to the network (the fath's recording, the words)

const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const mushaf = { key: 'warsh', quran, surahs, diffs: {}, toHafs: {} };
const wordsOf = (s: number, a: number) => norm(quran.find((x) => x.s === s && x.a === a).c).split(' ').filter(Boolean);

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const sec = (ms: number) => Math.round(ms / 100) / 10;

function make() {
  tokens = [];
  sockets = [];
  timers.clear();
  listeners.clear();
  now = T0;
  doc.visibilityState = 'visible';
  Object.assign(net, { down: false, hang: false, refuse: '', heldUntil: 0, answer: 'words', text: 'بسم الله الرحمن الرحيم' });
  slipEvery = 8;
  late = 0;
  const log: { t: number; e: string }[] = [], states: string[] = [];
  const ev: any = new Proxy(
    {
      onEvent: (e: string) => log.push({ t: sec(now - T0), e }),
      onState: (s: string, d?: string) => states.push(s === 'closed' && d ? `closed: ${d}` : s),
    },
    { get: (t: any, k) => t[k] ?? (() => {}) },
  );
  const deps: any = {
    mushaf,
    getToken: async (handle: string | null) => {
      tokens.push({ handle, at: now });
      return { token: 'T' + (tokens.length - 1), model: 'models/gemini-3.8-live' };
    },
    switchRiwaya: async () => mushaf,
    fromHafs: async () => null,
    pastSessions: () => '',
    setOption: () => {},
  };
  const s: any = new RecitationSession(deps, ev);
  s.stopped = false;
  s.lastActiveAt = s.startedAt = now;
  s.prefetchFath = () => {};
  doc.addEventListener('visibilitychange', s.onVisible);
  const events = (rx: RegExp) => log.filter((x) => rx.test(x.e)).map((x) => `${x.t}s ${x.e}`);
  return { s, log, states, events };
}
type Made = ReturnType<typeof make>;

async function begin(m: Made) {
  const p = m.s.connect();
  await advance(300);
  await p;
  m.s.tracker.setRange(rangeFrom(quran, 35, 12), false, {});
  m.s.reciting = true;
  m.s.lastRecitedAt = now;
  m.s.current = { s: 35, a: 12 };
}

const silent = () => new Float32Array(1600);
const tone = () => Float32Array.from({ length: 1600 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 200 * i) / 16000));
async function mic(s: any, ms: number, f = silent) {
  for (let i = 0; i < ms / 100; i++) {
    s.onMic(f());
    await advance(100);
  }
}
/** He recites for `ms`, then pauses (a stretch is cut, and the turn is reopened before he goes on). */
async function stretch(s: any, ms: number) {
  await mic(s, ms, tone);
  await mic(s, 2500);
}
const fresh = () => tokens.filter((t, i) => i > 0 && t.handle === null).length;
const handovers = (m: Made) => m.events(/^handover after/).length;
// what the fake server writes of each stretch: the words of Fatir 12-14 in turn (the 12-08 stretch's own surah)
const lines = [12, 13, 14].flatMap((a) => { const w = wordsOf(35, a); const out: string[] = []; for (let i = 0; i < w.length; i += 5) out.push(w.slice(i, i + 5).join(' ')); return out; });
let li = 0;
// a slip in a stretch (RV 12-15 #1b: only an unanswered likely slip arms the watchdog): two words of the five passed over
const slipped = (x: string) => { const w = x.split(' '); return w.length >= 5 ? [w[0], ...w.slice(3)].join(' ') : x; };
// which mute stretches carry a slip: by default one in eight (12-08: «every slip went without «أعِد»»)
let slipEvery = 8;
async function recite(m: Made, n: number, answer: (i: number) => Answer = () => net.answer) {
  for (let i = 0; i < n && !m.s.stopped; i++) {
    const text = lines[li++ % lines.length];
    net.answer = answer(i);
    net.text = net.answer === 'mute' && slipEvery && i % slipEvery === slipEvery - 1 ? slipped(text) : text;
    await stretch(m.s, 3000);
  }
}
const run = async (name: string, f: () => Promise<void>) => {
  console.log(`\n## ${name}`);
  try {
    await f();
  } catch (e) {
    check(`${name}: ran to its end`, false, String((e as Error)?.stack || e).slice(0, 400));
  }
};

await run('1. the mute teacher is noticed: a new context with the place note', async () => {
  const m = make();
  await begin(m);
  await recite(m, 3, () => 'words'); // answered: the teacher is there
  const k = tokens.length;
  await recite(m, 32, () => 'mute'); // 32 stretches of 5.5 s: 176 s of his words, no generation
  check('a new context (no handle) within 32 mute stretches', fresh() === 1, { tokens: tokens.slice(k).map((t) => t.handle), ev: m.events(/new context|no generation/) });
  check('said in the events', m.events(/^no generation for \d+ stretches/).length === 1, m.events(/no generation/));
  const at = m.log.find((x) => /^no generation for/.test(x.e))?.t ?? 0;
  check('not before two minutes of mute stretches', at >= 16.5 + 120, at); // (the third answered stretch ends at 16.5 s)
  const note = sockets.slice(1).flatMap((w) => w.sent).filter((x) => x.realtimeInput?.text).map((x) => x.realtimeInput.text).join(' | ');
  check('the new context is told the place (contextNote)', /فاطر|فَاطِر/.test(note), note.slice(0, 160));
  check('the session goes on (not stopped, connected)', !m.s.stopped && m.s.ready === true, m.states.slice(-3));
});

await run('2. the new context answers: nothing more', async () => {
  const m = make();
  await begin(m);
  await recite(m, 2, () => 'words');
  await recite(m, 30, () => 'mute');
  const k = fresh();
  await recite(m, 30, () => 'words'); // the new context answers every stretch
  check('one new context, then none while answers come', k === 1 && fresh() === 1, { k, fresh: fresh(), ev: m.events(/new context|no generation/) });
});

await run('3. new contexts mute too: twice at most, then said once and left', async () => {
  const m = make();
  await begin(m);
  await recite(m, 2, () => 'words');
  await recite(m, 110, () => 'mute'); // ~10 min mute, whatever the context
  check('two new contexts, no more', fresh() === 2, { fresh: fresh(), ev: m.events(/new context|no generation/) });
  check('the give-up said once', m.events(/^no generation in 2 new contexts/).length === 1, m.events(/no generation in/));
  check('the session goes on', !m.s.stopped && m.s.ready === true, m.states.slice(-3));
});

await run('4. an answering teacher, even a rare one, is left alone', async () => {
  const m = make();
  await begin(m);
  await recite(m, 60, () => 'words'); // every stretch answered
  check('every stretch answered: no new context', fresh() === 0 && !m.events(/no generation/).length, m.events(/new context|no generation/));
  const m2 = make();
  await begin(m2);
  await recite(m2, 100, (i) => (i % 16 === 15 ? 'words' : 'mute')); // one answer in sixteen stretches (88 s apart)
  check('one answer in sixteen stretches: no new context', fresh() === 0 && !m2.events(/no generation/).length, m2.events(/new context|no generation/));
});

await run('5. no word written (the deaf check\'s case), and salat, do not count', async () => {
  const m = make();
  await begin(m);
  await recite(m, 2, () => 'words');
  await recite(m, 40, () => 'ack'); // acknowledged, nothing written, nothing answered
  check('unwritten stretches: no mute-teacher new context', !m.events(/no generation for/).length, m.events(/no generation|new context|reconnect/).slice(0, 4));
  const m2 = make();
  await begin(m2);
  m2.s.praying = true;
  await recite(m2, 2, () => 'words');
  await recite(m2, 40, () => 'mute');
  check('in salat: left alone', !m2.events(/no generation for/).length && fresh() === 0, m2.events(/no generation|new context/));
});

await run('6. right recitation the teacher rightly leaves unanswered: never a new context (RV 12-15 #1b)', async () => {
  const m = make();
  await begin(m);
  await recite(m, 2, () => 'words');
  slipEvery = 0; // every stretch read as printed: nothing for the teacher to say
  await recite(m, 60, () => 'mute'); // 5.5 min of right recitation, no generation
  check('clean recitation, 60 mute stretches: no new context', fresh() === 0 && !m.events(/no generation for/).length, m.events(/new context|no generation/));
  const m2 = make();
  await begin(m2);
  await recite(m2, 2, () => 'words');
  // one word dropped per stretch now and then (the transcription's usual kind): not a likely slip
  const one = (x: string) => x.split(' ').filter((_, j) => j !== 2).join(' ');
  for (let i = 0; i < 40; i++) {
    const text = lines[li++ % lines.length];
    net.answer = 'mute';
    net.text = i % 10 === 5 ? one(text) : text;
    await stretch(m2.s, 3000);
  }
  check('one word dropped now and then: no new context', fresh() === 0 && !m2.events(/no generation for/).length, m2.events(/new context|no generation/));
});

await run('7. armed, then answered before the handover: the working context is kept (RV 12-15 #1a)', async () => {
  const m = make();
  await begin(m);
  await recite(m, 2, () => 'words');
  const born = m.s.connectedAt;
  // the cut that arms it gets a real answer (its words, then a generation): as a «أعِد» on the slip would be
  const orig = m.s.muteCheck.bind(m.s);
  let armedAt = -1;
  m.s.muteCheck = (t: number) => {
    const was = m.s.freshWhy;
    orig(t);
    if (!was && m.s.freshWhy && armedAt < 0) {
      armedAt = t;
      net.answer = 'words';
    }
  };
  await recite(m, 30, () => 'mute');
  check('it armed', armedAt > 0, m.events(/no generation|answered/));
  check('answered: said in the events', m.events(/^answered: no new context after all/).length === 1, m.events(/no generation|answered|new context/));
  check('no new context, no handover from it', fresh() === 0 && !m.events(/^new context/).length, { fresh: fresh(), ev: m.events(/new context|handover/) });
  check('its connection time given back', m.s.connectedAt === born && m.s.freshWhy === '', { born, now: m.s.connectedAt, why: m.s.freshWhy });
});

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
