// The teacher's `translation` tool: show a stored translation on the screen, or return its text for the teacher to
// read aloud in that language. Only the stored text, never the model's own translation: a language with no file is
// refused in words the teacher says on (11-01 study: with a stub that returned nothing, the teacher quoted a tafsir
// from nowhere). One ayah unless he named an end (audio.ts namesAnEnd); 20 at most a call (the connection hands over
// at 7.5–9 min); none in salat.
import { namesAnEnd } from '../live/audio';
import { ayahIdOf, hafsGroups, registerRiwaya, hafsMapLoaded, hafsRange } from './hafs';
import { citation, findTranslation, loadCatalog, type TranslationEntry } from './catalog';
import { translationOfAyat, voiceText } from './loader';
import { openTranslation, trState } from './store';
export { TRANSLATION_TOOL } from './declaration';

export const MAX_AYAT = 20;

export interface ToolContext {
  riwaya: string;
  toHafs: Record<string, number>;
  diffs?: Record<string, unknown>;
  surahs: { no: number; name_ar: string; ayah_count: number }[];
  current?: { s: number; a: number } | null; // his place
  praying: boolean;
  said: string; // what he asked in (the stretch the request came in)
  show?: (ayahId: number, key: string) => void; // opens the sheet (default: the store)
}

/**
 * The reading window: a translation was given to be read aloud, and the teacher's speech in that language is the
 * reading. It holds for the one generation that answers the tool's result: from the `read` result to that
 * generation's end, and no longer than the reading could last (11-01: 433 French words in 139 s, ~3 words a second,
 * and a margin). His next stretch, an interruption, a stop, a reconnect or a handover, salat, and the next translation
 * call end it before (session.ts calls endReading at each). Review M3, 2026-11-21: a bare timestamp of up to 4.7 min
 * let the model's English plan play over his recitation after he cut a reading, and a reply invented in Latin letters
 * after a refusal. One session runs at a time; its stop() ends it, so nothing of it reaches the next.
 */
let reading: { until: number; began: boolean } | null = null;
export const readingTranslation = (now = Date.now()): boolean => !!reading && now < reading.until;
/** The teacher's words came (its output transcript) while the window is open: the answering generation has begun. */
export const readingSpoke = (): void => void (reading && (reading.began = true));
/** A generation ended: when it was the reading (it had begun), the window closes. */
export const readingGenerationEnd = (): void => void (reading?.began && (reading = null));
/** His next stretch, an interruption, a stop, a reconnect, salat: the reading is over, whatever comes next is not it. */
export const endReading = (): void => void (reading = null);
// ~19 letters a second in French (2,600 in 139 s): 70 ms each with the margin; a CJK character is a syllable or two
const holdFor = (t: string) => 15000 + 70 * t.length + 180 * (t.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0);

/** Arabic names of the stored languages, for the refusal (so the teacher can say what there is). */
const available = (es: TranslationEntry[]) => es.map((e) => e.ar).join('، ');

export async function translationTool(args: Record<string, unknown>, ctx: ToolContext, lang: string | null = trState().lang): Promise<Record<string, unknown>> {
  endReading(); // a new call, whatever it answers: the reading before it is over (a refusal must not inherit its window)
  if (ctx.praying) return { error: 'لا ترجمة في الصلاة. اسكت.' };
  const action = String(args.action ?? 'show') === 'read' ? 'read' : 'show';
  const cat = await loadCatalog();
  const asked = String(args.language ?? '').trim();
  const entry = asked ? findTranslation(cat, asked) : lang ? cat.translations.find((e) => e.key === lang) ?? null : null;
  if (!entry) {
    return {
      error: asked
        ? `لا توجد في التطبيق ترجمة باللغة «${asked}». الموجود: ${available(cat.translations)}. قل له بالعربية إنها غير متوفرة، ولا تترجم شيئاً من عندك ولا من حفظك ولا من تفسير.`
        : `لم يذكر لغة ولم يختر ترجمة في التطبيق. اسأله بأي لغة يريدها، ولا تترجم شيئاً من عندك.`,
    };
  }
  if (!hafsMapLoaded(ctx.riwaya)) registerRiwaya(ctx.riwaya, ctx.toHafs, ctx.diffs);
  const s = Number(args.surah) || ctx.current?.s || 0;
  const surah = ctx.surahs.find((x) => x.no === s);
  if (!surah) return { error: 'لم تُذكر السورة ولا يُعرف موضعه. اسأله أي آية يريد ترجمتها.' };
  const notes: string[] = [];
  // the model fills in a range by itself (play_recitation, 2026-10-30): one ayah unless he named an end
  const oneOnly = (from: number, to: number) => to > from && !!ctx.said.trim() && !namesAnEnd(ctx.said);
  // an ayah the model knows by name or by heart is numbered in Hafs's count (Ayat al-Kursi 2:255 = Warsh 2:253–254):
  // numbering=hafs maps it here, the one-ayah rule then taken on Hafs's numbers (12-10 22:49)
  const hafs = String(args.numbering ?? '') === 'hafs' && ctx.riwaya !== 'hafs' && Number(args.ayah) > 0 ? hafsRange(ctx.riwaya, s, Number(args.ayah), Number(args.to_ayah) || 0, oneOnly, notes) : null;
  if (hafs && 'error' in hafs) return { error: `ليس في سورة ${surah.name_ar} آية ${Number(args.ayah)} بعدّ حفص.` };
  const from = hafs ? hafs.from : Number(args.ayah) || (s === ctx.current?.s ? ctx.current.a : 1);
  if (from < 1 || from > surah.ayah_count) return { error: `ليس في سورة ${surah.name_ar} آية ${from} بعدّ هذه الرواية (آياتها ${surah.ayah_count}).` };
  let to = hafs ? hafs.to : Number(args.to_ayah) || from;
  if (!hafs && oneOnly(from, to)) {
    to = from;
    notes.push(`لم يذكر أين يقف، فهذه الآية ${from} وحدها.`);
  }
  to = Math.min(Math.max(to, from), surah.ayah_count);
  if (to - from + 1 > MAX_AYAT) {
    to = from + MAX_AYAT - 1;
    notes.push(`عشرون آية في المرة على الأكثر: إلى الآية ${to}؛ وما بعدها إذا طلبه.`);
  }
  const ids: number[] = [];
  for (let a = from; a <= to; a++) ids.push(ayahIdOf(ctx.riwaya, s, a));
  const show = ctx.show ?? ((id: number, key: string) => openTranslation(id, { lang: key, riwaya: ctx.riwaya }));
  // the screen shows it either way: what is read is seen, with its source (QuranEnc's terms: the publisher, the version)
  show(ids[0], entry.key);
  const where = `سورة ${surah.name_ar}، ${from === to ? `الآية ${from}` : `الآيات ${from}–${to}`}`;
  const range = from === to ? '' : ' (الأولى منها، وبقيتها بزرّ «التالية»)';
  if (action === 'show') {
    return { result: `ظهرت على الشاشة ترجمة ${where} ب${entry.ar}${range}: ${citation(entry)}. ${notes.join(' ')}قل في جملة قصيرة إنها على الشاشة، ولا تقرأها. وإن طلب بعدُ أن يسمعها فاستدعِ play_translation إن كان للغة تسجيل، وإلا translation بـ action=read؛ ولا تقرأ شيئاً منها لم تُرجعه الأداة (لا من حفظك).` };
    // (review S8: «اقرأها لي» after a show was read from memory; in Urdu, Persian or Pashto it passed every guard)
  }
  if (!entry.voice) {
    return { result: `ظهرت ترجمة ${where} ب${entry.ar} على الشاشة، لكن صوتك لا يُحسن هذه اللغة فلا تقرأها: قل له ذلك بالعربية في جملة. ${notes.join(' ')}` };
  }
  const parts = await translationOfAyat(entry.key, ctx.riwaya, ids, { entry });
  const groups = hafsGroups(ctx.riwaya, ids);
  const text = parts.map((p) => voiceText(p.text)).filter(Boolean).join(' ');
  reading = { until: Date.now() + holdFor(text), began: false };
  const farsh = parts.some((p) => p.farsh);
  return {
    result: `${notes.join(' ')}اقرأ النص الذي في text كما هو كلمةً كلمة ب${entry.ar} (${entry.native})، بلا مقدّمة ولا عنوان ولا أرقام ولا شرح ولا اختصار، ولا تزد عليه شيئاً من عندك، ثم اسكت. هذه ترجمة ${where} (${citation(entry)}).`,
    language: entry.lang,
    text,
    ayat_hafs: groups.map((g) => `${g.ref.s}:${g.ref.a}`).join(' '),
    ...(farsh ? { note: 'في الآية كلمات يقرؤها ورش بغير قراءة حفص، والترجمة على قراءة حفص؛ لا تقل شيئاً عن هذا إلا إن سأل.' } : {}),
  };
}

/**
 * The teacher's reply is mostly in another script than Arabic. While he recites that is the model's plan spoken
 * («The user stopped at…»: 'narration', as before); while a translation is being read it is the reading (''); after a
 * request for a translation that no tool call answered, it is a translation from memory ('translation from memory').
 */
export function foreignReply(teacher: string, reciting: boolean, said: string, now = Date.now()): '' | 'narration' | 'translation from memory' {
  const arabic = teacher.match(/[؀-ۿ]/g)?.length ?? 0;
  const latin = teacher.match(/[A-Za-z]/g)?.length ?? 0;
  const other = (teacher.match(/\p{L}/gu)?.length ?? 0) - arabic;
  if (readingTranslation(now)) return '';
  if (latin > arabic && reciting) return 'narration';
  if (other > arabic && ASKS_TRANSLATION.test(said)) return 'translation from memory';
  return '';
}

// his words when he asks for a translation (normalized or not)
export const ASKS_TRANSLATION = /ترجم|ترجمة|ترجمه|معنى .* ب(ال)?(لغة|لغه)|بالفرنسي|بالانجليزي|بالإنجليزي|بالانكليزي|باللغة|باللغه|translat|in english|en français|en francais/i;
