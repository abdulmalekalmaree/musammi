// The fath's words (PositionTracker.fathPlace / nextPhrase): to the next waqf mark or the ayah's end, however far, and
// in the recording on to the reciter's stop (audio.ts stopsAfter). Owner 2026-11-13: a recorded playback «must end at
// the end of an ayah or at a waqf», never inside a jumla. Until then a mark further than 10 words gave 6 words (11 %
// of the mushaf's words), and a breath of the reciter cut it sooner (2026-11-08 00:45: «مثلهم كمثل الذي استوقد نارا
// فلمّآ», cut in the madd; 11-10: 2:16 stopped inside «استوقد», the closure of its ت taken for a breath).
// Build: client/node_modules/.bin/esbuild test/fath_run.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/fath.mjs
// Run:   node /tmp/hw/fath.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { marksOf, waqfWords, wordsSpan, type AyahWords } from '../client/src/live/audio';

const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const ms = (seconds: number) => Math.round(seconds * 1e4) / 10; // seconds × 1000 is not exact
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const at = (s: number, a: number, word = 0) => {
  const t = new PositionTracker();
  const range = rangeFrom(quran, s, a);
  t.setRange(range);
  if (word) t.startAt(range[0], word);
  return t;
};

let t = at(2, 16);
check('2:16 from its start: up to «حوله»ۖ (9 words)', t.fathPlace()?.count === 9, { p: t.nextPhrase(), n: t.fathPlace()?.count });
check('nextPhrase says the same words', t.nextPhrase().split(' ').length === 9 && t.nextPhrase().endsWith('حَوْلَهُۥ'), t.nextPhrase());
// 24:59: the first waqf mark is on its 49th word. A fath from its start runs to it (it was «يَٰٓأَيُّهَا اَ۬لذِينَ ءَامَنُواْ
// لِيَسْتَٰذِنكُمُ اُ۬لذِينَ مَلَكَتَ», 6 words, a stop in the middle of the phrase)
t = at(24, 59);
const m59 = waqfWords(quran.find((x) => x.s === 24 && x.a === 59).t)[0];
check('a mark further than 10 words: to the mark, not 6 words', t.fathPlace()?.count === m59 + 1 && m59 === 48, { n: t.fathPlace()?.count, m59 });
// every ayah, from its first word and from a word in its middle: the words end at a waqf mark or at the ayah's end
let bad = 0, far = 0;
for (const x of quran) {
  const printed = x.t.split(' ').filter((w: string) => /[ء-يٱ-ۓ]/.test(w));
  const marks = waqfWords(x.t);
  for (const k0 of [0, printed.length >> 1]) {
    const q = at(x.s, x.a, k0), p = q.fathPlace();
    if (!p) { bad++; continue; }
    if (!/[ً-ْ]/.test(q.nextPhrase())) continue; // no printed words for this ayah (they do not line up): plain text, to the ayah end
    const last = p.word + p.count - 1;
    if (p.count > 10) far++;
    if (!(last === printed.length - 1 || marks.includes(last)) || marks.some((m) => m >= p.word && m < last)) bad++, bad < 4 && console.log('  ', x.s, x.a, k0, p.word, p.count, q.nextPhrase());
  }
}
check(`all ${quran.length} ayat, from the first word and from the middle: to the first mark or the ayah end (${far} further than 10 words)`, bad === 0 && far > 500, { bad, far });

// ── in the recording: on to the reciter's stop ──
const marks = (text: string[]) => (a: number) => waqfWords(text[a - 1] ?? '');
// a made surah. Ayah 1: a mark after word 1 where he stops (jumla at 2), a mark after word 4 he reads through (no
// jumla at 5), a breath with no mark before word 3. Ayah 2 is joined to ayah 1 (no 0 in its j), with a mark after its
// word 1 where he stops. Ayah 3 starts after a pause.
const text = ['كلمة كلمةۖ كلمة كلمة كلمةۖ كلمة كلمة', 'كلمة كلمةۖ كلمة', 'كلمة كلمة'];
const made: AyahWords[] = [
  { a: 1, e: 9000, w: [1000, 2000, 3600, 4800, 5600, 6600, 7600], g: [0, 60, 800, 420, 60, 0, 60], j: [0, 2, 3] },
  { a: 2, e: 14000, w: [9000, 10000, 12000], g: [0, 60, 900], j: [2] },
  { a: 3, e: 20000, w: [14600, 16000], g: [0, 60], j: [0] },
];
const M = marks(text);
let s = wordsSpan(made, { ayah: 1, word: 0 }, { ayah: 1, word: 1 }, 'word', M)!;
check('to a mark where he stops: ends in the middle of his pause (800 ms before word 2: 400 ms before the voice returns)', s.end === 3.2 && s.to.word === 1 && s.to.ayah === 1, s);
s = wordsSpan(made, { ayah: 1, word: 2 }, { ayah: 1, word: 2 }, 'word', M)!;
check('a breath where the mushaf has no mark is no end: on past word 3', s.to.ayah !== 1 || s.to.word! > 2, s);
check('…and a mark he reads through is none either: on through the ayah end he joins, to the mark of 2:1 where he stops', s.to.ayah === 2 && s.to.word === 1 && s.end === 11.6, s);
s = wordsSpan(made, { ayah: 1, word: 5 }, undefined, 'word', M)!;
check('to the ayah end: the next ayah is joined to it, the clip runs on to his stop', s.to.ayah === 2 && s.to.word === 1 && s.end === 11.6, s);
s = wordsSpan(made, { ayah: 2, word: 2 }, undefined, 'word', M)!;
check('an ayah end where he stops: the ayah end', s.to.ayah === 2 && s.to.word === 2 && s.end === 14, s);
s = wordsSpan(made, { ayah: 2, word: 0 }, { ayah: 2 }, 'jumla', M)!;
check('a clip the app places at an ayah he joins to the one before starts at his last stop (1:2), not in the voice', s.from.ayah === 1 && s.from.word === 2 && s.start === 3.35, s);
s = wordsSpan(made, { ayah: 2, word: 0 }, { ayah: 2, word: 0 }, 'word', M)!;
check('a word asked for starts at the word (the fath)', s.from.ayah === 2 && s.from.word === 0 && s.start === 9, s);
s = wordsSpan(made, { ayah: 1, word: 4 }, { ayah: 1, word: 4 }, 'word')!;
check('no marks known: an ayah end only (here past the joined one, to the end of ayah 2)', s.to.ayah === 2 && s.to.word === 2 && s.end === 14, s);

// al-Kouchi, the default reciter, as published
const kouchi = (sn: number): AyahWords[] => JSON.parse(readFileSync(`client/public/riwayat/warsh/words/laayoun-kouchi/${String(sn).padStart(3, '0')}.json`, 'utf8'));
const span = (sn: number, a: number, word: number) => {
  const tr = at(sn, a, word), p = tr.fathPlace()!;
  return { p, s: wordsSpan(kouchi(sn), { ayah: a, word: p.word }, { ayah: a, word: p.word + p.count - 1 }, 'word', marksOf(quran, sn))! };
};
// 2:16: he reads «…مَا حَوْلَهُۥۖ ذَهَبَ اَ۬للَّهُ» through, softly (no 120 ms of quiet after «حوله» on the audio): the mark is no
// place to cut, and the fath, the 9 words to that mark for the tracker, runs on to the ayah's end, where he stops
let r = span(2, 16, 0);
const a16 = kouchi(2).find((x) => x.a === 16)!;
check('al-Kouchi 2:16 from its start: no stop inside «استوقد» nor at the mark he reads through, on to the ayah end', r.p.count === 9 && !a16.j.includes(9) && r.s.to.ayah === 16 && r.s.to.word === a16.w.length - 1 && ms(r.s.end) === a16.e, r.s);
// 10:65 «…هو السميع العليم»: the first timings ended the ayah 0.83 s before the voice stops, inside «العليم» (the madd)
const a65 = kouchi(10).find((x) => x.a === 65)!;
check('al-Kouchi 10:65 ends after «العليم» has ended (1 458 920 ms on the audio; it was 1 458 094)', a65.e > 1458920 + 100 && a65.e < 1459950, a65.e);
r = span(10, 65, 7);
check('…and the fath from «هو» runs to that end', r.s.to.word === a65.w.length - 1 && ms(r.s.end) === a65.e, r);
// 2:217 «…لعلكم تتفكرون» is joined to 2:218 «في الدنيا والآخرة ۖ»: nothing stops between them
const a218 = kouchi(2).find((x) => x.a === 218)!;
r = span(2, 217, 24);
check('al-Kouchi 2:217 → 2:218 (joined): the fath runs on to «والآخرة»ۖ', !a218.j.includes(0) && r.s.to.ayah === 218 && r.s.to.word === 2, r);
process.exit(fails ? 1 : 0);
