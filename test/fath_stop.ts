// I1 #30 (campaign 2026-12-15): a fath clip stopped by a tap never ended. FathPlayer.stop() cleared `current` before
// calling done(), and done() takes a clip that is not `current` for an old one: play() never resolved, so playFath never
// reopened the turn nor cleared fathClip. Live: 12-08 12:31:18 at 117 s («fath clip stopped by a tap», then the mic
// «held» to the end at 207 s, his «اظهر الآية» never written, «أحاول إغلاق المايك ولا يغلق»), and 12-10 01:52:23 at 74 s.
// What holds: play() resolves when the clip is stopped, when another play() replaces it, and when it ends by itself.
// Build: client/node_modules/.bin/esbuild test/fath_stop.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/fs.mjs
import { FathPlayer } from '../client/src/live/fath';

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
    const src: any = { onended: null, connect: (g: any) => g, start() {}, stop() { setTimeout(() => src.onended?.(), 0); } };
    sources.push(src);
    return src;
  },
};
const URL0 = 'https://x/093.mp3';
const span = { url: URL0, start: 894.74, end: 913.85 } as any;
const player = new FathPlayer(() => ctx, () => {});
// the piece is in memory (as after a prefetch): url:from:to of rangeOf(start, end)
(player as any).pieces.set(`${URL0}:893:915`, Promise.resolve({ url: URL0, t0: 893, buffer: { duration: 22 } }));
const settled = (p: Promise<unknown>, ms = 50) => Promise.race([p.then(() => true), new Promise((r) => setTimeout(() => r(false), ms))]);
const tick = () => new Promise((r) => setTimeout(r, 0));

{
  const p = player.play(span, 1);
  await tick();
  check('a clip is playing', player.playing);
  player.stop(); // the tap (session.stopMushaf)
  check('stopped by a tap: play() resolves (the turn can reopen)', await settled(p));
  check('…and nothing is playing', !player.playing);
}
{
  const p1 = player.play(span, 1);
  await tick();
  const p2 = player.play(span, 1);
  check('a second play() ends the first: the first resolves', await settled(p1));
  await tick();
  sources.at(-1).onended();
  check('a clip that ends by itself resolves', await settled(p2));
}
console.log(fails ? `${fails} FAILED` : 'all OK');
process.exit(fails ? 1 : 0);
