// The Quran-only writing, as data: the words he read right in the mushaf's order, and a gap wherever the mushaf has a
// word between two of them that he did not read right (or that was not followed). Without the gap two words that are
// not neighbours in the mushaf were written side by side as if they were the ayah («تَنزِيلُ لَا رَيْبَ فِيهِ اِ۬لْعَٰلَمِينَ»,
// session 2026-11-29 18:20, 32:1: «اُ۬لْكِتَٰبِ» and «مِن رَّبِّ» missing with nothing to show it).
import type { YouWord } from './live/session';

export type FlowItem = { at: number; w: YouWord } | { gap: true; at: number };

const NUMBER = 999; // the ayah's number (YouWord.at)

/** Are a and b (a < b) neighbours in the mushaf, as far as the places alone can tell? The next word of the ayah; the
 *  next ayah's first word after an ayah's number. An ayah's number after a word of its ayah counts as a neighbour (the
 *  places cannot tell which word is the ayah's last). */
function neighbours(a: number, b: number): boolean {
  if (b === a + 1) return true;
  if (a % 1000 === NUMBER) return b === (Math.floor(a / 1000) + 1) * 1000;
  return b % 1000 === NUMBER && Math.floor(a / 1000) === Math.floor(b / 1000);
}

export function flowItems(lines: { words?: YouWord[] }[], shown = 600): FlowItem[] {
  const right = new Map<number, YouWord>();
  for (const l of lines) for (const w of l.words ?? []) if (w.ok && w.at !== undefined && !right.has(w.at)) right.set(w.at, w);
  const ats = [...right.keys()].sort((a, b) => a - b).slice(-shown);
  const out: FlowItem[] = [];
  let last: number | undefined;
  for (const at of ats) {
    // (the first word shown: a gap before it unless it opens an ayah)
    if (last === undefined ? at % 1000 !== 0 : !neighbours(last, at)) out.push({ gap: true, at });
    out.push({ at, w: right.get(at)! });
    last = at;
  }
  return out;
}
