// X26 (12-06): over the whole Warsh mushaf, the naql pairs (word k a NAQL word, neither word farsh) and, for each rule,
// how many of them it reads in another spelling that is another real two-word pair of the mushaf (a slip into that
// wording would be read right). Old rule: X15's 80c520c, the two words by their consonants. New rule: naqlSpellings.
// Build: client/node_modules/.bin/esbuild scripts/naql_collisions.ts --bundle --platform=node --format=esm --outfile=.build/nc.mjs
// Run:   node .build/nc.mjs [--list]   (from the repo root)
import { readFileSync } from 'node:fs';
import { PositionTracker, NAQL, naqlSpellings } from '../client/src/live/reference';
const R = 'client/public/riwayat/warsh/';
const quran: any[] = JSON.parse(readFileSync(R + 'quran.json', 'utf8'));
const diffs = JSON.parse(readFileSync(R + 'diff.json', 'utf8'));
const t = new PositionTracker();
t.setRange(quran, false, diffs);
const W: { w: string; t?: string; h?: string; idx: number }[] = (t as any).words;
// the spelling a transcript cannot tell apart: the hamza on any seat or none
const fold = (w: string) => w.replace(/ء/g, '').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ا+/g, 'ا');
const cons = (w: string) => w.replace(/[اىءأإآئؤ]/g, '').replace(/(?<=.)[وي](?=.)/g, '');
const trigrams = new Set<string>();
for (let i = 0; i + 2 < W.length; i++) trigrams.add([W[i], W[i + 1], W[i + 2]].map((x) => fold(x.w)).join(' '));
let triHit = 0, oldTri = 0;
const bigrams = new Map<string, number[]>(), wordsSet = new Set<string>(), consBig = new Map<string, Set<string>>();
for (let i = 0; i + 1 < W.length; i++) {
  const key = fold(W[i].w) + ' ' + fold(W[i + 1].w);
  (bigrams.get(key) ?? bigrams.set(key, []).get(key)!).push(i);
  if (cons(W[i].w)) {
    const c = cons(W[i].w) + '|' + cons(W[i + 1].w);
    const cc = cons(W[i].w) + cons(W[i + 1].w);
    (consBig.get(cc) ?? consBig.set(cc, new Set()).get(cc)!).add(key);
    void c;
  }
}
for (const x of W) wordsSet.add(fold(x.w));
const where = (k: number) => { const a = quran[W[k].idx]; return `${a.s}:${a.a}`; };
let words = 0, pairs = 0, accepted = 0, oldHit = 0, newHit = 0, newHitOne = 0;
const list: string[] = [], listOld: string[] = [];
for (let k = 1; k < W.length; k++) {
  if (!W[k].t || !NAQL.test(W[k].t!)) continue;
  words++;
  if (W[k - 1].h || W[k].h) continue;
  pairs++;
  const own = fold(W[k - 1].w) + ' ' + fold(W[k].w);
  // old: any other two-word pair of the mushaf with the same consonants in order
  const others = [...(consBig.get(cons(W[k - 1].w) + cons(W[k].w)) ?? [])].filter((x) => x !== own);
  const nx = k + 1 < W.length ? fold(W[k + 1].w) : '';
  if (others.some((o) => trigrams.has(o + ' ' + nx))) oldTri++;
  if (others.length) { oldHit++; listOld.push(`${where(k)} ${own} ~ ${others.slice(0, 3).join(' / ')}`); }
  const { two, one } = naqlSpellings(W[k - 1], W[k]);
  const extra = two.map(([a, b]) => fold(a) + ' ' + fold(b)).filter((x) => x !== own);
  if (extra.length) accepted++;
  const hits = [...new Set(extra.filter((x) => bigrams.has(x)))];
  const hitsOne = [...new Set(one.map(fold).filter((x) => wordsSet.has(x)))];
  if (hits.length) { newHit++; list.push(`${where(k)} «${own}» read as «${hits.join('» / «')}», a pair at ${hits.map((h) => where(bigrams.get(h)![0] + 1)).join(', ')}`); }
  const next = k + 1 < W.length ? fold(W[k + 1].w) : '';
  const tri = hits.filter((h) => trigrams.has(h + ' ' + next));
  if (tri.length) { triHit++; list.push(`  …and with the next word too: «${tri.map((h) => h + ' ' + next).join('» / «')}»`); }
  if (hitsOne.length) { newHitOne++; list.push(`${where(k)} «${own}» read as the one word «${hitsOne.join('» / «')}»`); }
}
console.log(`naql words ${words}; pairs (no farsh word) ${pairs}`);
console.log(`old rule (consonants): ${oldHit} pairs share their consonants with another two-word pair, ${oldTri} of them going on with the mushaf's next word as well`);
console.log(`new rule: ${accepted} pairs get another spelling; ${newHit} of them collide with another real two-word pair, ${newHitOne} with a real single word`);
console.log(`…of which ${triHit} go on with the mushaf's next word as well (a slip there not caught at the next word)`);
if (process.argv.includes('--list')) { console.log(list.join('\n')); }
if (process.argv.includes('--old')) { console.log(listOld.join('\n')); }
