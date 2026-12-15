// A stop while the fath's piece is still on its way (FF, campaign 2026-12-15; the stop paths checked after I1 #30).
// FathPlayer.play() fetches and decodes the piece when it was not prefetched («(not prefetched)», 28 times in the saved
// sessions); a stop() in that time found no clip to stop, and the clip started after it: over the riwaya sheet (hold),
// on the mushaf page (setMode), or after his tap on the orb (stopMushaf asked `playing`, false while loading). Since,
// every stop() counts, a play() stopped while loading plays nothing and resolves, and `playing` covers the loading.
// Through the session too: the tap reopens the turn and no clip plays.
// Build: client/node_modules/.bin/esbuild test/fath_stop_loading_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/fsl.mjs
// Run:   node /tmp/hw/fsl.mjs   (from the repo root; exit 1 on a failure)
import { FathPlayer } from '../client/src/live/fath';
import { RecitationSession } from '../client/src/live/session';

let fails = 0;
const check = (name: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : ' ' + JSON.stringify(info)}`);
  if (!ok) fails++;
};
const sources: any[] = [];
const ctx: any = {
  currentTime: 0,
  destination: {},
  createGain: () => ({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect: (x: any) => x }),
  createBufferSource: () => {
    const src: any = { onended: null, started: false, connect: (g: any) => g, start() { src.started = true; }, stop() { setTimeout(() => src.onended?.(), 0); } };
    sources.push(src);
    return src;
  },
};
const URL0 = 'https://x/093.mp3';
const span = { url: URL0, start: 894.74, end: 913.85, reciter: 'test', words: 'كلمات' } as any;
const settled = (p: Promise<unknown>, ms = 50) => Promise.race([p.then(() => true, () => true), new Promise((r) => setTimeout(() => r(false), ms))]);
const tick = () => new Promise((r) => setTimeout(r, 0));
/** A player whose piece arrives when `land()` is called (a fetch under way). */
function loadingPlayer() {
  const player = new FathPlayer(() => ctx, () => {});
  let land: () => void = () => {};
  const piece = new Promise((r) => (land = () => r({ url: URL0, t0: 893, buffer: { duration: 22 } })));
  (player as any).piece = () => piece; // (the fetch and the decode: not in memory yet)
  return { player, land };
}

{
  const { player, land } = loadingPlayer();
  const n = sources.length;
  const p = player.play(span, 1);
  await tick();
  check('while its piece is on its way, the clip counts as playing (a tap can stop it)', player.playing);
  player.stop();
  check('stopped while loading: nothing is playing', !player.playing);
  land();
  check('…play() resolves (the turn can reopen)', await settled(p));
  check('…and no clip starts when the piece arrives', sources.slice(n).every((s) => !s.started), sources.slice(n).length);
}
{
  const { player, land } = loadingPlayer();
  const n = sources.length;
  const p = player.play(span, 1);
  await tick();
  land();
  await tick();
  check('not stopped: the clip plays when its piece arrives', sources.length === n + 1 && sources[n].started && player.playing);
  sources[n].onended();
  check('…and resolves when it ends', await settled(p));
}

// ── through the session: his tap while the fath loads ──
{
  const g = globalThis as any;
  g.WebSocket = { OPEN: 1 };
  g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  g.requestAnimationFrame = () => 0;
  const events: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran: [], surahs: [], diffs: {}, toHafs: {} } } as any, ev);
  const { player, land } = loadingPlayer();
  s.fath = player;
  s.outCtx = ctx;
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  s.ready = true;
  s.closing = true;
  s.fathSpan = async () => span;
  let reopened = 0;
  s.reopen = () => reopened++;
  const n = sources.length;
  const done = s.playFath('طلب القارئ الفتح', 'كلمات');
  await tick();
  check('session: the fath is under way (fathClip)', s.fathClip === true);
  s.stopMushaf(true); // the orb
  land();
  check('session: playFath goes on', await settled(done));
  check('session: his tap stopped it («fath clip stopped by a tap»), the turn reopened, fathClip cleared', events.includes('fath clip stopped by a tap') && reopened === 1 && s.fathClip === false, { events, reopened, fathClip: s.fathClip });
  check('session: no clip sounded after his tap', sources.slice(n).every((x) => !x.started));
}
// ── RV 12-15 #2: a stop while the piece is still downloading on a slow network (the piece never lands here) ──
{
  const { player } = loadingPlayer();
  const p = player.play(span, 1);
  await tick();
  player.stop();
  check('RV#2: stopped while downloading, play() resolves at once (no wait for the download)', await settled(p));
  check('RV#2: …and says it did not play', (await p) === false);
  const { player: p2, land: land2 } = loadingPlayer();
  const q = p2.play(span, 1);
  await tick();
  land2();
  await tick();
  sources.at(-1).onended();
  check('RV#2: a clip that sounded says so', (await q) === true);
}
{
  const g = globalThis as any;
  const events: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran: [], surahs: [], diffs: {}, toHafs: {} } } as any, ev);
  const { player } = loadingPlayer(); // the download never ends while he waits
  s.fath = player;
  s.outCtx = ctx;
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  s.ready = true;
  s.closing = true;
  s.fathSpan = async () => ({ ...span, s: 93, to: { ayah: 5, word: 2 } });
  s.reopen = () => {};
  const before = s.heardLast;
  const done = s.playFath('طلب القارئ الفتح', 'كلمات');
  await tick();
  s.stopMushaf(true); // his tap, then he recites at once
  check('RV#2 session: playFath ends at once though the download goes on', await settled(done));
  check('RV#2 session: fathClip cleared at once (his mic frames are no longer dropped)', s.fathClip === false);
  check('RV#2 session: no «heard last» fath and no fath end for a clip he never heard', s.heardLast === before && !s.fathEnd, { heardLast: s.heardLast?.kind, fathEnd: s.fathEnd });
  void g;
}
console.log(fails ? `${fails} FAILED` : 'all OK');
process.exit(fails ? 1 : 0);
