// The installed app's start without a tap (client/src/utils/autoStart.ts), on the sessions that started by themselves
// on 12-01 03:25:00, 12-02 19:09:00 and 12-03 10:00:59 (archive/campaign-2026-12-05/M2-empty-sessions.md): opened,
// hidden 3-8 s later, mic max=0.004, the mic and a Live connection held in silence until Chrome froze the page.
// What holds now (a fake clock, a fake page, a fake session):
//  1. opened and put away before a word of his: the session ends 10 s after, with an event saying why; shown again,
//     it starts again, like a new launch;
//  2. opened on a hidden page: nothing starts until it is shown;
//  3. a session that heard his voice, one shown again within the 10 s, and one he started with a tap are never ended here;
//  4. a session he ended himself is not started again when the page comes back.
// Build: client/node_modules/.bin/esbuild test/auto_start.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/as.mjs
// Run:   node /tmp/hw/as.mjs   (exit 1 on a failure)
import { AUTO_HIDDEN_MS, AutoStart } from '../client/src/utils/autoStart';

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

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
