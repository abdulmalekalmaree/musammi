// The Quran-only writing, as data: the words he read right in the mushaf's order, and a gap wherever the mushaf has a
// word between two of them that he did not read right (or that was not followed). Without the gap two words that are
// not neighbours in the mushaf were written side by side as if they were the ayah («تَنزِيلُ لَا رَيْبَ فِيهِ اِ۬لْعَٰلَمِينَ»,
// session 2026-11-29 18:20, 32:1: «اُ۬لْكِتَٰبِ» and «مِن رَّبِّ» missing with nothing to show it).
import type { YouWord } from './live/session';

export type FlowItem = { at: number; w: YouWord } | { gap: true; at: number };

const NUMBER = 999; // the ayah's number (YouWord.at)

/** Are a and b (a < b) neighbours in the mushaf? The next word of the ayah; the next ayah's first word after an ayah's
 *  number; an ayah's number after its ayah's last word. The places alone do not tell which word is the last: `last` has
 *  it per ayah, the word written just before the number in a line (youWords writes the number right after the ayah's
 *  last word, read right or not). An ayah whose last word is not known: a gap before its number. */
function neighbours(a: number, b: number, last: Map<number, number>): boolean {
  if (a % 1000 === NUMBER) return b === (Math.floor(a / 1000) + 1) * 1000;
  if (b % 1000 === NUMBER) return Math.floor(a / 1000) === Math.floor(b / 1000) && last.get(Math.floor(b / 1000)) === a;
  return b === a + 1;
}

export function flowItems(lines: { words?: YouWord[] }[], shown = 600): FlowItem[] {
  const right = new Map<number, YouWord>();
  const lastOf = new Map<number, number>(); // ayah id → the place of its last word
  for (const l of lines) {
    let before: number | undefined; // the place of the word written just before
    for (const w of l.words ?? []) {
      if (w.at !== undefined && w.at % 1000 === NUMBER && before !== undefined && before % 1000 !== NUMBER && Math.floor(before / 1000) === Math.floor(w.at / 1000)) lastOf.set(Math.floor(w.at / 1000), before);
      before = w.at;
      if (w.ok && w.at !== undefined && !right.has(w.at)) right.set(w.at, w);
    }
  }
  const ats = [...right.keys()].sort((a, b) => a - b).slice(-shown);
  const out: FlowItem[] = [];
  let last: number | undefined;
  for (const at of ats) {
    // (the first word shown: a gap before it unless it opens an ayah)
    if (last === undefined ? at % 1000 !== 0 : !neighbours(last, at, lastOf)) out.push({ gap: true, at });
    out.push({ at, w: right.get(at)! });
    last = at;
  }
  return out;
}
