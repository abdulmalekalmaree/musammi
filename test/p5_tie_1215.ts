// P5 (12-15): a placement fault left open on 12-06.
// 1. The locator's tie (X14 §7.1): its ±2-word window gave a start and the start two words earlier the same count, and
//    the earlier one won: 17:51 read whole as his first words was placed at 17:50 (his «أو» taken as 17:50's «أو»), so
//    were 3:167, 26:88 and 57 other readings in X14's sweep. Now a tie between starts his first voting word opens alike
//    goes to the start more of his words fall on exactly. X14's plain «more exact votes» lost words on his real first
//    lines (11-26 23:55 29:36, «يا قوم» written as two words; 11-19 21:46 27:27 «قال»): those stay as they were.
// Build: client/node_modules/.bin/esbuild test/p5_tie_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/p5_tie_1215.mjs
// Run:   node /tmp/hw/p5_tie_1215.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { MushafLocator } from '../client/src/live/reference';
import { normalizeTranscript } from '../client/src/utils/arabic';
import { quran as wq, ayahWords, said } from '../scripts/word_counts/lib';
import { firstRead } from '../scripts/first_words/lib';

const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

const L = new MushafLocator(quran);
const words = (t: string) => normalizeTranscript(t).split(' ').filter(Boolean);
for (const [s, a] of [[17, 51], [3, 167], [26, 88], [112, 4], [30, 6], [3, 45], [40, 33]] as [number, number][]) {
  const r = L.locate(words(ayah(s, a).c));
  check(`locate ${s}:${a} read whole`, r?.ayah.s === s && r?.ayah.a === a && r?.from === 0, r && { at: `${r.ayah.s}:${r.ayah.a}`, from: r.from });
}
// (his real first lines: the place and the first word placed as before the tie-break)
for (const [label, text, s, a, from] of [
  ['11-26 23:55 29:36 («يا قوم» in two words)', 'وإلى مدين أخاهم شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر ولا تعثوا في الأرض', 29, 36, 1],
  ['11-19 21:46 27:27 after «يا رب» («رب» taken as the last word of 27:26, as before)', 'يا رب قال سننظر أصدقت أم كنت من الكاذبين', 27, 26, 1],
] as [string, string, number, number, number][]) {
  const r = L.locate(words(text));
  check(`locate ${label}`, r?.ayah.s === s && r?.ayah.a === a && r!.from <= from, r && { at: `${r.ayah.s}:${r.ayah.a}`, from: r.from });
}
// (through the real session, his first words: every word of the ayah followed and written)
const idx = (s: number, a: number) => wq.findIndex((x: any) => x.s === s && x.a === a);
for (const [s, a] of [[17, 51], [3, 167], [26, 88]] as [number, number][]) {
  const r = firstRead(idx(s, a), 1, ayahWords[idx(s, a)].map(said));
  check(`${s}:${a} read whole as his first words`, r.ok, r.ok ? r.placed : [...r.why, ...r.placed]);
}
process.exit(fails ? 1 : 0);
