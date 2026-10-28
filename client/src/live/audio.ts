// The recorded mushaf of each riwaya (mp3quran.net): one mp3 per surah, and the time of every ayah in the
// riwaya's own count (checked against the KFGQPC data). Pure module: the session plays what it returns.
import type { RiwayaKey } from './riwayat';

const CDN = 'https://cdn.mp3quran.net/audio/';
const TIMING = 'https://www.mp3quran.net/api/v3/ayat_timing';

export const RECITERS: Record<RiwayaKey, { name: string; folder: string; read?: number }> = {
  warsh: { name: 'العيون الكوشي', folder: CDN + 'laayoun-kouchi/r1/', read: 16 },
  qaloon: { name: 'علي الحذيفي', folder: CDN + 'ali-hudhaifi/r2/', read: 75 },
  hafs: { name: 'محمود خليل الحصري', folder: CDN + 'mahmoud-husary/r1/', read: 118 },
  shouba: { name: 'علي الحذيفي', folder: CDN + 'ali-hudhaifi/r3/', read: 305 },
  doori: { name: 'محمود خليل الحصري', folder: CDN + 'mahmoud-husary/r4/', read: 269 },
  soosi: { name: 'عبد الرشيد صوفي', folder: CDN + 'abdulrasheed-sufi/r2/', read: 65 },
  bazzi: { name: 'عكاشة كميني', folder: CDN + 'okasha-kameny/r2/', read: 296 },
  qumbul: { name: 'أحمد ديبان', folder: CDN + 'ahmad-deeban/r3/' }, // no ayah timings: whole surahs only
};

export interface Span {
  url: string;
  start: number; // seconds
  end: number; // seconds; Infinity = to the end of the file
  reciter: string;
}

const timings = new Map<string, Promise<{ ayah: number; start_time: number; end_time: number }[]>>();

/** Where ayat `from`..`to` of a surah are in the recording (from ayah 1, with the basmala before it). */
export async function ayahSpan(key: RiwayaKey, surah: number, from: number, to: number): Promise<Span | { error: string }> {
  const r = RECITERS[key];
  const url = r.folder + String(surah).padStart(3, '0') + '.mp3';
  if (!r.read) {
    if (from > 1) return { error: `لا توجد توقيتات الآيات لتسجيل ${r.name}؛ يمكن تشغيل السورة من أولها فقط.` };
    return { url, start: 0, end: Infinity, reciter: r.name };
  }
  const id = `${r.read}:${surah}`;
  if (!timings.has(id)) timings.set(id, fetch(`${TIMING}?surah=${surah}&read=${r.read}`).then((x) => x.json()));
  let list;
  try {
    list = (await timings.get(id)!).filter((x) => x.ayah >= 1); // ayah 0: the basmala in some recordings
  } catch {
    timings.delete(id);
    return { error: 'تعذّر تحميل توقيتات التسجيل' };
  }
  const a = list.find((x) => x.ayah === from);
  const b = list.find((x) => x.ayah === Math.min(Math.max(to, from), list.length));
  if (!a || !b) return { error: 'لا توجد هذه الآية في التسجيل' };
  return { url, start: from === 1 ? 0 : a.start_time / 1000, end: b.end_time / 1000, reciter: r.name };
}
