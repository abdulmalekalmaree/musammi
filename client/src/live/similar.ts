// The ayah of another surah that reads like the one he is at («اقرأ لي الآية التي تشبهها في سورة طه»): found in the
// mushaf's own words, not in the model's memory. On 2026-11-09 (23:09, three sessions in a row) the model named Taha
// 72, then 73, then 71 for the counterpart of 26:50: its memory counts ayat the Hafs way and the mushaf was Warsh, so
// the first answer was the ayah after the one he wanted, and «not the one after it» moved it one further. Pure.
import { normalizeTranscript } from '../utils/arabic';
import type { Ayah } from './reference';

/** A word without the particle it carries («فلأقطعن» / «لأقطعن», «ليغفر» / «يغفر», «بربنا» / «ربنا»), so the twins of
 *  two surahs meet. */
const stem = (w: string) => w.replace(/^[وف](?=.{3})/, '').replace(/^[بل](?=.{4})/, '');
const tokenized = new WeakMap<Ayah, string[]>(); // (an ayah's words, once: the scans below read every ayah)
const tokens = (x: Ayah) => {
  let t = tokenized.get(x);
  if (!t) tokenized.set(x, (t = normalizeTranscript(x.c || x.t).split(' ').filter((w) => w.length >= 2).map(stem)));
  return t;
};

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

/** The mushaf's words counted now (some 60 ms once on a desktop, more on a phone), not at his first slip. */
export const warmTwins = (quran: Ayah[]) => void idf(quran);

/** Two ayat that read alike enough for one to be said for the other: the words they have in common, in the same order,
 *  are three at least, 60 % of the shorter ayah and 40 % of the longer, two of them rare. Stricter than similarAyah's
 *  own rule, which picks the best ayah of a surah he named: taken as a yes or no over the whole mushaf, that rule gives
 *  half the ayat a twin (a short ayah, «الرحمن الرحيم», «الحمد لله رب العالمين», lies inside many long ones). */
export function twins(quran: Ayah[], a: Ayah, b: Ayah): boolean {
  const A = tokens(a), B = tokens(b);
  const short = Math.min(A.length, B.length), long = Math.max(A.length, B.length);
  if (short < 3) return false;
  // the longest run of words common to both in order (not necessarily side by side)
  const d = Array.from({ length: A.length + 1 }, () => new Array<number>(B.length + 1).fill(0));
  for (let i = 1; i <= A.length; i++)
    for (let k = 1; k <= B.length; k++) d[i][k] = A[i - 1] === B[k - 1] ? d[i - 1][k - 1] + 1 : Math.max(d[i - 1][k], d[i][k - 1]);
  const n = d[A.length][B.length];
  if (n < 3 || n < short * 0.6 || n < long * 0.4) return false;
  const w = idf(quran);
  let rare = 0;
  for (let i = A.length, k = B.length; i > 0 && k > 0; ) {
    if (A[i - 1] === B[k - 1]) {
      if ((w.get(A[i - 1]) ?? 0) >= 4) rare++;
      i--, k--;
    } else if (d[i - 1][k] >= d[i][k - 1]) i--;
    else k--;
  }
  return rare >= 2;
}

/**
 * He is followed at a place (`due`: the ayah he is in or about to begin; `done`: the last one he finished) and his
 * words are found at `to`, elsewhere in the mushaf. That is a slip into the passage that reads like his place, not a
 * move, when `to` stands where memory slides to:
 * - 'instead': it is the twin of the ayah due, said in its place;
 * - 'before': it is the ayah just before that twin, one the other passage has and his has not (2026-11-10 12:41: after
 *   26:69 «واتل عليهم نبأ إبراهيم» he said «إذ جاء ربه بقلب سليم», al-Ṣāffāt 84, whose next ayah «إذ قال لأبيه وقومه ماذا
 *   تعبدون» is the twin of 26:70; the app took it for a move and judged the next minute by al-Ṣāffāt);
 * - 'after': it follows the twin of the ayah he just finished (he slid from one ending to what follows its twin).
 * A move, even into that passage, starts elsewhere: at its head («وإن من شيعته لإبراهيم»), or at the twin of what he
 * just read (to compare the two). Null: no such place.
 */
export function twinSlip(quran: Ayah[], due: Ayah, done: Ayah | null | undefined, to: Ayah): 'instead' | 'before' | 'after' | null {
  const i = quran.indexOf(to);
  if (i < 0 || to === due || to === done) return null;
  if (twins(quran, due, to)) return 'instead';
  const next = quran[i + 1], prev = quran[i - 1];
  if (next && next.s === to.s && next !== due && twins(quran, due, next)) return 'before';
  if (done && prev && prev.s === to.s && prev !== done && twins(quran, done, prev)) return 'after';
  return null;
}

/**
 * The word he said (`said`, right after `before`) where `ayah` has another: is it the wording of an ayah that reads
 * like it? That ayah, when it has `said` right after `before` and `ayah` has not the word at all («…وقومه ماذا تعبدون»,
 * al-Ṣāffāt 85, said for 26:70 «…وقومه ما تعبدون»). A transcript does not come by such a word by chance: it is the slip
 * between the two ayat itself. Null: no such ayah.
 */
export function twinWording(quran: Ayah[], ayah: Ayah, before: string, said: string): Ayah | null {
  const w = stem(normalizeTranscript(said)), b = stem(normalizeTranscript(before));
  const A = tokens(ayah);
  if (w.length < 2 || !b || A.includes(w) || !A.includes(b)) return null;
  for (const x of quran) {
    if (x === ayah) continue;
    const B = tokens(x);
    if (B.some((t, i) => i > 0 && t === w && B[i - 1] === b) && twins(quran, ayah, x)) return x;
  }
  return null;
}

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
