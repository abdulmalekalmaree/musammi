import surahsRaw from '../assets/warsh_surahs.json';
import { toArabicIndic } from '../utils/arabic';

export interface SurahMeta {
  no: number;
  name_ar: string;
  name_en: string;
  ayah_count: number;
  start_page: number;
  start_juz: number;
}

export interface CompactAyah {
  id: number;
  s: number; // sura
  a: number; // aya (Warsh Madani count)
  p: number; // page
  j: number; // jozz
  h: number | null; // hizb (null in KFGQPC)
  th: number | null; // thumun (null in KFGQPC)
  t: string; // original Warsh text
  c: string; // clean normalized
}

export interface MutashabihOccurrence {
  sura: number;
  aya: number;
  page: number;
  juz: number;
  cue: string;
  full_text: string;
}

export interface MutashabihGroup {
  phrase_norm: string;
  word_count: number;
  cue: string;
  occurrences: MutashabihOccurrence[];
}

export const SURAHS: SurahMeta[] = surahsRaw as SurahMeta[];

let quranCache: CompactAyah[] | null = null;
let mutashabihatCache: MutashabihGroup[] | null = null;

export async function loadQuranData(): Promise<CompactAyah[]> {
  if (quranCache) return quranCache;
  const res = await fetch('/warsh_quran.json');
  if (!res.ok) throw new Error('فشل تحميل بيانات مصحف ورش');
  quranCache = (await res.json()) as CompactAyah[];
  return quranCache;
}

export async function loadMutashabihatData(): Promise<MutashabihGroup[]> {
  if (mutashabihatCache) return mutashabihatCache;
  const res = await fetch('/mutashabihat.json');
  if (!res.ok) throw new Error('فشل تحميل بيانات المتشابهات');
  mutashabihatCache = (await res.json()) as MutashabihGroup[];
  return mutashabihatCache;
}

export function getSurahByNo(no: number): SurahMeta | undefined {
  return SURAHS.find((s) => s.no === no);
}

export async function getSurahAyat(surahNo: number): Promise<CompactAyah[]> {
  const quran = await loadQuranData();
  return quran.filter((a) => a.s === surahNo);
}

export async function getAyah(surahNo: number, ayahNo: number): Promise<CompactAyah | undefined> {
  const quran = await loadQuranData();
  return quran.find((a) => a.s === surahNo && a.a === ayahNo);
}

/**
 * Returns a range of ayat from (surahNo, startAyah) for count ayat (or to end of hizb/surah)
 */
export async function getAyatRange(
  surahNo: number,
  startAyah: number,
  count = 20
): Promise<CompactAyah[]> {
  const quran = await loadQuranData();
  const startIndex = quran.findIndex((a) => a.s === surahNo && a.a === startAyah);
  if (startIndex === -1) return [];
  return quran.slice(startIndex, startIndex + count);
}

/**
 * Formats the REFERENCE TEXT block required by Appendix A
 */
export function formatReferenceTextBlock(ayat: CompactAyah[]): string {
  if (!ayat || ayat.length === 0) return '';
  const surah = getSurahByNo(ayat[0].s);
  const surahName = surah ? surah.name_ar : `سورة ${ayat[0].s}`;

  const lines = ayat.map((a) => `${toArabicIndic(a.a)}. ${a.t}`);
  return `REFERENCE TEXT (Warsh, KFGQPC):\nسورة ${surahName} (الآيات ${toArabicIndic(ayat[0].a)} إلى ${toArabicIndic(ayat[ayat.length - 1].a)}):\n${lines.join('\n')}`;
}
