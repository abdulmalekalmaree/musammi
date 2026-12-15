// Every Warsh ayah where a transcript of the ayah read right writes another number of words than the mushaf prints
// (review R1 §2, X5 2026-12-06), by kind: one line per case «kind | s:a | word (1-based) | mushaf | transcript», then
// the count per kind. The kinds and the transcripts are lib.ts cases().
// Build: client/node_modules/.bin/esbuild scripts/word_counts/list.ts --bundle --platform=node --format=esm --outfile=/tmp/wc_list.mjs
// Run:   node /tmp/wc_list.mjs   (from the repo root)
import { cases, quran, ayahWords } from './lib';
const all = cases();
const n = new Map<string, [number, Set<number>]>();
for (const c of all) {
  const x = quran[c.idx];
  const printed = ayahWords[c.idx].slice(c.k, c.k + c.span).map((w) => w.t ?? w.w).join(' ');
  console.log(`${c.kind} | ${x.s}:${x.a} | ${c.k + 1} | ${printed} | ${c.as.join(' ')}`);
  const e = n.get(c.kind) ?? [0, new Set<number>()];
  e[0]++;
  e[1].add(c.idx);
  n.set(c.kind, e);
}
console.log(`\n${all.length} cases in ${new Set(all.map((c) => c.idx)).size} ayat`);
for (const [k, [c, a]] of [...n].sort((p, q) => q[1][0] - p[1][0])) console.log(`${k}: ${c} cases, ${a.size} ayat`);
process.exit(0);
