// The Quran-only writing, as data: the ayat he read, in the mushaf's order, as the mushaf writes them, with nothing
// else: no mark, no mistake (owner 2026-12-05: «I don't need mistakes to be written at all»; «if something is not
// really heard for some reason it can be considered correct; I like the smooth thing on Tarteel»).
// - Between two words he read right, the mushaf's words that were not heard or not followed (lost by the live
//   transcript, split over a cut, not matched) are written as read right, so the ayah reads on: the sessions of
//   11-19 → 12-05 lose 1 to 6 words this way inside a recitation that went on (12-05 02:42, 12:110: «نصرنا فنجي من
//   نشاء» and «يرد بأسنا» lost, read right on the audio).
// - Where he moved to another place (an ayah far away, or a long run of words never followed) a new line starts, with
//   no mark: two words that are not neighbours are never written side by side as if they were the ayah (11-29 18:20,
//   32:1 «تَنزِيلُ لَا رَيْبَ فِيهِ اِ۬لْعَٰلَمِينَ»).
// Every word is written from the mushaf (the riwaya's quran.json) at its place, never from what was heard: a word
// read wrong is at worst the mushaf's word. Places are counted in the mushaf's printed words, so two pieces of one
// word that share a place write that word once, whole, and a place no piece had is a word to fill, not a jump (Codex
// review C1, 2026-12-05).
import type { YouWord } from './live/session';

export type FlowItem = { at: number; w: YouWord } | { brk: true; at: number };
type Ayah = { id: number; a: number; t: string };

const NUMBER = 999; // the ayah's number (YouWord.at)
// How many of the mushaf's words between two words read right are written as read right (the sessions of 11-19 →
// 12-05, test/flow_writing.ts): up to SMALL always (a word or two lost at a cut); up to SEEN when his stretches
// reached each of them (the tracker carried them, not followed: 12:110 above, 4 words); up to RUN when the words on
// both sides stand among words read right (not a lone word caught from talk or from another ayah: «بما» 1994:10 →
// «من» 1995:7 for 47:2 on 11-21, «خير» for «خبير» on 11-19, «الله» from 4:80 on 12-05 03:21). Losses inside a
// recitation that went on were 1-6 words there; his moves were 15 words and more (2:124 from «أن طهرا», 11-30;
// 26:176 → 26:177 …). Between 9 and 14 nothing was sure either way: a new line, which says nothing false.
const SMALL = 2;
const SEEN = 4;
const RUN = 8;
const ARABIC = /[ء-يٱ-ۓ]/; // a printed word (no sajda or hizb sign, no number): test/flow_writing.ts

/** The mushaf as places: each printed word's place (ayah id × 1000 + word) and its rank in the whole mushaf. */
type Book = { rank: Map<number, number>; place: number[]; text: Map<number, string>; last: Set<number>; num: Map<number, string> };
const books = new WeakMap<Ayah[], Book>();
function bookOf(quran: Ayah[]): Book {
  let b = books.get(quran);
  if (b) return b;
  b = { rank: new Map(), place: [], text: new Map(), last: new Set(), num: new Map() };
  for (const x of [...quran].sort((p, q) => p.id - q.id)) {
    const words = x.t.split(/\s+/).filter((w) => ARABIC.test(w));
    words.forEach((w, k) => {
      const at = x.id * 1000 + k;
      b!.rank.set(at, b!.place.length);
      b!.place.push(at);
      b!.text.set(at, w);
    });
    if (words.length) b.last.add(x.id * 1000 + words.length - 1);
    b.num.set(x.id, x.a.toLocaleString('ar-EG'));
  }
  books.set(quran, b);
  return b;
}

/** lines: the session's lines (YouWord.at: the mushaf's place); quran: the riwaya's quran.json the session ran in.
 *  Without it, the words read right alone are written, a new line wherever two of them are not neighbours. */
export function flowItems(lines: { words?: YouWord[] }[], quran?: Ayah[], shown = 600): FlowItem[] {
  const book = quran?.length ? bookOf(quran) : undefined;
  const right = new Map<number, YouWord>(); // a place → the word read right there (the first)
  const seen = new Set<number>(); // the places his stretches reached, followed or not
  const lastOf = new Map<number, number>(); // (without the mushaf) ayah id → its last word's place, from the lines
  const numOf = new Map<number, string>(); // (without the mushaf) ayah id → its number as written in the lines
  for (const l of lines) {
    let before: number | undefined;
    for (const w of l.words ?? []) {
      const at = w.at;
      if (at === undefined) continue;
      const id = Math.floor(at / 1000);
      if (at % 1000 === NUMBER) {
        // youWords writes the number right after the ayah's last word (read right or not)
        if (before !== undefined && before % 1000 !== NUMBER && Math.floor(before / 1000) === id) lastOf.set(id, before);
        numOf.set(id, w.t);
      } else {
        seen.add(at);
        if (w.ok && !right.has(at)) right.set(at, w);
      }
      before = at;
    }
  }
  const inBook = (at: number) => !book || book.rank.has(at);
  const ats = [...right.keys()].filter(inBook).sort((a, b) => a - b).slice(-shown);
  const read = (at: number) => right.has(at);

  /** The places to write between a and b (a < b, both read right): [] for neighbours; undefined where a new line
   *  starts. A lone word read right (no word read right just before or after it) bridges SMALL or SEEN words only. */
  const between = (a: number, b: number): number[] | undefined => {
    if (!book) {
      const id = Math.floor(a / 1000);
      return b === a + 1 || (lastOf.get(id) === a && b === (id + 1) * 1000) ? [] : undefined;
    }
    const ra = book.rank.get(a)!, rb = book.rank.get(b)!;
    if (rb - ra - 1 > RUN) return undefined; // (before slicing: a jump across the mushaf is tens of thousands of places)
    const gap = book.place.slice(ra + 1, rb);
    const inRun = (r: number) => read(book.place[r - 1] ?? -1) || read(book.place[r + 1] ?? -1);
    if (gap.length <= SMALL || (gap.length <= SEEN && gap.every((p) => seen.has(p))) || (inRun(ra) && inRun(rb))) return gap;
    return undefined;
  };

  const out: FlowItem[] = [];
  const write = (at: number) => {
    const w = right.get(at);
    const t = book?.text.get(at);
    // the word read right, as the session wrote it (with its Hafs marks) when it is the mushaf's word whole
    out.push({ at, w: w && (t === undefined || w.t === t) ? w : { t: t ?? w!.t, ok: true, at } });
    const id = Math.floor(at / 1000);
    const num = book ? book.last.has(at) && book.num.get(id) : lastOf.get(id) === at && numOf.get(id);
    if (num) out.push({ at: id * 1000 + NUMBER, w: { t: num, ok: true, at: id * 1000 + NUMBER } });
  };
  let prev: number | undefined;
  for (const at of ats) {
    let fill = prev === undefined ? [] : between(prev, at);
    // a line's first word: the ayah's opening word or two that were not followed before it (12-05 02:42, «حتى» at a
    // cut's head), when it stands among words read right
    if (book && (prev === undefined || !fill) && at % 1000 > 0 && at % 1000 <= SMALL && read(at + 1)) {
      const head = Array.from({ length: at % 1000 }, (_, k) => at - (at % 1000) + k);
      if (prev === undefined || head[0] > prev) {
        if (prev !== undefined) out.push({ brk: true, at });
        head.forEach(write);
        fill = [];
      }
    } else if (!fill) out.push({ brk: true, at });
    (fill ?? []).forEach(write);
    write(at);
    prev = at;
  }
  return out;
}
