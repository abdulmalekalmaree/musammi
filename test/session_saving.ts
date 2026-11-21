// Which sessions leave a trace on the owner's server, and what a browser that cannot run the app does (R1, 2026-11-10:
// a session on an old phone saved nothing, and nothing told why; archive/campaign-2026-11-10/R1-reconnect.md).
// - a session with no line is kept when something happened in it (23 recordings in R2 had no session beside them:
//   App.save() returned on «no lines»); two taps in a row are not;
// - the session's first events say what the browser has and how the session is saved (env), and the phone's model
//   where the browser gives it (Chrome's user agent says «Android 10; K» for every phone);
// - a browser that lacks what a session needs is told so in Arabic before the session starts;
// - Array.prototype.at and the like are filled where missing (Chrome 80–91 loads the page, then broke in the session's
//   handlers with nothing on the screen);
// - index.html's boot guard: a script that does not run or load shows a line instead of an empty page and tells the
//   owner's server; a missing font, an extension's error or anything after the app is up does not;
// - the Worker keeps a session with no line, plain or gzipped, and answers 401 to a key it does not know;
// - a session's last save is not the one lost (2026-11-08 23:04: saved to 60 s, its audio runs to 105 s): tried again
//   when it fails, kept on the phone until the server has it, sent at the next launch if the page died first, and never
//   within the second of the save before it (client/src/utils/saving.ts).
// Build: client/node_modules/.bin/esbuild test/session_saving.ts --bundle --platform=node --format=esm --external:@google/genai --outfile=/tmp/hw/saving.mjs
// Run:   node /tmp/hw/saving.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { deviceLine, envLine, unsupported, worthSaving } from '../client/src/utils/device';
import { RETRY_MS, SPACING_MS, SessionSender, UNSENT_KEY } from '../client/src/utils/saving';
import worker from '../worker/index';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const g = globalThis as any;

// ── 1. which sessions are kept ──────────────────────────────────────────
{
  const start = ['0s build index-AAAA.js', '0s env key=link worklet=1', '0s device ANE-LX1 · Android 9.0.0', '3s audio-start 2942'];
  check('a line: kept, with or without a server', worthSaving(1, [], false) && worthSaving(1, start, true));
  check('no line, two taps in a row (only what every start logs): not kept', !worthSaving(0, start, true));
  check('no line, a start that failed: kept on the server', worthSaving(0, [...start.slice(0, 2), '0s start failed: NotAllowedError'], true));
  check('no line, the mic ran 30 s and nothing was written: kept', worthSaving(0, [...start, '33s mic max=0.000 open'], true));
  check('no line, twenty seconds in when the phone is locked (nothing logged yet, and it may be the last save): kept', worthSaving(0, start, true, 20_000) && !worthSaving(0, start, true, 4_000) && !worthSaving(0, start, false, 20_000));
  check('no line, his voice cut into stretches and nothing came back (11-05 01:34: 28.6 s of voice, no session): kept', worthSaving(0, [...start, '8s cut lvl=0.003', '12s cut lvl=0.002'], true));
  check('no line, ended by itself: kept', worthSaving(0, [...start, '180s ended: انتهت الجلسة تلقائياً'], true));
  check('no line and no server (his own Gemini key): nothing to keep, the phone lists only sessions with lines', !worthSaving(0, [...start, '33s mic max=0.2 open'], false));
}

// ── 2. what the browser is ──────────────────────────────────────────────
{
  const saved = { navigator: Object.getOwnPropertyDescriptor(g, 'navigator'), AudioWorkletNode: g.AudioWorkletNode, AudioContext: g.AudioContext, MediaRecorder: g.MediaRecorder, screen: g.screen, matchMedia: g.matchMedia, CompressionStream: g.CompressionStream };
  const nav = (o: object) => Object.defineProperty(g, 'navigator', { value: o, configurable: true, writable: true });
  // a current Chrome on a phone, the owner's link
  nav({ mediaDevices: { getUserMedia() {} }, wakeLock: {}, onLine: true, deviceMemory: 4, hardwareConcurrency: 8, connection: { effectiveType: '4g' } });
  g.AudioWorkletNode = class {};
  g.AudioContext = class {};
  g.MediaRecorder = { isTypeSupported: (t: string) => t.startsWith('audio/webm') };
  g.screen = { width: 360, height: 780 };
  g.matchMedia = () => ({ matches: true });
  let line = envLine('KEY', null, false);
  check('env: the owner\'s link on a current phone', line === 'key=link worklet=1 mic=1 recorder=webm wakelock=1 gzip=1 standalone=1 online=1 mem=4 cores=8 net=4g screen=360x780', line);
  check('…nothing lacking', unsupported() === '', unsupported());
  check('env: a guest; his own Gemini key alone', envLine('g-x-1', null, true).startsWith('key=guest ') && envLine(null, 'AIza', false).startsWith('key=none+own '), [envLine('g-x-1', null, true).split(' ')[0], envLine(null, 'AIza', false).split(' ')[0]]);
  // an old browser: no worklet, no recorder, no wake lock, no compression, nothing known of the phone
  nav({ mediaDevices: { getUserMedia() {} }, onLine: true });
  delete g.AudioWorkletNode;
  delete g.MediaRecorder;
  delete g.matchMedia;
  const cs = g.CompressionStream;
  delete g.CompressionStream;
  line = envLine('KEY', 'AIza', false);
  check('env: an old browser, both keys kept on it', line === 'key=link+own worklet=0 mic=1 recorder=none wakelock=0 gzip=0 standalone=0 online=1 mem=? cores=? net=? screen=360x780', line);
  check('…told in Arabic that the browser is too old, before the session starts', /[ء-ي]/.test(unsupported()) && /Chrome 92/.test(unsupported()), unsupported());
  g.AudioWorkletNode = class {};
  nav({ onLine: true });
  check('a browser with no way to the mic (an http address): told so', /الميكروفون/.test(unsupported()), unsupported());
  g.CompressionStream = cs;
  // the phone behind Chrome's «Android 10; K»
  const d = deviceLine({ model: 'ANE-LX1', platform: 'Android', platformVersion: '9.0.0', fullVersionList: [{ brand: 'Not?A_Brand', version: '99.0.0.0' }, { brand: 'Chromium', version: '119.0.6045.193' }, { brand: 'Google Chrome', version: '119.0.6045.193' }] });
  check('device: the model, the system and the browser\'s full version', d === 'ANE-LX1 · Android 9.0.0 · Google Chrome 119.0.6045.193', d);
  check('device: a desktop gives no model', deviceLine({ model: '', platform: 'Linux', platformVersion: '6.8.0', fullVersionList: [{ brand: 'Google Chrome', version: '157.0.0.0' }] }) === 'Linux 6.8.0 · Google Chrome 157.0.0.0');
  if (saved.navigator) Object.defineProperty(g, 'navigator', saved.navigator);
  for (const k of ['AudioWorkletNode', 'AudioContext', 'MediaRecorder', 'screen', 'matchMedia'] as const) saved[k] === undefined ? delete g[k] : (g[k] = saved[k]);
}

// ── 3. what an older browser lacks is filled ────────────────────────────
{
  const keep = { at: Array.prototype.at, sat: String.prototype.at, ra: String.prototype.replaceAll, to: (AbortSignal as any).timeout };
  delete (Array.prototype as any).at;
  delete (String.prototype as any).at;
  delete (String.prototype as any).replaceAll;
  delete (AbortSignal as any).timeout;
  await import('../client/src/polyfills');
  const a: any = [1, 2, 3];
  check('Array.prototype.at where missing (Chrome < 92): the session\'s cuts.at(-1)', a.at(-1) === 3 && a.at(0) === 1 && a.at(-2) === 2 && a.at(5) === undefined && ([] as any).at(-1) === undefined, [a.at(-1), a.at(0), a.at(5)]);
  check('String.prototype.at and replaceAll', ('abc' as any).at(-1) === 'c' && ('aےbے' as any).replaceAll('ے', 'ي') === 'aيbي' && ('a.b.c' as any).replaceAll('.', '') === 'abc');
  const sig = (AbortSignal as any).timeout(20);
  await new Promise((r) => setTimeout(r, 60));
  check('AbortSignal.timeout (Chrome < 103): the tafsir and library lookups', sig.aborted === true);
  Object.defineProperty(Array.prototype, 'at', { value: keep.at, writable: true, configurable: true });
  Object.defineProperty(String.prototype, 'at', { value: keep.sat, writable: true, configurable: true });
  Object.defineProperty(String.prototype, 'replaceAll', { value: keep.ra, writable: true, configurable: true });
  (AbortSignal as any).timeout = keep.to;
}

// ── 4. the boot guard of index.html ─────────────────────────────────────
{
  const html = readFileSync('client/index.html', 'utf8');
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((c) => c.includes('musammiTell'))!;
  check('the guard is there, before the app\'s script, and is plain old JavaScript', !!code && html.indexOf('musammiTell = tell') < html.indexOf('type="module" src="/src/main.tsx"') && !/=>|\bconst\b|\blet\b|`|\?\.|\?\?/.test(code), '');
  const boot = (o: { key?: string; search?: string; up?: boolean } = {}) => {
    const posts: { url: string; headers: Record<string, string>; body: any }[] = [];
    const root = { firstChild: null as unknown, innerHTML: '' };
    let handler: (e: any) => void = () => {};
    const window: any = { addEventListener: (_t: string, f: (e: any) => void) => (handler = f), musammiUp: o.up };
    class XHR {
      url = '';
      headers: Record<string, string> = {};
      open(_m: string, url: string) {
        this.url = url;
      }
      setRequestHeader(k: string, v: string) {
        this.headers[k] = v;
      }
      send(body: string) {
        posts.push({ url: this.url, headers: this.headers, body: JSON.parse(body) });
      }
    }
    vm.runInNewContext(code, {
      window,
      document: { getElementById: () => root },
      location: { search: o.search ?? '', origin: 'https://musammi.example' },
      localStorage: { getItem: () => o.key ?? null },
      navigator: { userAgent: 'UA' },
      XMLHttpRequest: XHR,
    });
    return { posts, root, fire: (e: any) => handler(e), window };
  };
  const syntax = { target: {}, message: "Uncaught SyntaxError: Unexpected token '?'", filename: 'https://musammi.example/assets/index-AAAA.js', lineno: 1 };

  let b = boot({ key: 'OWNER' });
  b.fire(syntax);
  check('a bundle this browser cannot parse: a line on the page instead of nothing', /حدِّث المتصفح/.test(b.root.innerHTML) && /Unexpected token/.test(b.root.innerHTML), b.root.innerHTML.slice(0, 160));
  check('…and the owner\'s server is told, as a session with no line', b.posts.length === 1 && b.posts[0].url === '/api/sessions' && b.posts[0].headers['X-Access-Key'] === 'OWNER' && Array.isArray(b.posts[0].body.lines) && b.posts[0].body.lines.length === 0 && /^0s boot failed: Uncaught SyntaxError.*index-AAAA\.js:1\)$/.test(b.posts[0].body.events[0]) && b.posts[0].body.ua === 'UA' && b.posts[0].body.at > 0, b.posts[0]);
  b.fire(syntax);
  check('…once', b.posts.length === 1);

  b = boot();
  b.fire(syntax);
  check('no private link on the device: the line, and nothing sent', /حدِّث المتصفح/.test(b.root.innerHTML) && b.posts.length === 0);

  b = boot({ search: '?k=LINK%2B1&start' });
  b.fire(syntax);
  check('the private link being opened right now (?k=) is used', b.posts[0]?.headers['X-Access-Key'] === 'LINK+1', b.posts[0]?.headers);

  b = boot({ key: 'OWNER' });
  b.fire({ target: { tagName: 'LINK', href: 'https://fonts.googleapis.com/css2' } });
  b.fire({ target: { tagName: 'IMG', src: 'https://musammi.example/icon.svg' } });
  b.fire({ target: {}, message: 'Script error.', filename: '' });
  b.fire({ target: {}, message: 'x is not defined', filename: 'chrome-extension://abc/inject.js', lineno: 3 });
  b.fire({ target: {}, message: 'ResizeObserver loop completed with undelivered notifications.', filename: 'https://musammi.example/', lineno: 0 });
  check('a font or an image that did not load, an extension\'s error, «Script error.», a ResizeObserver notice: nothing', b.root.innerHTML === '' && b.posts.length === 0, { html: b.root.innerHTML, posts: b.posts.length });
  b.fire({ target: { tagName: 'SCRIPT', src: 'https://musammi.example/assets/index-AAAA.js' } });
  check('the app\'s script not loaded: told as a network problem, not as an old browser', /اتصالك بالإنترنت/.test(b.root.innerHTML) && !/Chrome 92/.test(b.root.innerHTML) && b.posts[0]?.body.events[0] === '0s boot failed: script not loaded: index-AAAA.js', b.posts[0]?.body.events);

  b = boot({ key: 'OWNER', up: true });
  b.fire(syntax);
  check('once the app is up the guard is silent (a session keeps its own errors)', b.root.innerHTML === '' && b.posts.length === 0);

  b = boot({ key: 'OWNER' });
  b.root.firstChild = {};
  b.window.musammiTell('render: boom');
  check('a crash of the first render: the error screen stays, the server is told', b.root.innerHTML === '' && b.posts[0]?.body.events[0] === '0s boot failed: render: boom', b.posts[0]?.body.events);
}

// ── 5. the Worker keeps such sessions ───────────────────────────────────
{
  const kv = new Map<string, { value: string; metadata: any }>();
  const env: any = {
    ACCESS_KEY: 'OWNER',
    GUEST_KEYS: '',
    SESSIONS: {
      getWithMetadata: async (k: string) => ({ value: null, metadata: kv.get(k)?.metadata ?? null }),
      put: async (k: string, value: string, o: any) => void kv.set(k, { value, metadata: o?.metadata }),
    },
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
  };
  const post = (key: string, body: BodyInit, type = 'application/json') => worker.fetch(new Request('https://musammi.example/api/sessions', { method: 'POST', headers: { 'X-Access-Key': key, 'Content-Type': type }, body }), env);
  const at = Date.UTC(2026, 10, 10, 9, 0, 0);
  const session = { at, end: at + 40_000, riwaya: 'warsh', where: [], lines: [], events: ['0s build index-AAAA.js', '0s env key=link worklet=1', '0s start failed: NotAllowedError: Permission denied'], ua: 'UA' };
  let r = await post('OWNER', JSON.stringify(session));
  const key = 's:2026-11-10T09:00:00.000Z';
  check('a session with no line is kept, under its start time', r.status === 200 && kv.has(key) && JSON.parse(kv.get(key)!.value).events.length === 3 && JSON.parse(kv.get(key)!.value).lines.length === 0, { status: r.status, keys: [...kv.keys()] });
  r = await post('OWNER', gzipSync(JSON.stringify({ ...session, end: at + 90_000, events: [...session.events, '90s ended: x'] })), 'application/json+gzip');
  check('…gzipped too, the later save replacing the earlier', r.status === 200 && JSON.parse(kv.get(key)!.value).events.length === 4 && kv.get(key)!.metadata.end === at + 90_000, kv.get(key)?.metadata);
  r = await post('OLD-OR-MISTYPED', JSON.stringify(session));
  check('a key the server does not know: 401 (the app then says the session is not saved)', r.status === 401 && kv.size === 1, { status: r.status });
}

// ── 6. the last save of a session reaches the server ────────────────────
{
  // a phone: its store, a clock the test moves, and a server that answers as told
  const phone = (answers: (number | 'dead' | 'never')[]) => {
    const kept = new Map<string, string>();
    const sent: { at: number; body: any; keepalive?: boolean; type: string }[] = [];
    let now = 1_000_000;
    const waits: number[] = [];
    const deps = {
      store: { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string | null) => void (v === null ? kept.delete(k) : kept.set(k, v)) },
      gzip: async (json: string) => ({ body: new Blob([json]), type: 'application/json+gzip' }),
      now: () => now,
      wait: async (ms: number) => void (waits.push(ms), (now += ms)),
      fetch: async (_url: string, init: any) => {
        const a = answers.length > 1 ? answers.shift()! : answers[0];
        sent.push({ at: now, body: JSON.parse(typeof init.body === 'string' ? init.body : await init.body.text()), keepalive: init.keepalive, type: init.headers['Content-Type'] });
        if (a === 'never') return new Promise<never>(() => {}); // the page died with the request
        if (a === 'dead') throw new TypeError('Failed to fetch');
        return { ok: a === 200, status: a };
      },
    };
    const unsent = () => JSON.parse(kept.get(UNSENT_KEY) ?? '[]') as { at: number; end: number; json: string }[];
    return { sender: new SessionSender(deps), sent, waits, unsent, kept, tick: (ms: number) => (now += ms) };
  };
  const at = Date.UTC(2026, 10, 8, 23, 4, 47);
  const save = (sec: number, extra: string[] = []) => JSON.stringify({ at, end: at + sec * 1000, lines: [], events: ['0s build index-AAAA.js', `${sec}s cut lvl=0.005`, ...extra] });

  let p = phone(['dead', 503, 200]);
  let ok = await p.sender.send(at, at + 105_000, save(105, ['105s ended: x']), 'OWNER', { last: true });
  check('the last save fails twice (no network, then a 503): sent a third time, and the server has it', ok && p.sent.length === 3 && p.waits.join() === RETRY_MS.slice(0, 2).join() && p.unsent().length === 0, { ok, sent: p.sent.length, waits: p.waits, unsent: p.unsent().length });

  p = phone(['dead']);
  ok = await p.sender.send(at, at + 105_000, save(105), 'OWNER', { last: true });
  check('…the network gone for good: four tries, and the save stays on the phone', !ok && p.sent.length === 1 + RETRY_MS.length && p.unsent().length === 1 && p.unsent()[0].end === at + 105_000, { ok, sent: p.sent.length, unsent: p.unsent().map((x) => x.end - at) });
  const next = phone([200]);
  next.kept.set(UNSENT_KEY, p.kept.get(UNSENT_KEY)!);
  const n = await next.sender.resend('OWNER');
  check('…the next launch sends it', n === 1 && next.sent.length === 1 && next.sent[0].body.end === at + 105_000 && next.unsent().length === 0, { n, sent: next.sent.map((x) => x.body.end - at), unsent: next.unsent().length });
  const off = phone(['dead']);
  off.kept.set(UNSENT_KEY, p.kept.get(UNSENT_KEY)!);
  await off.sender.resend('OWNER');
  check('…a launch with no network keeps it for the one after', off.unsent().length === 1);

  p = phone(['never']);
  void p.sender.send(at, at + 105_000, save(105), 'OWNER', { last: true });
  check('the page dies as the last save is made: it is on the phone already (kept before anything asynchronous)', p.unsent().length === 1 && JSON.parse(p.unsent()[0].json).events.length === 2, p.unsent().map((x) => x.end - at));

  p = phone([503]);
  ok = await p.sender.send(at, at + 60_000, save(60), 'OWNER');
  check('a save with another after it (the minute\'s): sent once, nothing kept on the phone', !ok && p.sent.length === 1 && p.unsent().length === 0 && p.waits.length === 0, { sent: p.sent.length, waits: p.waits });

  p = phone([200]);
  const first = p.sender.send(at, at + 180_000, save(180), 'OWNER');
  await new Promise((r) => setTimeout(r, 0)); // (its request has left)
  p.tick(100);
  const last = p.sender.send(at, at + 180_100, save(180, ['180s ended: idle']), 'OWNER', { last: true });
  const both = await Promise.all([first, last]);
  check('the minute\'s save and the session\'s end 0.1 s apart (KV: one write a second for a key): the second leaves 1.2 s after the first',
    both.join() === 'true,true' && p.sent.length === 2 && p.sent[1].at - p.sent[0].at >= SPACING_MS && p.sent[1].body.events.length === 3 && p.unsent().length === 0, { both, at: p.sent.map((x) => x.at), waits: p.waits });

  p = phone([200]);
  const a1 = p.sender.send(at, at + 1000, save(1), 'OWNER');
  const a2 = p.sender.send(at, at + 1100, save(1.1), 'OWNER');
  const a3 = p.sender.send(at, at + 1200, save(1.2), 'OWNER', { last: true });
  const three = await Promise.all([a1, a2, a3]);
  check('three saves in a row: the one waiting gives way to the newest', three.join() === 'true,false,true' && p.sent.map((x) => x.body.end - at).join() === '1000,1200', { three, sent: p.sent.map((x) => x.body.end - at) });

  p = phone([401]);
  let refused = 0;
  ok = await p.sender.send(at, at + 105_000, save(105), 'MISTYPED', { last: true, onRefused: () => refused++ });
  check('a key the server refuses: said once, not tried again, nothing kept', !ok && refused === 1 && p.sent.length === 1 && p.unsent().length === 0, { refused, sent: p.sent.length });

  p = phone(['dead', 200]);
  await p.sender.send(at, at + 50_000, save(50), 'OWNER', { last: true });
  check('a save made as the app was hidden, sent at its second try: not kept', p.unsent().length === 0 && p.sent.length === 2, { sent: p.sent.length });
  p = phone(['dead', 'dead', 'dead', 'dead', 200]);
  await p.sender.send(at, at + 50_000, save(50), 'OWNER', { last: true });
  const keptAt50 = p.unsent().length;
  await p.sender.send(at, at + 110_000, save(110), 'OWNER'); // the app came back: the next minute's save
  check('…one that never left, then a later save of the same session taken by the server: the copy goes', keptAt50 === 1 && p.unsent().length === 0, { keptAt50, unsent: p.unsent().length });

  // a phone whose store is full: it refuses the whole session silently (the app's store swallows the error), and takes it with its last events
  {
    const mem = new Map<string, string>();
    const full = { get: (k: string) => mem.get(k) ?? null, set: (k: string, v: string | null) => void (v === null ? mem.delete(k) : v.length > 100_000 ? undefined : mem.set(k, v)) };
    const long = JSON.stringify({ at, end: at + 900_000, lines: [], events: Array.from({ length: 6000 }, (_, i) => `${i}s cut lvl=0.00${i % 10}`) });
    const s = new SessionSender({ fetch: () => new Promise<never>(() => {}), store: full, gzip: async (json) => ({ body: new Blob([json]), type: 'application/json' }) });
    void s.send(at, at + 900_000, long, 'OWNER', { last: true });
    const copy = JSON.parse(mem.get(UNSENT_KEY) ?? '[]')[0];
    check('a full store: the last save is kept with its last 3000 events', !!copy && JSON.parse(copy.json).events.length === 3000 && JSON.parse(copy.json).events.at(-1) === '5999s cut lvl=0.009', copy ? JSON.parse(copy.json).events.length : 'nothing kept');
  }

  // against the Worker itself: the save of 60 s is there, the last one arrives late (the next launch), an older one after it changes nothing
  const kv = new Map<string, { value: string; metadata: any }>();
  let puts = 0;
  const env: any = {
    ACCESS_KEY: 'OWNER',
    GUEST_KEYS: '',
    SESSIONS: {
      getWithMetadata: async (k: string) => ({ value: null, metadata: kv.get(k)?.metadata ?? null }),
      put: async (k: string, value: string, o: any) => void (puts++, kv.set(k, { value, metadata: o?.metadata })),
    },
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
  };
  const toWorker = async (url: string, init: any) => {
    const r = await worker.fetch(new Request('https://musammi.example' + url, { method: init.method, headers: init.headers, body: init.body }), env);
    return { ok: r.ok, status: r.status };
  };
  const mem = new Map<string, string>();
  const real = () => new SessionSender({ fetch: toWorker, store: { get: (k) => mem.get(k) ?? null, set: (k, v) => void (v === null ? mem.delete(k) : mem.set(k, v)) }, gzip: async (json) => ({ body: new Blob([gzipSync(json)]), type: 'application/json+gzip' }), wait: async () => {} });
  await real().send(at, at + 60_000, save(60), 'OWNER');
  const dying = new SessionSender({ fetch: () => new Promise<never>(() => {}), store: { get: (k) => mem.get(k) ?? null, set: (k, v) => void (v === null ? mem.delete(k) : mem.set(k, v)) }, gzip: async (json) => ({ body: new Blob([json]), type: 'application/json' }) });
  void dying.send(at, at + 105_000, save(105, ['105s ended: x']), 'OWNER', { last: true });
  const k = 's:2026-11-08T23:04:47.000Z';
  const before = JSON.parse(kv.get(k)!.value).end - at;
  const resent = await real().resend('OWNER');
  check('the Worker: the save of 60 s, the page killed at 105 s, the next launch: the session is whole', before === 60_000 && resent === 1 && JSON.parse(kv.get(k)!.value).end - at === 105_000 && JSON.parse(kv.get(k)!.value).events.at(-1) === '105s ended: x' && !mem.has(UNSENT_KEY), { before, resent, end: JSON.parse(kv.get(k)!.value).end - at });
  const was = puts;
  await real().send(at, at + 90_000, save(90), 'OWNER', { last: true });
  check('…an older save arriving after it is not written over it', puts === was && JSON.parse(kv.get(k)!.value).end - at === 105_000, { puts, was });
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
