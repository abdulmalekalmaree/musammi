// The writing of his recitation: a word as written on the conversation screen, and the Quran-only writing.
import type { YouWord } from './live/session';
import { flowItems } from './flowItems';

export function wordSpan(w: YouWord, key: string) {
  if (!w.d?.length) return <span key={key} className={w.ok ? 'bright' : 'dim'}>{w.t} </span>;
  const parts: React.ReactNode[] = [];
  let k = 0;
  for (const [a, b] of w.d) {
    if (a > k) parts.push(w.t.slice(k, a));
    parts.push(<span key={a} className="riwaya-diff">{w.t.slice(a, b)}</span>);
    k = b;
  }
  if (k < w.t.length) parts.push(w.t.slice(k));
  return <span key={key} className="bright">{parts} </span>;
}

/** The Quran alone, as he has read it right (owner 2026-11-28: «no need for talk lines, and everything repeated or wrong
 *  cleared instantly, for the Quran flow to be totally correct»): each word of the mushaf he read right, once, in the
 *  mushaf's order, with the ayah numbers; no talk, no teacher, no wrong word, no repeat. A word read wrong first and
 *  right later takes its place when it is read right. Where the mushaf has a word between two of them that he did not
 *  read right, «⋯» stands in its place: two words that are not neighbours are never written as if they were the ayah. */
export function quranFlow(lines: { words?: YouWord[] }[]) {
  return (
    <p className="line you mushaf flow">
      {flowItems(lines).map((i) => ('gap' in i ? <span key={`g${i.at}`} className="dim">⋯ </span> : wordSpan(i.w, String(i.at))))}
    </p>
  );
}
