// X27 (R1 F1): the time of his transcript's handler on his first chunks after a resume (guessPlace's search), a run-up
// from the ayah before the resume place, read right. Build with esbuild like the tests; run from the repo root.
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { normalizeTranscript } from '../client/src/utils/arabic';
const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
g.fetch = async () => ({ ok: false, status: 404 });
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json') as any[], surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
let now = 1_000_000;
Date.now = () => now;
for (const [s0, a0] of [[11, 85], [2, 30], [26, 60], [18, 20]]) {
  const ev: any = new Proxy({}, { get: () => () => {} });
  const t0 = performance.now();
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: s0, a: a0, w: 0, ago: 0 } } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  Object.assign(s, { ready: true, lastActiveAt: Date.now(), startTurnAudio() {}, extendReference() {}, prefetchFath() {}, play() {}, outCtx: { currentTime: 100 } });
  s.resume();
  const setup = performance.now() - t0;
  s.closing = false;
  const before = mushaf.quran.find((x) => x.s === s0 && x.a === a0 - 1);
  const ws = normalizeTranscript(before.c).split(' ');
  const times: string[] = [];
  for (let i = 0; i < Math.min(ws.length, 12); i += 4) {
    now += 500;
    const t1 = performance.now();
    s.handle({ serverContent: { inputTranscription: { text: ws.slice(i, i + 4).join(' ') + ' ' } } });
    times.push((performance.now() - t1).toFixed(1));
  }
  console.log(`resume ${s0}:${a0}, run-up from ${s0}:${a0 - 1} in chunks of 4: setup ${setup.toFixed(0)} ms, chunks ${times.join(' / ')} ms`);
}
process.exit(0);
