// What the page knows of an ayah, for its menu (AyahMenu.tsx), the page's header and the index: its place in the
// mushaf's own division (the hizb's eighths, client/public/riwayat/warsh/athman.json), its text for a copy, and the
// ayat that read like it (mutashabihat.json, else live/similar.ts). Pure: no DOM, no storage.
import type { CompactAyah, MutashabihGroup, SurahMeta } from '../services/quranData';
import { similarAyah } from '../live/similar';

/** The hizb's eighths: where each begins, [surah, ayah, word] (1-based), 480 of them (60 ahzab). */
export type Athman = [number, number, number][];

export interface AyahFacts {
  surah: string;
  s: number;
  a: number;
  /** none outside Warsh: the page is the Madina Warsh mushaf's (the talk screen's menu in another riwaya) */
  page?: number;
  juz: number;
  /** none when the riwaya's athman are not built */
  hizb?: number;
  rub?: number; // 1–4 in the hizb
  thumn?: number; // 1–8 in the hizb
}

/** The eighth (0-based, of 480) the ayah begins in; -1 without the data. An eighth that begins inside an ayah (its
 *  word > 1) holds the ayah's later words only: the ayah itself is counted with the eighth before it. */
export function thumnOf(athman: Athman, s: number, a: number): number {
  let lo = 0, hi = athman.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [S, A, W] = athman[mid];
    if (S < s || (S === s && (A < a || (A === a && W <= 1)))) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return at;
}

/** page: the page shown (else the data's); null: no page (another riwaya than Warsh). */
export function ayahFacts(x: CompactAyah, surahs: SurahMeta[], athman: Athman, page?: number | null): AyahFacts {
  const i = thumnOf(athman, x.s, x.a);
  const e = i % 8;
  return {
    surah: surahs.find((y) => y.no === x.s)?.name_ar ?? String(x.s),
    s: x.s,
    a: x.a,
    ...(page !== null && { page: page ?? x.p }),
    juz: x.j,
    ...(i >= 0 && { hizb: (i >> 3) + 1, rub: (e >> 1) + 1, thumn: e + 1 }),
  };
}

/** «الصفحة 300 · الجزء 15 · الحزب 30 · الربع 2 · الثمن 4» (outside Warsh «الجزء 15» alone) */
export function factsLine(f: AyahFacts): string {
  return [...(f.page ? [`الصفحة ${f.page}`] : []), `الجزء ${f.juz}`, ...(f.hizb ? [`الحزب ${f.hizb}`, `الربع ${f.rub}`, `الثمن ${f.thumn}`] : [])].join(' · ');
}

export const ayahTitle = (f: AyahFacts) => `سورة ${f.surah} · الآية ${f.a}`;

/** The page's own header line: what stands on it first. */
export function pageLine(first: CompactAyah | undefined, surahs: SurahMeta[], athman: Athman): { surah: string; part: string } {
  if (!first) return { surah: '', part: '' };
  const f = ayahFacts(first, surahs, athman);
  return { surah: `سورة ${f.surah}`, part: `الجزء ${f.juz}${f.hizb ? ` · الحزب ${f.hizb}` : ''}` };
}

/** The ayah's words without the number that ends them in the KFGQPC text. */
export const ayahText = (x: CompactAyah) => x.t.replace(/ /g, ' ').replace(/\s*[٠-٩0-9]+\s*$/, '').trim();

/** For «نسخ» and «مشاركة»: the text, then where it is from and in which riwaya (the page's letters are Warsh's; the talk
 *  screen's menu names its own riwaya). */
export function ayahCopy(x: CompactAyah, surahs: SurahMeta[], riwaya = 'ورش عن نافع'): string {
  const name = surahs.find((y) => y.no === x.s)?.name_ar ?? String(x.s);
  return `﴿${ayahText(x)}﴾ [سورة ${name}: ${x.a}] (رواية ${riwaya})`;
}

// ── going to a place (the index sheet) ──
/** Where hizb n (1–60) begins: the ayah and its word (0-based). */
export function hizbStart(athman: Athman, n: number): { s: number; a: number; k: number } | null {
  const e = athman[(n - 1) * 8];
  return e ? { s: e[0], a: e[1], k: Math.max(0, e[2] - 1) } : null;
}

/** The first ayah of juz n (1–30) in the mushaf's own data. */
export const juzStart = (quran: Iterable<CompactAyah>, n: number): CompactAyah | undefined => {
  for (const x of quran) if (x.j === n) return x;
  return undefined;
};

/** «2:255», «البقرة 255», «255» (in the surah given), Arabic or Latin digits: the ayah meant, held inside the surah. */
export function parseAyahRef(text: string, surahs: SurahMeta[], surahNow?: number): { s: number; a: number } | null {
  const t = text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const nums = t.match(/\d+/g)?.map(Number) ?? [];
  const bare = (v: string) => v.replace(/[ً-ْٰـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/^سوره\s+/, '').replace(/^ال/, '');
  const word = bare(t.replace(/[\d:،,.\-–\s]+/g, ' ').trim());
  let s: number | undefined, a: number | undefined;
  if (word) {
    const named = surahs.find((x) => bare(x.name_ar) === word) ?? surahs.find((x) => bare(x.name_ar).startsWith(word));
    if (!named) return null;
    s = named.no;
    a = nums[0] ?? 1;
  } else if (nums.length >= 2) [s, a] = nums;
  else if (nums.length === 1 && surahNow) [s, a] = [surahNow, nums[0]];
  const meta = surahs.find((x) => x.no === s);
  if (!meta || !a || a < 1) return null;
  return { s: meta.no, a: Math.min(a, meta.ayah_count) };
}

// ── the ayat that read like it ──
export interface SimilarAyah {
  ayah: CompactAyah;
  /** the words they share, as the mushaf writes them (mutashabihat.json); none when found by live/similar.ts */
  cue?: string;
}

/** The ayat that read like this one: every other occurrence of the phrases it shares with them (the mutashabihat
 *  built from the mushaf's text), in the mushaf's order; when it is in none, the one ayah the session itself
 *  would name for «الآية التي تشبهها» (similar.ts), if the words tell. */
export function similarTo(x: CompactAyah, quran: CompactAyah[], groups: MutashabihGroup[], max = 12): SimilarAyah[] {
  const byPlace = new Map(quran.map((y) => [`${y.s}:${y.a}`, y]));
  const out = new Map<number, SimilarAyah>();
  for (const g of groups) {
    if (!g.occurrences.some((o) => o.sura === x.s && o.aya === x.a)) continue;
    for (const o of g.occurrences) {
      const y = byPlace.get(`${o.sura}:${o.aya}`);
      if (!y || y.id === x.id) continue;
      const had = out.get(y.id);
      // the longest phrase they share says most
      if (!had || (had.cue?.length ?? 0) < g.cue.length) out.set(y.id, { ayah: y, cue: g.cue });
    }
  }
  if (!out.size) {
    const hit = similarAyah(quran, x);
    return hit ? [{ ayah: hit.ayah as CompactAyah }] : [];
  }
  return [...out.values()].sort((p, q) => p.ayah.id - q.ayah.id).slice(0, max);
}
