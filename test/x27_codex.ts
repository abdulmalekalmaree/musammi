// X27, 2026-12-06: Codex's six findings on the int-1206 diff (archive/campaign-2026-12-06/R-codex-int.md), each fed
// through the real code as an input sequence. Each check states what must hold (the owner's rules: a real slip keeps
// its «أعِد», a word read right gets none). Run at 78060ad and at int-1206 to tell what the diff changed (X27.md).
// Build: client/node_modules/.bin/esbuild test/x27_codex.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/x27.mjs
// Run:   node /tmp/hw/x27.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const surahs: any[] = load('warsh', 'surahs.json');
const diffs = load('warsh', 'diff.json');
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

function tracker(open: [number, number], at?: [number, number, number]) {
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, open[0], open[1]), false, diffs);
  t.matched = 6; // his place is known
  if (at) t.startAt(ayah(at[0], at[1]), at[2]);
  return t;
}

type Line = { text: string; done: boolean; words?: { t: string; ok: boolean; at?: number }[] };
/** A session with his place known at (s, a, w). `read(words, pause, ms)`: a stretch as the session lives it: `ms` of his
 *  voice, the quiet that cuts it, then `pause` ms more of quiet before his voice goes on (0: at once, a dip inside
 *  continuous speech; null: he stays silent), then the stretch's transcript. `say`: the teacher's reply. */
function live(open: [number, number], at: [number, number, number], opts: { praying?: boolean } = {}) {
  const events: string[] = [], teacher: string[] = [], you: Line[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onEvent' ? (e: string) => events.push(e)
      : k === 'onTeacher' ? (t: string) => teacher.push(t)
      : k === 'onYou' ? (text: string, done: boolean, _m?: string, words?: any[]) => you.push({ text, done, words })
      : () => {},
  });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs, toHafs: {} } } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, close() {}, send() {} };
  s.ready = true;
  s.everFollowed = true;
  s.reciting = true; // (recitation's short pauses: a long stretch is cut at a dip of 200 ms)
  s.lastActiveAt = now;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.askFath = () => {};
  s.play = () => {};
  s.sayWord = () => true; // the recorded word, as when it is loaded
  s.tracker = tracker(open, at);
  s.current = { s: at[0], a: at[1] };
  s.praying = !!opts.praying;
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false; // the turn is open again (no reopen timer in a test)
    s.lastActiveAt = now;
    s.onMic(f.slice());
  };
  const voice = (ms: number) => { for (let i = 0; i < ms / 100; i++) frame(loud); };
  const quiet = (ms: number) => { for (let i = 0; i < ms / 100; i++) frame(new Float32Array(1600)); };
  const cuts = () => events.filter((e) => e.startsWith('cut lvl')).length;
  const hear = (text: string) => {
    now += 60;
    s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
  };
  let quietBefore = 0; // the quiet frames the last stretch needed to be cut (200 ms: recitation; 1.3 s: talk)
  const read = (words: string, pause: number | null = null, ms = 2000) => {
    const n = cuts();
    voice(ms);
    quietBefore = 0;
    while (cuts() === n && quietBefore < 2000) {
      quiet(100);
      quietBefore += 100;
    }
    if (cuts() !== n + 1) throw new Error('no cut');
    if (pause !== null) {
      quiet(pause);
      voice(400); // his voice goes on: the next stretch has begun
    }
    hear(words);
  };
  const say = (text: string) => {
    const before = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { outputTranscription: { text } } });
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    return { played: teacher.length > before, said: teacher.slice(before).join(' | '), muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  const silent = () => {
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
  };
  const pos = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
  };
  const line = (text: string) => you.filter((l) => l.done && l.text === text).at(-1);
  return { s, events, teacher, you, voice, quiet, hear, read, say, silent, pos, line, cutQuiet: () => quietBefore };
}


const bare = (t: string) => t.replace(/[ً-ٰٟۖ-ۭ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ے/g, 'ي');
const hitWords = (x: { s: any }) => (x.s.tracker.hits as number[]).map((k) => x.s.tracker.plainAt?.(k) ?? k);

// ── #1 a number said short: «عليها تسعة» (no «عشر») written «9», then 74:31 ──
{
  const x = live([74, 27], [74, 30, 0]);
  x.read('عليها 9 وما جعلنا أصحاب النار إلا ملائكة', 300, 5000);
  const r = x.say('أعِد.');
  check('#1 74:30 «عليها 9 وما جعلنا…» («عشر» not said): «عشر» not followed, the «أعِد» is played', r.played && !r.muted, { r, pos: x.pos(), hits: hitWords(x) });
  const y = live([74, 27], [74, 30, 0]);
  y.read('عليها 19 وما جعلنا أصحاب النار إلا ملائكة', 300, 5000);
  const q = y.say('أعِد.');
  check('#1 control 74:30 «عليها 19 وما جعلنا…» (read right): not played (X5)', !q.played, { q, pos: y.pos(), hits: hitWords(y) });
}

// ── #2 «أن لا» said for «إِلَّا»: 2:253 (Warsh) «الله لا إله أن لا هو الحي القيوم» ──
{
  const x = live([2, 252], [2, 253, 0]);
  x.read('الله لا إله أن لا هو الحي القيوم', 300, 4000);
  const r = x.say('أعِد.');
  check('#2 2:253 «لا إله أن لا هو» for «إلا هو»: the «أعِد» is played', r.played && !r.muted, { r, pos: x.pos(), hits: hitWords(x) });
  const y = live([2, 252], [2, 253, 0]);
  y.read('الله لا إله إلا هو الحي القيوم', 300, 4000);
  const q = y.say('أعِد.');
  check('#2 control 2:253 read right: not played', !q.played, q);
}

// ── #4 a cut at a dip inside «الملك» (67:1): «…بيده الم» | «لك وهو على كل شيء قدير» ──
{
  const x = live([67, 1], [67, 1, 0]);
  x.read('تبارك الذي بيده الم', 0, 2500);
  x.read('لك وهو على كل شيء قدير', 800, 3000);
  const r = x.say('أعِد.');
  check('#4 67:1 «بيده الم|لك وهو…» cut at a dip inside «الملك»: not played', !r.played, { r, pos: x.pos(), ev: x.events.slice(-6) });
  const y = live([67, 1], [67, 1, 0]);
  y.read('تبارك الذي بيده الم', 0, 2500);
  y.read('وهو على كل شيء قدير', 800, 3000);
  const q = y.say('أعِد.');
  check('#4 variant 67:1 «بيده الم|وهو…» (the tail lost with the cut): not played', !q.played, { q, pos: y.pos(), ev: y.events.slice(-6) });
}

// ── #5 holdsBefore: an inner reading «قال اني لعملكم من المؤمنين», the window's «لعملكم من القالين» ──
{
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 26, 167), false, diffs);
  const T = t as any;
  if (typeof T.holdsBefore !== 'function') console.log('#5 holdsBefore: not in this tree (78060ad): no witness from a reading inside the window');
  else {
    const k = [...Array(30).keys()].find((i) => t.plainAt(i) === 'اني' && t.plainAt(i - 1) === 'قال') ?? -1;
    const v = T.holdsBefore('قال اني لعملكم من المؤمنين'.split(' '), k, 'لعملكم من القالين رب نجني'.split(' '));
    console.log(`INFO #5 holdsBefore(«قال اني لعملكم من المؤمنين», «اني», «لعملكم من القالين…») = ${v} (k=${k})`);
  }
}

// ── #6 a range replaced between a cut inside his speech and the next stretch's words ──
for (const replace of [false, true]) {
  const x = live([12, 110], [12, 111, 0]);
  x.read('لقد كان في قصصهم عبرة', 0, 3000); // the cut at a dip inside his voice
  const n = x.events.filter((e) => e.startsWith('cut lvl')).length;
  x.voice(900);
  while (x.events.filter((e) => e.startsWith('cut lvl')).length === n) x.quiet(100);
  const t = x.s.tracker as any;
  const a = ayah(3, 190);
  if (replace) {
    t.setRange(rangeFrom(quran, 3, 190), false, diffs);
    t.startAt(a, 9); // «لِّأُوْلِے اِ۬لَالْبَٰبِ» due
    t.matched = 6; // (a place known there, as after placeAt's feed)
  }
  x.hear('إلى الباب.');
  const read = x.events.some((e) => e.startsWith('split by a cut'));
  const label = replace ? '#6 range replaced (3:190, «لأولي الألباب» due) after the dip cut: «إلى الباب.» not read as the rest of a split phrase' : '#6 same range (12:111): «إلى الباب.» read as the split phrase\'s rest (X1)';
  check(label, replace ? !read : read || typeof t.splitRest !== 'function', { read, pos: x.pos(), ev: x.events.filter((e) => e.startsWith('split')) });
}

process.exit(fails ? 1 : 0);
