// What a spoken request asks for, read from the transcript itself (Fusha and Moroccan Darija), so that the counts and
// the loop do not rest on the model's memory (campaign 2026-11-09: «حفّظني ثلاث آيات ثلاث آيات» played one ayah and
// never the next three; «أقرئني ثلاث آيات خمس مرات» could not be done at all: one call plays once). Pure.
import { normalizeArabic } from '../utils/arabic';

export interface Asked {
  ayat?: number; // «ثلاث آيات», «آيتين», «تلاتة د الآيات»: how many ayat
  times?: number; // «خمس مرات», «مرتين», «خمسة د المرات»: how many times each is played
  chunk?: number; // «ثلاث آيات ثلاث آيات», «ثلاث آيات في كل مرة», «آية آية»: the ayat of each step of a lesson
  talqin?: boolean; // he wants to memorise: he repeats each step after it plays («حفّظني», «أريد أن أحفظ», «لقّنّي»)
  next?: boolean; // «التالية», «الموالية», «اللي من بعدها», «ما بعدها», «زيد…»
  prev?: boolean; // «التي قبلها», «السابقة», «اللي قبلها»
  similar?: boolean; // «الآية التي تشبهها في سورة طه», «نظيرتها في الأعراف»: the counterpart of the ayah he is at
  page?: boolean; // «من أول الصفحة», «الصفحة من أولها»
  stop?: boolean; // «يكفي», «حسبك», «صافي», «باراكا», «توقف»
}

// number words (normalized: ة→ه, أ→ا, ى→ي), Fusha and Darija
const ONES: Record<string, number> = {
  واحد: 1, واحده: 1, وحده: 1,
  اثنين: 2, اثنتين: 2, اثنان: 2, اثنتان: 2, ثنتين: 2, جوج: 2, زوج: 2,
  ثلاث: 3, ثلاثه: 3, تلاث: 3, تلاته: 3, تلات: 3,
  اربع: 4, اربعه: 4, ربعه: 4,
  خمس: 5, خمسه: 5,
  ست: 6, سته: 6, ستت: 6,
  سبع: 7, سبعه: 7,
  ثمان: 8, ثماني: 8, ثمانيه: 8, تمن: 8, تمنيه: 8,
  تسع: 9, تسعه: 9,
  عشر: 10, عشره: 10,
  حضاش: 11, طناش: 12, تلطاش: 13, ربعطاش: 14, خمسطاش: 15, سطاش: 16, سبعطاش: 17, تمنطاش: 18, تسعطاش: 19,
  عشرين: 20, عشرون: 20,
};
const NUM = `(?:\\d+|${Object.keys(ONES).sort((a, b) => b.length - a.length).join('|')})`;
// «ثلاث عشرة», «خمسة عشر»: the teens
const TEEN = new RegExp(`(^| )(${NUM}) عشر(?:ه)?(?= |$)`, 'g');
const value = (w: string) => (/^\d+$/.test(w) ? Number(w) : ONES[w]);

/** Digits kept (normalizeArabic drops them, as ayah numbers), Darija «د» joined to its noun («دالآيات»), the teens one
 *  number. */
function prepare(said: string): string {
  const latin = said
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\d+/g, (n) => ' q' + [...n].map((d) => 'abcdefghij'[Number(d)]).join('') + ' ');
  return normalizeArabic(latin)
    .replace(/q([a-j]+)/g, (_, l: string) => [...l].map((c) => 'abcdefghij'.indexOf(c)).join(''))
    .replace(/[،,.؟?!:;«»"]/g, ' ')
    .replace(/(^| )د ?ال/g, '$1ال')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(TEEN, (_, pre, n) => `${pre}${((value(n) ?? 0) % 10) + 10}`);
}

const AYAT = '(?:ال)?(?:ايات|ايه|ايا)';
const TIMES = '(?:ال)?(?:مرات|مره|خطرات|خطره|مرار)';

/** The request in his words. */
export function asked(said: string): Asked {
  const t = prepare(said);
  const out: Asked = {};
  const count = new RegExp(`(?:^| )(?:ال)?(${NUM}) ${AYAT}(?= |$)`, 'g');
  const counts = [...t.matchAll(count)].map((m) => value(m[1])).filter((n): n is number => !!n);
  if (/(^| )(ايتين|ايتان|الايتين)( |$)/.test(t)) counts.push(2);
  const after = t.match(new RegExp(`(?:^| )الايات (?:ال)?(${NUM})(?= |$)`)); // «الآيات الثلاث»
  if (after && value(after[1])) counts.push(value(after[1]));
  if (counts.length) out.ayat = counts[0];
  const times = t.match(new RegExp(`(?:^| )(${NUM}) ${TIMES}(?= |$)`));
  if (times && value(times[1])) out.times = value(times[1]);
  else if (/(^| )(مرتين|مرتان|جوج مرات)( |$)/.test(t)) out.times = 2;
  // steps: the same count said twice («ثلاث آيات ثلاث آيات», «ثلاثا ثلاثا»), or «في كل مرة»
  const twice = t.match(new RegExp(`(?:^| )(${NUM})(?:ا)? (?:${AYAT} )?\\1(?:ا)?(?= |$)`));
  if (/(^| )ايه (ب)?ايه( |$)/.test(t)) out.chunk = 1;
  else if (twice && value(twice[1])) out.chunk = value(twice[1]);
  else if (out.ayat && /(في |ف)?كل (مره|خطره|مقطع|تشغيل|نوبه)/.test(t)) out.chunk = out.ayat;
  if (out.chunk && !out.ayat) out.ayat = out.chunk;
  out.talqin = /(^| )(حفظني|احفظني|حفظلي|تحفظني|تحفظاني|تحفظوني|حفظوني|لقني|لقنني|نحفظ|احفظ|اتبعك|نتبعك)( |$)|(^| )(اريد|بغيت|نبغي|ابغي) (ان )?(احفظ|نحفظ)/.test(t) || undefined;
  // «وليس التي بعدها», «لا، ليست التالية»: said to refuse the next one, not to ask for it (11-09 23:09: after Taha 72
  // played for «التي تشبهها», «…وليس التي بعدها» got 73). Not a bare «لا»: «لا، التي بعدها» asks for it.
  const NEXT = '(التاليه|التالي|الموالية|الموالي|المواليه|الموالييه|بعدها|زيد|زد)';
  const refused = new RegExp(`(^| )(و|ف)?(ليس|ليست|ماشي|مش|غير) ((ال)?(تي|لي|اللي|التي) )?(من )?${NEXT}( |$)`).test(t);
  if (!refused && new RegExp(`(^| )${NEXT}( |$)`).test(t)) out.next = true;
  if (/(^| )(قبلها|السابقه|السابق|اللي قبل|التي قبل)( |$)/.test(t) && !out.next) out.prev = true;
  if (/(^| )(تشبهها|تشبهه|تشبه|يشبهها|شبيهتها|الشبيهه|المشابهه|المتشابهه|متشابهتها|نظيرتها|نظيرها|مثيلتها|تقابلها|مقابلها)( |$)/.test(t)) out.similar = true;
  if (/(اول|بدايه|اللول) (ال)?صفحه|(ال)?صفحه (من )?(اولها|بدايتها|اللول|الاول)/.test(t)) out.page = true;
  if (/(^| )(يكفي|حسبك|صافي|باراكا|باركه|بركا|توقف|انتهيت|سالينا)( |$)/.test(t)) out.stop = true;
  for (const k of Object.keys(out) as (keyof Asked)[]) if (out[k] === undefined) delete out[k];
  return out;
}

/** play_recitation's place arguments (prompt.ts), as far as the count goes. */
export interface PlaceArgs {
  surah?: number;
  from_ayah?: number;
  to_ayah?: number;
  from_words?: string;
  to_words?: string;
  from_word?: number;
  last_read?: boolean;
  times?: number;
}

/** What was played last: a surah's ayat from..to. */
export interface Played {
  s: number;
  from: number;
  to: number;
}

/**
 * The ayat he asked for, whatever the model filled in: «N آيات» are N ayat of the riwaya's count from the first one
 * (the basmala is none), «التالية» goes on after the last played with the same count, a lesson's step is its size;
 * «N مرات» is how many times. A phrase («من قوله…») or what he read last are left as they are. `fixed` says what
 * was changed, for the session's events.
 */
export function askedRange(args: PlaceArgs, want: Asked, last: Played | null, ayahCount: (s: number) => number, surahNow?: number): { args: PlaceArgs; times: number; fixed: string[] } {
  const out: PlaceArgs = { ...args };
  const fixed: string[] = [];
  const times = Math.min(10, Math.max(1, Math.round(Number(args.times) || want.times || 1)));
  if (times !== (Number(args.times) || 1)) fixed.push(`times ${Number(args.times) || 1}→${times}`);
  const phrase = String(args.from_words ?? '').trim() || String(args.to_words ?? '').trim() || Number(args.from_word) > 1 || args.last_read === true;
  if (phrase) return { args: out, times, fixed };
  const s = Number(args.surah) || surahNow || 0;
  let from = Number(args.from_ayah) || 0;
  let n = 0;
  if (want.next && last && (!Number(args.surah) || Number(args.surah) === last.s)) {
    n = want.chunk ?? want.ayat ?? last.to - last.from + 1;
    from = last.to + 1;
    out.surah = last.s;
  } else if (want.prev && last && last.from > 1 && (!Number(args.surah) || Number(args.surah) === last.s)) {
    n = want.chunk ?? want.ayat ?? last.to - last.from + 1;
    from = Math.max(1, last.from - n);
    n = Math.min(n, last.from - from);
    out.surah = last.s;
  } else if (want.chunk || want.ayat) {
    n = (want.chunk ?? want.ayat)!;
    from ||= 1;
  } else return { args: out, times, fixed };
  const count = ayahCount(Number(out.surah) || s);
  if (!count || from > count) return { args: out, times, fixed };
  const to = Math.min(count, from + n - 1);
  if (from !== (Number(args.from_ayah) || 0) || to !== (Number(args.to_ayah) || 0)) fixed.push(`ayat ${args.from_ayah ?? '-'}–${args.to_ayah ?? '-'}→${from}–${to}`);
  out.from_ayah = from;
  out.to_ayah = to;
  return { args: out, times, fixed };
}
