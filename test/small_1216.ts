// SMALL16 (12-16): the small fixes found in the 12-15 live runs (archive/campaign-2026-12-15/L1-live.md) and reports
// (archive/campaign-2026-12-16/U1-unfinished.md item 9). Each section fails on int-1215 (39843fe) and passes after its fix.
// Drives the real RecitationSession (handle(), onTools()) on the mushaf's Warsh text; no network.
// Build: client/node_modules/.bin/esbuild test/small_1216.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/small_1216.mjs
// Run:   node /tmp/hw/small_1216.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession, cleanSpoken } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
import { asked, askedRange } from '../client/src/live/requests';
import { saysStop, StopListener } from '../client/src/live/stopword';
// (a socket for the stop-word listener, §4; the session reads only WebSocket.OPEN)
class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket | null = null;
  readyState = 1;
  onopen: any; onmessage: any; onerror: any; onclose: any;
  binaryType = '';
  constructor(public url: string) { FakeSocket.last = this; }
  send() {}
  close() { this.readyState = 3; }
  say(m: unknown) { this.onmessage({ data: JSON.stringify(m) }); }
}
(globalThis as any).WebSocket = FakeSocket;
const R = 'client/public/riwayat/warsh/';
const quran: any[] = JSON.parse(readFileSync(R + 'quran.json', 'utf8'));
const surahs: any[] = JSON.parse(readFileSync(R + 'surahs.json', 'utf8'));
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};

interface Turn {
  heard?: string[]; // his transcript chunks before the reply (then the cut)
  said: string | string[]; // the reply, as one piece or streamed in pieces
  gap?: number;
}

/** A session whose tracker is at s:a after `read` words of it (followed), playing turns; what played and what was muted. */
function run(s0: number, a0: number, read: number, turns: Turn[], { from = s0 + ':' + a0, place = false } = {}) {
  const events: string[] = [], teacher: string[] = [], played: string[] = [], sent: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {} } } as any, ev);
  s.ws = { readyState: 1, send: (x: string) => sent.push(x) };
  s.ready = true;
  s.reciting = true;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => !s.wordPlayed && played.push('audio');
  s.wordBufs = new Map([['aad', {}], ['subhan', {}]]);
  s.outCtx = { currentTime: 100, createBufferSource: () => ({ connect: () => ({ connect() {} }), start() {} }), createGain: () => ({ gain: {}, connect: () => ({ connect() {} }) }), destination: {} };
  s.sayWord = (x: string) => (s.wordBufs?.has(x) ? (played.push('word:' + x), true) : false);
  const t = new PositionTracker();
  const [fs, fa] = from.split(':').map(Number);
  t.setRange(rangeFrom(quran, fs, fa));
  s.tracker = t;
  const w = n(ayah(s0, a0).c).split(' ').filter(Boolean);
  // place: the session put him at s0:a0 word `read` with nothing read (a resume, a page opened), as resume() does
  if (place) {
    t.startAt(ayah(s0, a0), read);
    s.current = { s: s0, a: a0 };
  } else if (read) t.feed(w.slice(0, read).join(' ') + ' ');
  s.stretchFrom = t.mark();
  let now = 1_000_000;
  const realNow = Date.now;
  Date.now = () => now;
  try {
    for (const turn of turns) {
      now += turn.gap ?? 3000;
      for (const h of turn.heard ?? []) s.handle({ serverContent: { inputTranscription: { text: h } } });
      if (turn.heard?.length) s.finishYou();
      s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
      for (const piece of Array.isArray(turn.said) ? turn.said : [turn.said]) {
        s.handle({ serverContent: { outputTranscription: { text: piece } } });
        s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
      }
      s.handle({ serverContent: { generationComplete: true } });
    }
  } finally {
    Date.now = realNow;
  }
  return { teacher, played, muted: events.filter((e) => e.startsWith('muted')).map((e) => e.match(/\((.*?)\)/)?.[1] ?? 'muted'), events, sent: sent.map((x) => JSON.parse(x)?.realtimeInput?.text).filter(Boolean) as string[] };
}

// ── 1. A stage direction in round brackets, spoken aloud (L1 bf788d9 r49: «(سكتُّ لإتمام قراءتك)» played before its
// «أعِد»). The placeholder filter (cleanSpoken) took <…>, {…}, *…*, <!-- --> but not (…). A reply that opens with a
// bracket is held until it closes, and what it holds is no word said; brackets inside a reply are left as they are
// (his sessions: 2 of 1359 teacher lines hold one, both inside: «في قوله تعالى (من الصادقين)…», «…للمتقين (١)»).
{
  check('1 cleanSpoken: «(سكتُّ لإتمام قراءتك)» alone is no word', cleanSpoken('(سكتُّ لإتمام قراءتك)') === '', cleanSpoken('(سكتُّ لإتمام قراءتك)'));
  check('1 cleanSpoken: an unclosed «(سكتُّ لإتمام» (streamed) is no word yet', cleanSpoken('(سكتُّ لإتمام') === '', cleanSpoken('(سكتُّ لإتمام'));
  check('1 cleanSpoken: «(سكتُّ لإتمام قراءتك) أعِد.» is «أعِد.»', cleanSpoken('(سكتُّ لإتمام قراءتك) أعِد.') === 'أعِد.', cleanSpoken('(سكتُّ لإتمام قراءتك) أعِد.'));
  check('1 cleanSpoken: a bracket inside a reply is kept («في قوله تعالى (من الصادقين)…»)', cleanSpoken('في قوله تعالى (من الصادقين)، الكلمة تنتهي بكسرة.') === 'في قوله تعالى (من الصادقين)، الكلمة تنتهي بكسرة.');
  // 25:17, 8 words read, then a slip; the model's reply begins with the stage direction, streamed
  const w = n(ayah(25, 17).c).split(' ');
  const r = run(25, 17, 8, [{ heard: [w.slice(8, 10).join(' ') + ' ويقولون كذا '], said: ['(سكتُّ', ' لإتمام قراءتك)', ' أعِد.'] }]);
  check('1 session: the bracketed words are not played; the recorded «أعِد» is', !r.played.includes('audio') && r.played.includes('word:aad'), r);
}

// ── 2. «ما الآية التي قبلها؟» at an ayah's head with nothing of it read (L1 FG case b: resumed at Warsh 39:9 w0, the app
// asked play_recitation for 39:7, «it» taken as 39:8, the ayah of the word behind his place). With nothing read since his
// place was set, «it» is the ayah he stands at (the session's current place); once he has read, the ayah of his last word.
{
  const ASK: Turn = { heard: ['أسألك ما الآية التي قبلها؟ '], said: 'هي الآية الثامنة.' };
  const asks = (r: ReturnType<typeof run>) => r.events.find((e) => e.startsWith('asks play_recitation')) ?? '';
  let r = run(39, 9, 0, [ASK], { from: '39:8', place: true });
  check('2 resumed at 39:9 w0, nothing read: the ayah before is 39:8', asks(r).startsWith('asks play_recitation 39:8:'), asks(r));
  r = run(39, 9, 4, [ASK], { from: '39:8', place: true });
  check('2 resumed at 39:9 w4, nothing read: 39:8 (as before)', asks(r).startsWith('asks play_recitation 39:8:'), asks(r));
  const all = n(ayah(39, 8).c).split(' ').filter(Boolean).length;
  r = run(39, 8, all, [ASK], { from: '39:7' });
  // (as on int-1215: the tracker follows his question's «ما» into 39:9 first, so «it» is 39:9 there; only the fresh place changed)
  check('2 39:8 read to its end, then the question: as before (39:8)', asks(r).startsWith('asks play_recitation 39:8:'), asks(r));
  r = run(39, 9, 5, [ASK], { from: '39:8' });
  check('2 inside 39:9 (5 words read): 39:8 (as before)', asks(r).startsWith('asks play_recitation 39:8:'), asks(r));
  r = run(39, 9, 0, [ASK]);
  check('2 his place unknown (a range, nothing read, no place): no ask (as before)', !asks(r), asks(r));
}

// ── 3. The whole surah asked, the model leaves to_ayah out (L1 12-15 FB: «شغّل سورة الملك كلها آية آية إلى الأخير» →
// play_recitation {surah 67, from_ayah 1}, «يُتلى الآن الآيات 1»): the app fills the surah's last ayah. An end the model
// gave stays; a lesson, a page, a hizb part and a plain «شغّل الآية» are as before.
{
  const c = (no: number) => surahs.find((x) => x.no === no)?.ayah_count ?? 0;
  const L1 = 'شغّل سورة الملك كلها آية آية إلى الأخير';
  let f = askedRange({ surah: 67, from_ayah: 1 }, asked(L1), null, c, 67);
  check('3 L1: {67, from 1}, no to_ayah → 1–31 (Warsh al-Mulk)', f.args.to_ayah === 31 && f.args.from_ayah === 1, f);
  f = askedRange({ surah: 67 }, asked('اقرأ لي سورة الملك كاملة'), null, c, 67);
  check('3 «اقرأ لي سورة الملك كاملة», {67} → 1–31', f.args.from_ayah === 1 && f.args.to_ayah === 31, f);
  f = askedRange({ surah: 31, from_ayah: 10 }, asked('شغل سورة لقمان من الآية العاشرة حتى آخرها'), null, c, 31);
  check('3 «… من الآية العاشرة حتى آخرها», {31, 10} → 10–33', f.args.from_ayah === 10 && f.args.to_ayah === 33, f);
  f = askedRange({ surah: 67, from_ayah: 1, to_ayah: 30 }, asked(L1), null, c, 67);
  check('3 an end the model gave stays (1–30)', f.args.to_ayah === 30 && !f.fixed.length, f);
  f = askedRange({ surah: 67, from_ayah: 1 }, asked('اقرأ سورة الملك إلى آخر السورة'), null, c, 67);
  check('3 «… إلى آخر السورة» (RV16 F3): end filled 1–31 (Warsh count)', f.args.to_ayah === 31, f);
  f = askedRange({ surah: 67, from_ayah: 1 }, asked('شغل سورة الملك حتى نهاية السورة'), null, c, 67);
  check('3 «… حتى نهاية السورة»: end filled 1–31 (Warsh count)', f.args.to_ayah === 31, f);
  f = askedRange({ surah: 67, from_ayah: 1 }, asked('شغل سورة الملك'), null, c, 67);
  check('3 «شغّل سورة الملك» (no «كلها»): as before (no end filled)', !f.args.to_ayah, f);
  f = askedRange({ surah: 67, from_ayah: 5 }, asked('اقرأ الآية الخامسة إلى آخرها'), null, c, 67);
  check('3 «الآية … إلى آخرها» with no surah named: as before', !f.args.to_ayah, f);
  check('3 «حفّظني السورة كلها آية آية»: a lesson as before (no whole)', !asked('حفظني السورة كلها اية اية').whole && asked('حفظني السورة كلها اية اية').chunk === 1);
  check('3 «اقرأ الصفحة كلها»: not the surah', !asked('اقرأ الصفحة كلها').whole);
  check('3 «اقرأ ربع الحزب كله من السورة»: a part, not the surah', !asked('اقرا ربع الحزب من السوره كلها').whole);
}

// ── 6. The mushaf's words at his place, said by the model with their «و» left out (S2/FG 12-08 10:13:51 490 s, mushaf
// page: he read 33:48 to «وتوكل على الله» and the teacher said «كفى بالله وكيلا.», played over him; 33:48 ends «وَكَف۪ىٰ
// بِاللَّهِ وَكِيلاٗۖ»). The unasked-fath guard (whyMute → isQuoting → tracker.asPrinted) matched the reply word for word,
// and «كفى» is not «وكفى». A reply that is the mushaf's words with the first one's «و»/«ف» dropped is a quote too.
{
  const HE = { heard: ['وتوكل على الله '] };
  let r = run(33, 48, 6, [{ ...HE, said: 'كفى بالله وكيلا.' }]);
  check('6 10:13:51 490 s: «كفى بالله وكيلا.» after «…وتوكل على الله»: muted (unasked fath)', r.muted.join() === 'unasked fath' && !r.played.length, r);
  r = run(33, 48, 6, [{ ...HE, said: ['كفى', ' بالله', ' وكيلا.'] }]);
  check('6 …streamed word by word: the same, nothing of it played', r.muted.join() === 'unasked fath' && !r.played.length, r);
  r = run(33, 48, 6, [{ ...HE, said: 'وكفى بالله وكيلا.' }]);
  check('6 «وكفى بالله وكيلا.» (with its «و»): muted as before', r.muted.join() === 'unasked fath', r);
  r = run(33, 48, 6, [{ ...HE, said: 'أحسنت، بارك الله فيك.' }]);
  check('6 a reply that quotes nothing: as before (not muted as a fath)', !r.muted.includes('unasked fath'), r);
  r = run(33, 48, 6, [{ heard: ['وتوكل على الله ويقولون كذا '], said: 'أعِد.' }]);
  check('6 a «أعِد» after a slip: still played (the quote rule is not on «أعِد»)', r.played.includes('word:aad'), r);
}

// ── 4. «اسكت» during a playback stopped it in 1 of 2 live runs (L1 12-15). Probe (SMALL16, hifz-vm key1, the app's
// StopListener and mintListenToken on L1's fj-iskut2 / fj-iskut audio): the first window's final was «اسکت» with the
// Persian kaf U+06A9 in 10 of 10 runs; saysStop reads Arabic letters ء–ي only, so it never matched. The stop came only
// when the next window's overlap held the word again, written «اسكت.» or «حسبك» (7 of 7 on fj-iskut2, ~2.6 s later; 1 of 3
// on fj-iskut). The Persian and Urdu letter forms are folded first, as cleanSpoken does for «سکوت».
{
  for (const t of ['اسکت', 'اسکت.', 'یا شیخ اسکت', 'حسبک']) check(`4 the word in Persian letter forms: ${t}`, saysStop(t));
  for (const t of ['اسکن', 'سکت', 'فاسکت']) check(`4 not the word: ${t}`, !saysStop(t));
  let heard = 0;
  const l = new StopListener(async () => ({ token: 't', model: 'm' }), () => heard++, () => {});
  await new Promise((r) => setTimeout(r, 0));
  for (let i = 0; i < 80; i++) l.feed('r', 0.05);
  const ws = FakeSocket.last!;
  ws.onopen();
  ws.say({ setupComplete: {} });
  l.feed('w', 0.05 * 1.8);
  ws.say({ serverContent: { inputTranscription: { text: 'اسکت' } } });
  check('4 the probe\'s first final «اسکت», louder than the recording: the playback stops', heard === 1, heard);
  l.close();
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
