// P4 (2026-12-15): a model message or mic frame whose handling held the page SLOW_STEP_MS (150 ms) or more is kept with
// the session as «slow step N ms: what» (session.ts slowStep), 30 times at most; a quicker one says nothing. It is how his
// phone's own time before a «أعِد» shows (the replays measured 0.4-1 s of a VM core's, now ~0.1 s).
// Build: client/node_modules/.bin/esbuild test/slow_step.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/slow.mjs
// Run:   node /tmp/hw/slow.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession, tailCounts } from '../client/src/live/session';

const g = globalThis as any;
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.fetch = async () => ({ ok: false, status: 404 });
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json'), surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
const events: string[] = [];
const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
const t0 = Date.now();
const s: any = new RecitationSession({ mushaf } as any, ev);
const built = Date.now() - t0;
let fails = 0;
const check = (label: string, ok: boolean, info?: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${ok ? '' : JSON.stringify(info)}`);
  fails += +!ok;
};
const now = Date.now();
s.slowStep(now - 40, { serverContent: { outputTranscription: { text: 'أعِد' } } });
check('a step of 40 ms: nothing kept', !events.some((e) => e.startsWith('slow step')), events);
s.slowStep(now - 320, { serverContent: { outputTranscription: { text: ' أعِد.' } } });
check('320 ms on the teacher\'s «أعِد»: kept, with its words', events.some((e) => /^slow step 3\d\d ms: teacher «أعِد\.»$/.test(e)), events);
s.slowStep(now - 200, { serverContent: { inputTranscription: { text: 'عبس وتولى' } } });
s.slowStep(now - 200);
s.slowStep(now - 200, { toolCall: { functionCalls: [] } });
check('…his words, a mic frame, a tool call: each named', ['his words', 'mic frame', 'tool call'].every((w) => events.some((e) => e.endsWith(': ' + w))), events);
for (let i = 0; i < 40; i++) s.slowStep(now - 200);
check('30 at most in a session', events.filter((e) => e.startsWith('slow step')).length === 30, events.length);
// the ayat endings endSlide counts are counted a moment after the session is made (not at his first slide check,
// mid-recitation)
await new Promise((r) => setTimeout(r, 400));
const t1 = Date.now();
const m = tailCounts(mushaf.quran);
check(`the ayat endings are counted 0.3 s after the session is made (made in ${built} ms): asked again, at once, the same counts`, Date.now() - t1 < 5 && m === tailCounts(mushaf.quran) && [...m.values()].reduce((a, b) => a + b, 0) === mushaf.quran.length, { ms: Date.now() - t1 });
process.exit(fails ? 1 : 0);
