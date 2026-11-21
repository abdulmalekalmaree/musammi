// The passage he said he would recite, read from his own words: «سأقرأ من الآية الأولى إلى الآية العاشرة», «سأقرأ خمس
// آيات», «غادي نقرا حتى للآية 20». The prompt and the skill tell the teacher «إذا أتممتُ السورة أو المقطع الذي ذكرته
// فبارك لي»; on the mushaf page praise said while he recites on is not played (session.ts praiseOverRecitation), and
// the end of a passage he named was muted with the rest (the second review of 2026-11-21, S3). Pure.
import { normalizeArabic } from '../utils/arabic';
import { asked } from './requests';

/** `to`: the ayah it ends at; `count`: how many ayat, from `from` or from where he starts; `from`: its first ayah. */
export interface Passage {
  to?: number;
  count?: number;
  from?: number;
}

// He announces his own recitation. A bare «اقرأ» / «اتلُ» is a request to the teacher (the transcript's hamza does not
// tell «أَقرأ» from «اِقرأ»), so the verb must carry its «س», a word of wish before it, or be one only he can mean.
const MINE = /(^| )(ساقرا|ساتلو|ساسمع|ساعرض|ساراجع|ساستظهر|سنقرا|سوف (اقرا|اتلو)|(اريد|ابغي|بغيت|نبغي|غادي|غاد|دعني|خليني|انا) (ان )?(اقرا|اتلو|اسمع|اراجع|اعرض|استظهر|نقرا|نراجع|نسمع)|غنقرا|غنراجع|(اسمع|اعرض|استظهر) عليك)( |$)/;

const ONES: Record<string, number> = {
  واحد: 1, واحده: 1, اولي: 1, اول: 1, حاديه: 1, حادي: 1, احدي: 1, احد: 1,
  اثنين: 2, اثنان: 2, اثنتين: 2, اثنتان: 2, اثنتي: 2, اثني: 2, ثانيه: 2, ثاني: 2,
  ثلاث: 3, ثلاثه: 3, ثالثه: 3, ثالث: 3, اربع: 4, اربعه: 4, رابعه: 4, رابع: 4, خمس: 5, خمسه: 5, خامسه: 5, خامس: 5,
  ست: 6, سته: 6, سادسه: 6, سادس: 6, سبع: 7, سبعه: 7, سابعه: 7, سابع: 7, ثمان: 8, ثماني: 8, ثمانيه: 8, ثامنه: 8, ثامن: 8,
  تسع: 9, تسعه: 9, تاسعه: 9, تاسع: 9, عشر: 10, عشره: 10, عاشره: 10, عاشر: 10,
  عشرين: 20, عشرون: 20, ثلاثين: 30, ثلاثون: 30, اربعين: 40, اربعون: 40, خمسين: 50, خمسون: 50, ستين: 60, ستون: 60,
  سبعين: 70, سبعون: 70, ثمانين: 80, ثمانون: 80, تسعين: 90, تسعون: 90, مائه: 100, مئه: 100, ميه: 100, مائتين: 200, مئتين: 200, مائتان: 200, مئتان: 200,
};

/** The number at the head of `words` (figures, or number words in a row: «الخامسة والعشرين», «مئة وعشر»), NaN: none. */
function numberAt(words: string[]): number {
  if (/^\d+$/.test(words[0] ?? '')) return Number(words[0]);
  let sum = 0, any = false;
  for (const w of words) {
    const v = ONES[w.replace(/^و/, '').replace(/^ال/, '')];
    if (!v) break;
    [sum, any] = [sum + v, true];
  }
  return any ? sum : NaN;
}

/** What he said names a passage of his own recitation: where it ends, or how long it is. null: it names none. */
export function namedPassage(said: string): Passage | null {
  // (figures kept: normalizeArabic drops them)
  const t = normalizeArabic(said.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\d+/g, (n) => ` q${[...n].map((d) => 'abcdefghij'[Number(d)]).join('')} `))
    .replace(/q([a-j]+)/g, (_, l: string) => [...l].map((c) => 'abcdefghij'.indexOf(c)).join(''))
    .replace(/[،,.؟?!:;«»"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!MINE.test(t)) return null;
  const ws = t.split(' ');
  const out: Passage = {};
  for (let i = 0; i < ws.length; i++) {
    // «من الآية N», «إلى الآية N», «حتى الآية N», «لغاية الآية N», «إلى N» after a «من الآية …»
    const ayah = /^(ال|ل|لل)?ايه$/.test(ws[i + 1] ?? '') ? 2 : 0;
    const skip = ayah + (ws[i + ayah] === 'رقم' ? 1 : 0);
    if (ws[i] === 'من' && ayah) {
      const n = numberAt(ws.slice(i + skip));
      if (n >= 1) out.from = n;
    } else if (/^(الي|حتي|لغايه|لحد)$/.test(ws[i]) && (ayah || out.from !== undefined)) {
      const n = numberAt(ws.slice(i + (skip || 1)));
      if (n >= 1) out.to = n;
    }
  }
  if (out.to === undefined) {
    const n = asked(said).ayat; // «خمس آيات», «آيتين»
    if (n) out.count = n;
  }
  if (out.to !== undefined && out.from !== undefined && out.to < out.from) return null;
  return out.to !== undefined || out.count !== undefined ? out : null;
}

/** The last ayah of the passage, given the ayah he began it at (a count runs from its `from`, else from there). */
export function passageEnd(p: Passage, began: number | undefined): number | undefined {
  if (p.to !== undefined) return p.to;
  const from = p.from ?? began;
  return p.count !== undefined && from !== undefined ? from + p.count - 1 : undefined;
}
