// One ayah of a riwaya in a stored translation: the Hafs ayat it covers (hafs.ts), their text as QuranEnc publishes
// it, and whether the ayah holds farsh words (the translation follows Hafs's reading: the sheet says so there).
import { hafsGroups, hafsId, isFarsh, loadHafsMap, type Ref } from './hafs';
import { loadNotes, loadTranslation, type TranslationEntry } from './catalog';

export interface TranslatedPart {
  hafs: Ref; // the Hafs ayah (surah, ayah in Hafs's count)
  text: string; // as published (footnote marks kept)
  notes?: string; // its footnotes, when asked for
}

export interface Translated {
  text: string; // the parts joined
  hafs: Ref[];
  parts: TranslatedPart[];
  farsh: boolean; // the ayah reads words otherwise than Hafs: «الترجمة على قراءة حفص»
  footnotes?: string[];
}

/** The translation of one ayah of the riwaya (its id in the riwaya's quran.json). */
export async function translationOf(key: string, riwaya: string, ayahId: number, opts: { notes?: boolean; entry?: TranslationEntry } = {}): Promise<Translated> {
  return (await translationOfAyat(key, riwaya, [ayahId], opts))[0];
}

/**
 * Several ayat at once, a Hafs ayah shared by two of them given once (with the first; the second gets text '' and
 * the same hafs): what the voice reads and the sheet shows for a range.
 */
export async function translationOfAyat(key: string, riwaya: string, ayahIds: number[], opts: { notes?: boolean; entry?: TranslationEntry } = {}): Promise<Translated[]> {
  const [file, notes] = await Promise.all([loadTranslation(key), opts.notes ? loadNotes(key, opts.entry) : Promise.resolve(null), loadHafsMap(riwaya)]);
  const groups = hafsGroups(riwaya, ayahIds);
  const given = new Set<number>();
  return ayahIds.map((id) => {
    const mine = groups.filter((g) => g.ayat.includes(id));
    const parts: TranslatedPart[] = mine.map((g) => {
      const shared = given.has(g.hafs);
      given.add(g.hafs);
      const n = notes?.[String(g.hafs)];
      return { hafs: g.ref, text: shared ? '' : file.t[g.hafs - 1], ...(n && !shared ? { notes: n } : {}) };
    });
    const footnotes = parts.map((p) => p.notes).filter((x): x is string => !!x);
    return {
      text: parts.map((p) => p.text).filter(Boolean).join(' '),
      hafs: mine.map((g) => g.ref),
      parts,
      farsh: isFarsh(riwaya, id),
      ...(footnotes.length ? { footnotes } : {}),
    };
  });
}

/** The text of a Hafs ayah (surah, ayah in Hafs's count) in a translation, as published. */
export async function hafsText(key: string, s: number, a: number): Promise<string> {
  const id = hafsId(s, a);
  return id ? (await loadTranslation(key)).t[id - 1] : '';
}

/**
 * What the voice reads of a published text: the same words without the footnote marks («[1]», «[١]», «*») and without
 * a leading ayah number («2.», «(2)», «1-2»). The screen shows the text whole; nothing else is touched.
 */
export function voiceText(t: string): string {
  return t
    .replace(/\[[\d٠-٩۰-۹০-৯०-९]+\]/g, '')
    .replace(/\*/g, '')
    .replace(/^\s*\(?\d+(\s*[-–]\s*\d+)?\)?\s*[.\-–:]?\s+/, '')
    .replace(/\s+([,.;:!?،؛])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
