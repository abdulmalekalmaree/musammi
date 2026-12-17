// The recorded mushaf of each riwaya (mp3quran.net): one mp3 per surah, and the time of every ayah in the
// riwaya's own count (checked against the KFGQPC data). Pure module: the session plays what it returns.
import type { RiwayaKey } from './riwayat';
import type { Ayah, HafsDiffs, SurahInfo } from './reference';
import { bestHits, findPhrase } from './phrase';
import { normalizeArabic } from '../utils/arabic';

const CDN = 'https://cdn.mp3quran.net/audio/';
const TIMING = 'https://www.mp3quran.net/api/v3/ayat_timing';

export interface Reciter {
  name: string;
  folder: string;
  read?: number; // mp3quran timing id; none: the ayah times come from the word timings, or whole surahs only
  words?: string; // word timings: client/public/riwayat/<riwaya>/words/<words>/NNN.json (scripts/build_word_timings.py; a surah
  // without a file plays from the ayah start). Every reciter with timings is being aligned on crop-vm (2026-11-06).
  // A recording mp3quran has no ayah timings for (2026-11-10: Benkirane…) has only these files, made from the audio
  // alone and corrected by ear (scripts/timings/README.md): each entry's first onset and end are the ayah's.
}

// Murattal only (no mujawwad). The first is the default: the shortest recording among the best-known reciters
// (user, 2026-10-28; durations of al-Kahf + Ya-Sin + al-Mulk); Minshawi for Hafs, Husary and Abd al-Samad for Warsh asked by name.
export const RECITERS: Record<RiwayaKey, Reciter[]> = {
  warsh: [
    { name: 'العيون الكوشي', folder: CDN + 'laayoun-kouchi/r1/', read: 16, words: 'laayoun-kouchi' },
    { name: 'محمود خليل الحصري', folder: CDN + 'mahmoud-husary/r3/', read: 120, words: 'mahmoud-husary' },
    { name: 'عبد الباسط عبد الصمد', folder: CDN + 'abdulbasit-abdulsamad/r2/' },
    { name: 'عمر القزابري', folder: CDN + 'omar-kazabri/r1/', read: 80, words: 'omar-kazabri' }, // user, 2026-10-29
    { name: 'ياسين الجزائري', folder: CDN + 'yassen-jazairi/r1/', read: 14, words: 'yassen-jazairi' },
    // no ayah timings on mp3quran: ayah and word times from the audio alone (scripts/timings, owner 2026-11-10)
    { name: 'عبد المجيب بنكيران', folder: CDN + 'abdelmoujib-benkirane/r1/', words: 'abdelmoujib-benkirane' },
  ],
  qaloon: [{ name: 'علي الحذيفي', folder: CDN + 'ali-hudhaifi/r2/', read: 75, words: 'ali-hudhaifi' }],
  hafs: [
    { name: 'سعود الشريم', folder: CDN + 'saud-shuraim/r1/', read: 31, words: 'saud-shuraim' },
    { name: 'محمد صديق المنشاوي', folder: CDN + 'muhammad-minshawi/r1/', read: 112, words: 'muhammad-minshawi' },
  ],
  shouba: [{ name: 'علي الحذيفي', folder: CDN + 'ali-hudhaifi/r3/', read: 305, words: 'ali-hudhaifi' }],
  doori: [{ name: 'محمود خليل الحصري', folder: CDN + 'mahmoud-husary/r4/', read: 269, words: 'mahmoud-husary' }],
  soosi: [{ name: 'عبد الرشيد صوفي', folder: CDN + 'abdulrasheed-sufi/r2/', read: 65, words: 'abdulrasheed-sufi' }],
  bazzi: [{ name: 'عكاشة كميني', folder: CDN + 'okasha-kameny/r2/', read: 296, words: 'okasha-kameny' }],
  qumbul: [{ name: 'أحمد ديبان', folder: CDN + 'ahmad-deeban/r3/' }],
};

/** The reciter asked for by (part of) his name («الحصري», «عبد الصمد»); none asked: the riwaya's default;
 *  a name this riwaya has no recording of: null. */
export function reciterOf(key: RiwayaKey, asked = ''): Reciter | null {
  const bare = (t: string) => t.replace(/[\u064B-\u0652\u0670]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
  const words = bare(asked).split(/\s+/).map((w) => w.replace(/^ال/, '')).filter((w) => w.length >= 3);
  const score = (r: Reciter) => words.filter((w) => bare(r.name).replace(/\s+/g, '').includes(w)).length;
  const list = RECITERS[key];
  const best = list.reduce((a, r) => (score(r) > score(a) ? r : a), list[0]);
  return !words.length ? list[0] : score(best) ? best : null;
}

export interface Span {
  url: string;
  start: number; // seconds
  end: number; // seconds; Infinity = to the end of the file
  reciter: string;
  missing?: boolean; // the reciter asked for has no recording in this riwaya: the default plays
}

/** The recordings of a riwaya, for the teacher: the default first, and which play whole surahs only. */
export function recitersText(key: RiwayaKey): string {
  const list = RECITERS[key];
  return list.map((r, i) => r.name + (i === 0 && list.length > 1 ? ' (الافتراضي)' : '') + (r.read || r.words ? '' : ' (السور كاملة فقط)')).join('، ');
}

const timings = new Map<string, Promise<{ ayah: number; start_time: number; end_time: number }[]>>();

/** Where ayat `from`..`to` of a surah are in the recording (from ayah 1, with the basmala before it).
 *  The ayah's start and end come from the recording's word timings when it has them for the surah (first onset, end:
 *  the middle of the reciter's pause between two ayat, measured on the audio and correctable, scripts/timings), also for
 *  a recording mp3quran has ayah timings for. Those (the `read` id) are the fallback for a surah with no words file.
 *  Measured on the audio of the four Warsh recordings that have both (K1, 2026-11-13, scripts/timings/stops.py):
 *  mp3quran's end of a surah's last ayah falls before the voice stops in 71 (al-Kouchi) to 104 (al-Qazabri) of the 114
 *  surahs, by 0.2 s or more in 23 to 70 of them (al-Husary's Ibrahim: 13.7 s before the end), and of al-Kouchi's 6214
 *  ayah ends 272 of mp3quran's are not in his silence (in the voice, or at its brink), against 103 of the words
 *  file's before its corrections and none after. */
export async function ayahSpan(
  key: RiwayaKey,
  surah: number,
  from: number,
  to: number,
  reciter?: string,
  marks?: Marks,
): Promise<(Span & { ayat?: [number, number] }) | { error: string }> {
  const asked = reciterOf(key, reciter);
  const r = asked ?? RECITERS[key][0];
  const url = r.folder + String(surah).padStart(3, '0') + '.mp3';
  const words = await surahWords(key, r, surah);
  if (!r.read || words?.length) {
    if (words?.length) {
      const a = words.find((x) => x.a === from);
      const b = words.find((x) => x.a === Math.min(Math.max(to, from), words[words.length - 1].a));
      if (!a || !b) return { error: 'لا توجد هذه الآية في التسجيل' };
      // an ayah with no time at all is missing from the published file itself (Benkirane 13:15–26): never played
      // across, the student would follow a recitation that skips ayat (scripts/timings/reciters.json "absent")
      const gone = words.filter((x) => x.a >= a.a && x.a <= b.a && x.w[0] == null).map((x) => x.a);
      if (gone.length || a.w[0] == null) {
        const which = gone.length > 1 ? `الآيات ${gone[0]}–${gone[gone.length - 1]}` : `الآية ${gone[0] ?? from}`;
        return { error: `${which} من هذه السورة ليست في تسجيل ${r.name} (نقص في الملف المنشور نفسه)؛ تُشغَّل بقارئ آخر.` };
      }
      const k = seamIn(words, words.indexOf(a), words.indexOf(b));
      if (k !== null)
        return { error: `لا تُشغَّل الآيات ${a.a}–${b.a} متصلةً في تسجيل ${r.name}: بين الآيتين ${words[k - 1].a} و${words[k].a} مقطعٌ من الملف المنشور تُرك (مكرَّر فيه أو أعاده القارئ)؛ تُشغَّل الآيات حتى ${words[k - 1].a} ثم من ${words[k].a}، أو بقارئ آخر.` };
      // from the reciter's last stop before the first ayah to his first stop after the last one: where he joins an
      // ayah to its neighbour the clip takes in the neighbour's words up to his stop, never a cut in the voice
      const ws = wordsSpan(words, { ayah: a.a, word: 0 }, { ayah: b.a }, 'jumla', marks);
      if (!ws) return { error: 'لا توجد هذه الآية في التسجيل' };
      const first = ws.from.ayah === words[0].a && !ws.from.word; // from ayah 1: the file's start, the basmala before it
      return { url, start: first ? 0 : ws.start, end: ws.end, reciter: r.name, missing: !asked, ayat: [ws.from.ayah, ws.to.ayah] };
    }
    if (from > 1) return { error: `لا توجد توقيتات الآيات لتسجيل ${r.name}؛ يمكن تشغيل السورة كاملة من أولها فقط، أو هذه الآيات بقارئ آخر.` };
    return { url, start: 0, end: Infinity, reciter: r.name, missing: !asked };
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
  return { url, start: from === 1 ? 0 : a.start_time / 1000, end: b.end_time / 1000, reciter: r.name, missing: !asked };
}

// ── From a jumla or a phrase: word timings (forced alignment of the recording, scripts/align_timings.py --words) ──
// The unit is the jumla (user, 2026-10-30): the stretch between two breaths of the reciter in the recording (measured
// pauses, waqf marks where he stops). Playback starts at a jumla; an exact word only when asked for (or a 1–2 word fath).

/** One ayah of a recording's word timings (scripts/build_word_timings.py): its end, the start of every printed word
 *  (null: no time), the free time before each word as aligned, and the first word of each jumla (0 first). */
export interface AyahWords {
  a: number;
  e: number; // ms
  w: (number | null)[];
  g: (number | null)[];
  j: number[];
}

/** More than this between an ayah's end and the next ayah's first onset: the published file does not go on from the
 *  one to the other. The timings leave a stretch out there (scripts/timings/reciters.json "skip": a passage the file
 *  has twice, al-Hadidi 2:126–167; a slip the reciter then read again, al-Hadidi 11:12–13 → Yunus; the voice around a
 *  hole of zeros, al-Nabulsi al-Ma'ida). One clip across it would replay or drop minutes, so none is made. Between two
 *  ayat that follow each other the gap is half a breath. */
export const SEAM_MS = 30_000;

/** The index of the first ayah in list[i+1..j] that starts more than SEAM_MS after the end of the one before it. */
export function seamIn(list: AyahWords[], i: number, j: number): number | null {
  for (let k = i + 1; k <= j; k++) {
    const x = list[k].w[0];
    if (x != null && x - list[k - 1].e > SEAM_MS) return k;
  }
  return null;
}

/** A place in a surah. word = printed word of the ayah, 0-based (a token with letters); none = the whole ayah. */
export interface WordPlace {
  ayah: number;
  word?: number;
}

/** Where playback starts: 'jumla' (the default) at the beginning of the stretch the word is in (the word after the
 *  last stop of the reciter before it: stopsAfter); 'word' at the word itself (the reciter named it; a fath). Where it
 *  ends is not a choice: the next stop of the reciter. */
export type StartAt = 'word' | 'jumla';

// A word clip starts up to 100 ms before the word's aligned onset (the pilot clips the user approved), not into the
// word before it (the free time g); at least 30 ms, as the aligned onset tends to be a little late.
const LEAD_MS = 100, MIN_LEAD_MS = 30;
// After a waqf the reciter is silent for 0.2–2 s (g of the word that begins the next jumla). A clip that starts there
// starts up to 250 ms before the voice returns: a soft first consonant is under the level the pause was measured by
// (one jumla clip in eight began after its first sound, N2b 11-10). A clip that ends there ends in the middle of the
// silence, at most 400 ms before the voice returns: after the last word has died away, before the breath he takes
// for the next one. (Measured from the voice's return, not from the pause's start: g overstates one pause in ten.)
const PAUSE_LEAD_MS = 250, PAUSE_EDGE_MS = 60, REST_MS = 400;

const LETTERS = /[ء-يٱ-ۓ]/;
const WAQF = /[ۖ-ۛ]/;

/** The printed words of an ayah, as the word timings count them (the tokens with letters), that carry a waqf mark (on
 *  the word, inside it before a last alif: «مَفْعُولۖاً», or as a token of its own after it). */
export function waqfWords(text: string): number[] {
  const out: number[] = [];
  let k = -1;
  for (const t of text.split(/\s+/)) {
    if (LETTERS.test(t)) k++;
    if (k >= 0 && WAQF.test(t) && out[out.length - 1] !== k) out.push(k);
  }
  return out;
}

/** The waqf marks of the ayat of the surah played: per ayah, the words that carry one (waqfWords). */
export type Marks = (ayah: number) => readonly number[];

/** The marks of a surah's ayat, from the mushaf's text. */
export function marksOf(quran: Ayah[], surah: number): Marks {
  const seen = new Map<number, number[]>();
  return (a) => {
    let v = seen.get(a);
    if (!v) seen.set(a, (v = waqfWords(quran.find((x) => x.s === surah && x.a === a)?.t ?? '')));
    return v;
  };
}

/**
 * Does the recorded reciter stop after word m of ayah list[i], where a clip may end? A playback never stops inside a
 * jumla (owner 2026-11-13: «must end at the end of an ayah or at a waqf», every playback of every reciter, after
 * faths that stopped at a count of words or at a breath, and ayat cut before their last word had ended). So a clip
 * ends only where both hold:
 * - the mushaf allows it: the ayah's last word, or a word that carries a waqf mark;
 * - he does stop there: the word after it begins a jumla (a pause measured on the audio, scripts/timings; for an
 *   ayah's last word, the next ayah's first word: an ayah he joins to the one before has no 0 in its j).
 * A mark he reads through is no place to cut, the voice runs on (a quarter of al-Kouchi's 4914 marks inside ayat, and
 * 72 of his ayah ends; one ayah end in six of Benkirane's), and a breath he takes where the mushaf has no mark is no
 * end either (2 in 7 of those in al-Kouchi's first timings were no pause at all but the closure of a ت or a ق: the
 * fath of 2:16 stopped inside «استوقد»). Past the surah's last ayah, an ayah the file lacks or a stretch left out of
 * it (SEAM_MS) there is nothing to run on into: a stop.
 */
export function stopsAfter(list: AyahWords[], i: number, m: number, marks?: Marks): boolean {
  const x = list[i];
  if (x.w[0] == null) return true; // not in the recording: nothing runs through it
  if (m < x.w.length - 1) return !!marks && marks(x.a).includes(m) && x.j.includes(m + 1) && x.w[m + 1] != null;
  const next = list[i + 1];
  return !next || next.w[0] == null || next.j.includes(0) || next.w[0] - x.e > SEAM_MS;
}

/** The last word of the stretch that word k of ayah list[i] is in: the first word from it on that the reciter stops
 *  after (stopsAfter), in this ayah or, when he joins the next to it, further on. */
export function stopWord(list: AyahWords[], i: number, k: number, marks?: Marks): { i: number; k: number } {
  k = Math.max(0, Math.min(k, list[i].w.length - 1));
  while (!stopsAfter(list, i, k, marks)) k < list[i].w.length - 1 ? k++ : ((i += 1), (k = 0));
  return { i, k };
}

/** The first word of that stretch: the word after the last stop before word k of ayah list[i]. */
export function stretchStart(list: AyahWords[], i: number, k: number, marks?: Marks): { i: number; k: number } {
  k = Math.max(0, Math.min(k, list[i].w.length - 1));
  for (;;) {
    if (k > 0 ? stopsAfter(list, i, k - 1, marks) : i === 0 || stopsAfter(list, i - 1, list[i - 1].w.length - 1, marks)) return { i, k };
    k > 0 ? k-- : ((i -= 1), (k = list[i].w.length - 1));
  }
}

/** Where a clip that ends after word m of this ayah (a stop) ends, ms: the ayah's end (the middle of the pause after
 *  it), or inside the reciter's pause before the next word: its middle, at most REST_MS before the voice returns. */
function restAfter(x: AyahWords, m: number): number {
  const k = m + 1;
  if (k >= x.w.length || x.w[k] == null) return x.e;
  return x.w[k]! - Math.max(MIN_LEAD_MS, Math.min(REST_MS, (x.g[k] ?? 0) / 2));
}

/** Where a clip that starts at word k of this ayah starts, ms: the ayah's own start for its first word; after a stop
 *  of the reciter (stopsAfter the word before), in his pause: up to PAUSE_LEAD_MS before the voice returns (not in the
 *  pause's first 60 ms: the word before is dying away); else just before the word's onset, not into the word before. */
function leadBefore(x: AyahWords, k: number, afterStop: boolean): number {
  if (k === 0) return x.w[0]!;
  const free = x.g[k] ?? 0;
  const lead = afterStop && free > LEAD_MS + PAUSE_EDGE_MS ? Math.min(PAUSE_LEAD_MS, free - PAUSE_EDGE_MS) : Math.max(MIN_LEAD_MS, Math.min(LEAD_MS, free));
  return x.w[k]! - lead;
}

/** Pure: seconds to play from `from` through `to` (inclusive; none = the end of `from`'s ayah, no word = the end of
 *  that ayah) and on to the reciter's next stop (stopsAfter: never the middle of a jumla). `from`, `to` in the answer:
 *  the first and the last word really played. marks: the waqf marks of the surah's ayat (marksOf); none given: a clip
 *  ends at an ayah end only. null: not in these timings. */
export function wordsSpan(
  list: AyahWords[],
  from: WordPlace,
  to: WordPlace | undefined,
  at: StartAt = 'jumla',
  marks?: Marks,
): { start: number; end: number; from: WordPlace; to: WordPlace } | null {
  let i = list.findIndex((x) => x.a === from.ayah);
  const j = list.findIndex((x) => x.a === (to?.ayah ?? from.ayah));
  if (i < 0 || j < i) return null;
  if (list.slice(i, j + 1).some((x) => x.w[0] == null)) return null; // not in the recording (ayahSpan says so)
  if (seamIn(list, i, j) !== null) return null; // the file does not go on there (ayahSpan says so)
  let k = Math.max(0, Math.min(from.word ?? 0, list[i].w.length - 1));
  if (at === 'jumla') ({ i, k } = stretchStart(list, i, k, marks));
  while (k > 0 && list[i].w[k] == null) k--; // a word with no time: from the one before it
  const A = list[i];
  const start = leadBefore(A, k, k > 0 && stopsAfter(list, i, k - 1, marks));
  const last = stopWord(list, j, to?.word ?? list[j].w.length - 1, marks);
  const B = list[last.i];
  const end = restAfter(B, last.k);
  return end > start ? { start: start / 1000, end: end / 1000, from: { ayah: A.a, word: k }, to: { ayah: B.a, word: last.k } } : null;
}

const wordFiles = new Map<string, Promise<AyahWords[] | null>>();

/** A surah's word timings in this recording; null when it has none (yet). */
export function surahWords(key: RiwayaKey, r: Reciter, surah: number): Promise<AyahWords[] | null> {
  if (!r.words) return Promise.resolve(null);
  const url = `/riwayat/${key}/words/${r.words}/${String(surah).padStart(3, '0')}.json`;
  if (!wordFiles.has(url))
    wordFiles.set(
      url,
      fetch(url)
        .then((x) => (x.ok ? x.json() : null)) // a missing file is the app's index.html (SPA fallback): no JSON
        .then((x) => (Array.isArray(x) ? (x as AyahWords[]) : null))
        .catch((e) => {
          if (!(e instanceof SyntaxError)) wordFiles.delete(url); // offline: try again next time
          return null;
        }),
    );
  return wordFiles.get(url)!;
}

/**
 * Where to play from (surah, from) through `to` in the recording and on to the reciter's next stop — from the start of
 * `from`'s stretch unless opts.at = 'word' — when the reciter's word timings have this surah; else from the ayah start
 * (exact = false). `to` in the answer: the last word played (none: the timings do not say). opts.marks: the waqf marks
 * of the surah (marksOf), without which a clip ends at an ayah end only.
 */
export async function phraseSpan(
  key: RiwayaKey,
  surah: number,
  from: WordPlace,
  to?: WordPlace,
  opts: { reciter?: string; at?: StartAt; marks?: Marks } = {},
): Promise<(Span & { exact: boolean; from: WordPlace; to?: WordPlace }) | { error: string }> {
  const asked = reciterOf(key, opts.reciter);
  const r = asked ?? RECITERS[key][0];
  const list = await surahWords(key, r, surah);
  const ws = list && wordsSpan(list, from, to, opts.at ?? 'jumla', opts.marks);
  if (ws) return { url: r.folder + String(surah).padStart(3, '0') + '.mp3', start: ws.start, end: ws.end, reciter: r.name, missing: !asked, exact: true, from: ws.from, to: ws.to };
  const span = await ayahSpan(key, surah, from.ayah, to?.ayah ?? from.ayah, opts.reciter, opts.marks);
  return 'error' in span ? span : { ...span, exact: !from.word, from: { ayah: span.ayat?.[0] ?? from.ayah, word: 0 }, to: span.ayat ? { ayah: span.ayat[1] } : undefined };
}

/** play_recitation's arguments (prompt.ts). */
export interface RecitationArgs {
  surah?: number;
  from_ayah?: number;
  to_ayah?: number;
  from_words?: string;
  to_words?: string;
  from_word?: number; // 1-based
  to_word?: number; // 1-based, inclusive, of to_ayah: a hizb part that ends inside an ayah (requests.ts partRange)
  start_at?: string;
  reciter?: string;
  whole_ayah?: boolean; // the app's, not the model's: with from_words, the ayah the phrase is in from its first word («الآية التي فيها…»)
  anywhere?: boolean; // the app's: from_words taken from his own words, looked for in the whole mushaf (no surah was named)
}

/** Did he name an end? If not, one ayah is played, whatever range the model chose (the mic is shut while it plays). A surah or a portion of it, «إلى آخر…», «إلى قوله…», «إلى الثالثة», or a number of ayat («ثلاثة آيات», «الآيات الثلاث»; 2026-11-03 16:04 played one). The range the model
 *  fills in by itself otherwise runs to the surah's end (2026-10-30: «شغل الآية التي وقفت عندها» → 23:72–119). */
export function namesAnEnd(said: string): boolean {
  return /[\d\u0660-\u0669]/.test(said)
    || /سوره|كامل|حزب|جزء|ثمن|ربع|صفحه|(الي|حتي) (ال)?(اخر|نهايه|الايه|ايه|قوله|اثن|ثاني|ثلاث|ثالث|اربع|رابع|خمس|ست|سادس|سبع|سابع|ثمان|تسع|تاسع|عشر|عاشر|مئه|مائه)|ايتين|(ثلاث|اربع|خمس|ست|سبع|ثمان|ثماني|تسع|عشر|عشرين|ثلاثين)ه? (ايات|ايه)|ايات (ال)?(ثلاث|اربع|خمس|ست|سبع|ثمان|تسع|عشر)/.test(normalizeArabic(said));
}

/** The printed words of an ayah as the word timings count them, without their waqf marks. */
export const printedWords = (x: Ayah) => x.t.split(/\s+/).filter((t) => LETTERS.test(t)).map((t) => t.replace(/[ۖ-ۛ]/g, ''));

/**
 * The tool call → what to play. The phrase named is looked for in the ayah given, else the surah, else the whole
 * mushaf (Hafs forms of the transcription count); several equally good places → an error listing them (ask which).
 */
export async function recitationSpan(
  m: { key: RiwayaKey; quran: Ayah[]; diffs: HafsDiffs; surahs: SurahInfo[] },
  args: RecitationArgs,
  surahNow?: number,
  said?: string, // what he asked in, when the end of the range should be checked against it
): Promise<{ span: Span; label: string; note: string; ayat: Ayah[]; heard?: Ayah[] } | { error: string }> {
  // ayat: the ayat asked for; heard: those the clip holds, more when the reciter joins the first or the last of them
  // to its neighbour (the clip runs from his stop before to his stop after: stopsAfter)
  const played = (s: number, from: number, to: number) => m.quran.filter((x) => x.s === s && x.a >= from && x.a <= to);
  const joinNote = (r: string, a: number, b: number, h0: number, h1: number) =>
    h0 < a || h1 > b ? `يصل ${r} ${a === b ? 'هذه الآية' : 'هذه الآيات'} بما ${h0 < a && h1 > b ? 'قبلها وبعدها' : h0 < a ? 'قبلها' : 'بعدها'} بلا وقف، فيُسمع التسجيل من وقفه إلى وقفه (الآيات ${h0}–${h1}). ` : '';
  const nameOf = (s: number) => m.surahs.find((x) => x.no === s)?.name_ar ?? String(s);
  let s = Number(args.surah) || surahNow || 1;
  const knownSurah = !!(Number(args.surah) || surahNow);
  // «شغل هذه الآية» after talking of النور 56, nothing recited yet: surah 1 played (2026-11-03 07:37)
  if (!knownSurah && !String(args.from_words ?? '').trim())
    return { error: 'لم تُمرَّر السورة ولا يُعرف موضعه. استدعِ play_recitation ثانية بـ surah و from_ayah مما ذُكر في الكلام، أو اسأله أي سورة.' };
  const fromAyah = Number(args.from_ayah) || 0;
  let toAyah = Number(args.to_ayah) || 0;
  let shortened = 0;
  const upTo = (first: number) => {
    if (said === undefined || toAyah <= first || namesAnEnd(said)) return toAyah;
    return (shortened = first);
  };
  const shortNote = () => (shortened ? `لم يذكر أين يقف، فتُتلى الآية ${shortened} وحدها، فلا تزد عليها إلا إن طلب. ` : '');
  const phrase = String(args.from_words ?? '').trim();
  let from: WordPlace;
  let note = '';
  // whole ayat, from `a` (to the end he named, else `a` alone)
  const wholeAyat = async (a: number) => {
    const last = upTo(a);
    const span = await ayahSpan(m.key, s, a, last || a, args.reciter, marksOf(m.quran, s));
    if ('error' in span) return span;
    const [h0, h1] = span.ayat ?? [a, last || a];
    return {
      span,
      label: `${span.reciter} · سورة ${nameOf(s)} ${a}${last > a ? '–' + last : ''}`,
      note: note + shortNote() + joinNote(span.reciter, a, last || a, h0, h1),
      ayat: played(s, a, span.end === Infinity ? Infinity : last || a),
      heard: played(s, h0, span.end === Infinity ? Infinity : h1),
    };
  };
  if (phrase) {
    // (the words he said for an ayah with no surah named: the whole mushaf at once. A near reading in the surah open
    // shadowed the exact one: «انما يخشي» found 39:11 «إنما يوفى» before 35:28)
    const scopes: { surah?: number; ayah?: number }[] = args.anywhere ? [{}] : [
      ...(fromAyah && knownSurah ? [{ surah: s, ayah: fromAyah }] : []),
      ...(knownSurah ? [{ surah: s }] : []),
      {},
    ];
    let hits: ReturnType<typeof findPhrase> = [];
    let scope = -1;
    while (!hits.length && ++scope < scopes.length) hits = findPhrase(m.quran, m.diffs, phrase, scopes[scope]);
    if (!hits.length) return { error: `لم أجد «${phrase}» في المصحف. اسأله عن الموضع.` };
    const places = [...new Map(bestHits(hits).map((h) => [h.ayah.id, h])).values()].sort((a, b) => a.ayah.id - b.ayah.id);
    if (places.length > 1 && !scopes[scope].ayah) {
      const list = places.slice(0, 6).map((h) => `سورة ${nameOf(h.ayah.s)} (${h.ayah.s}) الآية ${h.ayah.a}`).join('، ');
      return { error: `«${phrase}» في أكثر من موضع: ${list}${places.length > 6 ? ' وغيرها' : ''}. اسأله أيّها يريد، ثم استدعِ play_recitation بـ surah و from_ayah مع from_words.` };
    }
    const hit = places[0];
    if (scope > 0 && (fromAyah || hit.ayah.s !== s))
      note = `ليست «${phrase}» حيث قيل؛ وجدتُها في سورة ${nameOf(hit.ayah.s)} الآية ${hit.ayah.a}. `;
    s = hit.ayah.s;
    from = { ayah: hit.ayah.a, word: hit.word };
    // «شغّل الآية التي فيها إنما يخشى… من بدايتها» (12-08 12:15): the ayah from its head, not from the words (a to_ayah
    // named for another surah than the one the words are in means nothing here)
    if (args.whole_ayah && !String(args.to_words ?? '').trim()) {
      if (s !== (Number(args.surah) || surahNow) || toAyah < hit.ayah.a) toAyah = 0;
      return wholeAyat(hit.ayah.a);
    }
  } else if ((Number(args.from_word) > 1 || Number(args.to_word) > 0) && fromAyah) {
    from = { ayah: fromAyah, word: Math.max(0, Number(args.from_word) - 1 || 0) };
  } else {
    // whole ayat, as before
    return wholeAyat(fromAyah || 1);
  }
  let to: WordPlace | undefined;
  const endPhrase = String(args.to_words ?? '').trim();
  if (endPhrase) {
    const after = findPhrase(m.quran, m.diffs, endPhrase, { surah: s })
      .filter((h) => h.last.ayah.a > from.ayah || (h.last.ayah.a === from.ayah && h.last.word >= (from.word ?? 0)))
      .sort((a, b) => a.last.ayah.id - b.last.ayah.id || a.last.word - b.last.word);
    if (after.length) to = { ayah: after[0].last.ayah.a, word: after[0].last.word };
    else note += `لم أجد «${endPhrase}» بعد موضع البدء، فيُتلى إلى آخر الآية. `;
  } else if (Number(args.to_word) > 0) to = { ayah: Math.max(toAyah, from.ayah), word: Number(args.to_word) - 1 };
  else if (toAyah > from.ayah) to = { ayah: upTo(from.ayah) };
  const at: StartAt = args.start_at === 'jumla' ? 'jumla' : 'word';
  // the end he named («إلى قوله…», a hizb part that ends inside an ayah) is where the clip must reach, not where it is
  // cut: it runs on to the reciter's next stop (phraseSpan: a waqf mark he stops at, or an ayah end)
  const span = await phraseSpan(m.key, s, from, to, { reciter: args.reciter, at, marks: marksOf(m.quran, s) });
  if ('error' in span) return span;
  const ayah = m.quran.find((x) => x.s === s && x.a === span.from.ayah);
  const k = span.from.word ?? 0;
  const words = ayah ? printedWords(ayah).slice(k, k + 4).join(' ') : '';
  if (!span.exact) note += `ليس لهذه السورة توقيت للكلمات في تسجيل ${span.reciter} بعد، فيُتلى من أول الآية ${from.ayah}؛ أخبره بذلك. `;
  else if (span.from.ayah < from.ayah || k < (from.word ?? 0)) note += `يبدأ من أول الجملة: «${words}…». `;
  const last = to && to.ayah > span.from.ayah ? '–' + to.ayah : '';
  const end = to?.ayah ?? from.ayah;
  return {
    span,
    label: `${span.reciter} · سورة ${nameOf(s)} ${span.from.ayah}${last} «${words}…»`,
    note: note + shortNote(),
    ayat: played(s, span.from.ayah, end),
    heard: played(s, span.from.ayah, Math.max(end, span.to?.ayah ?? end)),
  };
}
