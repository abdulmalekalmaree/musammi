// P4 (2026-12-15): reference.ts sim() was rewritten for speed (two reused rows and a memo of the pairs measured; the
// «أعِد» path spent 0.3-3 s of CPU in it in the 260 replays). It must give the very same number as the version it
// replaced, on every pair: here against that version, on the Warsh mushaf's words paired with each other, with
// transcript-like variants (a letter changed, dropped, added) and with themselves, each pair asked twice (the memo).
// Build: client/node_modules/.bin/esbuild test/sim_exact.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/sim.mjs
// Run:   node /tmp/hw/sim.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { PositionTracker, seatFold, sim, simWord } from '../client/src/live/reference';
import { normalizeTranscript } from '../client/src/utils/arabic';

const old = (a: string, b: string) => {
  if (a === b) return 1;
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
};

let fails = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
  console.log(`${ok ? 'OK' : 'FAIL'} ${name}${ok ? '' : ' ' + JSON.stringify(info)}`);
  if (!ok) fails++;
};
const quran = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8')) as { c?: string; t: string }[];
const words = [...new Set(quran.flatMap((x) => normalizeTranscript(x.c || x.t).split(' ').filter(Boolean)))];
let seed = 12345;
const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
const letters = 'ابتثجحخدذرزسشصضطظعغفقكلمنهويءأإآةىئؤ';
const vary = (w: string) => {
  const i = rnd(w.length + 1), c = letters[rnd(letters.length)];
  const k = rnd(3);
  return k === 0 ? w.slice(0, i) + c + w.slice(i) : k === 1 ? w.slice(0, i) + w.slice(i + 1) : w.slice(0, i) + c + w.slice(i + 1);
};
const pairs: [string, string][] = [['', ''], ['', 'ب'], ['ا', ''], ['🧠x', '🧠y'], ['الرحمن الرحيم', 'الرحمان الرحيم'], ['a'.repeat(70), 'b'.repeat(40) + 'a'.repeat(31)]];
for (let i = 0; i < 40000; i++) {
  const a = words[rnd(words.length)], b = words[rnd(words.length)];
  pairs.push([a, b], [a, vary(a)], [vary(vary(a)), a], [a, a]);
}
let bad = 0, first: unknown = null;
for (const round of [1, 2]) // the second round is answered from the memo (and past its size, measured anew)
  for (const [a, b] of pairs) {
    const x = sim(a, b), y = old(a, b);
    if (!Object.is(x, y)) { bad++; first ??= { round, a, b, x, y }; }
  }
check(`sim() equals the old two-array version on ${pairs.length * 2} pairs (two rounds)`, bad === 0, { bad, first });
check('sim() keeps its bounds and symmetry on mushaf words', pairs.slice(0, 2000).every(([a, b]) => sim(a, b) === sim(b, a) && sim(a, b) <= 1 && sim(a, b) >= 0));

// simWord: its value is kept with the word object (P4); the same as computed afresh from the old sim, on the words of a
// range as setRange makes them (w, h: Hafs's form, v: the spoken form), heard words and their variants, asked twice
const t = new PositionTracker();
const diffs = JSON.parse(readFileSync('client/public/riwayat/warsh/diff.json', 'utf8'));
t.setRange(quran.filter((x: any) => x.s === 2 || x.s === 26) as any, false, diffs);
const W = (t as any).words as { w: string; h?: string; v?: string }[];
const OPEN_TA = new Set('نعمت رحمت سنت امرات شجرت لعنت معصيت كلمت بقيت قرت فطرت جنت ابنت'.split(' '));
const openTa = (w: string) => {
  if (!w.endsWith('ه')) return w;
  const x = w.slice(0, -1) + 'ت';
  return [0, 1, 2].some((n) => OPEN_TA.has(x.slice(n)) && /^[وفبل]*$/.test(x.slice(0, n))) ? x : w;
};
const fresh = (w: string, x: { w: string; h?: string; v?: string }) => {
  const f = seatFold(w), o = openTa(w);
  return Math.max(old(w, x.w), x.h ? old(w, x.h) : 0, x.v ? old(w, x.v) : 0, f !== w ? old(f, seatFold(x.w)) : 0, o !== w && o === x.w ? 1 : 0);
};
const heard = [...Array(300)].map(() => { const x = W[rnd(W.length)].w; return rnd(2) ? vary(x) : x; }).concat(['بنعمه', 'ائت', 'يؤمنون', 'رحمه', 'وبنعمه']);
let bad2 = 0, n2 = 0, first2: unknown = null;
for (const round of [1, 2])
  for (const w of heard)
    for (let k = 0; k < W.length; k += 7) {
      n2++;
      const x = simWord(w, W[k]), y = fresh(w, W[k]);
      if (!Object.is(x, y)) { bad2++; first2 ??= { round, w, x: W[k], got: x, want: y }; }
    }
check(`simWord() (kept per word) equals the formula afresh on ${n2} pairs of 2:/26: words (two rounds)`, bad2 === 0, { bad2, first2 });
process.exit(fails ? 1 : 0);
