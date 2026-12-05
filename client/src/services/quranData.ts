import { DEFAULT_RIWAYA, type RiwayaKey } from '../live/riwayat';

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

// Everything below follows the current riwaya (client/public/riwayat/<key>/, scripts/build_riwayat.py).
// Each riwaya has its own text, font, ayah counting and surah ayah counts.

export interface RiwayaData {
  key: RiwayaKey;
  quran: CompactAyah[];
  surahs: SurahMeta[];
  diffs: Record<string, [string, string, number?][]>; // words read differently from Hafs, by "surah:ayah" (and which word, where it is said twice)
  toHafs: Record<string, number>; // "surah:ayah" → Hafs global ayah id
  athman: [number, number, number][]; // the hizb's eighths [surah, ayah, word] (scripts/build_athman.py); [] if not built
}

let current: RiwayaKey = DEFAULT_RIWAYA;
const cache = new Map<RiwayaKey, Promise<RiwayaData>>();
const mutashabihatCache = new Map<RiwayaKey, Promise<MutashabihGroup[]>>();
const loaded = new Map<RiwayaKey, RiwayaData>();

const get = async <T,>(key: RiwayaKey, file: string, fallback?: T): Promise<T> => {
  const res = await fetch(`/riwayat/${key}/${file}`);
  if (!res.ok) {
    if (fallback !== undefined) return fallback;
    throw new Error('تعذّر تحميل بيانات المصحف');
  }
  return res.json();
};

export function loadRiwaya(key: RiwayaKey): Promise<RiwayaData> {
  if (!cache.has(key)) {
    const p = Promise.all([
      get<CompactAyah[]>(key, 'quran.json'),
      get<SurahMeta[]>(key, 'surahs.json'),
      get<Record<string, [string, string, number?][]>>(key, 'diff.json', {}),
      get<Record<string, number>>(key, 'to_hafs.json', {}),
      // only Warsh has it yet: a missing file is the app's index.html (SPA fallback), not JSON
      get<[number, number, number][]>(key, 'athman.json', []).then((x) => (Array.isArray(x) ? x : []), () => []),
    ]).then(([quran, surahs, diffs, toHafs, athman]) => {
      const d = { key, quran, surahs, diffs, toHafs, athman };
      loaded.set(key, d);
      return d;
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return cache.get(key)!;
}

/** The riwaya's ayat when they are loaded already (the Quran-only writing, written at each render). */
export function loadedQuran(key: RiwayaKey): CompactAyah[] | undefined {
  return loaded.get(key)?.quran;
}

/** Switch the riwaya used by the exam generator and lookups below. */
export async function setRiwaya(key: RiwayaKey): Promise<RiwayaData> {
  const d = await loadRiwaya(key);
  current = key;
  return d;
}

export async function loadQuranData(): Promise<CompactAyah[]> {
  return (await loadRiwaya(current)).quran;
}

export function loadMutashabihatData(): Promise<MutashabihGroup[]> {
  if (!mutashabihatCache.has(current)) mutashabihatCache.set(current, get<MutashabihGroup[]>(current, 'mutashabihat.json', []));
  return mutashabihatCache.get(current)!;
}

export function getSurahByNo(no: number): SurahMeta | undefined {
  return loaded.get(current)?.surahs.find((s) => s.no === no);
}
