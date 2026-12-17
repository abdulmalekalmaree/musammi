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
// - The places are written in the order he read them (owner 2026-12-07 00:34, after 80:32 → 4:165: «إما أن تحذف الكتابة
//   أو يكون هناك فاصل في الأسفل وتحته كتابة الموضع الجديد»): a passage is one or more lines in the mushaf's order, and a
//   move to a place far from the passage he was in starts a new passage below, after a visible separator (`move`).
// - Nothing is written as read that he did not read: no fill across a played «أعِد» (12-08 12:11, «فأنى تؤفكون» then
//   «أعِد»: «تُصْرَفُونَ» was written as read), no stray lone word (12-07 01:34: «الله» of 4:167 filled «وظلموا لم يكن» before
//   it: «لم يكن ينبغي أن تبقى تلك الكلمة مكتوبة طائشة»), no ayah head the tracker put on the next ayah that opens alike
//   when the same words are filled just before (the same session: «إن الذين كفروا» of 4:166 put on 4:167).
// Every word is written from the mushaf (the riwaya's quran.json) at its place, never from what was heard: a word
// read wrong is at worst the mushaf's word. Places are counted in the mushaf's printed words, so two pieces of one
// word that share a place write that word once, whole, and a place no piece had is a word to fill, not a jump (Codex
// review C1, 2026-12-05).
import type { YouWord } from './live/session';
import { normalizeArabic } from './utils/arabic';
import { isRedo } from './utils/writing';

/** brk: a new line; move: a new passage (he moved to another place), written below a separator. */
export type FlowItem = { at: number; w: YouWord } | { brk: true; at: number; move?: true };
type Ayah = { id: number; a: number; t: string };
type Line = { who?: string; text?: string; words?: YouWord[] };

const NUMBER = 999; // the ayah's number (YouWord.at)
// How many of the mushaf's words between two words read right are written as read right (the sessions of 11-19 →
// 12-05, test/flow_writing.ts): up to SMALL always (a word or two lost at a cut); up to SEEN when his stretches
// reached each of them (the tracker carried them, not followed: 12:110 above, 4 words); up to RUN when the words on
// both sides stand among words read right (not a lone word caught from talk or from another ayah: «بما» 1994:10 →
// «من» 1995:7 for 47:2 on 11-21, «خير» for «خبير» on 11-19, «الله» from 4:80 on 12-05 03:21). Losses inside a
// recitation that went on were 1-6 words there; his moves were 15 words and more (2:124 from «أن طهرا», 11-30;
// 26:176 → 26:177 …). Between 9 and 14 nothing was sure either way: a new line, which says nothing false.
// A lone word (no word read right just before or after it) is written only where it stands inside his recitation: bridged
// to words read right on both sides, or within SMALL of one (12-07 01:34: «الله» bridged 3 words on one side only, a stray).
// RUN is also how far from the passage he is in a place still belongs to it; farther, a move: a new passage.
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

/** lines: the session's lines (YouWord.at: the mushaf's place; the teacher's lines tell where a «أعِد» was played);
 *  quran: the riwaya's quran.json the session ran in. Without it, the words read right alone are written, a new line
 *  wherever two of them are not neighbours. */
export function flowItems(lines: Line[], quran?: Ayah[], shown = 600): FlowItem[] {
  const book = quran?.length ? bookOf(quran) : undefined;
  const right = new Map<number, YouWord>(); // a place → the word read right there (the first)
  const seen = new Set<number>(); // the places his stretches reached, followed or not
  const lastOf = new Map<number, number>(); // (without the mushaf) ayah id → its last word's place, from the lines
  const numOf = new Map<number, string>(); // (without the mushaf) ayah id → its number as written in the lines
  const order: number[] = []; // the places read right, in the order he read them
  const lineOf = new Map<number, number>(); // a place → the line it was first read right in
  const lastLine = new Map<number, number>(); // a place → the last line it was read right in
  const redone = new Set<number>(); // his lines a played «أعِد» answered (the line just before it)
  lines.forEach((l, li) => {
    if (l.who === 'teacher' && l.text && isRedo(l.text) && li > 0 && lines[li - 1].who === 'you') redone.add(li - 1);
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
        if (w.ok && !right.has(at)) {
          right.set(at, w);
          order.push(at);
          lineOf.set(at, li);
        }
        if (w.ok) lastLine.set(at, li);
      }
      before = at;
    }
  });
  const inBook = (at: number) => !book || book.rank.has(at);
  const read = (at: number) => right.has(at);
  /** a was last read in a line a «أعِد» answered, and b first after the «أعِد»: the words between them are where the
   *  «أعِد» was given, not heard read right (12-08 12:11: «فأنى تؤفكون», «أعِد», then on from 39:7's next ayah). Read
   *  again across the gap after the «أعِد», a is no longer the line's; a «أعِد» on a line with no place (12-07 01:34:
   *  «من يطع», 4:80 between 4:165 and 4:166) stops no fill. */
  const acrossRedo = (a: number, b: number) => {
    const x = lastLine.get(a)!;
    return redone.has(x) && lineOf.get(b)! > x + 1;
  };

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
    if (gap.length && acrossRedo(a, b)) return undefined;
    const inRun = (r: number) => read(book.place[r - 1] ?? -1) || read(book.place[r + 1] ?? -1);
    if (gap.length <= SMALL || (gap.length <= SEEN && gap.every((p) => seen.has(p))) || (inRun(ra) && inRun(rb))) return gap;
    return undefined;
  };

  if (book) {
    const sorted = [...right.keys()].filter(inBook).sort((a, b) => a - b);
    const gapLen = (a: number, b: number) => book.rank.get(b)! - book.rank.get(a)! - 1;
    // a lone word not inside his recitation: not written (12-07 01:34 «الله» of 4:167)
    const stray = sorted.filter((at, k) => {
      const r = book.rank.get(at)!;
      if (read(book.place[r - 1] ?? -1) || read(book.place[r + 1] ?? -1)) return false;
      const p = sorted[k - 1], q = sorted[k + 1];
      const left = p !== undefined && between(p, at) !== undefined;
      const rightSide = q !== undefined && between(at, q) !== undefined;
      return !((left && rightSide) || (left && gapLen(p, at) <= SMALL) || (rightSide && gapLen(at, q) <= SMALL));
    });
    stray.forEach((at) => right.delete(at));
    // an ayah's head put on a later ayah that opens alike, when nothing is read after it and the same words lie unread
    // just before, in a gap the writing fills, with words read in the same line after them (12-07 01:34: his «إن الذين
    // كفروا وصدوا عن سبيل الله» of 4:166 written «إن الذين كفروا» on 4:167, «عن سبيل الله…» on 4:166)
    const kept = [...right.keys()].filter(inBook).sort((a, b) => a - b);
    const norm = (r: number) => normalizeArabic(book.text.get(book.place[r]) ?? '');
    for (let k = 0; k < kept.length; ) {
      let e = k;
      while (e + 1 < kept.length && book.rank.get(kept[e + 1]) === book.rank.get(kept[e])! + 1) e++;
      // the run's last part from an ayah's head (the run may go on from the ayah before: 4:166's last word, 4:167's head)
      let h = e;
      while (h > k && kept[h] % 1000 !== 0) h--;
      const r0 = book.rank.get(kept[h])!, n = e - h + 1;
      const tail = kept[e + 1] === undefined || gapLen(kept[e], kept[e + 1]) > RUN;
      if (tail && kept[h] % 1000 === 0 && h > 0) {
        for (let s = r0 - n; s >= Math.max(0, r0 - n - 2 * RUN); s--) {
          const q = Array.from({ length: n }, (_, j) => s + j);
          if (q.some((r) => read(book.place[r]) || norm(r) !== norm(r0 + (r - s)))) continue;
          const a = [...kept].reverse().find((x) => book.rank.get(x)! < s);
          const b = kept.find((x) => book.rank.get(x)! > s + n - 1);
          if (a === undefined || b === undefined || book.rank.get(b)! >= r0 || lineOf.get(b) !== lineOf.get(kept[h])) continue;
          if (between(a, b) === undefined) continue;
          for (let j = h; j <= e; j++) right.delete(kept[j]);
          break;
        }
      }
      k = e + 1;
    }
  }

  // the passages: a place joins the passage it lies inside, else the passage he is in when near it (RUN words), else
  // starts a new one; a passage that grows near another takes it in (his return to where he was, a stray or a false
  // start between: 11-22 23:33, «ما أنت إلا بشر مثلنا» of 26:154 put on 26:186, then on from 26:154's «فأت بآية»).
  // They are written in the order he was last in them: the place he is reading now is the last, at the bottom.
  const rankOf = (at: number) => (book ? book.rank.get(at)! : at);
  const near = (a: number, b: number) =>
    book ? Math.abs(rankOf(b) - rankOf(a)) - 1 <= RUN : Math.abs(Math.floor(a / 1000) - Math.floor(b / 1000)) <= 1;
  type Passage = { min: number; max: number; places: number[]; last: number };
  const touch = (g: Passage, h: Passage) => (g.min <= h.max && h.min <= g.max) || near(g.max, h.min) || near(h.max, g.min);
  const latest = order.filter((at) => right.has(at) && inBook(at)).slice(-shown);
  let passages: Passage[] = [];
  let cur: Passage | undefined;
  latest.forEach((at, step) => {
    const inside = passages.find((g) => g.min <= at && at <= g.max);
    if (inside) return void inside.places.push(at);
    if (cur && (near(cur.max, at) || near(at, cur.min))) {
      cur.places.push(at);
      cur.min = Math.min(cur.min, at);
      cur.max = Math.max(cur.max, at);
      cur.last = step;
    } else passages.push((cur = { min: at, max: at, places: [at], last: step }));
    const g = cur;
    for (let h = passages.find((x) => x !== g && touch(g, x)); h; h = passages.find((x) => x !== g && touch(g, x))) {
      g.places.push(...h.places);
      g.min = Math.min(g.min, h.min);
      g.max = Math.max(g.max, h.max);
      passages = passages.filter((x) => x !== h);
    }
  });
  passages.sort((a, b) => a.last - b.last);

  const out: FlowItem[] = [];
  const done = new Set<number>();
  const write = (at: number) => {
    if (done.has(at)) return;
    done.add(at);
    const w = right.get(at);
    const t = book?.text.get(at);
    // the word read right, as the session wrote it (with its Hafs marks) when it is the mushaf's word whole
    out.push({ at, w: w && (t === undefined || w.t === t) ? w : { t: t ?? w!.t, ok: true, at } });
    const id = Math.floor(at / 1000);
    const num = book ? book.last.has(at) && book.num.get(id) : lastOf.get(id) === at && numOf.get(id);
    if (num) out.push({ at: id * 1000 + NUMBER, w: { t: num, ok: true, at: id * 1000 + NUMBER } });
  };
  const brk = (at: number, move?: true) => {
    const last = out[out.length - 1];
    if (!last) return; // nothing written yet
    if ('brk' in last) return void (move && (last.move = true)); // no empty line: the break before keeps the move
    out.push(move ? { brk: true, at, move } : { brk: true, at });
  };
  for (const g of passages) {
    brk(g.min, true);
    let prev: number | undefined;
    for (const at of g.places.sort((a, b) => a - b)) {
      let fill = prev === undefined ? [] : between(prev, at);
      // a line's first word: the ayah's opening word or two that were not followed before it (12-05 02:42, «حتى» at a
      // cut's head), when it stands among words read right
      if (book && (prev === undefined || !fill) && at % 1000 > 0 && at % 1000 <= SMALL && read(at + 1)) {
        const head = Array.from({ length: at % 1000 }, (_, k) => at - (at % 1000) + k);
        if (prev === undefined || head[0] > prev) {
          if (prev !== undefined) brk(at);
          head.forEach(write);
          fill = [];
        }
      } else if (!fill) brk(at);
      (fill ?? []).forEach(write);
      write(at);
      prev = at;
    }
  }
  return out;
}
