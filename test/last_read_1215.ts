// play_recitation(last_read) when he has read nothing yet in this session (R7 2026-12-15): three real requests were
// refused «nothing read yet» at a session's start (P2 audit of the 98 sessions since 12-06):
//  - 12-10 01:56 «اقرأ الآية التالية» 5 s into a session started 4 min after the 01:52 one (he had read 40:22, the fath
//    gave 40:23; not resumed: the place was not on the page shown);
//  - 12-14 17:18 «اقرأ» 10 s in;
//  - 12-14 23:21 «أكمل أكمل أكمل التلاوة» after Luqman 1–3 played and stopped by «حسبك» (the model itself played 31:4
//    eleven seconds later, on his second request).
// Now: asked to go on after a playback of this session → the ayat after it (askedRange's «التالية»); else the place the
// last session stopped at (the app's saved place, any age) → his last run there, or with «التالية»/«أكمل» the ayah after.
// Nothing of either: refused as before. A run he read in this session is played as before.
// Build: client/node_modules/.bin/esbuild test/last_read_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/lr.mjs
// Run:   node /tmp/hw/lr.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { unreadPlay } from '../client/src/live/requests';
(globalThis as any).WebSocket = { OPEN: 1 };
(globalThis as any).fetch = async (url: string) => {
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')), arrayBuffer: async () => new ArrayBuffer(8) } : { ok: false, status: 404, json: async () => { throw new Error('404'); } };
};
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const ayahCount = (s: number) => surahs.find((x: any) => x.no === s)?.ayah_count ?? 0;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const NOTHING = 'لم يقرأ القارئ شيئاً بعد';

// ── the pure rule ──
const at4022 = { s: 40, a: 23, w: 0, read: { from: 22, to: 22 } }; // stopped at the end of 40:22 (the fath of 40:23 heard)
check('12-10 01:56 «اقرأ الآية التالية», saved 40:22: 40:23', JSON.stringify(unreadPlay('اقرأ الآية التالية.', null, at4022, ayahCount)) === JSON.stringify({ s: 40, from: 23, to: 23, why: 'saved' }), unreadPlay('اقرأ الآية التالية.', null, at4022, ayahCount));
check('«اقرأ» alone, saved 40:22: his last run, 40:22', JSON.stringify(unreadPlay('اقرأ', null, at4022, ayahCount)) === JSON.stringify({ s: 40, from: 22, to: 22, why: 'saved' }), unreadPlay('اقرأ', null, at4022, ayahCount));
check('saved with no run, mid-ayah (w 3): that ayah', unreadPlay('شغّل ما قرأت', null, { s: 67, a: 5, w: 3 }, ayahCount)?.from === 5);
check('saved with no run, w 0: the ayah before', unreadPlay('شغّل ما قرأت', null, { s: 67, a: 5, w: 0 }, ayahCount)?.from === 4);
const lq = { s: 31, from: 1, to: 3 };
check('12-14 23:21 «أكمل أكمل أكمل التلاوة» after 31:1–3 played: 31:4–6', JSON.stringify(unreadPlay('أكمل أكمل أكمل التلاوة.', lq, null, ayahCount)) === JSON.stringify({ s: 31, from: 4, to: 6, why: 'played' }), unreadPlay('أكمل أكمل أكمل التلاوة.', lq, null, ayahCount));
// («آية آية» said of a playback is «one after the other», not a one-ayah step: S3 point 5, eead010; a step of one ayah
// only with a talqin word)
check('«واصل آية آية» after 31:1–3: 31:4–6 (no one-ayah cut)', unreadPlay('واصل آية آية', lq, null, ayahCount)?.to === 6, unreadPlay('واصل آية آية', lq, null, ayahCount));
check('…a playback of this session comes before a saved place', unreadPlay('أكمل', lq, at4022, ayahCount)?.why === 'played');
check('«شغّل ما قرأت» after a playback, no saved place: nothing (he read nothing)', unreadPlay('شغّل ما قرأت', lq, null, ayahCount) === null);
check('«التالية» after the surah\'s last ayah played: nothing', unreadPlay('التالية', { s: 31, from: 31, to: ayahCount(31) }, null, ayahCount) === null);
check('nothing played, nothing saved: nothing', unreadPlay('اقرأ', null, null, ayahCount) === null);

// ── in the session ──
function session(deps: Record<string, unknown> = {}) {
  const events: string[] = [], sent: any[] = [];
  const ev: any = new Proxy({ onEvent: (e: string) => events.push(e) }, { get: (t: any, k) => t[k] ?? (() => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {}, toHafs: {} }, ...deps } as any, ev);
  s.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)) };
  s.ready = true;
  for (const f of ['startTurnAudio', 'reopen', 'extendReference', 'prefetchFath', 'play', 'playFath', 'playMushaf']) s[f] = () => {};
  s.connectedAt = Date.now();
  s.tracker = new PositionTracker();
  const hear = (text: string) => s.handle({ serverContent: { inputTranscription: { text } } });
  const call = async (args: any) => {
    sent.length = 0;
    s.voiceSinceGen = 900;
    s.handle({ toolCall: { functionCalls: [{ id: '1', name: 'play_recitation', args }] } });
    for (let i = 0; i < 600 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
    return JSON.stringify(sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response ?? {});
  };
  return { s, events, hear, call };
}
const saved = { riwaya: 'warsh', ...at4022, ago: 4 };
{
  const { hear, call, events } = session({ saved });
  hear('اقرأ الآية التالية.');
  const r = await call({ last_read: true });
  check('session 12-10 01:56: the saved place\'s next ayah, 40:23, not refused, the model told whence', r.includes('من آخر موضع وقف عنده في جلسة سابقة (قبل 4 دقائق)') && r.includes('الآيات 23') && events.some((e) => e === 'play_recitation last_read: nothing read yet, the saved place (4 min ago): 40:23–23'), { r: r.slice(0, 90), ev: events.filter((e) => e.includes('last_read')) });
}
{
  const { s, hear, call, events } = session({ saved });
  s.lastPlayed = { s: 31, from: 1, to: 3 };
  hear('أكمل أكمل أكمل التلاوة.');
  const r = await call({ last_read: true });
  check('session 12-14 23:21: after Luqman 1–3 played, 31:4–6', r.includes('ما بعد آخر ما شُغّل') && r.includes('الآيات 4–6') && events.some((e) => e === 'play_recitation last_read: nothing read yet, after the last played: 31:4–6'), { r: r.slice(0, 90), ev: events.filter((e) => e.includes('last_read')) });
}
{
  const { hear, call, events } = session();
  hear('اقرأ');
  const r = await call({ last_read: true });
  check('session 12-14 17:18 with no saved place (the session before had none): refused as before', r.includes(NOTHING) && events.includes('play_recitation last_read: nothing read yet, not played'), r.slice(0, 90));
}
{
  const { hear, call, events } = session({ saved: { ...saved, riwaya: 'qalun' } });
  hear('اقرأ');
  const r = await call({ last_read: true });
  check('a place saved in another riwaya: refused as before', r.includes(NOTHING), { r: r.slice(0, 90), ev: events.filter((e) => e.includes('last_read')) });
}
{
  const { s, hear, call, events } = session({ saved });
  s.current = { s: 67, a: 1 }; // a place opened in this session, nothing read there yet
  hear('اقرأ');
  const r = await call({ last_read: true });
  check('a place opened in this session: the saved one is not used (refused as before)', r.includes(NOTHING), { r: r.slice(0, 90), ev: events.filter((e) => e.includes('last_read')) });
}
{
  const { s, hear, call, events } = session({ saved });
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 67, 1), false, {});
  s.tracker = t;
  s.lastRead = { s: 67, from: 1, to: 2 };
  hear('شغّل ما قرأت');
  const r = await call({ last_read: true });
  check('he read in this session: his run, as before (no fallback event)', !r.includes(NOTHING) && !events.some((e) => e.includes('last_read: nothing read')), { r: r.slice(0, 90), ev: events.filter((e) => e.includes('last_read')) });
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
