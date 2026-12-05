// The Quran-only writing (client/src/flowItems.ts): words that are not neighbours in the mushaf are never written side
// by side. The lines are the saved ones of 2026-11-29 18:20 (32:1) and 2026-11-30 00:22 (2:123, 2:124) on index-CHmzdCWb.
// Build: client/node_modules/.bin/esbuild test/flow_writing.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/flow.mjs
// Run:   node /tmp/hw/flow.mjs   (exit 1 on a failure)
import { flowItems } from '../client/src/flowItems';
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
process.exit(fails ? 1 : 0);
