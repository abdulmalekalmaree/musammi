// «اللاتي» in the Warsh data (S2 2026-12-15 bug 3, archive/campaign-2026-12-15/S2.md). The KFGQPC Warsh text prints
// it without the lam's shadda and dagger alif («وَالتِے», «اَ۬لتِےٓ»): the letters of «التي». So the app's spoken form
// (quran.json `c`) said «التي», diff.json told the model Warsh reads «التي» where Hafs reads «ٱلَّٰتِي», and his right
// «اللاتي» was not followed: false «أعِد» 12-08 10:22:03 50 s and 10:23:15 114 s at 33:50, and he tried «التي» at
// 67–100 s. All ten readers read allātī (only «اللائي» differs). scripts/riwayat_repairs.py (run by build_riwayat.py).
// Build: client/node_modules/.bin/esbuild test/lati_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/lati.mjs
// Run:   node /tmp/hw/lati.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { PositionTracker, rangeFrom, formatReference } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${ok ? '' : JSON.stringify(info)}`);
  fails += +!ok;
};
const R = 'client/public/riwayat/warsh/';
const quran: any[] = JSON.parse(readFileSync(R + 'quran.json', 'utf8'));
const diffs: Record<string, any[]> = JSON.parse(readFileSync(R + 'diff.json', 'utf8'));
const surahs = JSON.parse(readFileSync(R + 'surahs.json', 'utf8'));
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);
const bare = (w: string) => w.replace(/[\u064b-\u065f\u06e1-\u06ed]/g, ''); // letters (the dagger alif kept)

// the ten words (Warsh numbers) and which of the ayah's words each is
const WORDS: [number, number, number][] = [[4, 15, 0], [4, 23, 12], [4, 23, 20], [4, 23, 25], [4, 34, 21], [4, 126, 15], [12, 50, 15], [24, 58, 3], [33, 50, 6], [33, 50, 24]];
const bad = WORDS.filter(([s, a, i]) => !/^و?الاتي$/.test(ayah(s, a).c.split(' ')[i]));
check('the 10 words: «الاتي» in `c` (Hafs\'s letters, as Hafs and Qaloon have them)', !bad.length, bad);
const drawn = WORDS.filter(([s, a]) => !/لتِے/.test(ayah(s, a).t));
check('`t`, drawn in the Warsh font, stays as printed', !drawn.length, drawn);
const listed = Object.entries(diffs).filter(([, v]) => v.some((e) => /^و?ٱلٰتي$/.test(bare(e[1]))));
check('diff.json no longer says Warsh reads «التي» where Hafs reads «ٱلَّٰتِي»', !listed.length, listed.map(([k]) => k));
const total = Object.values(diffs).reduce((k, v) => k + v.length, 0);
check('diff.json: 454 farsh words left (464 − 10)', total === 454, total);
const singular = quran.filter((x) => / التي /.test(` ${x.c} `)).length;
check('the singular «التي» elsewhere is untouched («النار التي وقودها الناس»)', singular > 50 && quran.some((x) => x.s === 2 && / التي وقودها /.test(` ${x.c} `)), singular);

// his right «اللاتي» is followed, each ayah read whole as Google writes it
for (const [s, a] of [[4, 15], [4, 23], [4, 34], [4, 126], [12, 50], [24, 58], [33, 50]]) {
  const words = n(ayah(s, a).c).split(' ');
  const at = WORDS.filter(([x, y]) => x === s && y === a).map(([, , i]) => i);
  const said = words.map((w, i) => (at.includes(i) ? (w.startsWith('و') ? 'واللاتي' : 'اللاتي') : w)).join(' ');
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, s, a), false, diffs as any);
  t.feed(said + ' ');
  const farsh = t.takeFarsh().filter((f) => f.hafs);
  check(`${s}:${a} read with «اللاتي»: every word followed, none taken for Hafs's form (a mistake; two of them ask «أتقرأ لحفص؟»)`, t.matched === words.length && !farsh.length, { matched: t.matched, of: words.length, farsh: farsh.map((f) => f.heard) });
}
// the text the model gets: no farsh note on these words
const ref = formatReference(quran.filter((x) => x.s === 33 && x.a === 50), surahs, diffs as any);
check('33:50 in the reference text: no farsh line telling the model «التي» is right and Hafs\'s «ٱلَّٰتِي» wrong', !/حفص: ٱلٰتي/.test(bare(ref)), ref.split('\n').slice(-3));

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
