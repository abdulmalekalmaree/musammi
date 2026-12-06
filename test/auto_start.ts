// The installed app's start without a tap (client/src/utils/autoStart.ts), on the sessions that started by themselves
// on 12-01 03:25:00, 12-02 19:09:00 and 12-03 10:00:59 (archive/campaign-2026-12-05/M2-empty-sessions.md): opened,
// hidden 3-8 s later, mic max=0.004, the mic and a Live connection held in silence until Chrome froze the page.
// What holds now (a fake clock, a fake page, a fake session):
//  1. opened and put away before a word of his: the session ends 10 s after, with an event saying why; shown again,
//     it starts again, like a new launch;
//  2. opened on a hidden page: nothing starts until it is shown;
//  3. a session that heard his voice, one shown again within the 10 s, and one he started with a tap are never ended here;
//  4. a session he ended himself is not started again when the page comes back;
//  5. update.ts reloads only when idle, and the App's idle includes a start still connecting (12-06 X11/X20);
//  6. the env line says how the page was loaded (navigate/reload, +discarded, +update) and its age; the mark update.ts
//     leaves is read once and only names the load: a page it reloaded still starts like any launch.
// Build: client/node_modules/.bin/esbuild test/auto_start.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/as.mjs
// Run:   node /tmp/hw/as.mjs   (exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { AUTO_HIDDEN_MS, AutoStart, UPDATE_RELOAD_KEY, UPDATE_RELOAD_MS, markUpdateReload, pageLoad, takeUpdateReload } from '../client/src/utils/autoStart';
import { envLine } from '../client/src/utils/device';

let now = 0;
const timers = new Map<number, { at: number; fn: () => void }>();
let tid = 0;
const g = globalThis as any;
g.setTimeout = (fn: () => void, ms = 0) => (timers.set(++tid, { at: now + ms, fn }), tid);
g.clearTimeout = (id: number) => void timers.delete(id);
function advance(ms: number) {
  const end = now + ms;
  for (;;) {
    const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
    if (!due) break;
    timers.delete(due[0]);
    now = due[1].at;
    due[1].fn();
  }
  now = end;
}

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};

function make(hiddenAtLaunch = false) {
  const w = {
    hidden: hiddenAtLaunch,
    session: null as { voice: boolean; heardVoice(): boolean } | null,
    starts: [] as number[],
    stops: [] as string[],
    auto: null as unknown as AutoStart,
  };
  const startSession = (auto: boolean) => {
    w.auto.started(auto);
    w.starts.push(now);
    w.session = { voice: false, heardVoice() { return this.voice; } };
  };
  w.auto = new AutoStart({
    start: () => startSession(true),
    stop: (e) => {
      w.stops.push(e);
      w.session = null;
    },
    session: () => w.session,
    hidden: () => w.hidden,
  });
  const page = (hidden: boolean) => {
    w.hidden = hidden;
    w.auto.visibility();
  };
  const tap = () => startSession(false);
  const userStop = () => (w.session = null);
  return { w, page, tap, userStop };
}

{
  console.log('\n## 1. 12-01 03:25:00: opened, hidden at 3 s, silent; shown again at 43 s');
  now = 0;
  timers.clear();
  const { w, page } = make();
  w.auto.launched();
  check('started at once on a page he sees', w.starts.length === 1 && w.auto.state === 'running');
  advance(3000);
  page(true);
  advance(AUTO_HIDDEN_MS - 100);
  check('still on just before 10 s hidden', w.stops.length === 0 && !!w.session);
  advance(200);
  check('ended 10 s after it was hidden, with the event', w.stops.length === 1 && /hidden before a word/.test(w.stops[0]) && !w.session && w.auto.state === 'again', w.stops);
  advance(30_000);
  page(false);
  check('shown again: started again, like a new launch', w.starts.length === 2 && w.auto.state === 'running' && !!w.session, w.starts);
}

{
  console.log('\n## 2. opened on a hidden page');
  now = 0;
  timers.clear();
  const { w, page } = make(true);
  w.auto.launched();
  advance(60_000);
  check('nothing started while hidden', w.starts.length === 0 && w.auto.state === 'again');
  page(false);
  check('started when shown', w.starts.length === 1 && !!w.session);
}

{
  console.log('\n## 3a. he spoke before the page was hidden');
  now = 0;
  timers.clear();
  const { w, page } = make();
  w.auto.launched();
  advance(5000);
  w.session!.voice = true;
  page(true);
  advance(60_000);
  check('not ended', w.stops.length === 0 && !!w.session);
}

{
  console.log('\n## 3b. hidden 5 s, shown again (a notification shade, the Assistant)');
  now = 0;
  timers.clear();
  const { w, page } = make();
  w.auto.launched();
  advance(2000);
  page(true);
  advance(5000);
  page(false);
  advance(60_000);
  check('not ended, not started twice', w.stops.length === 0 && w.starts.length === 1);
}

{
  console.log('\n## 3b2. auto-started, he used it by touch only (a typed request, the mushaf), then left it');
  now = 0;
  timers.clear();
  const { w, page } = make();
  w.auto.launched();
  advance(20_000);
  w.auto.touched();
  page(true);
  advance(60_000);
  check('not ended: it is his', w.stops.length === 0 && !!w.session && w.auto.state === 'none');
}

{
  console.log('\n## 3c. a session he started with a tap, hidden and silent');
  now = 0;
  timers.clear();
  const { w, page, tap } = make();
  tap();
  page(true);
  advance(120_000);
  check('never ended here', w.stops.length === 0 && !!w.session && w.auto.state === 'none');
}

{
  console.log('\n## 4. an auto-started session he ended himself');
  now = 0;
  timers.clear();
  const { w, page, userStop } = make();
  w.auto.launched();
  advance(5000);
  userStop();
  page(true);
  advance(60_000);
  page(false);
  check('not started again', w.starts.length === 1 && w.stops.length === 0);
}

{
  console.log('\n## 5. update.ts: a reload only when idle, the mark just before it');
  const g2 = globalThis as any;
  const order: string[] = [];
  let served = 'index-NEW.js';
  g2.document = { querySelector: () => ({ src: 'https://m.example/assets/index-OLD.js' }) };
  g2.location = { reload: () => order.push('reload') };
  g2.fetch = async () => ({ ok: true, text: async () => `<script type="module" src="/assets/${served}"></script>` });
  const { reloadIfStale, BUILD } = await import('../client/src/update');
  check("the page's build read", BUILD === 'index-OLD.js', BUILD);
  await reloadIfStale(() => true, () => order.push('mark'));
  check('newer build, idle: mark then reload', order.join(',') === 'mark,reload', order);
  order.length = 0;
  await reloadIfStale(() => false, () => order.push('mark'));
  check('not idle (a session, or a start still connecting): no mark, no reload', order.length === 0, order);
  served = 'index-OLD.js';
  await reloadIfStale(() => true, () => order.push('mark'));
  check('same build: no mark, no reload', order.length === 0, order);
  delete g2.document;
  delete g2.location;
  const app = readFileSync('client/src/App.tsx', 'utf8');
  check("App's idle for update.ts includes a start still connecting (startedAt)",
    /reloadIfStale\(\(\) => !session\.current && !startedAt\.current, \(\) => markUpdateReload\(\)\)/.test(app));
  check('App starts the installed app as before (no reload argument)', /auto\.launched\(\);/.test(app));
}

function tabStore() {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

{
  console.log('\n## 6. how the page was loaded, in the env line');
  const tab = tabStore();
  markUpdateReload(tab, 1_000_000);
  check('the mark is read', takeUpdateReload(tab, 1_002_500) === true);
  check('the mark is read once', tab.m.size === 0 && takeUpdateReload(tab, 1_002_600) === false);
  markUpdateReload(tab, 0);
  check('a mark older than 60 s: not this reload, and gone', takeUpdateReload(tab, UPDATE_RELOAD_MS + 1) === false && tab.m.size === 0);
  tab.m.set(UPDATE_RELOAD_KEY, 'not a time');
  check('a broken mark: none', takeUpdateReload(tab, 0) === false && tab.m.size === 0);
  markUpdateReload(tab, 10_000);
  check('a mark from the future (clock moved back): none', takeUpdateReload(tab, 5000) === false);
  check('no sessionStorage (node): none, no throw', takeUpdateReload(undefined, 0) === false);
  // a page update.ts reloaded still starts by itself, like any launch (the lead held X11's «no auto-start» back)
  now = 0;
  timers.clear();
  const r = make();
  r.w.auto.launched();
  check('a page reloaded by update.ts starts as any launch', r.w.starts.length === 1 && r.w.auto.state === 'running');
  const g2 = globalThis as any;
  const real = performance.getEntriesByType.bind(performance);
  (performance as any).getEntriesByType = (t: string) => (t === 'navigation' ? [{ type: 'reload' }] : real(t));
  g2.document = { wasDiscarded: true };
  check('reload, discarded by the browser', pageLoad(false) === 'reload+discarded', pageLoad(false));
  g2.document = {};
  check('reload by update.ts', pageLoad(true) === 'reload+update', pageLoad(true));
  (performance as any).getEntriesByType = (t: string) => (t === 'navigation' ? [{ type: 'navigate' }] : real(t));
  check('a launch', pageLoad(false) === 'navigate', pageLoad(false));
  (performance as any).getEntriesByType = () => [];
  check('unknown', pageLoad(false) === '?', pageLoad(false));
  (performance as any).getEntriesByType = real;
  delete g2.document;
  const line = envLine('KEY', null, false, { load: 'reload+update', age: 2400 });
  check('env ends with load= and page=', / load=reload\+update page=2s$/.test(line), line);
  check('env without them as before', !/load=|page=/.test(envLine('KEY', null, false)));
  const app = readFileSync('client/src/App.tsx', 'utf8');
  check('App reads the mark once at the page start', /^const PAGE_LOAD = pageLoad\(takeUpdateReload\(\)\);/m.test(app));
  check("App logs the page's load in env", /envLine\(accessKey, geminiKey, isGuest\(accessKey\), \{ load: PAGE_LOAD, age: performance\.now\(\) \}\)/.test(app));
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
