// play_recitation's request check in the session (session.ts askedToPlay, W18 12-05): a call while he recites with
// nothing asked is not run (11-27 14:11: «ألف لام را» → 15:1 played over him); his request runs it, also when its words
// come just after the call, and when the teacher first asked back («اقرأ لي» → «من أي سورة؟» → «الملك»); a play the
// teacher chains by itself after it is not his request. Drives RecitationSession.handle() like test/show_timing.ts.
// Build: client/node_modules/.bin/esbuild test/play_timing.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/play_timing.mjs
// Run:   node /tmp/hw/play_timing.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const REFUSED = 'لم يُنفَّذ: لم يطلب القارئ';

function session() {
  const events: string[] = [], sent: any[] = [];
  const ev: any = new Proxy({ onEvent: (e: string) => events.push(e) }, { get: (t: any, k) => t[k] ?? (() => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {}, toHafs: {} } } as any, ev);
  s.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)) };
  s.ready = true;
  s.reciting = true;
  for (const f of ['startTurnAudio', 'reopen', 'extendReference', 'prefetchFath', 'play', 'playFath', 'playMushaf']) s[f] = () => {};
  s.connectedAt = Date.now();
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 15, 1), false, {});
  s.tracker = t;
  const hear = (text: string) => s.handle({ serverContent: { inputTranscription: { text } } });
  const call = (args: any) => {
    sent.length = 0;
    s.handle({ toolCall: { functionCalls: [{ id: '1', name: 'play_recitation', args }] } });
  };
  const answer = async () => {
    for (let i = 0; i < 600 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
    const r = sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response as any;
    return JSON.stringify(r ?? {});
  };
  return { s, events, hear, call, answer };
}
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

{
  const { s, hear, call, answer, events } = session();
  s.voiceSinceGen = 900;
  hear('الر تلك آيات الكتاب ');
  call({ surah: 15, from_ayah: 1 });
  const r = await answer();
  check('reciting 15:1, nothing asked: not run', r.includes(REFUSED) && events.some((e) => e.startsWith('play_recitation not asked for')), r.slice(0, 80));
}
{
  const { s, hear, call, answer } = session();
  s.voiceSinceGen = 900;
  hear('اقرأ لي سورة الملك ');
  call({ surah: 67, from_ayah: 1 });
  const r = await answer();
  check('«اقرأ لي سورة الملك», then the call: run', !r.includes(REFUSED), r.slice(0, 80));
}
{
  const { s, hear, call, answer } = session();
  s.voiceSinceGen = 900;
  hear('من فضلك ');
  call({ surah: 15, from_ayah: 2 });
  await later(60);
  hear('شغل الآية التالية ');
  const r = await answer();
  check('«من فضلك» then «شغّل الآية التالية» 60 ms after the call: run', !r.includes(REFUSED), r.slice(0, 80));
}
{
  const { s, hear, call, answer } = session();
  s.voiceSinceGen = 900;
  hear('اقرأ لي ');
  s.finishYou();
  s.lastAskedAt -= 20000; // the teacher asked back «من أي سورة؟», 20 s ago
  s.playAskAt -= 20000;
  hear('سورة الملك ');
  call({ surah: 67, from_ayah: 1 });
  const r1 = await answer();
  check('«اقرأ لي», asked back, «سورة الملك» 20 s later: run', !r1.includes(REFUSED), r1.slice(0, 80));
  s.finishYou();
  s.lastAskedAt -= 30000; // the playback is over, he recites again
  s.mushafAudio = null;
  hear('تبارك الذي بيده الملك ');
  call({ surah: 67, from_ayah: 2 });
  const r2 = await answer();
  check('…then the teacher chains 67:2 by itself while he recites: not run', r2.includes(REFUSED), r2.slice(0, 80));
}
{
  const { s, hear, call, answer } = session();
  s.voiceSinceGen = 0;
  s.typedAt = Date.now();
  s.lastAsked = 'الملك';
  s.lastAskedAt = Date.now();
  call({ surah: 67, from_ayah: 1 });
  const r = await answer();
  check('a request typed on the screen: run', !r.includes(REFUSED), r.slice(0, 80));
}
// W19: while he recites, a stretch of a request verb alone («اقرأ») is no request on its own (e-kou-067-wrongw, W17's
// live run c.1 at 26 s: «طباقا» written «اقرأ», play_recitation(last_read), 42 s of the recorded mushaf over him)
const NOT_RUN = 'لم يُنفَّذ'; // (refused either way: not asked, or a command the transcription made up)
function reciting67(ear: string) {
  const x = session();
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 67, 1), false, {});
  x.s.tracker = t;
  x.s.voiceSinceGen = 900;
  x.hear('تبارك الذي بيده الملك وهو على كل شيء قدير ');
  x.s.finishYou();
  x.hear('الذي خلق سبع سماوات ');
  x.s.finishYou();
  x.s.lastRecitedAt = Date.now() - 1100;
  x.s.cuts.push({ m: t.mark(), at: Date.now(), began: Date.now() - 1500, of: [], said: '', ear: { heard: { text: ear, stretches: 2 } } });
  return x;
}
{
  const { s, hear, call, answer, events } = reciting67('الذي خلق سبع سماوات طباقا');
  hear('اقرأ');
  call({ last_read: true });
  const r = await answer();
  check('067: «اقرأ» 1 s after his recitation, the second ear heard «طباقا»: not run', r.includes(NOT_RUN) && events.some((e) => e.includes('while he recites')), r.slice(0, 80));
  check('067: …and that stretch is no open request after it', (s.finishYou(), Date.now() - s.playAskAt > 60000), s.playAskAt);
}
{
  const { hear, call, answer } = reciting67('الذي خلق سبع سماوات طباقا');
  hear('اقرأ لي ');
  call({ last_read: true });
  const r = await answer();
  check('«اقرأ لي» right after his recitation: run', !r.includes(NOT_RUN), r.slice(0, 80));
}
{
  const { s, hear, call, answer } = reciting67('الذي خلق سبع سماوات طباقا');
  s.cuts.at(-1).ear = {}; // (the second ear's reading of the stretch not in yet)
  hear('اقرأ ');
  call({ surah: 67, from_ayah: 3 });
  await later(100);
  hear('الآية الثالثة ');
  const r = await answer();
  check('«اقرأ» then «الآية الثالثة» 100 ms after the call, while reciting: run', !r.includes(NOT_RUN), r.slice(0, 80));
}
{
  const { s, hear, call, answer } = reciting67('الذي خلق سبع سماوات طباقا');
  s.lastRecitedAt = Date.now() - 4000; // he stopped, then asked
  hear('اقرأ');
  call({ last_read: true });
  const r = await answer();
  check('«اقرأ» after a pause of 4 s: run', !r.includes(NOT_RUN), r.slice(0, 80));
}
{
  const { hear, call, answer } = reciting67('اقرأ');
  hear('اقرأ');
  call({ last_read: true });
  const r = await answer();
  check('«اقرأ» right after his recitation, the second ear heard «اقرأ» too: run', !r.includes(NOT_RUN), r.slice(0, 80));
}
{
  const { s, hear, call, answer } = reciting67('اقرأ');
  hear('زيد ');
  s.finishYou();
  s.cuts.at(-1).ear.heard.text = 'ما ترى في خلق الرحمن';
  hear('ما ترى في خلق الرحمن من تفاوت ');
  s.lastRecitedAt = Date.now();
  call({ last_read: true });
  const r = await answer();
  check('«زيد» between two stretches of his recitation: not run', r.includes(NOT_RUN), r.slice(0, 80));
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
