// The writing of his recitation: a word as written on the conversation screen, and the Quran-only writing.
import type { YouWord } from './live/session';
import { flowItems, type FlowItem } from './flowItems';

export function wordSpan(w: YouWord, key: string) {
  // the ayah's number: a tap opens the ayah's menu, as the end sign does on the page (owner's lean 2026-12-16,
  // d-ayah-menu); one delegated listener on the writing (App.tsx `.captions`), none per word
  if (w.at !== undefined && w.at % 1000 === 999)
    return (
      <span key={key} className="bright">
        <button type="button" className="ayah-num" data-ayah={Math.floor(w.at / 1000)} aria-label={`الآية ${w.t}: قائمتها`}>
          {w.t}
        </button>{' '}
      </span>
    );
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
 *  another place a new line starts, and a new passage (a move far from the one he was in) is written below the last
 *  one, in the order he read, after a separator line (owner 2026-12-07: «فاصل في الأسفل وتحته كتابة الموضع الجديد»).
 *  quran: the riwaya's ayat the session ran in (services/quranData loadedQuran). */
export function quranFlow(lines: { who?: string; text?: string; words?: YouWord[] }[], quran?: { id: number; a: number; t: string }[]) {
  const rows: { move: boolean; items: FlowItem[] }[] = [{ move: false, items: [] }];
  for (const i of flowItems(lines, quran)) {
    if ('brk' in i) rows.push({ move: !!i.move, items: [] });
    else rows[rows.length - 1].items.push(i);
  }
  return rows
    .filter((r) => r.items.length)
    .map((r, k) => (
      <p key={`f${r.items[0].at}`} className={`line you mtext flow${r.move && k > 0 ? ' moved' : ''}`}>
        {r.items.map((i) => 'w' in i && wordSpan(i.w, String(i.at)))}
      </p>
    ));
}
