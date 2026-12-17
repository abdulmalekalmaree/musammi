// P5 (12-15): a placement fault left open on 12-06.
// 2. A held piece judged with the next stretch on a restart (R1-review-int F4): «…وأهلي من» held at a cut (X5: «من» may
//    open «مِمَّا»), then he restarts the word, «مما يعملون…»: the stretch was fed «من مما يعملون…», one word more than
//    said and not followed. Now the piece is dropped when the stretch after the cut opens with the whole word, or with
//    the piece said again. The logged split «من | ما يعملون» is followed as before.
// Build: client/node_modules/.bin/esbuild test/p5_held_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/p5_held_1215.mjs
// Run:   node /tmp/hw/p5_held_1215.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';

const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const diffs = load('warsh', 'diff.json');
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

// ---- 2. a held piece on a restart (26:169 «رَبِّ نَجِّنِي وَأَهْلِي مِمَّا يَعْمَلُونَ», 26:170 «فَنَجَّيْنَٰهُ وَأَهْلَهُۥٓ أَجْمَعِينَ»)
function stretch(first: string, then: string) {
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 26, 160), false, diffs);
  t.matched = 6; // his place is known
  t.startAt(ayah(26, 169), 0);
  t.feed(first + ' ');
  t.cut();
  const s0 = t.seen, m0 = t.matched, j0 = t.jumps;
  t.feed(then + ' ');
  const end = t.position();
  return { seen: t.seen - s0, matched: t.matched - m0, jumps: t.jumps - j0, at: end && `${end.ayah.s}:${end.ayah.a}:${end.word}` };
}
for (const [label, first, then, n] of [
  ['restart with the whole word', 'رب نجني وأهلي من', 'مما يعملون فنجيناه وأهله أجمعين', 5],
  ['restart with the piece said again', 'رب نجني وأهلي من', 'من ما يعملون فنجيناه وأهله أجمعين', 5],
  ['the logged split (control)', 'رب نجني وأهلي من', 'ما يعملون فنجيناه وأهله أجمعين', 5],
] as [string, string, string, number][]) {
  const r = stretch(first, then);
  check(`26:169 ${label}: every word followed, at 26:171's head`, r.seen === r.matched && r.matched >= n && r.jumps === 0 && r.at === '26:171:0', r);
}
// (a piece not restarted stays held: «من» then a word that is not «مما» keeps the old reading, a word heard)
{
  const r = stretch('رب نجني وأهلي من', 'القالين فنجيناه وأهله أجمعين');
  check('26:169 «من | القالين» (no restart): the piece is still read with the stretch', r.seen >= 5, r);
}
// (the piece and the same letters after the cut that make the mushaf's one word stay together: «ومن أظلم من | من منع…»
// is 2:113 (Warsh) «مِمَّن» written in two, word_counts_1206's «cut inside»; not a restart)
{
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 2, 110), false, diffs);
  t.matched = 6;
  t.startAt(ayah(2, 113), 0);
  t.feed('ومن أظلم من ');
  t.cut();
  t.feed('من منع مساجد الله أن يذكر فيها اسمه ');
  const p = t.position();
  check('2:113 «من | من» across a cut is «مِمَّن»: every word followed', t.seen === t.matched - 6 && t.jumps === 0 && p?.ayah.a === 113 && p.word === 10, { seen: t.seen, matched: t.matched, jumps: t.jumps, at: p && `${p.ayah.s}:${p.ayah.a}:${p.word}` });
}
process.exit(fails ? 1 : 0);
