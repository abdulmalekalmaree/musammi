// X14 (12-06): an ayah read right as his very first words (no place open), through the real RecitationSession
// (scripts/word_counts/lib.ts, X5). Used by sweep.ts and test/first_words_1206.ts.
import { quran, ayahWords, said, session } from '../word_counts/lib';
import { flowItems } from '../../client/src/flowItems';


/** `parts` breaths (a pause and the teacher's silence between them), each one transcript chunk, or chunks of `piece`
 *  words (the live transcript mostly comes 1-5 words at a time; ~30 of 8505 logged chunks held more than 24 words). */
export function firstRead(idx: number, parts: number, words?: string[], piece = 0) {
  const x = quran[idx], ws = words ?? ayahWords[idx].map(said);
  const n = ws.length, size = Math.ceil(n / parts);
  const stretches: string[][] = [];
  for (let i = 0; i < n; i += size) {
    const b = ws.slice(i, i + size), cs: string[] = [];
    for (let j = 0; j < b.length; j += piece || b.length) cs.push(b.slice(j, j + (piece || b.length)).join(' ') + ' ');
    stretches.push(cs);
  }
  const t = session();
  stretches.forEach((cs, i) => {
    t.say(Math.max(1.5, cs.join('').split(' ').length * 0.5));
    t.stop();
    t.hear(...cs);
    if (i < stretches.length - 1) t.silent();
  });
  const T = t.s.tracker as any, id = x.id, why: string[] = [];
  const ks: number[] = [];
  for (let k = 0; T.ayahAt(k); k++) if (T.ayahAt(k).id === id) ks.push(k);
  const hits = new Set<number>(T.hits);
  const missed = ks.filter((k) => !hits.has(k));
  const placed = t.events.filter((e) => e.startsWith('placed') || e.startsWith('his words'));
  if (!ks.length) why.push(T.ayat?.length ? `placed elsewhere ${T.ayat[0].s}:${T.ayat[0].a}` : 'not placed');
  else if (missed.length) why.push(`not followed: ${missed.map((k) => ks.indexOf(k)).join(',')} of ${ks.length}`);
  const kept: typeof t.you = [];
  for (const l of t.you) {
    if (kept.length && !kept[kept.length - 1].done) kept.pop();
    kept.push(l);
  }
  const last = new Map<number, boolean>();
  for (const l of kept) for (const w of l.words ?? []) if (w.at !== undefined && Math.floor(w.at / 1000) === id && w.at % 1000 !== 999) last.set(w.at, (last.get(w.at) ?? false) || w.ok);
  const unread = ayahWords[idx].map((_, k) => id * 1000 + k).filter((a) => last.get(a) !== true);
  if (ks.length && unread.length) why.push(`line: not read ${unread.map((a) => a % 1000).join(',')}`);
  const items = flowItems(kept as any, quran as any) as any[];
  const shown = new Set(items.filter((i) => i.w?.ok).map((i) => i.at));
  const gone = ayahWords[idx].map((_, k) => id * 1000 + k).filter((a) => !shown.has(a));
  if (ks.length && gone.length) why.push(`screen: missing ${gone.map((a) => a % 1000).join(',')}`);
  return { ok: !why.length, why, placed, events: t.events, n };
}

