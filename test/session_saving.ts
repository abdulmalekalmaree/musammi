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
// - the Worker keeps a session with no line, plain or gzipped, and answers 401 to a key it does not know.
// Build: client/node_modules/.bin/esbuild test/session_saving.ts --bundle --platform=node --format=esm --external:@google/genai --outfile=/tmp/hw/saving.mjs
// Run:   node /tmp/hw/saving.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { deviceLine, envLine, unsupported, worthSaving } from '../client/src/utils/device';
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

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
