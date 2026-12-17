// The session that went deaf for ten minutes (2026-11-10 12:41, Chrome on the laptop, the tab in the background;
// archive/campaign-2026-11-10/R1-reconnect.md). Two faults in a row:
// - 565 s: «reconnect: no reply in 16s with voice» on a connection that had answered 16 s earlier (a tool call and two
//   generation ends at 548–549 s; then the recording of 26:72 played, the mic kept from Gemini, and the cut of his one
//   stretch after it tripped the 15 s limit): the deaf check counted stretches the connection had since answered;
// - the reconnect then never tried: the page was hidden, and the loop waited for it to be shown (the 11-07 rule, made
//   for a phone's hidden page, which has no network). A desktop tab in the background runs: mic, timers and network.
//   After 600 s hidden it ended the session; the mic was held all that time and the screen said «لحظة، أستأنف الجلسة…».
// What holds now, each checked below with a fake clock, a fake socket and a fake page:
//  1. the deaf check counts only stretches cut since the connection last answered, on that connection, and reconnects
//     twice at most (the second time in a new context) while nothing answers;
//  2. a drop on a hidden page is reconnected at once when the network is there (desktop);
//  3. where it is not (a phone's hidden page: «Failed to fetch»), the tries go on, bounded: the quick ones for a minute,
//     then one every 30 s, and at once when the page is shown again;
//  4. a session that cannot recover ends, says so (Arabic, short) and lets the mic go: 60 s shown, 10 min hidden;
//  5. while it tries, from the fourth second on, the screen is told the teacher does not hear him (state `lost`);
//  6. a page shown again re-checks the socket (closed without a close event; nothing trying), and a page that slept
//     (no mic frame for 15 s: a frozen phone, a suspended laptop) reconnects instead of waiting for the close event;
//  7. «not connected and nothing trying» never lasts: the mic's frames restart the reconnect;
//  8. an attempt overtaken by another is not reported as reconnected;
//  9. what he recited meanwhile: the last 75 s are sent when the connection is back, the rest is counted in the events
//     (it is in the owner's recording), and a jump over it is doubted, not corrected.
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
type Answer = 'words' | 'gen' | 'ack' | 'none';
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
      if (how === 'words') setTimeout(() => this.msg({ serverContent: { inputTranscription: { text } } }), 300);
      if (how !== 'ack') setTimeout(() => (this.msg({ serverContent: { generationComplete: true } }), this.msg({ serverContent: { turnComplete: true } })), 600);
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

// ── the session under test ──────────────────────────────────────────────
function make() {
  tokens = [];
  sockets = [];
  timers.clear();
  listeners.clear();
  now = T0;
  doc.visibilityState = 'visible';
  Object.assign(net, { down: false, hang: false, refuse: '', heldUntil: 0, answer: 'words', text: 'بسم الله الرحمن الرحيم' });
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
      if (net.down) throw new TypeError('Failed to fetch');
      if (net.hang) return new Promise(() => {});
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
  doc.addEventListener('visibilitychange', s.onVisible); // start() does it (it needs the browser's audio)
  const events = (rx: RegExp) => log.filter((x) => rx.test(x.e)).map((x) => `${x.t}s ${x.e}`);
  return { s, log, states, events };
}
type Made = ReturnType<typeof make>;

/** The first connection, as start() makes it, then a place and a first stretch heard. */
async function begin(m: Made) {
  const p = m.s.connect();
  await advance(300);
  await p;
  m.s.tracker.setRange(rangeFrom(quran, 26, 69), false, {});
  m.s.reciting = true;
  m.s.lastRecitedAt = now;
  m.s.current = { s: 26, a: 69 };
}

const silent = () => new Float32Array(1600);
const tone = () => Float32Array.from({ length: 1600 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 200 * i) / 16000));
/** 100 ms frames, as the mic's worklet posts them. */
async function mic(s: any, ms: number, f = silent) {
  for (let i = 0; i < ms / 100; i++) {
    s.onMic(f());
    await advance(100);
  }
}
/** He recites for `ms`, then pauses 0.5 s (a stretch is cut). The frames are spoken ones as long as the mic counts. */
async function stretch(s: any, ms: number) {
  await mic(s, ms, tone);
  await mic(s, 500);
}
/** He goes on reciting (stretches of 4 s) until `until()` or `maxMs`. */
async function recite(s: any, maxMs: number, until: () => boolean = () => false) {
  const end = now + maxMs;
  while (now < end && !until() && !s.stopped) await stretch(s, Math.min(4000, end - now));
}
const last = () => sockets[sockets.length - 1];
const up = (s: any) => s.ready === true && last()?.readyState === 1;

const run = async (name: string, f: () => Promise<void>) => {
  console.log(`\n## ${name}`);
  try {
    await f();
  } catch (e) {
    check(`${name}: ran to its end`, false, String((e as Error)?.stack || e).slice(0, 400));
  }
};

// ── 1. the 12:41 chain ──────────────────────────────────────────────────
await run('1. 12:41 replayed: an answered connection, a recording, one stretch, the tab in the background', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  net.text = wordsOf(26, 69).join(' ');
  await stretch(s, 3000); // heard and written
  await advance(1500);
  page('hidden'); // 539 s
  net.answer = 'ack';
  await stretch(s, 3000); // 536 s: his quiet repetition, nothing written, no generation
  await advance(1500);
  net.answer = 'gen';
  await stretch(s, 3000); // 547 s: nothing written, but the teacher answered (548 s the tool call, 549 s two generation ends)
  await advance(1500);
  const answeredAt = s.lastAliveAt;
  s.mushafAudio = {}; // 549 s: the recording of 26:72 plays, the mic is kept from Gemini
  await mic(s, 7000);
  s.mushafAudio = null;
  net.answer = 'none'; // (what the server would say to the next stretch never got its chance)
  s.micFrames = 1; // (the 30 s «mic max» line must not fall inside the stretch: it resets the level the check reads)
  await mic(s, 7000, tone); // he repeats the ayah: one stretch
  await mic(s, 300); // 565 s: its cut, 16 s after the last answer
  const sinceAnswer = sec(now - answeredAt);
  const false1 = m.events(/^reconnect: no reply/);
  check('one stretch cut 16 s after the teacher last answered: the connection is not called deaf', false1.length === 0, { sinceAnswer, reconnect: false1 });
  // what followed on 11-10: he recited on for ten minutes
  const from = now;
  net.answer = 'words';
  net.text = wordsOf(26, 70).join(' ');
  await recite(s, 630_000, () => s.stopped);
  const deaf = m.events(/^reconnect/);
  const ended = m.states.find((x) => x.startsWith('closed: '));
  console.log(`     facts: ${JSON.stringify({ reconnectEvents: deaf.slice(0, 4), tokensAsked: tokens.length, state: m.states.at(-1), endedAfterS: s.stopped ? sec(now - from) : null })}`);
  check('…and he is heard for the ten minutes that follow (11-10: held 600 s, then ended)', !s.stopped && !ended && up(s) && m.events(/^cut /).length > 100 && s.cutsUnheard < 3, { stopped: s.stopped, ended, cutsUnheard: s.cutsUnheard });
  // the check itself still works: three stretches cut after the last answer, none answered, 15 s
  net.answer = 'ack';
  const before = m.events(/^reconnect: no reply/).length;
  await recite(s, 40_000, () => m.events(/^reconnect: no reply/).length > before);
  const dead = m.events(/^reconnect: no reply/);
  check('a connection that only acknowledges turns is still reconnected (three unanswered stretches, 15 s)', dead.length === before + 1, dead);
  net.answer = 'words';
  await recite(s, 8000);
  check('…while hidden, at once', up(s) && m.events(/^reconnected/).length >= 1, m.events(/^reconnect/).slice(-3));
});

await run('1b. a new connection has its own deaf-check window (live on the 11-10 build: «reconnected in 1.6s», then «no reply in 54s»)', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  net.text = wordsOf(26, 69).join(' ');
  await stretch(s, 3000);
  await advance(1500);
  net.answer = 'ack'; // two stretches nothing is written of
  await stretch(s, 3000);
  await stretch(s, 3000);
  net.down = true;
  last().drop(1006);
  await mic(s, 30_000, tone); // he recites through a 30 s outage
  net.down = false;
  net.answer = 'none';
  s.micFrames = 1;
  await mic(s, 4000, tone); // reconnected (the try at 31 s); his next stretch…
  await mic(s, 500); // …is cut before anything could answer it
  check('reconnected once, and the first stretch cut on the new connection does not call it deaf', m.events(/^reconnected/).length === 1 && m.events(/^reconnect: no reply/).length === 0 && up(s), m.events(/^reconnect/).slice(-3));
});

await run('1c. a voice nothing is written of and a teacher with nothing to say: two reconnects, not a session ended', async () => {
  const m = make();
  const { s } = m;
  const links: string[] = [];
  s.ev.onLink = (l: string) => links.push(l);
  await begin(m);
  net.text = wordsOf(26, 69).join(' ');
  await stretch(s, 3000);
  await advance(1500);
  net.answer = 'ack'; // from here every turn is acknowledged and nothing else comes back
  await recite(s, 120_000, () => s.stopped); // (under the idle rule's three minutes, which ends such a session anyway)
  const deaf = m.events(/^reconnect: no reply/);
  check('reconnected twice, the second time in a new context, and no third time', deaf.length === 2 && /new context/.test(deaf[1]) && !/new context/.test(deaf[0]) && m.events(/^no reply in \d+s after 2 reconnects/).length === 1, { deaf, said: m.events(/^no reply in/) });
  check('…the session goes on (it ended at the fifth as «dropping again and again») and the ring says «unheard»', !s.stopped && up(s) && !m.states.some((x) => x.startsWith('closed')) && links.at(-1) === 'unheard', { stopped: s.stopped, states: m.states.slice(-2), link: links.at(-1) });
  net.answer = 'words';
  await recite(s, 10_000);
  net.answer = 'ack';
  await recite(s, 60_000, () => m.events(/^reconnect: no reply/).length > 2);
  check('…and once it has answered again, the count starts anew', m.events(/^reconnect: no reply/).length === 3 && !/new context/.test(m.events(/^reconnect: no reply/)[2]), m.events(/^reconnect: no reply/).slice(-1));
});

// ── 2. a drop on a hidden page that runs (a desktop tab in the background) ──
await run('2. a drop while hidden, the network there', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  await stretch(s, 3000);
  await advance(1500);
  page('hidden');
  const first = last();
  first.drop(1006);
  await recite(s, 20_000, () => up(s));
  const took = Number(/ in ([\d.]+)s/.exec(m.events(/^reconnected/)[0] ?? '')?.[1] ?? NaN);
  check('reconnected at once, with the handle', up(s) && took <= 2 && tokens.at(-1)?.handle === 'H0', { took, tokens: tokens.length, ev: m.events(/^reconnect/) });
  check('…what he said meanwhile was held and sent on the new connection', last() !== first && last().audio() >= 10 && last().sent.findIndex((x) => x.realtimeInput?.activityStart) < last().sent.findIndex((x) => x.realtimeInput?.audio), { audio: last().audio() });
  check('…and the screen was told and then untold', m.states.includes('reconnecting') && m.states.at(-1) === 'listening', m.states);
});

// ── 3. a drop on a hidden page with no network (a phone) ────────────────
await run('3. a drop while hidden, no network: bounded tries, then the page is shown', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  await stretch(s, 3000);
  await advance(1500);
  page('hidden');
  net.down = true;
  const at = now;
  last().drop(1006);
  await mic(s, 60_000);
  const quick = tokens.filter((t) => t.at >= at).length;
  check('the first minute: quick tries with a growing wait (1, 2, 4, 8, 8… s)', quick >= 5 && quick <= 12, { quick, at: tokens.filter((t) => t.at >= at).map((t) => sec(t.at - at)) });
  check('…the screen says the teacher does not hear him', m.states.includes('lost') && !m.states.some((x) => x.startsWith('closed')), m.states);
  await recite(s, 240_000); // he recites on, unheard
  const slow = tokens.filter((t) => t.at >= at + 60_000).map((t) => sec(t.at - at));
  const gaps = slow.slice(1).map((t, i) => Math.round(t - slow[i]));
  check('then one try every 30 s while it stays hidden', slow.length >= 7 && slow.length <= 9 && gaps.every((x) => x >= 29 && x <= 32), { slow, gaps });
  check('…still trying after 5 min, the mic held (the last 75 s)', !s.stopped && s.held.length === 750 && m.states.at(-1) === 'lost', { held: s.held.length, state: m.states.at(-1) });
  const n = tokens.length;
  net.down = false;
  page('visible');
  const shown = now;
  await mic(s, 5000, tone);
  check('the page shown again: tried at once, reconnected', up(s) && tokens.length === n + 1 && sec(tokens.at(-1)!.at - shown) <= 0.2 && m.events(/page shown again, trying anew/).length === 1, { up: up(s), newTokens: tokens.length - n, afterS: sec(tokens.at(-1)!.at - shown), ev: m.events(/^reconnect/).slice(-3) });
  check('…its first try is try 1', m.events(/^reconnect try 2 failed/).filter((x) => parseFloat(x) >= sec(shown - T0)).length === 0, '');
  const lost = m.events(/not sent/);
  check('…the last 75 s of the mic were sent, the rest is named in the events', last().audio() >= 750 && lost.length === 1 && /\b22\d(\.\d)?s\b/.test(lost[0]), { audio: last().audio(), lost });
  check('…and a jump over what he recited meanwhile is doubted for 45 s from now, not from the drop', now - s.lostAt < 6000, { lostAgoS: sec(now - s.lostAt) });
  const note = last().sent.map((x) => x.realtimeInput?.text ?? '').find((t: string) => /انقطع الاتصال ثم عاد/.test(t)) ?? '';
  check('…the teacher is told that part of his recitation never reached it, and to say nothing', /لم تصلك/.test(note) && /لا تقل شيئاً/.test(note) && /سورة الشعراء/.test(note), note.slice(0, 260));
  check('…and the session is not ended as idle on its first frame (he recited through the outage)', !s.stopped && m.states.at(-1) === 'listening', m.states.slice(-2));
});

await run('3b. the same outage in silence (a phone left locked): reconnected when shown, the idle clock starts again', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  net.down = true;
  last().drop(1006);
  await mic(s, 300_000);
  net.down = false;
  page('visible');
  await mic(s, 1000);
  // (before 12-05 it was ended as idle on its first frame: the five minutes away counted as «3 min without a word»)
  check('reconnected and listening, not ended as he comes back', m.events(/^reconnected/).length === 1 && !s.stopped && m.states.at(-1) === 'listening', { ev: m.events(/^reconnected/), states: m.states.slice(-2) });
  await mic(s, 170_000);
  check('…still there 171 s later', !s.stopped, m.states.slice(-1));
  await mic(s, 15_000);
  check('…and ended as idle 3 min after he came back, if he says nothing', s.stopped === true && m.states.some((x) => /^closed: .*3 دقائق/.test(x)), m.states.slice(-1));
});

await run('3c. 12-05 03:21 replayed: hidden at 39 s, 1006 at 104 s, frozen, shown at 314 s: he recites on', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  await recite(s, 30_000);
  await mic(s, 5000);
  page('hidden'); // 39 s
  await mic(s, 20_000); // the hidden page still runs a little
  net.down = true;
  last().drop(1006); // 104 s on the phone
  await mic(s, 16_000); // the first try fails «(page hidden)»
  now += 190_000; // frozen: no frame, no timer
  net.down = false;
  page('visible'); // 314 s
  await mic(s, 3000);
  check('reconnected with the handle, not ended as idle', up(s) && !s.stopped && m.events(/^reconnected \(with resume handle\)/).length === 1 && !m.states.some((x) => x.startsWith('closed')), { ev: m.events(/^reconnect|^woke/), states: m.states.slice(-3) });
  await recite(s, 60_000);
  check('…and he is heard after it', up(s) && !s.stopped && last().audio() > 300, { audio: last().audio() });
});

await run('3d. a page hidden and running (a desktop tab), silent: not ended at 3 min while hidden; ended at 10 min', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  await mic(s, 240_000);
  check('hidden and silent 4 min: still on', !s.stopped && up(s), m.states.slice(-1));
  await mic(s, 370_000);
  check('…ended as idle once ten minutes are past', s.stopped === true && m.states.some((x) => /^closed: .*3 دقائق/.test(x)), m.states.slice(-1));
});

await run('3e. silent 2.5 min on screen, then hidden 8 min and running (its frames come before «visible»): goes on when shown', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  await mic(s, 150_000);
  page('hidden');
  await mic(s, 480_000);
  check('not ended while hidden: the ten minutes count from when it was hidden', !s.stopped && up(s), m.states.slice(-1));
  page('visible');
  await mic(s, 170_000);
  check('…and shown again, 3 min afresh', !s.stopped, m.states.slice(-1));
  await mic(s, 15_000);
  check('…then ended as idle', s.stopped === true && m.states.some((x) => /^closed: .*3 دقائق/.test(x)), m.states.slice(-1));
});

// ── 4. no recovery: the session says so and lets the mic go ─────────────
await run('4. hidden and never recovering: ended after 10 min, told in Arabic', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  net.down = true;
  const at = now;
  last().drop(1006);
  await mic(s, 615_000);
  const ended = m.states.find((x) => x.startsWith('closed: '));
  const tries = tokens.filter((t) => t.at >= at).length;
  check('ended between 10 and 10.5 min', s.stopped === true && !!ended && m.events(/^reconnect: gave up/).length === 1 && parseFloat(m.events(/^reconnect: gave up/)[0]) - sec(at - T0) >= 600 && parseFloat(m.events(/^reconnect: gave up/)[0]) - sec(at - T0) <= 632, { ended, ev: m.events(/^reconnect: gave up/) });
  check('…with a short Arabic line, not the technical reason', !!ended && /[ء-ي]/.test(ended) && ended.length < 110 && !/1006|fetch/i.test(ended), ended ?? '');
  check('…after a bounded number of tries', tries >= 20 && tries <= 32, { tries });
  const n = tokens.length;
  await mic(s, 60_000);
  check('…and nothing runs after it', tokens.length === n && timers.size === 0, { tokens: tokens.length - n, timers: timers.size });
});

await run('5. shown and never recovering: ended after a minute, told in Arabic', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  net.down = true;
  const at = now;
  last().drop(1006);
  await mic(s, 90_000);
  const ended = m.states.find((x) => x.startsWith('closed: '));
  const gave = m.events(/^reconnect: gave up/);
  check('ended within 60–76 s', s.stopped === true && gave.length === 1 && parseFloat(gave[0]) - sec(at - T0) >= 60 && parseFloat(gave[0]) - sec(at - T0) <= 76, { gave });
  check('…told in Arabic, and «lost» was shown before it', !!ended && /[ء-ي]/.test(ended) && m.states.indexOf('lost') > 0 && m.states.indexOf('lost') < m.states.indexOf(ended), m.states);
});

await run('5a. a reconnect of a few seconds, its first try refused: «لحظة، أستأنف الجلسة…», not the alarm', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  net.refuse = 'BidiGenerateContent session is already connected to an existing client';
  last().drop(1006);
  await mic(s, 500);
  net.refuse = '';
  await mic(s, 3000);
  check('reconnected at the second try, and «lost» was never shown', up(s) && m.events(/^reconnect try 1 failed/).length === 1 && m.events(/^reconnected/).length === 1 && !m.states.includes('lost'), { states: m.states, ev: m.events(/^reconnect/) });
});

await run('5b. shown, the network back after 20 s: recovered, nothing of his recitation lost', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  await stretch(s, 3000);
  await advance(1500);
  net.down = true;
  const at = now;
  const first = last();
  first.drop(1006);
  await mic(s, 20_000, tone);
  net.down = false;
  await mic(s, 12_000, tone);
  const back = m.events(/^reconnected/);
  check('reconnected at the first try after the network came back', up(s) && back.length === 1, { back, tries: tokens.filter((t) => t.at >= at).map((t) => sec(t.at - at)) });
  const heldFor = parseFloat(back[0] ?? '0') - sec(at - T0);
  check('…every frame of the outage sent on the new connection', last() !== first && last().audio() >= Math.floor(heldFor * 10) - 2 && m.events(/not sent/).length === 0, { heldForS: sec(heldFor * 1000), audio: last().audio() });
  check('…«lost» shown meanwhile, «listening» after', m.states.includes('lost') && m.states.at(-1) === 'listening', m.states);
});

await run('5c. the network back (the browser\'s «online»): the next try is made at once, not at the end of its wait', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  net.down = true;
  const at = now;
  last().drop(1006);
  await mic(s, 100_000); // the quick tries are spent: one try every 30 s (at 63 s, 93 s…)
  const n = tokens.length;
  net.down = false;
  s.onOnline();
  await mic(s, 2000);
  check('reconnected within a second of «online», still hidden', up(s) && tokens.length === n + 1 && sec(tokens.at(-1)!.at - at) < 101 && m.events(/^online/).length === 1, { at: sec(tokens.at(-1)!.at - at), ev: m.events(/^reconnect|^online/).slice(-3) });
});

// ── 6. the page comes back ──────────────────────────────────────────────
await run('6a. shown again with a socket that closed without a close event', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  await mic(s, 20_000);
  const first = last();
  first.readyState = 3; // closed while the page was away; no close event was delivered
  const n = tokens.length;
  page('visible');
  await mic(s, 3000);
  check('reconnected on the page showing', up(s) && last() !== first && tokens.length === n + 1 && m.events(/^reconnect: page shown again/).length === 1, m.events(/^reconnect/));
});

await run('6b. the page slept (no mic frame for 40 s) and the socket still looks open', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  await stretch(s, 3000);
  await advance(1500);
  page('hidden');
  await mic(s, 5000);
  const first = last();
  now += 40_000; // frozen: no frame, no timer
  page('visible');
  const n = tokens.length;
  await mic(s, 3000, tone);
  check('reconnected at the first frame after the sleep, with the handle', up(s) && last() !== first && tokens.length === n + 1 && tokens.at(-1)?.handle === 'H0' && m.events(/^reconnect: the page slept 4\ds/).length === 1, m.events(/^reconnect|^woke/));
  check('…the frames since the wake were held and sent', last().audio() >= 25, { audio: last().audio() });
});

await run('6c. hidden for two minutes without sleeping (a desktop tab), then shown', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  await recite(s, 120_000);
  page('visible');
  await recite(s, 10_000);
  check('nothing is reconnected: the session ran all along', up(s) && sockets.length === 1 && m.events(/^reconnect/).length === 0, { sockets: sockets.length, ev: m.events(/^reconnect|^woke/) });
});

await run('6d. a sleep of four minutes (a phone put away and taken out): reconnected, the idle clock starts again', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  await mic(s, 2000);
  now += 4 * 60_000;
  page('visible');
  const n = tokens.length;
  await mic(s, 3000, tone);
  check('reconnected, not ended', !s.stopped && up(s) && tokens.length === n + 1 && !m.states.some((x) => x.startsWith('closed')), m.states.slice(-2));
});

await run('6e. a sleep longer than a hidden page is given (11 min) ends the session as idle, without a reconnect first', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  await mic(s, 2000);
  now += 11 * 60_000;
  page('visible');
  const n = tokens.length;
  await mic(s, 1000);
  check('ended as idle', s.stopped === true && tokens.length === n && m.states.some((x) => /^closed: .*3 دقائق/.test(x)), m.states);
});

await run('6f. 11-27 15:50 replayed: a phone back after 3.6 h, its socket closed (1006) as it wakes: ended, no connection opened', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  page('hidden');
  await mic(s, 2000);
  now += 12_909_000;
  const n = tokens.length;
  last().drop(1006); // (before the page's «visible» and its first frame)
  await advance(10);
  page('visible');
  await mic(s, 3000);
  check('ended as idle, no token asked', s.stopped === true && tokens.length === n && m.events(/^reconnect: not tried/).length === 1 && m.states.some((x) => /^closed: .*3 دقائق/.test(x)), { tokens: tokens.length - n, ev: m.events(/^reconnect/), states: m.states.slice(-2) });
});

// ── 7. nothing trying ───────────────────────────────────────────────────
await run('7. not connected and nothing trying (whatever led there): the mic restarts the reconnect', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  const first = last();
  // as if a path had left the session without its connection and without a loop
  s.ws = null;
  s.ready = false;
  first.onclose = null;
  await mic(s, 3000);
  check('not within 3 s (a handover or a loop may be about to start)', m.events(/^reconnect/).length === 0, m.events(/^reconnect/));
  await mic(s, 5000);
  check('reconnected within 8 s', up(s) && m.events(/^reconnect: not connected and nothing trying/).length === 1, m.events(/^reconnect/));
});

// ── 8. an attempt overtaken ─────────────────────────────────────────────
await run('8. an attempt overtaken by another one is not «reconnected»', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  // the loop's first attempt waits for its token; another attempt (as a handover's) starts meanwhile and fails
  let release: () => void = () => {};
  const getToken = s.deps.getToken;
  let n = 0;
  s.deps.getToken = async (h: string | null) => {
    if (++n === 1) await new Promise<void>((r) => (release = r));
    return getToken(h);
  };
  last().drop(1006);
  await advance(100);
  net.refuse = 'x';
  const other = s.connect(true).catch(() => 'failed');
  await advance(300);
  check('(the other attempt failed)', (await other) === 'failed', '');
  net.refuse = '';
  release();
  await advance(200);
  check('the overtaken attempt is not reported as a reconnect', m.events(/^reconnected/).length === 0 && !up(s), m.events(/^reconnect/));
  await mic(s, 4000);
  check('…and the loop goes on to a real one', up(s) && m.events(/^reconnected/).length === 1, m.events(/^reconnect/));
});

// ── 9. refusals keep their rules ────────────────────────────────────────
await run('9. the rules kept: a refused handle is dropped, a quota error ends at once, five drops in two minutes end', async () => {
  let m = make();
  await begin(m);
  net.refuse = 'BidiGenerateContent session not found or expired';
  last().drop(1006);
  await advance(300);
  net.refuse = '';
  await mic(m.s, 4000);
  check('an expired handle: a new context at the next try', up(m.s) && tokens.at(-1)?.handle === null && m.events(/^resumption refused/).length === 1, m.events(/^reconnect|^resumption/));

  m = make();
  await begin(m);
  last().drop(1011, 'You exceeded your current quota');
  await advance(300);
  check('a quota error: ended at once with the quota line, no try', m.s.stopped === true && tokens.length === 1 && m.states.some((x) => /^closed: .*الحصة/.test(x)), m.states);

  m = make();
  await begin(m);
  for (let i = 0; i < 6 && !m.s.stopped; i++) {
    last().drop(1011, 'The service is currently unavailable.');
    await mic(m.s, 12_000);
  }
  check('a service that drops every new connection: ended, told in Arabic', m.s.stopped === true && m.events(/drops in 2 min, giving up/).length === 1 && m.states.some((x) => /^closed: .*[ء-ي]/.test(x)), { states: m.states.slice(-3), sockets: sockets.length });
});

// ── 10. the first connection ────────────────────────────────────────────
// 2026-11-19 21:45:35: «9s start failed: Failed to fetch», those words on the screen; started again by hand 25 s later.
// ── 9b. «already connected»: the handle dropped soon, the new context at once (R7 12-15) ──
// 9 sessions of 12-06 → 12-14: 24 tries refused «already connected» with the handle kept for five (the 11-28 rule), 2 of 9
// outages recovered (17 s, 57 s); Google held the old socket's session 5 to 65+ s, and no try without the handle was
// ever refused so. 12-09 19:22 (deaf check: refused at +4 s and +8 s, he left), 12-10 01:52 (1006: refused at +4, +8,
// +13 s, he left and a new session connected 10 s later), 12-13 10:42 (1006, shown again: refused 4 times, then hidden).
await run('9b. a network drop, the old socket\'s session held for a minute: one refusal, then a new context at once', async () => {
  const m = make();
  await begin(m);
  const at = now;
  net.heldUntil = now + 60_000;
  last().drop(1006);
  await mic(m.s, 3000);
  const back = m.events(/^reconnected/);
  check('reconnected in a new context within 1 s of the refusal (not after 5 refused tries)', up(m.s) && back.length === 1 && /new context/.test(back[0]) && parseFloat(back[0]) - sec(at - T0) < 1.5 && m.events(/already connected/).length === 1,
    m.events(/^reconnect|^resumption/));
  check('…said why in the events', m.events(/^resumption refused: new context \(the old connection still held\)/).length === 1, m.events(/^resumption/));
  check('…and the new context is told his place and text at its first turn', /الآية \d+ بعدّ/.test(m.s.noteOnReopen + JSON.stringify(last().sent)), String(m.s.noteOnReopen).slice(0, 80));
});

await run('9c. the deaf check (the app closed the socket itself): one more try with the handle, then a new context', async () => {
  // released ~2 s after the close: resumed with the handle (11-19 22:13, 11-23 01:22: refused at +1 s, resumed at +3 s)
  let m = make();
  await begin(m);
  const deaf = (x: Made) => {
    const old = x.s.ws;
    x.s.ws = null;
    x.s.ready = false;
    old.onclose = null;
    old.close();
    x.s.reconnect('no reply in 18s with voice (mic max=0.144)');
  };
  net.heldUntil = now + 1000;
  deaf(m);
  await mic(m.s, 4000);
  check('released after a second: resumed with the handle at the second try', up(m.s) && m.events(/^reconnected \(with resume handle\)/).length === 1 && m.events(/already connected/).length === 1 && !m.events(/^resumption refused/).length,
    m.events(/^reconnect|^resumption/));
  // held on (12-07 16:55: refused at +5 s and +11 s, resumed at +17 s; 12-06 13:36: refused to the end)
  m = make();
  await begin(m);
  const at = now;
  net.heldUntil = now + 120_000;
  deaf(m);
  await mic(m.s, 5000);
  const back = m.events(/^reconnected/);
  check('held on: two refusals, then a new context within ~1.5 s', up(m.s) && back.length === 1 && /new context/.test(back[0]) && m.events(/already connected/).length === 2 && parseFloat(back[0]) - sec(at - T0) < 2.5,
    m.events(/^reconnect|^resumption/));
});

// 12-12 13:43: «reconnect try 5 failed: You exceeded your current quota» ended the session «the day's quota is spent»;
// his next session, 32 s later, ran 15 min. The R7 probe (12-15): the 6th setup in 16 s refused so, one 20 s later fine.
await run('9d. a reconnect\'s try refused for the quota: tried again after 10 s, ended with the quota line only when the tries run out', async () => {
  let m = make();
  await begin(m);
  net.refuse = 'You exceeded your current quota, please check your plan and billing details.';
  last().drop(1006);
  await mic(m.s, 15_000);
  net.refuse = '';
  await mic(m.s, 12_000);
  check('a passing quota refusal: reconnected with the handle, not ended', up(m.s) && !m.s.stopped && m.events(/^reconnected \(with resume handle\)/).length === 1 && !m.events(/^resumption refused/).length,
    m.events(/^reconnect|^resumption/));
  m = make();
  await begin(m);
  net.refuse = 'You exceeded your current quota, please check your plan and billing details.';
  const at = now;
  last().drop(1006);
  await mic(m.s, 80_000);
  const gave = m.events(/^reconnect: gave up/);
  check('quota to the end: ended after the minute\'s tries, told with the quota line', m.s.stopped === true && gave.length === 1 && /\(quota\)/.test(gave[0]) && parseFloat(gave[0]) - sec(at - T0) >= 60 && m.states.some((x) => /^closed: .*الحصة/.test(x)) && tokens.length - 1 <= 8,
    { gave, tries: tokens.length - 1 });
});

await run('10. the first connection on a network that fails it', async () => {
  let m = make();
  net.down = true;
  let p = m.s.connectFirst().then(() => 'up', (e: Error) => 'failed: ' + e.message);
  await advance(500); // the first try failed at once; the second comes a second later
  net.down = false;
  await advance(1500);
  let r = await p;
  check('«Failed to fetch» on the first try: tried again a second later, and the session is up', r === 'up' && up(m.s) && tokens.length === 2 && m.events(/start try 1 failed: Failed to fetch/).length === 1, { r, tokens: tokens.length, ev: m.events(/start try/) });

  m = make();
  net.down = true;
  p = m.s.connectFirst().then(() => 'up', (e: Error) => 'failed: ' + e.message);
  await advance(10_000);
  r = await p;
  check('no network at all: three tries in three seconds, then said in Arabic (never «Failed to fetch»)', r.startsWith('failed: ') && /[ء-ي]/.test(r) && !/fetch/i.test(r) && tokens.length === 3 && tokens[2].at - tokens[0].at === 3000, { r, tokens: tokens.map((t) => t.at - T0) });

  m = make();
  net.refuse = 'You exceeded your current quota.';
  p = m.s.connectFirst().then(() => 'up', (e: Error) => 'failed: ' + e.message);
  await advance(10_000);
  r = await p;
  check('a refusal (Google answered: the quota): said once with its own words, not tried again', r === 'failed: You exceeded your current quota.' && tokens.length === 1 && m.events(/start try/).length === 0, { r, tokens: tokens.length });
});

// ── 11. a phone that slept for hours in the middle of a reconnect ────────
// 2026-11-20 21:33: lost at 52 s (3G), four tries failed, the page hidden at 82 s and frozen; shown again 3 h 6 min
// later, the loop went on, reconnected into a new context and the mic was live again.
await run('11. a reconnect frozen for hours with the page', async () => {
  let m = make();
  await begin(m);
  net.down = true;
  last().drop(1006);
  await mic(m.s, 20_000, tone);
  page('hidden');
  await mic(m.s, 60_000);
  let n = tokens.length;
  now += 3 * 3600_000; // frozen: no frame, no timer
  net.down = false;
  page('visible');
  await mic(m.s, 5000);
  check('shown again three hours later: the session is over (said in Arabic, since when), not reconnected', m.s.stopped === true && tokens.length === n && m.states.some((x) => /^closed: انقطع الاتصال منذ 3 ساعات ولم يعد/.test(x)) && m.events(/gave up .*asleep past the limit/).length === 1,
    { stopped: m.s.stopped, tokens: tokens.length - n, states: m.states.slice(-2), ev: m.events(/^reconnect/).slice(-3) });

  m = make();
  await begin(m);
  net.down = true;
  last().drop(1006);
  await mic(m.s, 10_000, tone);
  page('hidden');
  await mic(m.s, 20_000);
  n = tokens.length;
  now += 4 * 60_000; // asleep four minutes: within what a hidden page is given
  net.down = false;
  page('visible');
  await mic(m.s, 5000);
  check('shown again after four minutes: reconnected, as before', up(m.s) && tokens.length > n && m.events(/^reconnected/).length === 1, { up: up(m.s), tokens: tokens.length - n, ev: m.events(/^reconnect/).slice(-3) });
});

// ── 12. a try that runs to its own timeout is no sleep ───────────────────
// The second review of 11-21 (S5): the «asleep past the limit» check measured from before a try to after the nap that
// follows it, so a try that hit its own 15 s timeout passed for a sleep. Lost with the phone in a pocket (hidden, the
// slow tries), taken out after 9.5 min, a network that carries nothing: the first try that timed out ended the session.
await run('12. awake past the ten minutes, a try that times out', async () => {
  const m = make();
  await begin(m);
  late = 4;
  net.down = true;
  last().drop(1006);
  await mic(m.s, 10_000, tone);
  page('hidden');
  await mic(m.s, 9.5 * 60_000);
  check('hidden nine and a half minutes, the tries going on: not ended yet', m.s.stopped === false && m.events(/one try every/).length === 1, { stopped: m.s.stopped, ev: m.events(/^reconnect/).slice(-2) });
  net.down = false;
  net.hang = true;
  page('visible');
  const n = tokens.length;
  await mic(m.s, 40_000);
  check('shown again on a network that carries nothing: its tries run to their timeout and it goes on trying (not «asleep»)',
    m.s.stopped === false && tokens.length >= n + 2 && m.events(/asleep past the limit/).length === 0 && m.events(/reconnect try \d+ failed: .*لا جواب/).length >= 2,
    { stopped: m.s.stopped, tokens: tokens.length - n, ev: m.events(/^reconnect/).slice(-4), states: m.states.slice(-2) });
  net.hang = false;
  await mic(m.s, 20_000); // (the try that was hanging ends at its timeout; the next one finds the network)
  check('…and reconnects when the network answers', up(m.s) && m.events(/^reconnected/).length === 1, { up: up(m.s), ev: m.events(/^reconnect/).slice(-3) });
  // the sleep itself is still seen, in the nap or inside a try
  const z = make();
  await begin(z);
  late = 4;
  net.down = true;
  last().drop(1006);
  await mic(z.s, 10_000, tone);
  page('hidden');
  await mic(z.s, 60_000);
  net.down = false;
  net.hang = true; // the next try is hanging when the page freezes
  await mic(z.s, 31_000);
  const k = tokens.length;
  now += 3 * 3600_000;
  net.hang = false;
  page('visible');
  await mic(z.s, 5000);
  check('frozen for three hours inside a try: the session is over, not reconnected', z.s.stopped === true && tokens.length === k && z.events(/gave up .*asleep past the limit/).length === 1,
    { stopped: z.s.stopped, tokens: tokens.length - k, ev: z.events(/^reconnect/).slice(-3), states: z.states.slice(-2) });
});

// ── 13. the end of a session put away (S3 point 13, FG-1215) ─────────────
// 12-09 19:23:15: used 46 s, put away, frozen; ended by the idle rule on his return 5 h 23 min later and saved as a
// session of 20074 s. 12-13 10:42:33: used 16 s, put away, the socket died at 81 s; on his return 3 h 07 min later
// «انقطع الاتصال منذ 3 ساعات ولم يعد، وما قرأتَه بعده لم يُسمع» though he read nothing after it. Now the session's end
// is the moment it was put away (endedAt, App saves it as `end`), and the lost message names no lost reading when he
// said nothing after the loss.
await run('13. a session put away ends when it was put away', async () => {
  // the socket dies while hidden; back three hours later, silent all the while
  let m = make();
  await begin(m);
  await mic(m.s, 6000);
  page('hidden');
  const hid = now;
  await mic(m.s, 5000);
  net.down = true;
  last().drop(1006);
  await mic(m.s, 60_000);
  now += 3 * 3600_000; // frozen
  net.down = false;
  page('visible');
  await mic(m.s, 5000);
  const closed = m.states.find((x) => x.startsWith('closed: ')) ?? '';
  check('12-13 10:42: the lost message says no reading was lost (he read nothing after the loss)', m.s.stopped === true && /^closed: انقطع الاتصال منذ 3 ساعات ولم يعد\. اضغط الدائرة/.test(closed), { closed });
  check('…and the session ended when the page was put away, not on his return', m.s.endedAt?.() === hid, { endedAt: m.s.endedAt?.() && sec(m.s.endedAt() - T0), hid: sec(hid - T0) });

  // he recited during the outage (the scenario of 11): the message keeps «وما قرأتَه بعده لم يُسمع»
  m = make();
  await begin(m);
  net.down = true;
  last().drop(1006);
  await mic(m.s, 20_000, tone);
  page('hidden');
  await mic(m.s, 60_000);
  now += 3 * 3600_000;
  net.down = false;
  page('visible');
  await mic(m.s, 5000);
  check('voice after the loss: the message still says what he read was not heard', m.states.some((x) => /^closed: انقطع الاتصال منذ 3 ساعات ولم يعد، وما قرأتَه بعده لم يُسمع/.test(x)), { states: m.states.slice(-1) });

  // the connection held: the idle rule ends it on the first frame after a long freeze
  m = make();
  await begin(m);
  await mic(m.s, 6000);
  page('hidden');
  const hid2 = now;
  await mic(m.s, 3000);
  now += 5 * 3600_000; // frozen five hours (12-09 19:23)
  page('visible');
  await mic(m.s, 2000);
  check('12-09 19:23: ended as idle on his return, its end the moment it was put away', m.s.stopped === true && m.s.endedAt?.() === hid2, { stopped: m.s.stopped, states: m.states.slice(-1), endedAt: m.s.endedAt?.() && sec(m.s.endedAt() - T0), hid: sec(hid2 - T0) });

  // a page never put away keeps its end as before (the idle rule's own moment)
  m = make();
  await begin(m);
  await stretch(m.s, 3000); // (a cut: its own clock is no end)
  await mic(m.s, 4 * 60_000);
  check('ended as idle with the page shown: no earlier end', m.s.stopped === true && m.s.endedAt?.() === undefined, { stopped: m.s.stopped, endedAt: m.s.endedAt?.() });

  // put away, then he came back and recited, then idle: the end is not the old hiding
  m = make();
  await begin(m);
  page('hidden');
  await mic(m.s, 5000);
  page('visible');
  await mic(m.s, 1000);
  m.s.lastRecitedAt = now;
  await mic(m.s, 4 * 60_000);
  check('put away and back before his last recitation: no earlier end', m.s.stopped === true && m.s.endedAt?.() === undefined, { stopped: m.s.stopped, endedAt: m.s.endedAt?.() });
});

// ── 14. the deaf reconnect of 12-08 12:19 (I1 #26, «لا يكتب شيئاً») ─────────────────────────────────────────
// Room noise at 0.02-0.04 for 80 s (whisper hears no speech 296-432 s), four stretches cut of it with no word back; at
// 432 s he began 39:21 and the cut that ended the noise called the connection deaf («no reply in 82s with voice»). The
// resumed connection then wrote «به زرعا» of 30 s of loud recitation, with generation ends on nothing: those counted as
// answers, and at 464 s the next deaf check resumed the same context again; he quit at 477 s.
const noise = () => Float32Array.from({ length: 1600 }, (_, i) => 0.04 * Math.sin((2 * Math.PI * 300 * i) / 16000)); // RMS 0.028
// (a pause of 1.5 s: a stretch is cut whether the session takes him as reciting or talking, TALK_PAUSES)
async function said(s: any, ms: number, f = tone) {
  await mic(s, ms, f);
  await mic(s, 1500);
}
async function reciteCut(s: any, maxMs: number, until: () => boolean = () => false) {
  const end = now + maxMs;
  while (now < end && !until() && !s.stopped) await said(s, 4000);
}
const deafNow = (m: Made) => m.events(/^reconnect: (no reply|resumed and still deaf)/);

await run('14a. stretches of room noise nothing comes back from do not make his first loud stretch a deaf reconnect', async () => {
  const m = make();
  const { s } = m;
  await begin(m);
  net.text = wordsOf(26, 69).join(' ');
  await stretch(s, 3000); // heard and written
  await advance(1500);
  net.answer = 'none'; // the room's noise: nothing written, nothing answered
  for (let i = 0; i < 8; i++) await said(s, 2500, noise);
  const noiseCuts = m.events(/^cut /).length;
  net.answer = 'words';
  net.text = wordsOf(26, 70).join(' ');
  s.micFrames = 1; // (the 30 s «mic max» window holds his voice at the cut)
  await said(s, 4000); // he begins: his first loud stretch
  check('the noise was cut into stretches with no word back', noiseCuts >= 5, { noiseCuts });
  check('…and the cut of his first loud stretch does not call the connection deaf (12-08: «no reply in 82s with voice»)', deafNow(m).length === 0 && up(s), deafNow(m));
  await reciteCut(s, 20_000);
  check('…he is heard on the same connection', deafNow(m).length === 0 && m.events(/^reconnected/).length === 0 && s.cutsUnheard < 3, { deaf: deafNow(m), cutsUnheard: s.cutsUnheard });
  // a deaf connection is still found once three stretches that held his voice go unanswered
  net.answer = 'none';
  await reciteCut(s, 30_000, () => deafNow(m).length > 0);
  check('…while three loud stretches unanswered over 15 s still reconnect', deafNow(m).length === 1 && /^\S+ reconnect: no reply in \d+s with voice/.test(deafNow(m)[0]), deafNow(m));
});

/** The deaf check's first reconnect, resumed with the handle (3 loud stretches with no answer, 15 s). */
async function deafOnce(m: Made) {
  const { s } = m;
  await begin(m);
  net.text = wordsOf(26, 69).join(' ');
  await stretch(s, 3000);
  await advance(1500);
  net.answer = 'none';
  await reciteCut(s, 40_000, () => deafNow(m).length > 0);
  await mic(s, 1500, tone); // reconnected (≈1 s) while he recites on
}

await run('14b. 12-08 432-464 s: a resumed connection that writes a scrap and ends turns on nothing goes to a new context', async () => {
  const m = make();
  const { s } = m;
  await deafOnce(m);
  check('the first deaf reconnect resumes with the handle', deafNow(m).length === 1 && m.events(/^reconnected \(with resume handle\)/).length === 1, m.events(/^reconnect/));
  const at = now;
  net.answer = 'gen'; // generation ends on nothing: «gen heard=0»
  await said(s, 4000);
  last().msg({ serverContent: { inputTranscription: { text: 'به زرعا' } } }); // 447 s: the scrap
  await reciteCut(s, 40_000, () => deafNow(m).length > 1);
  const d = deafNow(m);
  check('still deaf on 10 s of his voice with 2 words written: the next cut goes to a new context', d.length === 2 && /resumed and still deaf: 2 words written of \d+s of his voice, new context/.test(d[1]) && parseFloat(d[1]) - sec(at - T0) <= 25,
    { d, after: d[1] && Math.round(parseFloat(d[1]) - sec(at - T0)) });
  await mic(s, 3000, tone);
  check('…reconnected in a new context', m.events(/^reconnected \(new context\)/).length === 1 && up(s), m.events(/^reconnected/));
  net.answer = 'words';
  net.text = wordsOf(26, 71).join(' ');
  await reciteCut(s, 30_000);
  check('…which hears him: no more reconnects', deafNow(m).length === 2 && s.cutsUnheard < 3 && !s.deafProbe, { d: deafNow(m), probe: s.deafProbe });
});

await run('14c. 12-08 464 s: the resumed connection falls silent after a scrap: the second deaf check is a new context, not a second resume', async () => {
  const m = make();
  const { s } = m;
  await deafOnce(m);
  net.answer = 'gen';
  await said(s, 3000);
  last().msg({ serverContent: { inputTranscription: { text: 'به زرعا' } } });
  net.answer = 'none'; // then nothing at all (450-464 s)
  await reciteCut(s, 40_000, () => deafNow(m).length > 1);
  await mic(s, 3000, tone);
  const d = deafNow(m);
  check('the second deaf reconnect drops the handle (12-08: «reconnected (with resume handle)» again)', d.length === 2 && /new context/.test(d[1]) && m.events(/^reconnected \(new context\)/).length === 1, { d, back: m.events(/^reconnected/) });
});

await run('14d. a resumed connection that hears him passes its trial: the deaf check starts again from the handle', async () => {
  const m = make();
  const { s } = m;
  await deafOnce(m);
  net.answer = 'words';
  net.text = wordsOf(26, 70).join(' ');
  await reciteCut(s, 20_000);
  check('words written: «resumed connection hears», no trial left, the count of deaf reconnects back to 0', m.events(/^resumed connection hears: \d+ words/).length === 1 && !s.deafProbe && s.deadDrops === 0 && deafNow(m).length === 1, { e: m.events(/^resumed/), drops: s.deadDrops });
  net.answer = 'none';
  await reciteCut(s, 40_000, () => deafNow(m).length > 1);
  await mic(s, 1500, tone);
  check('…a later deaf spell resumes with the handle first, as before', deafNow(m).length === 2 && !/new context/.test(deafNow(m)[1]) && m.events(/^reconnected \(with resume handle\)/).length === 2, deafNow(m));
});

await run('14e. a quiet resumed connection is not judged on silence: no trial verdict without 10 s of his voice', async () => {
  const m = make();
  const { s } = m;
  await deafOnce(m);
  net.answer = 'gen';
  await mic(s, 600); // (his stretch held through the reconnect is cut)
  await mic(s, 60_000); // he stops to think a minute: the teacher answers nothing
  check('no reconnect on a minute of silence', deafNow(m).length === 1 && up(s), deafNow(m));
});

await run('14f. the second ear is told when the teacher\'s connection is back after a drop (12-15 21:24)', async () => {
  const m = make();
  const { s } = m;
  let revived = 0, warmed = 0;
  s.deps.ear = { feed() {}, cut: async () => null, warm: () => void warmed++, revive: () => void revived++, close() {} };
  await begin(m);
  check('the first connection warms the ear, revives nothing', warmed === 1 && revived === 0, { warmed, revived });
  net.down = true;
  last().drop(1006);
  await mic(s, 3000, tone);
  net.down = false;
  await mic(s, 5000, tone);
  check('reconnected after the outage: revive() once', up(s) && m.events(/^reconnected/).length === 1 && revived === 1, { revived, e: m.events(/^reconnect/) });
});

// ── 15. the «unheard» ring counts stretches that held his voice (T1 12-15 fault 7) ─────────────────────────────
// 12-15 21:25 (s4), 57-68 s: four cuts of near silence (lvl ≤ 0.005, mic max 0.034, his level 0.050) raised «unheard: 4
// cuts» and «قرّب الهاتف أو ارفع صوتك» while he said nothing; he ended 1.7 s later.
await run('15. stretches of near silence do not raise «unheard»; his own unwritten voice still does', async () => {
  const m = make();
  const { s } = m;
  const links: string[] = [];
  s.ev.onLink = (l: string) => links.push(l);
  await begin(m);
  net.text = wordsOf(26, 69).join(' ');
  await stretch(s, 3000); // his level is known (the tone)
  await advance(1500);
  net.answer = 'gen'; // the teacher ends its turns on nothing (s4: «gen heard=0»)
  for (let i = 0; i < 6; i++) await said(s, 500, noise); // (a rustle, a breath: half a second each, s4's «cut lvl=0.000»)
  check('six cuts of room sound under half his level: no «unheard», the ring not raised', m.events(/^cut /).length >= 6 && m.events(/^unheard/).length === 0 && !links.includes('unheard'), { cuts: m.events(/^cut /).length, un: m.events(/^unheard/), links });
  const quiet = () => Float32Array.from({ length: 1600 }, (_, i) => 0.18 * Math.sin((2 * Math.PI * 200 * i) / 16000)); // 0.6 of his level
  for (let i = 0; i < 5; i++) await said(s, 2000, quiet); // his quieter voice that Google writes nothing of
  check('…his own voice (0.6 of his level) with no word back: «unheard: 4 cuts» and the ring, as before', m.events(/^unheard: 4 cuts/).length === 1 && links.at(-1) === 'unheard', { un: m.events(/^unheard/), link: links.at(-1) });
});

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
