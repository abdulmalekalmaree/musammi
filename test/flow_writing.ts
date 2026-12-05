// The Quran-only writing (client/src/flowItems.ts): words that are not neighbours in the mushaf are never written side
// by side. The lines are the saved ones of 2026-11-29 18:20 (32:1) and 2026-11-30 00:22 (2:123, 2:124) on index-CHmzdCWb.
// Build: client/node_modules/.bin/esbuild test/flow_writing.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/flow.mjs
// Run:   node /tmp/hw/flow.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { flowItems } from '../client/src/flowItems';
import { PositionTracker } from '../client/src/live/reference';
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const W = (t: string, ok: boolean, at?: number) => ({ t, ok, at });
const text = (lines: any[]) => flowItems(lines).map((i) => ('gap' in i ? '⋯' : i.w.t)).join(' ');

// 32:1 → «تنزيل ⋯ لا ريب فيه ⋯ العالمين ١», not «تنزيل لا ريب فيه العالمين»
const sajda = [
  { words: [W('(تلاوة لم أتابعها)', false)] },
  { words: [W('تَنزِيلُ', true, 3498001)] },
  { words: [W('اُ۬لْكِتَٰبِ', false, 3498002), W('لَا', true, 3498003), W('رَيْبَ', true, 3498004), W('فِيهِ', true, 3498005)] },
  { words: [W('مِن', false, 3498006), W('رَّبِّ', false, 3498007), W('اِ۬لْعَٰلَمِينَۖ', true, 3498008), W('١', true, 3498999)] },
  { words: [W('أَمْ', true, 3499000), W('يَقُولُونَ', true, 3499001)] },
];
check('32:1 gaps where a word was not read right', text(sajda) === '⋯ تَنزِيلُ ⋯ لَا رَيْبَ فِيهِ ⋯ اِ۬لْعَٰلَمِينَۖ ١ أَمْ يَقُولُونَ', text(sajda));

// 2:123 followed from its sixth word only, then 2:124 from its sixteenth: a gap before each
const baqara = [
  { words: [W('بِسْمِ اِ۬للَّهِ', true), W('فَأَتَمَّهُنَّۖ', true, 130005), W('قَالَ', true, 130006), W('عَهْدِيَ', false, 130017), W('اَ۬لظَّٰلِمِينَۖ', true, 130018), W('١٢٣', true, 130999)] },
  { words: [W('أَن', true, 131015), W('طَهِّرَا', false, 131016), W('بَيْتِيَ', true, 131017)] },
];
check('2:123 a gap before a word that does not open the ayah, and between far words', text(baqara) === '⋯ فَأَتَمَّهُنَّۖ قَالَ ⋯ اَ۬لظَّٰلِمِينَۖ ١٢٣ ⋯ أَن ⋯ بَيْتِيَ', text(baqara));

// read wrong first, right later: no gap left; whole ayat in a row: no gap at all
const again = [...sajda, { words: [W('اُ۬لْكِتَٰبِ', true, 3498002), W('مِن', true, 3498006), W('رَّبِّ', true, 3498007), W('الٓمِّٓ', true, 3498000)] }];
check('a word read right later closes its gap', !text(again).includes('⋯'), text(again));
check('nothing followed: nothing written', flowItems([{ words: [W('(تلاوة لم أتابعها)', false)] }, {}]).length === 0, 0);

// the ayah's last word not read right (its number is written ok all the same): a gap before the number (review R1 §1)
const fasila = [
  { words: [W('فِيهِ', true, 3498005), W('مِن', true, 3498006), W('رَّبِّ', true, 3498007), W('اِ۬لْعَٰلَمِينَۖ', false, 3498008), W('١', true, 3498999)] },
  { words: [W('أَمْ', true, 3499000)] },
];
check('32:1 the last word missed: a gap before the number', text(fasila) === '⋯ فِيهِ مِن رَّبِّ ⋯ ١ أَمْ', text(fasila));
const half = [{ words: [W('الٓمِّٓ', true, 3498000), W('تَنزِيلُ', true, 3498001), W('اُ۬لْكِتَٰبِ', false, 3498002), W('اِ۬لْعَٰلَمِينَۖ', false, 3498008), W('١', true, 3498999)] }];
check('32:1 its first two words only: no two-word ayah', text(half) === 'الٓمِّٓ تَنزِيلُ ⋯ ١', text(half));
// the last word not known (a number alone in its line): a gap
const alone = [{ words: [W('رَّبِّ', true, 3498007)] }, { words: [W('١', true, 3498999)] }];
check('an ayah whose last word is not known: a gap before its number', text(alone) === '⋯ رَّبِّ ⋯ ١', text(alone));
// the last word read wrong, then right in a later line: the number is its neighbour again
const later = [...fasila, { words: [W('اِ۬لْعَٰلَمِينَۖ', true, 3498008)] }];
check('the last word read right later closes the gap', text(later) === '⋯ فِيهِ مِن رَّبِّ اِ۬لْعَٰلَمِينَۖ ١ أَمْ', text(later));

// The places themselves (review R1 §2): a place is the ayah's printed word, and the tracker's words are normalized ones.
// Where the two counts differ in an ayah the place is a guess, which can leave a printed word out (a «⋯» between two
// words read in a row) or give two words one place (the second never written). No ayah of any riwaya is so today:
// each one, written whole as the session writes it (youWords: wordAt + printedAt), is its printed words, in order,
// each once, with no «⋯». A new quran.json that breaks it fails here.
const printedWords = (x: { t: string }) => x.t.split(/\s+/).filter((w) => /[\u0621-\u064A\u0671-\u06D3]/.test(w)); // (no sajda or hizb sign, no number)
const youWords = (t: PositionTracker, from: number, to: number, ok = (_k: number) => true) => {
  const out: { t: string; ok: boolean; at?: number }[] = [];
  for (let k = from; k < to; k++) {
    const w = t.wordAt(k)!, p = t.printedAt(k)!;
    out.push({ t: w.text, ok: ok(k), at: p.id * 1000 + p.k });
    if (w.num) out.push({ t: w.num, ok: true, at: p.id * 1000 + 999 });
  }
  return out;
};
const base = 'client/public/riwayat';
let riwayat = 0;
for (const r of readdirSync(base).filter((r) => existsSync(`${base}/${r}/quran.json`))) {
  riwayat++;
  const quran: any[] = JSON.parse(readFileSync(`${base}/${r}/quran.json`, 'utf8'));
  const t = new PositionTracker();
  t.setRange(quran);
  const n = (t as any).words.length;
  const items = flowItems([{ words: youWords(t, 0, n) }], Infinity);
  const gaps = items.filter((i) => 'gap' in i).map((i) => `${quran.find((x) => x.id === Math.floor(i.at / 1000))?.s}:${quran.find((x) => x.id === Math.floor(i.at / 1000))?.a}`);
  check(`${r}: the whole mushaf written has no «⋯»`, gaps.length === 0, [gaps.length, ...new Set(gaps)].slice(0, 9));
  const got = new Map<number, string[]>();
  for (const i of items) if (!('gap' in i) && i.at % 1000 !== 999) (got.get(Math.floor(i.at / 1000)) ?? got.set(Math.floor(i.at / 1000), []).get(Math.floor(i.at / 1000))!).push(`${i.at % 1000} ${i.w.t}`);
  const wrong = quran.filter((x) => (got.get(x.id) ?? []).join('|') !== printedWords(x).map((p, k) => `${k} ${p}`).join('|'));
  check(`${r}: every ayah is its printed words, each at its own place`, wrong.length === 0, [wrong.length, ...wrong.slice(0, 9).map((x) => `${x.s}:${x.a}`)]);
  check(`${r}: as many places as words written`, items.filter((i) => !('gap' in i)).length === n + quran.length, [items.length, n, quran.length]);
}
check('the riwayat are there', riwayat >= 8, riwayat);

// the ayat whose last word a waqf mark splits when normalized («مفعول ا», «حول ا»): one word, one place, its number next
const warsh: any[] = JSON.parse(readFileSync(`${base}/warsh/quran.json`, 'utf8'));
for (const [s, a, lastWord, bare] of [[4, 46, 27, 'مفعولا'], [18, 103, 5, 'حولا']] as const) {
  const i = warsh.findIndex((x) => x.s === s && x.a === a);
  const [before, word] = printedWords(warsh[i]).slice(-2), num = a.toLocaleString('ar-EG');
  const t = new PositionTracker();
  t.setRange(warsh.slice(i, i + 2));
  const n = (t as any).words.findIndex((w: any) => w.idx === 1);
  const whole = text([{ words: youWords(t, 0, n + 2) }]);
  check(`${s}:${a} whole, and on into the next ayah: no «⋯»`, !whole.includes('⋯') && whole.includes(` ${before} ${word} ${num} `), whole.slice(-90));
  check(`${s}:${a} its last word's place`, t.printedAt(n - 1)!.k === lastWord && n === lastWord + 1 && (t as any).words[n - 1].w === bare, [t.printedAt(n - 1), n, (t as any).words[n - 1].w]);
  // the word before the last not read right: one «⋯», there only; the last word not read right: «⋯» before the number
  const one = text([{ words: youWords(t, 0, n + 2, (k) => k !== n - 2) }]);
  check(`${s}:${a} the word before its last missed: one «⋯» in its place`, one.split('⋯').length === 2 && one.includes(` ⋯ ${word} ${num} `) && !one.includes(before), one.slice(-90));
  const fas = text([{ words: youWords(t, 0, n + 2, (k) => k !== n - 1) }]);
  check(`${s}:${a} its last word missed: «⋯» before the number`, fas.split('⋯').length === 2 && fas.includes(` ${before} ⋯ ${num} `), fas.slice(-90));
}
process.exit(fails ? 1 : 0);
