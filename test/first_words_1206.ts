// X14 (12-06): a long ayah read right as his very first words (no place open), its transcript in one chunk, lost the
// words before its last 24 (session.ts remember: `unplaced` kept 24 words, the chunk's head was cut before the place
// was looked for, and the tracker was fed from there): 2:59 4 words, 2:89 3, 4:90 8 never followed nor written (X5's
// sweep, X14). Each case read through the real RecitationSession (scripts/first_words/lib.ts): whole in one chunk, in
// two and three breaths, in chunks of 3 words; every word of the ayah followed, his line writes it read, the Quran-only
// screen writes it whole. Ayat that open like others (2:135 / 3:83, 2:148 / 2:149, 2:172 / 16:115, 2:12 / 2:90,
// 2:58 / 7:162) are placed at their own ayah, never at the other.
// And 4:90 after the greeting and the isti'adha, all in one chunk.
// Build: client/node_modules/.bin/esbuild test/first_words_1206.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/first_words_1206.mjs
// Run:   node /tmp/hw/first_words_1206.mjs   (from the repo root; exit 1 on a failure)
import { quran, ayahWords, said } from '../scripts/word_counts/lib';
import { firstRead } from '../scripts/first_words/lib';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown, open = false) => {
  console.log(`${ok ? (open ? 'XPASS' : 'OK  ') : open ? 'OPEN' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +(!ok && !open);
};
const idx = (s: number, a: number) => quran.findIndex((x) => x.s === s && x.a === a);
const ways: [string, number, number][] = [['whole', 1, 0], ['2 breaths', 2, 0], ['3 breaths', 3, 0], ['chunks of 3', 1, 3]];
const AYAT: [number, number][] = [[2, 59], [2, 89], [4, 90], [2, 135], [3, 83], [2, 148], [2, 149], [2, 172], [16, 115], [2, 12], [2, 90], [2, 58], [7, 162], [2, 282]];
// Known open here, not this fix's: a first word too common to vote («ومن» 2:148-149, «يا أيها» 2:282) is left out of the
// place found (X5's headFrom, 5f5ff9b, follows them); 2:149 in two breaths loses «ومن حيث خرجت فول وجهك شطر المسجد
// الحرام», the words it shares with 2:148, with X5's change too.
const OPEN = /^(2:148 (whole|2 breaths)|2:149 (whole|2 breaths)|2:282 .*)$/;
for (const [s, a] of AYAT)
  for (const [how, parts, piece] of ways) {
    if (ayahWords[idx(s, a)].length < parts * 4) continue; // (a breath of two or three words is no first place)
    const r = firstRead(idx(s, a), parts, undefined, piece);
    // (placed at its own ayah or not at all, never at another; then every word of it followed and written)
    check(`${s}:${a} ${how}: not placed elsewhere`, !r.why.some((w) => w.startsWith('placed elsewhere')), r.placed);
    check(`${s}:${a} (${r.n} words) ${how}`, r.ok, r.ok ? r.placed : [...r.why, ...r.placed], OPEN.test(`${s}:${a} ${how}`));
  }
// (a long ayah after the greeting and the isti'adha, all in one chunk)
{
  const i = idx(4, 90);
  const ws = ['السلام', 'عليكم', 'اعوذ', 'بالله', 'من', 'الشيطان', 'الرجيم'];
  const r = firstRead(i, 1, [...ws, ...ayahWords[i].map(said)]);
  check(`greeting + isti'adha + 4:90 in one chunk`, r.ok, r.ok ? r.placed : [...r.why, ...r.placed]);
}
process.exit(fails ? 1 : 0);
