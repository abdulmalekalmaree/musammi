// The ayah of another surah that reads like the one he is at («اقرأ لي الآية التي تشبهها في سورة طه»): found in the
// mushaf's own words, not in the model's memory. On 2026-11-09 (23:09, three sessions in a row) the model named Taha
// 72, then 73, then 71 for the counterpart of 26:50: its memory counts ayat the Hafs way and the mushaf was Warsh, so
// the first answer was the ayah after the one he wanted, and «not the one after it» moved it one further. Pure.
import { normalizeTranscript } from '../utils/arabic';
import type { Ayah } from './reference';

/** A word without the particle it carries («فلأقطعن» / «لأقطعن», «ليغفر» / «يغفر», «بربنا» / «ربنا»), so the twins of
 *  two surahs meet. */
const stem = (w: string) => w.replace(/^[وف](?=.{3})/, '').replace(/^[بل](?=.{4})/, '');
const tokens = (x: Ayah) => normalizeTranscript(x.c || x.t).split(' ').filter((w) => w.length >= 2).map(stem);

// How rare a word is in the mushaf (log of ayat / ayat holding it): «ضير» tells, «قالوا» hardly does.
const weights = new WeakMap<Ayah[], Map<string, number>>();
function idf(quran: Ayah[]): Map<string, number> {
  let w = weights.get(quran);
  if (w) return w;
  const df = new Map<string, number>();
  for (const x of quran) for (const t of new Set(tokens(x))) df.set(t, (df.get(t) ?? 0) + 1);
  w = new Map([...df].map(([t, n]) => [t, Math.log(quran.length / n)]));
  weights.set(quran, w);
  return w;
}

/** How much of the lighter of the two ayat the other one holds, by the weight of the words (0–1), and how many rare
 *  words they share: a short ayah wholly inside a long one is its twin («لأقطعن أيديكم…» of 26:49 inside Taha 70). */
function alike(quran: Ayah[], a: Ayah, b: Ayah): { score: number; rare: number } {
  const w = idf(quran);
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  const sum = (s: Set<string>) => [...s].reduce((n, t) => n + (w.get(t) ?? 0), 0);
  const shared = [...A].filter((t) => B.has(t));
  const least = Math.min(sum(A), sum(B));
  return { score: least ? shared.reduce((n, t) => n + (w.get(t) ?? 0), 0) / least : 0, rare: shared.filter((t) => (w.get(t) ?? 0) >= 4).length };
}

const STRONG = 0.45; // …with two rare words shared: twins by their words

export interface Similar {
  ayah: Ayah;
  /** words: its own words read like the ayah's; place: it stands between the twins of the ayat before and after. */
  by: 'words' | 'place';
}

/**
 * The ayah that answers `src` in surah `surah` (or anywhere else in the mushaf when none is named): the one whose
 * words read like it; failing that, the one standing where it would stand, between the twins of the ayat around it
 * («قالوا لا ضير…» 26:50 shares only «قالوا» with Taha's «قالوا لن نؤثرك…», but the ayah before answers Taha 70 and
 * the one after Taha 72 — Warsh's count — so it answers 71). Null when the mushaf does not tell.
 */
export function similarAyah(quran: Ayah[], src: Ayah, surah?: number): Similar | null {
  const pool = quran.filter((x) => (surah ? x.s === surah : true) && !(x.s === src.s && Math.abs(x.a - src.a) <= 5));
  if (!pool.length) return null;
  const twin = (a: Ayah): Ayah | null => {
    let best: Ayah | null = null, top = 0;
    for (const b of pool) {
      const r = alike(quran, a, b);
      if (r.score >= STRONG && r.rare >= 2 && r.score > top) [best, top] = [b, r.score];
    }
    return best;
  };
  const own = twin(src);
  if (own) return { ayah: own, by: 'words' };
  if (!surah) return null; // by its place only inside a surah he named
  // the twins of the ayat around it, nearest first, in the same surah as the source
  const i = quran.indexOf(src);
  const near = (step: number) => {
    for (let d = 1; d <= 3; d++) {
      const x = quran[i + d * step];
      if (!x || x.s !== src.s) return null;
      const t = twin(x);
      if (t) return { t, d };
    }
    return null;
  };
  const prev = near(-1), next = near(1);
  if (!prev || !next || next.t.id < prev.t.id || next.t.id - prev.t.id > prev.d + next.d + 2) return null;
  const between = pool.filter((x) => x.id > prev.t.id && x.id < next.t.id);
  // nothing stands between: it is part of one of the two (Warsh and Hafs cut some ayat differently): the nearer one
  const among = between.length ? between : [prev.d <= next.d ? prev.t : next.t];
  // the one that reads most like it, however little («قالوا» at the head of both), else the one in its place
  const first = tokens(src)[0];
  let best = among[Math.min(among.length - 1, Math.max(0, Math.round(((prev.d - 1) / Math.max(1, prev.d + next.d - 2)) * (among.length - 1))))];
  let top = -1;
  for (const b of among) {
    const sc = alike(quran, src, b).score + (tokens(b)[0] === first ? 0.2 : 0);
    if (sc > top + 1e-9 && sc > 0) [best, top] = [b, sc];
  }
  return { ayah: best, by: 'place' };
}
