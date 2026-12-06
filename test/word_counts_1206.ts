// Ayat whose words a transcript writes in another number than the mushaf prints (review R1 §2, X5 2026-12-06): the
// vocative «يا» joined to its word («يَٰٓأَيُّهَا»: «يا أيها»), «يَبْنَؤُمَّ» («يا ابن أم»), the opening letters said by
// their names («الٓمِّٓ»: «ألف لام ميم»), «هَٰٓأَنتُمْ» («ها أنتم»), «وَيْكَأَنَّ», «مَالِ هَٰذَا» («ما لهذا»), the rasm's
// مقطوع the modern spelling joins («فِے مَا»: «فيما», «أَن لَّا»: «ألا», «عَن مَّا»: «عما»…) and its موصول a transcript
// may split («إِنَّمَا»: «إن ما»), a number of two words in figures («تِسْعَةَ عَشَرَ»: «19»).
// Each kind's first ayah (scripts/word_counts/lib.ts cases()) read right after the ayah before it, through the real
// RecitationSession: whole, word by word, cut inside the word, cut just before it (the word at a line's head), and as
// his first words with no place open. Checked: every word of the ayah followed in order, his line writes them read,
// the Quran-only screen (flowItems) writes the ayah whole, and the teacher's «أعِد» after it is muted.
// Then the controls: a real slip at those places still lets the «أعِد» be played.
// Build: client/node_modules/.bin/esbuild test/word_counts_1206.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/word_counts_1206.mjs
// Run:   node /tmp/hw/word_counts_1206.mjs   (from the repo root; exit 1 on a failure)
import { cases, read, quran, ayahWords, type Case, type How } from '../scripts/word_counts/lib';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown, open = false) => {
  console.log(`${ok ? 'OK  ' : open ? 'OPEN' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +(!ok && !open);
};
const all = cases();
const name = (c: Case) => `${c.kind} ${quran[c.idx].s}:${quran[c.idx].a} «${c.as.join(' ')}»`;
// Known open (X5.md): a number in figures in a chunk of its own; the opening letters one letter a word, or as his
// first words; «من من» for «مِمَّن» / «يوم هم» for «يَوْمَهُمُ» word by word (no transcript writes them so).
const OPEN: [RegExp, How[]][] = [
  [/^عدد/, ['words', 'first']],
  [/^فواتح: حروف مفردة/, ['first']],
  [/ممن|يومهم/, ['words', 'cut inside']],
];
// (2:227 «أَلَّا يُقِيمَا» twice in the ayah: a line from the first «ألا» is not followed as the mushaf writes it either)
const OPEN_AT = new Set(['2:227 cut inside']);
const picked: Case[] = [];
for (const c of all) if (!picked.some((p) => p.kind === c.kind)) picked.push(c);
// (his sessions: «الف لام ميم» 12-05 23:36 at 13:1's neighbour 2:1, «ألف لام ميم را» 11-27 14:11)
const at = (s: number, a: number, kind: string) => all.find((c) => quran[c.idx].s === s && quran[c.idx].a === a && c.kind === kind);
for (const c of [at(2, 1, 'فواتح: أسماء الحروف'), at(13, 1, 'فواتح: أسماء الحروف')]) if (c && !picked.includes(c)) picked.push(c);

for (const c of picked)
  for (const how of ['whole', 'words', 'cut inside', 'cut before', 'first'] as How[]) {
    if (how === 'first' && ayahWords[c.idx].length < 5) continue;
    const plain = await read(c, how, true);
    if (!plain.ok) {
      console.log(`SKIP ${name(c)} ${how}: fails as the mushaf writes it too ${JSON.stringify(plain.why)}`);
      continue;
    }
    const r = await read(c, how);
    check(`${name(c)} ${how}`, r.ok, r.why, OPEN.some(([k, hs]) => k.test(c.kind) && hs.includes(how)) || OPEN_AT.has(`${quran[c.idx].s}:${quran[c.idx].a} ${how}`));
  }

// ── controls: a slip at those places, the «أعِد» is the teacher's ──
const slip = async (label: string, c: Case | undefined, as: string[]) => {
  if (!c) return check(`control ${label}: case found`, false, {});
  for (const how of ['whole', 'cut before'] as How[]) {
    const r = await read({ ...c, as }, how);
    check(`control ${label} (${how}): «أعِد» played`, r.why.includes('«أعِد» played'), r.why);
  }
};
await slip('2:1 «الف لام را» for «الٓمِّٓ»', at(2, 1, 'فواتح: أسماء الحروف'), ['الف', 'لام', 'را']);
await slip('2:1 «الم» then «ر» for «الٓمِّٓ»', at(2, 1, 'فواتح: أسماء الحروف'), ['الف', 'لام', 'ميم', 'را']);
await slip('«يا ابن ابي» for «يَبْنَؤُمَّ»', all.find((c) => c.kind === 'يبنؤم'), ['يا', 'ابن', 'ابي']);
await slip('«فيها» for «فِے مَا»', all.find((c) => c.kind.startsWith('مقطوع: في ما')), ['فيها']);
await slip('«ها انتما» for «هَٰٓأَنتُمْ»', all.find((c) => c.kind === 'ها أنتم'), ['ها', 'انتما']);
await slip('«اما» for «إِنَّمَا»', all.find((c) => c.kind === 'موصول: ان ما ← انما'), ['اما']);
process.exit(fails ? 1 : 0);
