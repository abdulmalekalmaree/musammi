// The writing of his recitation: a word as written on the conversation screen, and the Quran-only writing.
import type { YouWord } from './live/session';

const SHOWN_WORDS = 600; // the Quran-only writing: its last words on screen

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
 *  right later takes its place when it is read right. */
export function quranFlow(lines: { words?: YouWord[] }[]) {
  const right = new Map<number, YouWord>();
  for (const l of lines) for (const w of l.words ?? []) if (w.ok && w.at !== undefined && !right.has(w.at)) right.set(w.at, w);
  const ats = [...right.keys()].sort((a, b) => a - b).slice(-SHOWN_WORDS);
  return <p className="line you mushaf flow">{ats.map((at) => wordSpan(right.get(at)!, String(at)))}</p>;
}

