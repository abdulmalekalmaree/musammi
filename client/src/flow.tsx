// The writing of his recitation: a word as written on the conversation screen, and the Quran-only writing.
import type { YouWord } from './live/session';
import { flowItems, type FlowItem } from './flowItems';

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

/** The Quran alone, as he has read it (owner 2026-11-28: «no need for talk lines, and everything repeated or wrong
 *  cleared instantly, for the Quran flow to be totally correct»; 2026-12-05: «I don't need mistakes to be written at
 *  all», «if something is not really heard … it can be considered correct; I like the smooth thing on Tarteel»): the
 *  mushaf's words in its order, once, with the ayah numbers; no talk, no teacher, no wrong word, no repeat, no mark.
 *  Words not heard or not followed between two read right are written as read right (flowItems.ts); where he moved to
 *  another place a new line starts. quran: the riwaya's ayat the session ran in (services/quranData loadedQuran). */
export function quranFlow(lines: { who?: string; text?: string; words?: YouWord[] }[], quran?: { id: number; a: number; t: string }[]) {
  const rows: FlowItem[][] = [[]];
  for (const i of flowItems(lines, quran)) {
    if ('brk' in i) rows.push([]);
    else rows[rows.length - 1].push(i);
  }
  return rows
    .filter((r) => r.length)
    .map((r) => (
      <p key={`f${r[0].at}`} className="line you mtext flow">
        {r.map((i) => 'w' in i && wordSpan(i.w, String(i.at)))}
      </p>
    ));
}
