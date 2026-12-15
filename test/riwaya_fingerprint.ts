// Rung 0 of the riwaya check (campaign 2026-11-09, agent A's spec; user 2026-11-09: the shaykh asks aloud, once, short,
// «أتقرأ لحفص؟»; the «أعد» stays): two robust farsh words read in Hafs's form and none in the session's own riwaya → one
// note after the judgement. The hamza class never counts (every transcriber writes «يؤمنون» for Warsh's «يومنون»), a
// Warsh reader is never asked, salat defers the question, and it is asked once per session.
// Drives RecitationSession.handle() with transcripts, as test/you_words.ts does.
// Build: client/node_modules/.bin/esbuild test/riwaya_fingerprint.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/fp.mjs
// Run:   node /tmp/hw/fp.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom, robustFarsh } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const load = (key: string, f: string) => JSON.parse(readFileSync(`client/public/riwayat/${key}/${f}.json`, 'utf8'));
const data = (key: string) => ({ quran: load(key, 'quran'), surahs: load(key, 'surahs'), diffs: key === 'hafs' ? {} : load(key, 'diff') });
const W = data('warsh'), H = data('hafs');
const words = (q: any[], s: number, a: number) => n(q.find((x) => x.s === s && x.a === a).c).split(' ').filter(Boolean);
/** Hafs's ayat s:from..to as a transcript of a Hafs reader. */
const hafs = (s: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => words(H.quran, s, from + i).join(' '));
/** Warsh's ayat as the live transcript writes a Warsh reader: the hamza and spelling farsh in Hafs's form (A: 13/13). */
const warshHeard = (s: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => {
    const pairs = (W.diffs[`${s}:${from + i}`] ?? []).map(([r, h]: string[]) => [n(r), n(h)]);
    return words(W.quran, s, from + i).map((w) => pairs.find(([r, h]: string[]) => r === w && !robustFarsh(r, h))?.[1] ?? w).join(' ');
  });

function session(key: string, open: [number, number], mode?: 'mushaf') {
  const d = key === 'warsh' ? W : key === 'hafs' ? H : data(key);
  const events: string[] = [], notes: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key, ...d, toHafs: {} }, mode } as any, ev);
  s.ws = { readyState: 1, send: (x: string) => { const m = JSON.parse(x); if (m.realtimeInput?.text) notes.push(m.realtimeInput.text); } };
  s.ready = true;
  for (const f of ['startTurnAudio', 'reopen', 'extendReference', 'prefetchFath', 'play']) s[f] = () => {};
  const t = new PositionTracker();
  t.setRange(rangeFrom(d.quran, open[0], open[1]), false, d.diffs);
  s.tracker = t;
  /** One stretch heard, then a silent judgement (the stretch passed or got its «أعد»: the check runs after either). */
  const hear = (...stretches: string[]) => {
    for (const text of stretches) {
      s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
      s.finishYou();
      s.handle({ serverContent: { generationComplete: true } });
    }
  };
  const asked = () => notes.filter((x) => x.includes('«أَتَقْرَأُ لِحَفْصٍ؟»')); // (voweled since FA-1215, V1 #16)
  return { s, events, notes, hear, asked };
}

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const farsh = (ev: string[]) => ev.filter((e) => e.startsWith('farsh '));

// 1. The classes: only consonant / make-up farsh count.
{
  const robust: [string, string][] = [['يغفر', 'نغفر'], ['يعملون', 'تعملون'], ['منهما', 'منها'], ['عند', 'عباد'], ['سارعوا', 'وسارعوا'], ['حيي', 'حي'], ['نوتيهم', 'يؤتيهم']];
  // «يخادعون»/«يخدعون» is an alif too, like «ملك»/«مالك»: the class Gemini wrote the Hafs way for Husary (A)
  const not: [string, string][] = [['يومنون', 'يؤمنون'], ['ملك', 'مالك'], ['يخادعون', 'يخدعون'], ['اامن', 'ءامن'], ['جزاؤا', 'جزاء'], ['بلقاء', 'بلقاي'], ['وجنا', 'وجني'], ['كلمه', 'كلمت'], ['ايلافهم', 'الافهم'], ['النبيء', 'النبي'], ['ارايتم', 'ارءيتم']];
  check('robustFarsh: consonant / make-up farsh', robust.every(([a, b]) => robustFarsh(a, b)), robust.filter(([a, b]) => !robustFarsh(a, b)));
  check('robustFarsh: hamza, long vowel, spelling are not', not.every(([a, b]) => !robustFarsh(a, b)), not.filter(([a, b]) => robustFarsh(a, b)));
  const t = new PositionTracker();
  t.setRange(W.quran, false, W.diffs);
  const r = (t as any).words.filter((x: any) => x.r);
  const surahs = new Set(r.map((x: any) => W.quran[x.idx].s));
  check('warsh: about a hundred robust farsh words in some 42 surahs (A: 105 in 44, before the spelling pairs)', r.length >= 90 && r.length <= 105 && surahs.size >= 38 && surahs.size <= 45, { words: r.length, surahs: surahs.size });
}

// 2. A Warsh reader as the transcript writes him (Hafs hamza on «يومنون»…): never asked; his own farsh counted.
{
  const { events, asked, hear } = session('warsh', [2, 55]);
  hear(...warshHeard(2, 55, 85));
  check('warsh reader 2:55–85 (hamza written the Hafs way): no question', asked().length === 0, farsh(events));
  check('…his own farsh heard (يغفر 2:57, يعملون 2:84), none in Hafs\'s', farsh(events).length >= 2 && farsh(events).every((e) => e.startsWith('farsh own')), farsh(events));
}
{
  const { events, asked, hear } = session('warsh', [2, 1]);
  hear(...warshHeard(2, 1, 20));
  check('warsh reader 2:1–20, «يؤمنون» ×3 «بمؤمنين» as Hafs: no farsh at all, no question', asked().length === 0 && farsh(events).length === 0, farsh(events));
}

// 3. A Hafs reader in a Warsh session: asked once, after the second robust word, with both words in the note.
{
  const { events, notes, asked, hear } = session('warsh', [2, 55]);
  hear(...hafs(2, 56, 80));
  check('hafs reader up to Hafs 2:80: one robust word (نغفر 2:58), no question yet', asked().length === 0 && farsh(events).length === 1, farsh(events));
  hear(...hafs(2, 81, 86));
  const q = asked();
  check('…after Hafs 2:85 (تعملون): one question', q.length === 1, notes.slice(-2));
  check('…the note names both words in place', /«نغفر» مكان «يُغْفَرْ»/.test(q[0] ?? '') && /«تعملون» مكان «يَعْمَلُونَۖ»/.test(q[0] ?? '') && /set_riwaya بـ hafs/.test(q[0] ?? ''), q[0]);
  check('…event «riwaya? hafs ×2»', events.some((e) => /^riwaya\? hafs ×2: نغفر 2:57, تعملون 2:84$/.test(e)), events.filter((e) => e.startsWith('riwaya')));
  hear(...hafs(2, 87, 100));
  check('…asked once per session: no second question', asked().length === 1);
}
// The same word twice (he repeats after «أعد») is one word: no question.
{
  const { events, asked, hear } = session('warsh', [2, 55]);
  hear(...hafs(2, 56, 58), ...hafs(2, 58, 58));
  check('one Hafs farsh word read again: still one word, no question', asked().length === 0 && farsh(events).length >= 2 && new Set(farsh(events)).size === 1, farsh(events));
}
// One Hafs form, then his own: a slip, not another riwaya.
{
  const { events, asked, hear } = session('warsh', [2, 55]);
  hear(...hafs(2, 56, 60));
  hear(...warshHeard(2, 60, 85));
  hear(...hafs(2, 139, 140)); // not in range: nothing more
  check('one Hafs form, then the Warsh one: no question', asked().length === 0 && farsh(events).some((e) => e.startsWith('farsh own')), farsh(events));
}

// 4. In salat: deferred until after the taslim.
{
  const { s, asked, hear } = session('warsh', [2, 55]);
  s.setPraying(true);
  hear(...hafs(2, 56, 86));
  check('in salat: no question', asked().length === 0);
  s.setPraying(false);
  hear(...hafs(2, 87, 88));
  check('…after the taslim, at the next judgement: asked', asked().length === 1);
}

// 5. The mushaf mode has Warsh only: a «yes» is sent to the conversation screen.
{
  const { asked, hear } = session('warsh', [2, 55], 'mushaf');
  hear(...hafs(2, 56, 86));
  check('mushaf mode: asked, «yes» → «ارجع إلى الكلام», no set_riwaya', asked().length === 1 && /ارجع إلى الكلام/.test(asked()[0]) && !/set_riwaya/.test(asked()[0]), asked()[0]);
}

// 6. Other riwayat: a Hafs reader in a Qaloon session is asked too; a Hafs session has no farsh to go by.
{
  const { asked, hear } = session('qaloon', [2, 55]);
  hear(...hafs(2, 56, 86));
  check('qaloon session, Hafs reader: asked', asked().length === 1, asked()[0]);
}
{
  const { events, asked, hear } = session('hafs', [2, 56]);
  hear(...hafs(2, 56, 86));
  check('hafs session: no farsh, no question', asked().length === 0 && farsh(events).length === 0);
}

// 7. While he repeats a lesson's step, nothing is asked.
{
  const { s, asked, hear } = session('warsh', [2, 55]);
  s.lesson = { s: 2, size: 3, end: 100, from: 56, to: 86, times: 1, waiting: true, hitsFrom: 0, redoAt: 0, redoPos: 0, heard: '' };
  s.lessonCheck = () => {};
  hear(...hafs(2, 56, 86));
  check('lesson step being repeated: no question', asked().length === 0);
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
