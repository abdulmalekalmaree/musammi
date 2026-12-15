// SMALL16 (12-16): the small fixes found in the 12-15 live runs (archive/campaign-2026-12-15/L1-live.md) and reports
// (archive/campaign-2026-12-16/U1-unfinished.md item 9). Each section fails on int-1215 (39843fe) and passes after its fix.
// Drives the real RecitationSession (handle(), onTools()) on the mushaf's Warsh text; no network.
// Build: client/node_modules/.bin/esbuild test/small_1216.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/small_1216.mjs
// Run:   node /tmp/hw/small_1216.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession, cleanSpoken } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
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
function run(s0: number, a0: number, read: number, turns: Turn[], { from = s0 + ':' + a0 } = {}) {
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
  if (read) t.feed(w.slice(0, read).join(' ') + ' ');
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

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
