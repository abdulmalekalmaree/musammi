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
  part?: Part; // «الحزب», «نصف الحزب», «ربع الحزب», «الثمن» / «التمن» (user 2026-11-09: «حفظني ربع الحزب», «اقرأ الحزب 5»)
  hizb?: number; // «الحزب 5», «الحزب الخامس», «حزب خمسة», «الحزب الخامس والعشرين»: which hizb (1–60)
  whole?: boolean; // «سورة الملك كلها», «السورة كاملة», «… إلى الأخير», «حتى آخرها»: to the surah's last ayah
}

/** A part of the mushaf in the Maghribi division: 60 ahzab, each of 2 halves, 4 quarters, 8 athman. */
export type Part = 'hizb' | 'nisf' | 'rub' | 'thumn';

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

// ordinals (normalized), for «الحزب الخامس», «الحزب الحادي عشر», «الحزب الخامس والعشرين»
const ORD: Record<string, number> = {
  اول: 1, الاول: 1, حادي: 1, الحادي: 1, ثاني: 2, الثاني: 2, ثالث: 3, الثالث: 3, رابع: 4, الرابع: 4, خامس: 5, الخامس: 5,
  سادس: 6, السادس: 6, سابع: 7, السابع: 7, ثامن: 8, الثامن: 8, تاسع: 9, التاسع: 9, عاشر: 10, العاشر: 10,
};
const TENS: Record<string, number> = { عشرين: 20, عشرون: 20, ثلاثين: 30, ثلاثون: 30, اربعين: 40, اربعون: 40, خمسين: 50, خمسون: 50, ستين: 60, ستون: 60 };
const ORDS = Object.keys(ORD).sort((a, b) => b.length - a.length).join('|');
const TENS_RE = Object.keys(TENS).join('|');
const HIZB_NO = new RegExp(`(?:^| )(?:ال)?حزب (?:رقم )?(${NUM}|${ORDS}|(?:ال)?(?:${TENS_RE}))(?: (عشر)(?:ه)?)?(?: و(?:ال)?(${TENS_RE}))?(?= |$)(?! (?:ال)?(?:ايات|ايه|ايا|مرات|مره|خطرات))`); // «ربع الحزب ثلاث آيات…»: a count

/** «الحزب 5», «الحزب الخامس والعشرين», «حزب ستين»: the hizb's number, if one was said. */
function hizbNumber(t: string): number | undefined {
  const m = t.match(HIZB_NO);
  if (!m) return undefined;
  const w = m[1].replace(/^ال(?=(عشر|ثلاث|اربع|خمس|ست)(ين|ون)$)/, '');
  const n = (/^\d+$/.test(w) ? Number(w) : ONES[w] ?? ORD[w] ?? TENS[w] ?? 0) + (m[2] ? 10 : 0) + (m[3] ? TENS[m[3]] : 0);
  return n >= 1 && n <= 60 ? n : undefined;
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
  out.talqin = /(^| )(حفظني|احفظني|حفظلي|تحفظني|تحفظاني|تحفظوني|حفظوني|لقني|لقنني|نحفظ|احفظ|اتبعك|نتبعك)( |$)|(^| )(اريد|بغيت|نبغي|ابغي) (ان )?(احفظ|نحفظ)/.test(t) || undefined;
  // «آية آية» is a lesson's step of one ayah with a talqin word («حفّظني آية آية»); said of a playback (no talqin word)
  // it means one after the other, all of them (12-14 23:21 at 164 s: «واذهب مع السورة كلها آية آية إلى الأخير», the model asked
  // 1–34, the app cut it to 1–1; S3 point 5)
  // (a talqin word keeps the one-ayah step even with «كلها»: «حفّظني السورة كلها آية آية» is the whole surah one ayah at
  // a time, not as one step; RV 12-15 #7)
  if (/(^| )ايه (ب)?ايه( |$)/.test(t)) {
    if (out.talqin) out.chunk = 1;
  } else if (twice && value(twice[1])) out.chunk = value(twice[1]);
  else if (out.ayat && /(في |ف)?كل (مره|خطره|مقطع|تشغيل|نوبه)/.test(t)) out.chunk = out.ayat;
  if (out.chunk && !out.ayat) out.ayat = out.chunk;
  // «وليس التي بعدها», «لا، ليست التالية»: said to refuse the next one, not to ask for it (11-09 23:09: after Taha 72
  // played for «التي تشبهها», «…وليس التي بعدها» got 73). Not a bare «لا»: «لا، التي بعدها» asks for it.
  const NEXT = '(التاليه|التالي|التاليتين|التاليات|الموالية|الموالي|المواليه|الموالييه|المواليتين|المواليات|بعدها|زيد|زد)';
  const refused = new RegExp(`(^| )(و|ف)?(ليس|ليست|ماشي|مش|غير) ((ال)?(تي|لي|اللي|التي) )?(من )?${NEXT}( |$)`).test(t);
  if (!refused && new RegExp(`(^| )${NEXT}( |$)`).test(t)) out.next = true;
  if (/(^| )(قبلها|السابقه|السابق|اللي قبل|التي قبل)( |$)/.test(t) && !out.next) out.prev = true;
  if (/(^| )(تشبهها|تشبهه|تشبه|يشبهها|شبيهتها|الشبيهه|المشابهه|المتشابهه|متشابهتها|نظيرتها|نظيرها|مثيلتها|تقابلها|مقابلها)( |$)/.test(t)) out.similar = true;
  if (/(اول|بدايه|اللول) (ال)?صفحه|(ال)?صفحه (من )?(اولها|بدايتها|اللول|الاول)/.test(t)) out.page = true;
  if (/(^| )(يكفي|حسبك|صافي|باراكا|باركه|بركا|توقف|انتهيت|سالينا)( |$)/.test(t)) out.stop = true;
  // the parts of a hizb: «ثمن الحزب», «التمن» (Darija), «ربع الحزب», «الربع», «نصف الحزب», «النص د الحزب»; «الحزب» alone
  if (/(^| )(ال)?(ثمن|تمن) (ال)?حزب|(^| )(الثمن|التمن)( |$)/.test(t)) out.part = 'thumn';
  else if (/(^| )(ال)?ربع (ال)?حزب|(^| )الربع( |$)/.test(t)) out.part = 'rub';
  else if (/(^| )(ال)?(نصف|نص) (ال)?حزب/.test(t)) out.part = 'nisf';
  else if (/(^| )(ال)?حزب( |$)/.test(t)) out.part = 'hizb';
  if (out.part) out.hizb = hizbNumber(t);
  // the whole surah: a surah named and «كلها», «كاملة», «إلى الأخير», «حتى آخرها» (L1 12-15: «شغّل سورة الملك كلها آية آية إلى
  // الأخير», the model left to_ayah out and 67:1 alone played). Not a part of a hizb, a page or a lesson («حفّظني السورة كلها»)
  if (/(^| )(ال)?سوره( |$)/.test(t) && !out.part && !out.page && !out.talqin && (/(^| )(كلها|كامله|كاملا|بكاملها|باكملها)( |$)/.test(t) || /(^| )(الي|حتي) (الاخير|اخرها|النهايه|نهايتها|اللخر|للخر)( |$)|(^| )(الي|حتي) (اخر|نهايه) (ال)?سوره( |$)|(^| )(للاخر|للاخير|لللخر)( |$)/.test(t))) out.whole = true;
  for (const k of Object.keys(out) as (keyof Asked)[]) if (out[k] === undefined) delete out[k];
  return out;
}

/** Did he ask to see an ayah («أرني الآية», «أين هي؟», «وريني», «اعرضها», «أظهر الكتابة»)? show_ayah runs only then
 *  (12-05 03:21: he recited 4:166 and the model put its card on the screen 13 s in, unasked). */
export function askedToSee(said: string): boolean {
  const t = prepare(said);
  // not the Quran's own words, or reciting them would ask: «أرنا» (2:128), «أين» (6:22), «أعرض» (7:199), «اكتب لنا»
  // (7:156), «أرى» (8:48), «وري» (7:20 «ما وۥري»), «صورة» (82:8); «أرني» is the Quran's too («رب أرني كيف» 2:260,
  // «رب أرني أنظر» 7:143): it counts only when a word follows that is not «كيف» or «أنظر», and not after «رب»
  // (W5 12-05: the first version let a card through on 2:260 and 7:143; test/show_asked.ts scans every riwaya)
  // a request not to see, or to close or hide («ما بغيتش نشوف الآية», «لا أريد أن أرى», «أغلق المصحف», «خبي الكتابة»;
  // Codex 12-05): no
  if (/(^| )(و|ف)?(بغيتش|بغيناش|نشوفش|تورينيش|توريش|تعرضش|تظهرش|تكتبش|تفتحش|تحلش|بلاش|ماشي|اغلق|اغلقه|اغلقها|اقفل|اقفله|اقفلها|سد|سكر|سكره|سكرها|خبي|خبيه|خبيها|اخف|اخفي|اخفها|اخفيها|حيد|حيدها|غطي)( |$)|(^| )(لا|ما|لست|مش) (اريد|نريد|بغيت|حاب|حابب|تعرض|تعرضها|تظهر|تظهرها|تكتب|تكتبها|توريني|تفتح|اري|نري|نشوف)( |$)/.test(t)) return false;
  if (/(^| )(?<!رب )(و|ف)?(ارني|اريني) (?!كيف|انظر)[^ ]/.test(t)) return true;
  return /(^| )(و|ف)?(ارنيها|ارينيها|وريني|وريلي|ورينا|ورني|وريها|فين|وين|اظهر|اظهرها|اظهري|اعرضها|اعرضلي|اعرضيها|اكتبها|اكتبلي|نشوف|نشوفها|شوف|اشوف|اراها|الصفحه|المصحف|رؤيه|رويه|طلعلي)( |$)|(^| )(و|ف)?اين (هي|الايه|هو|هذه|هاد|انا|وصلت|وصلنا|نحن|كنت|كنا)( |$)|(^| )(و|ف)?(وري|اعرض|اكتب|كتب|اري|نري|طلع|عطيني|اعطني) (لي|ليا|الايه|الصفحه|الكتابه|النص|هاد|هذه)( |$)/.test(t);
}

/** Did he ask to hear a recitation («اقرأ لي…», «شغّل…», «أسمعني…», «حفّظني…», «التالية», «أعدها», «هات سورة…», «قرا ليا…»,
 *  «زيد», «واصل», a bare yes to the teacher's offer)? play_recitation runs only then: about 20 of its 103 calls in his
 *  sessions came while he recited with nothing asked (W5 12-05 §3; 11-21 702 s, he objected «أنت قرأت ما قرأته أنا»;
 *  11-27 14:11, «ألف لام را» → 15:1 played over him). Not the Quran's own words, as for askedToSee: «اقرأ باسم ربك»
 *  (96:1), «اقرأ وربك» (96:3), «اقرأ كتابك» (17:14), «واتل عليهم» / «أتل ما حرم» / «اتل ما أوحي», «ورتل القرآن» (73:4),
 *  «في شغل» (36:55), «أسمع وأرى» (20:46), «أو زد عليه» (73:4), «زيد منها» (33:37), «ربنا افتح» (7:89), «مرة أخرى» (20:37), «قالوا نعم» (test/play_asked.ts scans
 *  every ayah of the 8 riwayat). */
export function askedToPlay(said: string): boolean {
  const t = prepare(said);
  if (!t) return false;
  // a bare yes, the whole stretch (the teacher offered to play: «أشغّلها لك؟» «نعم»)
  if (/^((و)?(نعم|اجل|بلي|ايه|اييه|اه|واخا|يلا|هيا|اوك|اوكي|ok|okay|تفضل|تمام|طيب|موافق|عافاك|من فضلك|لو سمحت|يا شيخ|شغلها)( |$)){1,4}$/i.test(t)) return true;
  // «بعدها», «التالية» alone, or the ayah after / before
  if (/^(و|ف)?(بعدها|التاليه|التالي|المواليه|الموالي|السابقه|قبلها|الاخري)$/.test(t)) return true;
  const P = '(?:^| )(?:و|ف)?';
  const E = '(?= |$)';
  const has = (re: string) => new RegExp(re).test(t);
  // to read, recite, play, make him hear (not the Quran's own phrases with these verbs)
  // (not «أقرأ» of his own: «ماذا أقرأ؟», «أريد أن أقرأ من الآية…», «هل أقرأ؟»; 11-27 20:57)
  if (has(`(?<!(?:^| )(?:ماذا|لماذا|بماذا|ان|هل|انا|كي|لكي|حتي|اين|ما|اش|شنو|واش|راني|غادي|غا|باش|نعم))${P}اقرا(?! (?:باسم|وربك|كتابك)${E})${E}`)) return true;
  if (has(`(?:^| )(?:اقراها|اقراه|اقرالي|اقراهالي|اقرئني|اقريني|اقرئي|اقرئيها|اقريها|قراها|قرالي|قراليا|قريها|اتلها|اتلوها لي)${E}`)) return true;
  if (has(`(?:^| )(?:قرا|قري|اقرئ|اتل|اتلو|رتل|شغل|سمع|عاود|اعد|عيد|كرر|دير|عطي|اعط|هات) (?:لي|ليا|لنا|علينا|عليا)${E}`)) return true;
  if (has(`(?:^| )(?:اتل|رتل)(?! (?:عليهم|عليك|ما|القران ترتيلا)${E})${E}`)) return true;
  if (has(`(?:^| )(?<!في )(?:و|ف)?(?:شغل|شغلها|شغله|شغلي|شغلني|شغليني|شغلنا|شغلو|شغليها|شغلهالي|شغلهم|تشغل|تشغلها|تشغلي|تشغيل|التشغيل|تشاغل|شغال)${E}`)) return true;
  if (has(`${P}(?:اسمعني|سمعني|اسمعنيها|سمعنيها|سمعيني|اسمعيني|اسمعنا|سمعها|اسمعها|نسمعها|سماع|تسمعني|تسمعنا)${E}`)) return true;
  if (has(`(?:^| )اسمع(?! (?:واري|واريا|بهم)${E})${E}`)) return true;
  if (has(`${P}(?:حفظني|احفظني|حفظلي|تحفظني|تحفظاني|تحفظوني|حفظوني|لقني|لقنني|لقنها)${E}`)) return true;
  if (has(`(?:^| )(?:اريد|نريد|بغيت|بغينا|نبغي|ابغي|حاب|حابب|بدي|خليني|خلينا|ودي) (?:ان |باش )?(?:احفظ|نحفظ|اسمع|نسمع|نتبع|اتبع|تقرا|تشغل|تسمعني|اسمعها|نسمعها|تقراها|تقرالي)${E}`)) return true;
  // again: «أعدها», «عاود», «مرة ثانية» (not «أعد» alone: the teacher's word, and his «أعدّ الله»), «كرر»
  if (has(`${P}(?:اعدها|اعده|اعيدها|عيدها|عاود|عاودها|عاوده|عاودلي|كرر|كررها|كرره)${E}`)) return true;
  if (has(`(?:^| )(?:اعد|اعيد|عاود) (?:الايه|الايات|القراءه|قراءه|قرائتها|قراتها|التشغيل|السماع|المقطع|من)${E}`)) return true;
  if (has(`(?:^| )مره (?:ثانيه|تانيه|اخري عافاك|اخري من فضلك)${E}|(?:^| )(?:تاني|عوتاني)$`)) return true;
  // more, on: «زيد», «زد», «أكمل», «كمّل», «واصل», «تابع»
  if (has(`${P}(?:زيد(?! منها${E})|زد(?! عليه${E})|زيدني|زيدنا|اكمل|كمل|كملها|كملي|واصل|تابع)${E}`)) return true;
  // give, bring: «هات سورة البقرة», «أعطني الآية وأنا أتبعك», «عطيني»
  if (has(`${P}(?:هات|هاتها|هاتي|عطيني|اعطني|اعطيني)${E}`)) return true;
  // the next / the one before, the counterpart
  if (has(`(?:^| )(?:ال)?(?:تي|لي|اللي|الذي|ما) (?:من )?(?:بعدها|قبلها|بعده|قبله)${E}|(?:^| )(?:الايه|الايات) (?:التاليه|المواليه|السابقه|الاخري)${E}|(?:^| )(?:التاليه|المواليه|تشبهها|نظيرتها)${E}`)) return true;
  // the reciter, how it is read: «شغّل القارئ», «كيف تُقرأ»
  if (has(`${P}(?:القارئ|القاري|قارئا|قاريا|القارئات|القارئين|تلاوه)${E}|(?:^| )كيف (?:تقرا|تقراها|يقرا|يقراها|اقرا|اقراها|نقرا|نقراها|تتلي)${E}`)) return true;
  // (not «افتح»: the fath is the app's own, the recorded words to the next stop, prompt.ts; a play_recitation on it played
  // the whole ayah over it, 11-25 22:38 29:1, 11-27 23:08 32:1)
  return false;
}

/** «شغّل الآية التي فيها «إنما يخشى»», «الآيات اللي فيها…», «من بدايتها», «من بداية الآية» (owner 12-08 12:15, 02:43-04:00:
 *  «لا لا، ليس هذه… من بدايتها، من بدايتها… من بداية الآية»): he asks for an ayah by words inside it, to be played from
 *  its head. `phrase`: the words after «فيها» as he said them (the model's from_words when it passed none: 12-17-23 at
 *  77 s it called from_ayah 28 in the surah open, 39:28, the words are 35:28's); `head`: play from the ayah's first word.
 *  null: neither. */
export function ayahWith(said: string): { phrase?: string; head: true } | null {
  const t = prepare(said);
  const HEAD = '(?:من )?(?:بدايتها|اولها|بدايه الايه|اول الايه|راس الايه|بدايه الايات|اول الايات)';
  const m = t.match(new RegExp(`(?:^| )(?:(?:ال)?(?:ايه|ايات) )?(?:التي|اللي|الذي|اللتي|لي) (?:فيها|فيه|فيهم) (.+)$`));
  if (m) {
    // (not the surah named after them: «… في سورة فاطر»; the model passes that surah)
    const phrase = m[1].replace(/ (في|من) (ال)?سوره .*$/, '').replace(new RegExp(`( ${HEAD}| من فضلك| عافاك| لو سمحت| يا شيخ)+$`), '').trim();
    return phrase.length >= 3 ? { phrase, head: true } : { head: true };
  }
  // «من بدايتها» of an ayah, not of a surah or a page («اقرأ سورة يس من بدايتها», «الصفحة من أولها»)
  if (new RegExp(`(?:^| )(?:من )(?:بدايتها|اولها|بدايه الايه|اول الايه|راس الايه)(?= |$)`).test(t) && !/(^| )(ال)?(سوره|صفحه|حزب|ثمن|ربع|جزء)( |$)/.test(t)) return { head: true };
  return null;
}

// a request verb alone, as a transcription can make one up from a word of recitation (e-kou-067-wrongw, W17's live run
// c.1 at 26 s: «طباقا» written «اقرأ», 42 s of the recorded mushaf played over him); with the pronoun too
const PLAY_VERB = /^(و|ف)?(اقرا|اقراها|اقراه|قرا|اتل|اتلو|رتل|شغل|شغلها|شغله|تشغيل|زيد|زد|زيدني|اكمل|كمل|كملها|واصل|تابع|هات|هاتها|اسمع|اسمعني|سمعني|اسمعها|سمعها|عاود|عاودها|كرر|كررها|تاني)$/;
// what makes it a fuller request when it follows the verb: for whom, what, where, how many
const PLAY_OBJECT = /^(هذه|هذا|هاد|هادي|هادو|القران|ما|لي|ليا|لنا|علينا|عليا|الايه|الايات|ايه|ايات|الايتين|ايتين|سوره|السوره|من|الصفحه|صفحه|الحزب|حزب|الثمن|التمن|الربع|نصف|النص|مره|مرات|التاليه|المواليه|التالي|الموالي|بعدها|قبلها|السابقه|القارئ|القاري|المقطع|الجزء|جزء|اول|من فضلك|عافاك|فضلك|\d+)$/;

/** His request to hear is only a request verb or two («اقرأ», «شغّل», «زيد», «اقرأ اقرأ»), nothing for whom, what or
 *  where after it («اقرأ لي», «اقرأ الآية», «شغّل سورة…», «زيد آيتين» are fuller), and no other request among the rest
 *  of the stretch's words. While he recites such a stretch is not enough to play (session.ts playMidRecitation). */
export function thinPlayRequest(said: string): boolean {
  const ws = prepare(said).split(' ').filter(Boolean);
  const verbs = ws.flatMap((w, i) => (PLAY_VERB.test(w) ? [i] : []));
  if (!verbs.length || verbs.length > 2) return false;
  if (verbs.some((i) => i + 1 < ws.length && (PLAY_OBJECT.test(ws[i + 1]) || ONES[ws[i + 1]] !== undefined))) return false;
  const rest = ws.filter((_, i) => !verbs.includes(i)).join(' ');
  if (/(^| )(ال)?سوره( |$)/.test(rest)) return false; // («اقرأ ما تيسر من وسط سورة البقرة»)
  return !askedToPlay(rest) && Object.keys(asked(rest)).length === 0;
}

/** play_recitation's place arguments (prompt.ts), as far as the count goes. */
export interface PlaceArgs {
  surah?: number;
  from_ayah?: number;
  to_ayah?: number;
  from_words?: string;
  to_words?: string;
  from_word?: number;
  to_word?: number; // 1-based, inclusive: a part that ends inside an ayah (the app's, not the model's)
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
 * (the basmala is none), «التالية» goes on after the last played with the same count (nothing played yet: `here`,
 * the ayah after his place, when the model named one farther than a step from it), a lesson's step is its size;
 * «N مرات» is how many times. A phrase («من قوله…») or what he read last are left as they are. `fixed` says what
 * was changed, for the session's events.
 */
export function askedRange(args: PlaceArgs, want: Asked, last: Played | null, ayahCount: (s: number) => number, surahNow?: number, here?: { s: number; a: number }): { args: PlaceArgs; times: number; fixed: string[] } {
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
  } else if (want.next && !last && here && (!Number(args.surah) || Number(args.surah) === here.s) && !(from && Math.abs(from - here.a) <= 1)) {
    // nothing played yet: the ayah after his place (`here`), not a far one the model picked (12-10 16:18 at 225 s:
    // «اقرأ الآية التالية.» played 40:46 while he was near 40:35; V1 #24). The model's pick next to it stays (whether
    // «the next» is the one he is in or the one after it is his to say: s1241f, at the head of 26:70, got 71)
    n = want.chunk ?? want.ayat ?? 1;
    from = here.a;
    out.surah = here.s;
  } else if (want.prev && last && last.from > 1 && (!Number(args.surah) || Number(args.surah) === last.s)) {
    n = want.chunk ?? want.ayat ?? last.to - last.from + 1;
    from = Math.max(1, last.from - n);
    n = Math.min(n, last.from - from);
    out.surah = last.s;
  } else if (want.chunk || want.ayat) {
    n = (want.chunk ?? want.ayat)!;
    from ||= 1;
  } else if (want.whole && !Number(args.to_ayah) && s) {
    // the whole surah, and the model left its end out (one ayah would play): to its last ayah. An end it gave stays (a
    // count past this riwaya's is mapped after: session.ts)
    n = Infinity;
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

/** «أكمل», «واصل», «تابع», «كمّل», «استمر», «زيد»: go on from where it stopped. */
const GO_ON = /(^| )(و|ف)?(اكمل|كمل|واصل|تابع|استمر|زيد|زد)( |$)/;

/**
 * play_recitation(last_read) when he has read nothing yet in this session (R7 12-15; three requests refused «nothing read
 * yet» at a session's start: 12-10 01:56 «اقرأ الآية التالية», 12-14 17:18 «اقرأ», 12-14 23:21 «أكمل أكمل أكمل التلاوة»
 * after Luqman 1–3 played). Asked to go on («التالية», «أكمل», «واصل»…) after something played in this session: the
 * ayat after it, the same count (askedRange's «التالية»). Else his last saved place (where the last session stopped,
 * as the app keeps it, `read` = his last run there): that run, or with «التالية»/«أكمل» the ayah after it. null: none.
 */
export function unreadPlay(said: string, played: Played | null, saved: { s: number; a: number; w: number; read?: { from: number; to: number } } | null,
  ayahCount: (s: number) => number): (Played & { why: 'played' | 'saved' }) | null {
  const want = asked(said);
  const goOn = !!want.next || GO_ON.test(prepare(said));
  if (goOn && played) {
    const count = ayahCount(played.s);
    const from = played.to + 1;
    if (!count || from > count) return null; // (the surah ended: nothing after it here)
    const n = want.chunk ?? want.ayat ?? played.to - played.from + 1;
    return { s: played.s, from, to: Math.min(count, from + n - 1), why: 'played' };
  }
  if (!saved || !ayahCount(saved.s)) return null;
  // as resume(): w = 0 is the end of the ayah before
  const prev = saved.a > 1 ? saved.a - 1 : saved.a;
  const run = saved.read ?? { from: saved.w ? saved.a : prev, to: saved.w ? saved.a : prev };
  if (!goOn) return { s: saved.s, ...run, why: 'saved' };
  const count = ayahCount(saved.s);
  const from = run.to + 1;
  if (from > count) return null;
  return { s: saved.s, from, to: Math.min(count, from + (want.chunk ?? want.ayat ?? 1) - 1), why: 'saved' };
}

/** The athman of a riwaya's mushaf in order, each [surah, ayah, word] (word: the printed word it starts at, 1-based;
 *  client/public/riwayat/<key>/athman.json, scripts/build_athman.py). Hizb n starts at athman[8(n-1)]. */
export type Athman = [number, number, number][];
const PART_SIZE: Record<Part, number> = { hizb: 8, nisf: 4, rub: 2, thumn: 1 };
export const PART_NAME: Record<Part, string> = { hizb: 'الحزب', nisf: 'نصف الحزب', rub: 'ربع الحزب', thumn: 'ثمن الحزب' };

export interface PartRange {
  s: number;
  from_ayah: number;
  from_word?: number; // when it starts inside an ayah
  to_ayah: number;
  to_word?: number; // when it ends inside an ayah (the word before the next part's «۞»)
  hizb: number; // the hizb it is in, and its place there (1-based, in its own size: «الربع 3 من الحزب 5»)
  nth: number;
  rest?: { s: number; to_ayah: number; to_word?: number }[]; // the surahs after the first, when the part runs on
}

/**
 * The part he asked for, in the mushaf's own division (not the model's memory): hizb n (the first part of that size in
 * it, for «ربع الحزب الخامس»), else the one his place `at` is in, or with `next` the one after it. One surah is played
 * at a time (play_recitation): the part's surahs after the first are in `rest`. null: no data for this riwaya or no place.
 */
export function partRange(athman: Athman, part: Part, opts: { hizb?: number; at?: { s: number; a: number; w?: number }; next?: boolean }, ayahCount: (s: number) => number): PartRange | null {
  if (athman.length < 8) return null;
  const size = PART_SIZE[part];
  let base: number;
  if (opts.hizb) base = 8 * (opts.hizb - 1);
  else if (opts.at) {
    const { s, a } = opts.at, w = opts.at.w ?? 1;
    let u = 0;
    for (let i = 0; i < athman.length; i++) {
      const [ts, ta, tw] = athman[i];
      if (ts < s || (ts === s && (ta < a || (ta === a && tw <= w)))) u = i;
      else break;
    }
    base = Math.floor(u / size) * size + (opts.next ? size : 0);
  } else return null;
  if (base < 0 || base >= athman.length) return null;
  const [s, a, w] = athman[base];
  const end = athman[base + size];
  // where it ends: the word before the next part's start, or the last ayah before it (the mushaf's end: 114's last)
  let last: { s: number; a: number; w?: number };
  if (!end) last = { s: 114, a: ayahCount(114) };
  else if (end[2] > 1) last = { s: end[0], a: end[1], w: end[2] - 1 };
  else if (end[1] > 1) last = { s: end[0], a: end[1] - 1 };
  else last = { s: end[0] - 1, a: ayahCount(end[0] - 1) };
  const out: PartRange = { s, from_ayah: a, ...(w > 1 && { from_word: w }), to_ayah: last.s === s ? last.a : ayahCount(s), ...(last.s === s && last.w && { to_word: last.w }), hizb: Math.floor(base / 8) + 1, nth: (base % 8) / size + 1 };
  if (last.s > s) {
    out.rest = [];
    for (let k = s + 1; k <= last.s; k++) out.rest.push({ s: k, to_ayah: k === last.s ? last.a : ayahCount(k), ...(k === last.s && last.w && { to_word: last.w }) });
  }
  return out;
}
