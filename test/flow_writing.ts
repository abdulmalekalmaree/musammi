// The Quran-only writing (client/src/flowItems.ts, owner 2026-12-05: «I don't need mistakes to be written at all»; «if
// something is not really heard for some reason it can be considered correct; I like the smooth thing on Tarteel»):
// no mark; the mushaf's words between two read right written as read right when the gap is a loss, a new line where
// he moved; every word from the mushaf. The lines are saved ones (11-19 → 12-05; the session and place on each case).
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
const base = 'client/public/riwayat';
const warsh: any[] = JSON.parse(readFileSync(`${base}/warsh/quran.json`, 'utf8'));
const W = (t: string, ok: boolean, at?: number) => ({ t, ok, at });
/** The screen: its lines joined by « / » (a new line) or « ‖ » (a new passage below a separator), each its words. */
const text = (lines: any[], quran: any[] | null = warsh) =>
  flowItems(lines, quran ?? undefined).map((i) => ('brk' in i ? (i.move ? '‖' : '/') : i.w.t)).join(' ');
const printedWords = (x: { t: string }) => x.t.split(/\s+/).filter((w) => /[\u0621-\u064A\u0671-\u06D3]/.test(w)); // (no sajda or hizb sign, no number)
/** The mushaf's words of ayah id from word `from` to word `to` (inclusive; its number after its last word). */
const M = (id: number, from: number, to?: number) => {
  const x = warsh.find((y) => y.id === id)!, ws = printedWords(x);
  const end = to ?? ws.length - 1;
  return [...ws.slice(from, end + 1), ...(end === ws.length - 1 ? [x.a.toLocaleString('ar-EG')] : [])].join(' ');
};
/** A saved line, compact: «~» before a place not followed; a number place (…999) is written as it is. */
const L = (...xs: (number | string)[]) => ({
  who: 'you',
  words: xs.map((x) => {
    if (typeof x === 'string') return W(x, false); // a word with no place: «(تلاوة لم أتابعها)», talk found elsewhere
    const at = Math.abs(x), id = Math.floor(at / 1000), k = at % 1000;
    const t = k === 999 ? warsh.find((y) => y.id === id)!.a.toLocaleString('ar-EG') : printedWords(warsh.find((y) => y.id === id)!)[k];
    return W(t, x > 0 || k === 999, at);
  }),
});
const no = (s: string) => !s.includes('⋯');

// 12-05 02:42, 12:110-111 read right (two whisper models agree): the live transcript lost «نصرنا فنجي من نشاء» (cut
// «هنا»), «يرد بأسنا», and «حتى» at a line's head. Before: «⋯ إِذَا … جَآءَهُمْ ⋯ وَلَا ⋯ عَنِ …». Now: the ayah whole.
const s0242 = [
  L(1708001, 1708002, 1708003, 1708004, 1708005, 1708006, 1708007),
  L(1708008),
  L('(تلاوة لم أتابعها)'),
  L(-1708009, -1708010, -1708011, -1708012, 1708013),
  L(-1708014, -1708015, 1708016, 1708017, 1708018, 1708999),
  L(1709000, 1709001, 1709002, 1709003, 1709004, 1709005, 1709006),
  L(-1709007, 1709008, 1709009),
];
check('12-05 02:42 12:110 whole, on into 12:111, no mark', text(s0242) === `${M(1708, 0)} ${M(1709, 0, 9)}`, text(s0242));
// the opening word or two before a line's first words read right are written; not more, not for a lone word
check('a line from an ayah\'s 2nd word, read on: its opening word written', text([L(3478001, 3478002)]) === M(3478, 0, 2), 0);
check('a line from an ayah\'s 4th word: from there', text([L(3478003, 3478004)]) === M(3478, 3, 4), 0);
// a lone word with nothing read around it: not written (12-07 01:34, below)
check('a lone 2nd word: not written', text([L(3478001)]) === '', 0);
// 12-05 02:43, the same: «أن|هم» split over a cut (not followed)
const s0243 = [L(1708000, 1708001), L(1708002, 1708003, 1708004), L(-1708005, 1708006, 1708007, 1708008), L(1708009)];
check('12-05 02:43 a word split over a cut: written', text(s0243) === M(1708, 0, 9), text(s0243));

// 11-29 18:20, 32:1: «اُ۬لْكِتَٰبِ» and «مِن رَّبِّ» not followed between words read right: written, the ayah reads on
const sajda = [
  L('(تلاوة لم أتابعها)'),
  L(3498001),
  L(-3498002, 3498003, 3498004, 3498005),
  L(-3498006, -3498007, 3498008, 3498999),
  L(3499000, 3499001),
];
check('11-29 32:1 the words not followed between: written', text(sajda) === `${M(3498, 1)} ${M(3499, 0, 1)}`, text(sajda));

// 11-30 00:22: 2:123 followed from its sixth word (the basmala: no place, not written), then after talk 2:124 from its
// sixteenth: he moved (15 words never recited): a new line, no mark; «طَهِّرَا» not followed inside: written
const baqara = [
  { words: [W('بِسْمِ اِ۬للَّهِ', true), ...L(130005, 130006, 130007, 130008, 130009, 130010, 130011, 130012, 130013).words] },
  L('(تلاوة لم أتابعها)'),
  L(131015, -131016, 131017, 131018, 131019, 131020, 131021, 131999),
];
check('11-30 2:123 → 2:124 from its 16th word: a new passage', text(baqara) === `${M(130, 5, 13)} ‖ ${M(131, 15)}`, text(baqara));

// 11-27 20:48, 31:14: he left out «وصاحبهما في الدنيا معروفا» and said it after («أعد»): the mushaf's words, never his
const luqman = [L(...Array.from({ length: 13 }, (_, k) => 3478000 + k)), L(3478017, 3478018, 3478019, 3478020, 3478021)];
check('11-27 31:14 a phrase left out (4 words) between runs: the mushaf\'s words', text(luqman) === M(3478, 0, 21), text(luqman));

// lone words caught from talk or another ayah bridge nothing long, and are not written at all (owner 12-07 01:34: «لم
// يكن ينبغي أن تبقى تلك الكلمة مكتوبة طائشة»): 11-21 11:37 («بما» 16:88, «من» 16:89 for 47:2), 12-05 03:21 («الله» 4:165
// from 4:79 «أطاع الله», then 4:165 from «أنزله»: the passages in the order read, 4:165 first), 11-19 22:13 («خير» 27:91
// for «خبير»)
const lone = [L(1994010), L(1995007)];
check('11-21 two lone words 9 apart: not written', text(lone) === '', text(lone));
const s0321 = [L('يَشْهَدُ', 'بِمَآ'), L(657006, 657007, 657008), L(657001), L(571005, 571006, 571007, 571008, 571009, 571010, 571011, 571999)];
check('12-05 03:21 a lone word 4 words before a run: not written; 4:79 below', text(s0321) === `${M(657, 6, 8)} ‖ ${M(571, 5)}`, text(s0321));
const khabir = [L(3243014, 3243015, 3243016, 3243017, 3243999), L(-3244000), L(3244004)];
check('11-19 27:90 → a lone «خير» of 27:91: not written', text(khabir) === M(3243, 14), text(khabir));

// 11-19 21:08, 26:158 → 26:160: 26:159 (5 words) said, not followed: written between two runs
const shuara = [L(3085006, 3085007, 3085008, 3085009, 3085999), L('(تلاوة لم أتابعها)'), L(3087000, 3087001, 3087002, 3087003, 3087999)];
check('11-19 26:159 lost whole between two runs: written', text(shuara) === `${M(3085, 6)} ${M(3086, 0)} ${M(3087, 0)}`, text(shuara));
// 11-27 15:50 29:10, 22 words not followed («ولئن جاء نصر من ربك …» in the transcript): too long to vouch for, a new line
const far = [L(3478000, 3478001), L(3478025, 3478026)];
check('a run of 22 words never followed: a new passage', text(far) === `${M(3478, 0, 1)} ‖ ${M(3478, 25, 26)}`, text(far));
check('9 words between two runs: a new passage', text([L(3478000, 3478001), L(3478011, 3478012)]) === `${M(3478, 0, 1)} ‖ ${M(3478, 11, 12)}`, 0);
check('8 words between two runs: written', text([L(3478000, 3478001), L(3478010, 3478011)]) === M(3478, 0, 11), 0);

// read wrong first, right later: once, in place; nothing followed: nothing written; the last word not followed: written
const again = [...sajda, L(3498000, 3498002, 3498006, 3498007)];
check('a word read right later: once, in its place', text(again) === `${M(3498, 0)} ${M(3499, 0, 1)}`, text(again));
check('nothing followed: nothing written', flowItems([L('(تلاوة لم أتابعها)'), {}], warsh).length === 0, 0);
const fasila = [L(3498005, 3498006, 3498007, -3498008, 3498999), L(3499000)];
check('32:1 its last word not followed: written, then the number', text(fasila) === `${M(3498, 5)} ${M(3499, 0, 0)}`, text(fasila));
const half = [L(3498000, 3498001, -3498002, -3498008, 3498999)];
check('32:1 its first two words only: no number', text(half) === M(3498, 0, 1), text(half));

// Codex review C1 (2026-12-05): two pieces of one word on one place (one right, one not; both right), a place no piece
// had: the mushaf's word, once, whole; no false line break
const piece = [{ words: [W('مِن', true, 3498006), W('رَّ', false, 3498007), W('بِّ', true, 3498007), W('اِ۬لْعَٰلَمِينَۖ', true, 3498008), W('١', true, 3498999)] }];
check('C1 two pieces on one place, one not followed: the word whole', text(piece) === M(3498, 6), text(piece));
const both = [{ words: [W('مِن', true, 3498006), W('رَّ', true, 3498007), W('بِّ', true, 3498007), W('اِ۬لْعَٰلَمِينَۖ', true, 3498008)] }];
check('C1 two pieces on one place, both right: the word whole, once', text(both) === M(3498, 6), text(both));
const skip = [{ words: [W('لَا', true, 3498003), W('فِيهِ', true, 3498005), W('١', true, 3498999)] }];
check('C1 a place no piece had: filled, no new line', text(skip) === M(3498, 3, 5), text(skip));
// a word read right but not as the mushaf has it (never so today: a guard): the mushaf's word
check('a word written from the mushaf, never as heard', text([{ words: [W('لا', true, 3498003), W('ريب', true, 3498004)] }]) === M(3498, 3, 4), 0);
check('no «⋯» anywhere', [s0242, sajda, baqara, luqman, lone, again].every((l) => no(text(l))), 0);
// without the mushaf (not loaded): the words read right alone, a new line between two that are not neighbours
check('without the mushaf: words read right, new lines', text(sajda, null) === `${M(3498, 1, 1)} / ${M(3498, 3, 5)} / ${M(3498, 8)} ${M(3499, 0, 1)}`, text(sajda, null));

// ── 12-07/12-08 (owner's screen recordings; archive/campaign-2026-12-15/V1-instructions.md #2 #17 #18) ──
const T = (t: string) => ({ who: 'teacher', text: t });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => M(from + k, 0)).join(' ');
// #2 12-07 00:34 (rec 02:03-02:23 «إما أن تحذف الكتابة أو يكون هناك فاصل في الأسفل وتحته كتابة الموضع الجديد»): 80:8-32
// read, then 4:165 (Warsh) in the same line: it was written ABOVE ʿAbasa (the mushaf's order); now below, after a separator
const abasa = [
  L(...Array.from({ length: 5764 - 5741 + 1 }, (_, k) => 5741 + k).flatMap((id) => {
    const n = printedWords(warsh.find((y) => y.id === id)!).length;
    return [...Array.from({ length: id === 5764 ? 1 : n }, (_, k) => id * 1000 + k), ...(id === 5764 ? [] : [id * 1000 + 999])];
  })),
  L(5764001, 5764999),
  L(5765000, 5765001, 5765002, 5765999, ...Array.from({ length: 13 }, (_, k) => 657000 + k), 657999),
  { who: 'you', text: 'اه، كتبها فوق وكان تحتها آيات سورة عبس.' },
];
check('#2 12-07 00:34 80:8-32 then 4:165: the new place below a separator', text(abasa) === `${range(5741, 5765)} ‖ ${M(657, 0)}`, text(abasa).slice(-160));
// the order read, not the mushaf's: a move back to an earlier surah, then on to a later place: each below the last
const three = [L(3478000, 3478001, 3478002), L(131000, 131001, 131002), L(5741000, 5741001)];
check('three places in the order read, each below the last', text(three) === `${M(3478, 0, 2)} ‖ ${M(131, 0, 2)} ‖ ${M(5741, 0, 1)}`, text(three));
// a word read again inside a passage left before goes to its place there, the passage he is in stays the last
const back = [L(3478000, 3478001, -3478002, 3478003), L(131000, 131001), L(3478002)];
check('a word of the passage before read again: in its place, no new passage', text(back) === `${M(3478, 0, 3)} ‖ ${M(131, 0, 1)}`, text(back));
// near the passage he is in (a cut, a few words lost or said again): the same passage
check('a few words on, or back: the same passage, the mushaf\'s order', text([L(3478005, 3478006), L(3478000, 3478001), L(3478012, 3478013)]) === M(3478, 0, 13), 0);
check('a lone word 3 words back, not bridged: not written', text([L(3478005, 3478006), L(3478001), L(3478012, 3478013)]) === M(3478, 5, 13), 0);

// #17 12-07 01:34 (rec 00:54-01:23 «كتب «إن الذين كفروا وظلموا»، وأنا لم أقرأها… لم يكن ينبغي أن تبقى تلك الكلمة مكتوبة
// طائشة»): 4:165 read; «من يطع» (4:80) got «أعِد»; then «إن الذين كفروا وصدوا عن سبيل الله قد ضلوا ضلالا بعيدا» (4:166),
// saved with «إن الذين كفروا» on 4:167's head (same opening) and «الله» on 4:167's 7th word. Before: «… بعيدا ١٦٦ إن الذين
// كفروا وظلموا لم يكن الله». Now: 4:165 and 4:166, nothing of 4:167.
const s0134 = [
  L(657000, 657001, 657002, 657003, 657004, 657005),
  L(657006, 657007, 657008, 657009, 657010, 657011, 657012, 657999),
  L('(تلاوة لم أتابعها)'),
  T('أعِد'),
  { who: 'you', text: 'رسول فقد أطاع الله.' },
  L(658004, 658005, 658006, 658007, 658008, 658009, 658010, 658999, 659000, 659001, 659002, -659003, -659004, -659005, 659006),
  { who: 'you', text: 'ام' },
];
check('#17 12-07 01:34 no stray «الله», no 4:167 head put there', text(s0134) === `${M(657, 0)} ${M(658, 0)}`, text(s0134));
check('#17 the same without the «أعِد»', text(s0134.filter((l) => l.who !== 'teacher')) === `${M(657, 0)} ${M(658, 0)}`, 0);
// …but 4:167's head read after 4:166 read: written
check('#17 4:166 read, then 4:167 opened: written', text([L(...Array.from({ length: 11 }, (_, k) => 658000 + k), 658999), L(659000, 659001, 659002)]) === `${M(658, 0)} ${M(659, 0, 2)}`, 0);
check('#17 4:167 read on past its head: written', text([L(657010, 657011, 657012, 657999), L(658004, 658005, 658006, 658007, 658008, 658009, 658010, 658999, 659000, 659001, 659002, 659003, 659004)]) === `${M(657, 10)} ${M(658, 0)} ${M(659, 0, 4)}`, 0);
// a lone word inside his recitation stays (12-05 02:42's «ولا» above); a lone word one word after the passage stays too
// (the next word he reads, its line still coming)
check('a lone word a word after the passage: written', text([L(3478000, 3478001, 3478002), L(3478004)]) === M(3478, 0, 4), 0);

// #18 12-08 12:11 (rec 00:26, checked on the audio: «فأنى تصرفون، فلم يعرف. أنا قلت: فأنى تؤفكون»): «أعِد» after «فأنى
// تؤفكون», then on from 39:8: «تُصْرَفُونَ» was written as read (W1's fill of 1 word). Now: not written, a new line.
const s1211 = [
  L(4057025, 4057026, 4057027, 4057028, 4057029, 4057030, 4057031, 4057032, 4057033),
  L(4057034),
  T('أعِد'),
  L(-4057035, 4057999, 4058000, 4058001, 4058002, 4058003, 4058004, 4058005, 4058006, 4058007, 4058008),
  L(4058009, 4058010),
  L(-4058011, 4058012, 4058013, 4058014, 4058015, 4058016),
];
check('#18 12-08 12:11 the word «أعِد» was given on: not written as read', text(s1211) === `${M(4057, 25, 34)} / ${M(4058, 0, 16)}`, text(s1211));
check('#18 the same without the «أعِد»: W1 fills it', text(s1211.filter((l) => l.who !== 'teacher')) === `${M(4057, 25)} ${M(4058, 0, 16)}`, 0);
check('#18 salat «سبحان الله» the same', text(s1211.map((l) => (l.who === 'teacher' ? T('سبحان الله') : l))) === `${M(4057, 25, 34)} / ${M(4058, 0, 16)}`, 0);
// he read the place again after the «أعِد»: the word lost in his repeat is written
const again1 = [L(3478000, 3478001, 3478002, 3478003, 3478004, 3478005), T('أعِد'), L(3478004, 3478005, -3478006, 3478007, 3478008)];
check('#18 read again after «أعِد», a word lost in the repeat: written', text(again1) === M(3478, 0, 8), text(again1));
// a «أعِد» on talk (no place) stops no fill (the 01:34 case above)

// The places themselves (review R1 §2): a place is the ayah's printed word, and the tracker's words are normalized ones.
// No ayah of any riwaya has the two counts differ today: each one, written whole as the session writes it (youWords:
// wordAt + printedAt), is its printed words, in order, each once, on one line; with or without the mushaf.
const youWords = (t: PositionTracker, from: number, to: number, ok = (_k: number) => true) => {
  const out: { t: string; ok: boolean; at?: number }[] = [];
  for (let k = from; k < to; k++) {
    const w = t.wordAt(k)!, p = t.printedAt(k)!;
    out.push({ t: w.text, ok: ok(k), at: p.id * 1000 + p.k });
    if (w.num) out.push({ t: w.num, ok: true, at: p.id * 1000 + 999 });
  }
  return out;
};
let riwayat = 0;
for (const r of readdirSync(base).filter((r) => existsSync(`${base}/${r}/quran.json`))) {
  riwayat++;
  const quran: any[] = JSON.parse(readFileSync(`${base}/${r}/quran.json`, 'utf8'));
  const t = new PositionTracker();
  t.setRange(quran);
  const n = (t as any).words.length;
  const items = flowItems([{ words: youWords(t, 0, n) }], quran, Infinity);
  const bare = flowItems([{ words: youWords(t, 0, n) }], undefined, Infinity);
  check(`${r}: the whole mushaf without the mushaf's data: the same`, bare.length === items.length && bare.every((i, k) => 'w' in i && 'w' in items[k] && i.w.t === (items[k] as any).w.t), bare.length);
  const gaps = items.filter((i) => 'brk' in i).map((i) => `${quran.find((x) => x.id === Math.floor(i.at / 1000))?.s}:${quran.find((x) => x.id === Math.floor(i.at / 1000))?.a}`);
  check(`${r}: the whole mushaf written is one line`, gaps.length === 0, [gaps.length, ...new Set(gaps)].slice(0, 9));
  const got = new Map<number, string[]>();
  for (const i of items) if ('w' in i && i.at % 1000 !== 999) (got.get(Math.floor(i.at / 1000)) ?? got.set(Math.floor(i.at / 1000), []).get(Math.floor(i.at / 1000))!).push(`${i.at % 1000} ${i.w.t}`);
  const wrong = quran.filter((x) => (got.get(x.id) ?? []).join('|') !== printedWords(x).map((p, k) => `${k} ${p}`).join('|'));
  check(`${r}: every ayah is its printed words, each at its own place`, wrong.length === 0, [wrong.length, ...wrong.slice(0, 9).map((x) => `${x.s}:${x.a}`)]);
  check(`${r}: as many places as words written`, items.filter((i) => 'w' in i).length === n + quran.length, [items.length, n, quran.length]);
}
check('the riwayat are there', riwayat >= 8, riwayat);

// the ayat whose last word a waqf mark splits when normalized («مفعول ا», «حول ا»): one word, one place, its number next
for (const [s, a, lastWord, bare] of [[4, 46, 27, 'مفعولا'], [18, 103, 5, 'حولا']] as const) {
  const i = warsh.findIndex((x) => x.s === s && x.a === a);
  const [before, word] = printedWords(warsh[i]).slice(-2), num = a.toLocaleString('ar-EG');
  const t = new PositionTracker();
  t.setRange(warsh.slice(i, i + 2));
  const n = (t as any).words.findIndex((w: any) => w.idx === 1);
  const whole = text([{ words: youWords(t, 0, n + 2) }]);
  check(`${s}:${a} whole, and on into the next ayah: one line`, !whole.includes('/') && whole.includes(` ${before} ${word} ${num} `), whole.slice(-90));
  check(`${s}:${a} its last word's place`, t.printedAt(n - 1)!.k === lastWord && n === lastWord + 1 && (t as any).words[n - 1].w === bare, [t.printedAt(n - 1), n, (t as any).words[n - 1].w]);
  // the word before the last, or the last, not followed: written as read right, the number after it
  const one = text([{ words: youWords(t, 0, n + 2, (k) => k !== n - 2) }]);
  check(`${s}:${a} the word before its last not followed: written`, one === whole, one.slice(-90));
  const fas = text([{ words: youWords(t, 0, n + 2, (k) => k !== n - 1) }]);
  check(`${s}:${a} its last word not followed: written, then the number`, fas === whole, fas.slice(-90));
}
process.exit(fails ? 1 : 0);
