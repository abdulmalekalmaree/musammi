// show_ayah's request check in the session (session.ts askedToSee, W5 12-05 after Codex's review of bdd7675): his words
// may still be coming when the call arrives («من فضلك» written, «أرني الآية» 50 ms later); one request shows one ayah
// (the 12 s lastAsked window lets no second one through); a call refused as unasked is no «repeat» for the next one.
// Drives RecitationSession.handle() like test/screen_switch.ts.
// Build: client/node_modules/.bin/esbuild test/show_timing.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/show_timing.mjs
// Run:   node /tmp/hw/show_timing.mjs   (from the repo root; exit 1 on a failure)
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

function session(mode?: 'mushaf') {
  const events: string[] = [], sent: any[] = [], shown: number[] = [], cards: any[] = [];
  const ev: any = new Proxy(
    { onEvent: (e: string) => events.push(e), onShow: (id: number) => shown.push(id), onCard: (c: any) => cards.push(c) },
    { get: (t: any, k) => t[k] ?? (() => {}) },
  );
  const deps: any = { mushaf: { key: 'warsh', quran, surahs, diffs: {}, toHafs: {} }, mode };
  const s: any = new RecitationSession(deps, ev);
  s.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)) };
  s.ready = true;
  s.reciting = true;
  for (const f of ['startTurnAudio', 'reopen', 'extendReference', 'prefetchFath', 'play', 'playFath']) s[f] = () => {};
  s.connectedAt = Date.now();
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 4, 160), false, {});
  s.tracker = t;
  const hear = (text: string) => s.handle({ serverContent: { inputTranscription: { text } } });
  const call = (args: any) => {
    sent.length = 0;
    s.handle({ toolCall: { functionCalls: [{ id: '1', name: 'show_ayah', args }] } });
  };
  const answer = async () => {
    for (let i = 0; i < 600 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
    return sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response as any;
  };
  const shows = () => cards.length + shown.length;
  return { s, events, hear, call, answer, shows };
}
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

for (const mode of [undefined, 'mushaf'] as const) {
  const where = mode ? 'page' : 'talk';
  {
    // the call before the end of his words
    const { s, hear, call, answer, shows } = session(mode);
    s.voiceSinceGen = 900;
    hear('من فضلك ');
    call({ surah: 4, ayah: 166 });
    await later(60);
    hear('أرني الآية ');
    await answer();
    check(`${where}: «من فضلك» then «أرني الآية» 60 ms after the call: shown`, shows() === 1, { shows: shows() });
    // a second ayah on the same words: no
    call({ surah: 4, ayah: 167 });
    let r = await answer();
    check(`${where}: …a second show_ayah on the same request: not run`, shows() === 1 && /لم يطلب/.test(r?.result ?? ''), r);
    // the same words, now his last stretch (12 s window): no
    s.finishYou();
    call({ surah: 4, ayah: 168 });
    r = await answer();
    check(`${where}: …nor from the finished stretch (lastAsked)`, shows() === 1, { shows: shows() });
    // he asks again: yes
    hear('وأرني الآية التالية ');
    call({ surah: 4, ayah: 168 });
    await answer();
    check(`${where}: …he asks again: shown`, shows() === 2, { shows: shows() });
    // the very same words in a new stretch: a new request
    s.finishYou();
    hear('أرني الآية ');
    call({ surah: 4, ayah: 169 });
    await answer();
    check(`${where}: …«أرني الآية» again in a new stretch: shown`, shows() === 3, { shows: shows() });
    // and that stretch, finished, lets no second through
    s.finishYou();
    call({ surah: 4, ayah: 170 });
    await answer();
    check(`${where}: …that stretch finished: no second`, shows() === 3, { shows: shows() });
  }
  {
    // reciting: refused, and the refusal leaves no «repeat» behind
    const { s, hear, call, answer, shows, events } = session(mode);
    s.voiceSinceGen = 900;
    hear('لكن الله يشهد بما أنزل إليك ');
    const t0 = Date.now();
    call({ surah: 4, ayah: 166 });
    const r = await answer();
    check(`${where}: reciting 4:166: not shown`, shows() === 0 && events.includes('show_ayah not asked for: not run'), r);
    check(`${where}: …answered within 1.5 s`, Date.now() - t0 < 1500, { ms: Date.now() - t0 });
    check(`${where}: …the refused call is not kept as the last one`, s.lastCall.key === '', s.lastCall);
    // typed request with the same args right after: shown, not «repeated on nothing»
    s.you = '';
    s.heardWords = 0;
    s.voiceSinceGen = 0;
    s.lastAsked = 'أرني الآية';
    s.lastAskedAt = Date.now();
    call({ surah: 4, ayah: 166 });
    await answer();
    check(`${where}: …the same call on his request then: shown`, shows() === 1, { shows: shows(), ev: events.slice(-2) });
  }
  {
    // reciting «رب أرني كيف تحيي الموتى» (2:260): not shown
    const { s, hear, call, answer, shows } = session(mode);
    s.voiceSinceGen = 900;
    hear('وإذ قال إبراهيم رب أرني كيف تحيي الموتى ');
    call({ surah: 2, ayah: 259 });
    await answer();
    check(`${where}: reciting «رب أرني كيف تحيي الموتى»: not shown`, shows() === 0, { shows: shows() });
  }
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
