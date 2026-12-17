// «الترجمة المسموعة»: a RECORDED human reading of a published translation of the meanings, ayah by ayah, optionally
// after each ayah's Arabic from the app's reciter (owner 2026-11-21: «audio mushafs in different languages upon user
// request»; never a generated voice when a recording exists). The recordings are hot-linked from their hosts
// (client/public/translations/audio.json; the study and the URL check: archive/campaign-2026-11-21/A-translation-audio.md,
// scripts/build_translation_audio.py --check). They number by Hafs: a Warsh ayah plays the Hafs ayat it covers
// (translations/hafs.ts), each Hafs ayah once when several Warsh ayat share it, after the last of them.
// Two players, one playlist: inside a session the clips go through the session's own playback (session.ts playClips →
// playMushaf: «حسبك», a tap, the echo guard, the page turning to the ayah); without one, the UI calls
// playTranslationAudio, which plays them on a plain media element and hands back a stop handle.
// Pure module apart from the standalone player (Audio) and fetch.
import type { Ayah, SurahInfo } from './reference';
import type { RiwayaKey } from './riwayat';
import { ayahSpan, marksOf, namesAnEnd, reciterOf, RECITERS } from './audio';
import { hafsAyat, hafsMapLoaded, hafsRange, isFarsh, loadHafsMap, registerRiwaya } from '../translations/hafs';

export interface TrSource {
  id: string; // e.g. 'fr.leclerc'
  lang: string; // ISO 639-1
  language: string; // its own name
  language_ar: string;
  reader: string;
  translation: string;
  by: 'ayah' | 'surah'; // per-surah files have no ayah timings: whole surahs only
  url: string; // {s3}{a3}: surah and ayah padded to 3; {g}: Hafs global number 1–6236; {s}, {a}
  cors: boolean; // the host answers with Access-Control-Allow-Origin: routed through Web Audio, else a plain element
  host: string;
  licence: string;
  kbps?: number;
  note?: string;
}
export interface TrManifest {
  sources: TrSource[];
  verified?: string;
}

/** The languages with a recording, for «عن التطبيق» (prompt.ts is bundled into the worker: no fetch there).
 *  test/translation_audio.ts checks this list against the manifest. Per-surah only: whole surahs. */
export const TRANSLATION_AUDIO_LANGS: { lang: string; ar: string; bySurah?: boolean }[] = [
  { lang: 'en', ar: 'الإنجليزية' },
  { lang: 'fr', ar: 'الفرنسية' },
  { lang: 'de', ar: 'الألمانية' },
  { lang: 'es', ar: 'الإسبانية', bySurah: true },
  { lang: 'ur', ar: 'الأردية' },
  { lang: 'fa', ar: 'الفارسية' },
  { lang: 'tr', ar: 'التركية' },
  { lang: 'ru', ar: 'الروسية' },
  { lang: 'az', ar: 'الأذربيجانية' },
  { lang: 'bs', ar: 'البوسنية' },
  { lang: 'zh', ar: 'الصينية' },
  { lang: 'kk', ar: 'الكازاخية' },
  { lang: 'uz', ar: 'الأوزبكية' },
  { lang: 'pt', ar: 'البرتغالية' },
  { lang: 'nl', ar: 'الهولندية' },
  { lang: 'sw', ar: 'السواحيلية', bySurah: true },
  { lang: 'tl', ar: 'الفلبينية' },
  { lang: 'vi', ar: 'الفيتنامية' },
  { lang: 'as', ar: 'الآسامية' },
  { lang: 'ta', ar: 'التاميلية' },
  { lang: 'si', ar: 'السنهالية' },
  { lang: 'so', ar: 'الصومالية' },
];
export const translationLanguagesText = () =>
  TRANSLATION_AUDIO_LANGS.map((x) => x.ar.replace(/^ال/, '') + (x.bySurah ? ' (سوراً كاملة)' : '')).join('، ');

let manifest: Promise<TrManifest> | null = null;
/** The manifest, fetched once (base: the app's origin path, '' in the app). */
export function loadTranslationAudio(base = ''): Promise<TrManifest> {
  if (!manifest) {
    manifest = fetch(`${base}/translations/audio.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('no manifest'))));
    manifest.catch(() => (manifest = null));
  }
  return manifest;
}
/** Tests: the manifest in hand. */
export const setTranslationAudio = (m: TrManifest | null) => void (manifest = m ? Promise.resolve(m) : null);

// ── the language asked for ──
const bare = (t: string) =>
  t
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .normalize('NFD') // (after the hamza seats: NFD splits «أ» into alif and a hamza mark)
    .replace(/[̀-ًͯ-ٰٕ]/g, '')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
// stems of the names he may use, in Arabic (fusha and darija) and in the languages themselves
const STEMS: Record<string, string[]> = {
  en: ['english', 'anglais', 'ingles', 'englisch', 'نجليز', 'نكليز', 'نجليزي'],
  fr: ['french', 'fran', 'فرنس', 'فرانس'],
  de: ['german', 'deutsch', 'allemand', 'aleman', 'لمان'],
  es: ['spanish', 'espa', 'سبان', 'صبنيول', 'سبنيول'],
  ur: ['urdu', 'ourdou', 'اردو', 'ارد', 'اورد'],
  fa: ['persian', 'farsi', 'persan', 'فارس', 'فرس'],
  tr: ['turkish', 'turc', 'turk', 'ترك'],
  ru: ['russian', 'russe', 'рус', 'روس'],
  az: ['azer', 'ذربيج'],
  bs: ['bosnian', 'bosn', 'بوسن'],
  zh: ['chinese', 'chinois', 'mandarin', '中文', 'صين'],
  kk: ['kazakh', 'kazak', 'qazaq', 'казах', 'ازاخ', 'ازاق'],
  uz: ['uzbek', 'ouzbek', 'ozbek', 'وزبك'],
  pt: ['portug', 'برتغال'],
  nl: ['dutch', 'neerl', 'nederl', 'hollan', 'هولند'],
  sw: ['swahili', 'سواحل', 'سواحيل'],
  tl: ['tagalog', 'filipino', 'philippin', 'فلبين', 'تاغالوغ', 'تغالوغ'],
  vi: ['vietnam', 'viet', 'فيتنام'],
  as: ['assam', 'اسام'],
  ta: ['tamil', 'تاميل'],
  si: ['sinhal', 'cingal', 'سنهال', 'سيلان'],
  so: ['somali', 'صومال'],
};
const ARABIC = /^(ar|arabic|arabe|عرب|العربيه|بالعربيه)$/;
// names a stem would take for another language (review N4): Turkmen is not Turkish
const NOT_STEMS: Record<string, string[]> = { tr: ['turkmen', 'تركمان'] };
// codes of three letters a phone may give (navigator.language «fil-PH»)
const CODES: Record<string, string> = { fil: 'tl', tgl: 'tl', fas: 'fa', per: 'fa', urd: 'ur', zho: 'zh', chi: 'zh' };

/** The ISO code of the language asked («بالفرنسية», «French», «fr», «الانجليزية»); null: none we know of. */
export function languageOf(asked: string): string | null {
  const t = bare(asked ?? '');
  if (!t) return null;
  if (STEMS[t]) return t;
  if (CODES[t]) return CODES[t];
  for (const [code, stems] of Object.entries(STEMS))
    if (stems.some((x) => t.includes(bare(x))) && !(NOT_STEMS[code] ?? []).some((x) => t.includes(bare(x)))) return code;
  return null;
}

/**
 * «ترجمة مسموعة» in the ayah menu: the language to play. The translation he chose in the sheet (a QuranEnc key, its
 * language), else the first of the phone's languages that has a recording; neither → null (the sheet's picker opens,
 * and he is told why). A chosen language with no recording stays his choice: the caller says there is none (review S6).
 */
export function menuLanguage(m: TrManifest, chosenKey: string | null, device: readonly string[]): string | null {
  if (chosenKey) return languageOf(chosenKey.split('_')[0]) ?? chosenKey.split('_')[0];
  for (const d of device) {
    const code = languageOf(String(d).split('-')[0]);
    if (code && m.sources.some((x) => x.lang === code)) return code;
  }
  return null;
}

/** The recording to play: the language's default (its first source), or the reader/translation named («Hamidullah»,
 *  «رشيد معاش», «kuliev 2», a source id). */
export function sourceFor(m: TrManifest, asked: string, reader = ''): TrSource | null {
  const code = languageOf(asked);
  const list = m.sources.filter((x) => x.lang === code);
  if (!list.length) return null;
  const r = bare(reader);
  if (r) {
    const words = r.split(/[\s.,_-]+/).filter((w) => w.length >= 3 || /^\d$/.test(w));
    const score = (x: TrSource) => words.filter((w) => bare(`${x.id} ${x.reader} ${x.translation}`).includes(w)).length;
    const best = list.reduce((a, x) => (score(x) > score(a) ? x : a), list[0]);
    if (score(best)) return best;
  }
  return list[0];
}

// ── URLs ──
const HAFS_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88,
  75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];
const HAFS_START: number[] = [];
HAFS_COUNTS.reduce((id, n, i) => ((HAFS_START[i] = id), id + n), 1);
const pad = (n: number) => String(n).padStart(3, '0');

/** The file of Hafs ayah s:a (a per-surah source: of surah s). */
export function trackUrl(src: TrSource, s: number, a = 1): string {
  if (!(s >= 1 && s <= 114) || (src.by === 'ayah' && !(a >= 1 && a <= HAFS_COUNTS[s - 1]))) throw new Error(`no Hafs ayah ${s}:${a}`);
  return src.url
    .replace('{s3}', pad(s))
    .replace('{a3}', pad(a))
    .replace('{g}', String(HAFS_START[s - 1] + a - 1))
    .replace('{s}', String(s))
    .replace('{a}', String(a));
}

// ── the playlist ──
export interface Clip {
  url: string;
  start: number; // seconds
  end: number; // seconds; Infinity: to the end of the file
  cors: boolean;
  kind: 'ar' | 'tr';
  ayah: Ayah; // the riwaya's ayah the page turns to and marks
  label: string; // what the screen says plays
  reciter?: string; // an Arabic clip's reciter
  hafs?: { s: number; a: number }; // a translation clip's Hafs ayah (a per-surah one: ayah 0)
}

interface MushafLike {
  key: RiwayaKey;
  quran: Ayah[];
  surahs?: SurahInfo[];
  toHafs?: Record<string, number>;
  diffs?: Record<string, unknown>;
}

/** The riwaya's Hafs map, from the data in hand or fetched. */
async function hafsReady(m: MushafLike, base = '') {
  if (hafsMapLoaded(m.key)) return;
  if (m.toHafs && Object.keys(m.toHafs).length) registerRiwaya(m.key, m.toHafs, m.diffs);
  else await loadHafsMap(m.key, base);
}

/**
 * The clips for ayat `ayat` (the riwaya's, in order, one surah): with Arabic, each ayah's recitation (the reciter's
 * stop to stop: one clip may hold its neighbour too, then both are its unit) and after it the translation of the Hafs
 * ayat it covers; a Hafs ayah shared with the next ayah of the range waits for that one. Per-surah sources: the whole
 * surah, translation only.
 */
export async function buildPlaylist(o: {
  mushaf: MushafLike;
  ayat: Ayah[];
  src: TrSource;
  withArabic: boolean;
  reciter?: string;
  base?: string;
}): Promise<{ clips: Clip[]; notes: string[] }> {
  const { mushaf: m, ayat, src } = o;
  await hafsReady(m, o.base);
  const notes: string[] = [];
  const nameOf = (s: number) => m.surahs?.find((x) => x.no === s)?.name_ar ?? String(s);
  const lang = src.language_ar;
  if (!ayat.length) return { clips: [], notes };
  const s = ayat[0].s;
  if (src.by === 'surah') {
    if (o.withArabic) notes.push('هذه الترجمة مسجّلة سورةً سورة بلا توقيت للآيات، فلا تُجعل بين الآيات: تُشغَّل الترجمة وحدها.');
    if (ayat.length < (m.surahs?.find((x) => x.no === s)?.ayah_count ?? 0) || ayat[0].a > 1) notes.push('تسجيل هذه اللغة سورةً سورة بلا توقيت للآيات: تُشغَّل السورة كلها من أولها.');
    return { clips: [{ url: trackUrl(src, s), start: 0, end: Infinity, cors: src.cors, kind: 'tr', ayah: ayat[0], label: `سورة ${nameOf(s)} · ${lang}`, hafs: { s, a: 0 } }], notes };
  }
  const covers = ayat.map((x) => hafsAyat(m.key, x.id).map((h) => `${h.s}:${h.a}`));
  // the Arabic needs ayah timings to sit between the translations: a reciter without them (عبد الباسط) would give
  // the whole surah's file for its first ayah and nothing for the others (review S3). The riwaya's first reciter with
  // timings reads it instead, and the teacher is told; with none, the translation plays alone.
  let reciter = o.reciter;
  let arabic = o.withArabic;
  if (arabic) {
    const asked = reciterOf(m.key, o.reciter) ?? RECITERS[m.key][0];
    if (!asked.read && !asked.words) {
      const timed = RECITERS[m.key].find((x) => x.read || x.words);
      reciter = timed?.name;
      arabic = !!timed;
      notes.push(timed ? `لا توقيت للآيات في تسجيل ${asked.name}، فالتلاوة مع الترجمة بصوت ${timed.name}.` : `لا توقيت للآيات في تسجيل ${asked.name}: تُشغَّل الترجمة وحدها.`);
    }
  }
  const done = new Set<string>();
  const clips: Clip[] = [];
  let arabicFailed = false;
  const farshAt = new Set<number>();
  const marks = arabic ? marksOf(m.quran, s) : undefined;
  for (let i = 0; i < ayat.length; ) {
    // the unit: this ayah, or with Arabic the ayat its recording clip holds
    let j = i;
    if (arabic) {
      const r = await ayahSpan(m.key, s, ayat[i].a, ayat[i].a, reciter, marks);
      if ('error' in r || r.end === Infinity) arabicFailed = true; // (a whole file is no ayah's clip)
      else {
        const last = r.ayat ? r.ayat[1] : ayat[i].a;
        while (j + 1 < ayat.length && ayat[j + 1].a <= last) j++;
        const held = r.ayat && r.ayat[1] > ayat[i].a ? `–${r.ayat[1]}` : '';
        clips.push({ url: r.url, start: r.start, end: r.end, cors: true, kind: 'ar', ayah: ayat[i], reciter: r.reciter, label: `${r.reciter} · سورة ${nameOf(s)} ${ayat[i].a}${held}` });
      }
    }
    const next = covers[j + 1] ?? [];
    for (let k = i; k <= j; k++)
      for (const h of covers[k]) {
        if (done.has(h) || next.includes(h)) continue; // shown once, after the last ayah of the range that shares it
        done.add(h);
        const [hs, ha] = h.split(':').map(Number);
        // an ayah with farsh words: its translation was made on Hafs's reading (the 11-01 decision: say so, touch nothing)
        const farsh = m.key !== 'hafs' && isFarsh(m.key, ayat[k].id);
        if (farsh) farshAt.add(ayat[k].a);
        clips.push({ url: trackUrl(src, hs, ha), start: 0, end: Infinity, cors: src.cors, kind: 'tr', ayah: ayat[k], hafs: { s: hs, a: ha }, label: `سورة ${nameOf(s)} ${ayat[k].a} · ${lang}${farsh ? ' · على قراءة حفص' : ''}` });
      }
    i = j + 1;
  }
  if (farshAt.size) notes.push(`في ${farshAt.size > 1 ? 'الآيات' : 'الآية'} ${[...farshAt].join('، ')} كلمات يقرؤها ${m.key === 'warsh' ? 'ورش' : 'الراوي'} على غير قراءة حفص، والترجمة على قراءة حفص.`);
  if (arabicFailed) notes.push('لم يوجد تسجيل التلاوة لبعض الآيات: تُشغَّل ترجمتها وحدها.');
  return { clips, notes };
}

// ── the tool (session.ts dispatches play_translation here) ──
export interface TranslationHost {
  mushaf: MushafLike & { surahs: SurahInfo[] };
  praying: boolean;
  current?: { s: number; a: number } | null;
  reciter?: string; // his default reciter
  said?: string; // his words of the request, as transcribed
  play: (clips: Clip[]) => void; // the session's playback (playClips)
  onEvent?: (what: string) => void;
  base?: string;
}

const truthy = (v: unknown) => v === true || String(v) === 'true';
const WITH_ARABIC = /ثم (ترجمت|معنا)|مع (التلاوه|القراءه|العربيه|التلاوة)|بالعربيه (ثم|و)|التلاوه (و|ثم) الترجمه|with (the )?arabic/;

/** play_translation: { surah, ayah, to_ayah?, language, with_arabic?, reader? }, in the riwaya's count. */
export async function translationTool(h: TranslationHost, args: Record<string, unknown>): Promise<{ result?: string; error?: string }> {
  if (h.praying) return { error: 'لا تُشغَّل الترجمة في الصلاة' };
  const asked = String(args.language ?? '').trim();
  if (ARABIC.test(bare(asked))) return { error: 'العربية هي التلاوة نفسها: استدعِ play_recitation لها' };
  let man: TrManifest;
  try {
    man = await loadTranslationAudio(h.base);
  } catch {
    return { error: 'تعذّر تحميل قائمة الترجمات المسموعة (الشبكة)' };
  }
  const src = sourceFor(man, asked, String(args.reader ?? ''));
  if (!src)
    return {
      error: `لا تسجيل بشري لترجمة معاني القرآن بـ«${asked || 'لغة لم تُذكر'}» في التطبيق. استدعِ الآن أداة translation بـ action=read وباللغة نفسها لتقرأ له نصّها المخزَّن إن كان (وإن قالت إنه غير متوفر فقل له ذلك في جملة)؛ لا تترجم أنت من حفظك. اللغات المسجّلة: ${translationLanguagesText()}`,
    };
  const m = h.mushaf;
  const s = Number(args.surah) || h.current?.s || 0;
  const info = m.surahs.find((x) => x.no === s);
  if (!info) return { error: 'لم تُعرف السورة: اسأله أي سورة وأي آية' };
  // the model fills in a range by itself (play_recitation, 2026-10-30): one ayah unless his words name an end or the
  // whole surah, as the prompt promises and the translation tool checks (review S9)
  const oneOnly = (a: number, b: number) => b > a && !!h.said?.trim() && !namesAnEnd(h.said);
  // an ayah numbered in Hafs's count (the model's memory: «Ayat al-Kursi» → 2:255, Warsh 2:253–254; 12-10 22:49)
  const hafsNotes: string[] = [];
  let asHafs: { from: number; to: number } | null = null;
  if (String(args.numbering ?? '') === 'hafs' && m.key !== 'hafs' && Number(args.ayah) > 0) {
    await hafsReady(m, h.base);
    const r = hafsRange(m.key, s, Number(args.ayah), Number(args.to_ayah) || 0, oneOnly, hafsNotes);
    if ('error' in r) return { error: `ليس في سورة ${info.name_ar} آية ${Number(args.ayah)} بعدّ حفص` };
    asHafs = r;
  }
  const from = asHafs ? asHafs.from : Math.min(Math.max(1, Number(args.ayah) || (Number(args.surah) ? 1 : h.current?.a || 1)), info.ayah_count);
  let to = asHafs ? asHafs.to : Math.min(Math.max(from, Number(args.to_ayah) || from), info.ayah_count);
  const one = !asHafs && oneOnly(from, to);
  if (one) to = from;
  const ayat = m.quran.filter((x) => x.s === s && x.a >= from && x.a <= to);
  if (!ayat.length) return { error: 'لا توجد هذه الآية في مصحف الرواية' };
  // the Arabic too when his words ask for it, whatever the model passed (live 11-21: «الآية ثم ترجمتها» came without it)
  const withArabic = truthy(args.with_arabic) || WITH_ARABIC.test(bare(h.said ?? ''));
  const { clips, notes } = await buildPlaylist({ mushaf: m, ayat, src, withArabic, reciter: h.reciter, base: h.base });
  if (one) notes.unshift(`لم يذكر أين يقف، فهذه الآية ${from} وحدها.`);
  notes.unshift(...hafsNotes);
  if (!clips.some((c) => c.kind === 'tr')) return { error: 'لم يُبنَ شيء يُشغَّل' };
  h.play(clips);
  h.onEvent?.(`translation ${src.id} ${s}:${from}${to > from ? '–' + to : ''}${withArabic ? ' with arabic' : ''}: ${clips.length} clips`);
  const what = to > from ? `الآيات ${from}–${to}` : `الآية ${from}`;
  const hafs = clips.filter((c) => c.kind === 'tr' && c.hafs?.a).map((c) => c.hafs!.a);
  const count = src.by === 'ayah' && hafs.length && (hafs[0] !== from || hafs[hafs.length - 1] !== to) ? ` (بعدّ حفص الذي عليه الترجمة: ${hafs[0]}${hafs.length > 1 ? '–' + hafs[hafs.length - 1] : ''})` : '';
  return {
    result:
      `${notes.join(' ')}${notes.length ? ' ' : ''}يُشغَّل الآن تسجيلٌ لترجمة معاني ${what} من سورة ${info.name_ar}${count} بـ${src.language_ar}، ` +
      `ترجمة ${src.translation}، بصوت ${src.reader}${withArabic && src.by === 'ayah' ? '، كلُّ آية بصوت القارئ ثم ترجمتها' : ''}. ` +
      'اسكت حتى ينتهي، ولا تترجم ولا تقرأ شيئاً منها بصوتك.',
  };
}

// ── without a session (the ayah menu's «الترجمة المسموعة») ──
export interface StopHandle {
  stop: () => void;
  done: Promise<'end' | 'stopped' | 'error'>;
}
const CLIP_GAP_MS = 300; // between two clips (the Arabic ayah and its translation): a breath

/** Plays clips one after the other on one plain media element (any host, CORS or not); onClip: the page follows. */
export function playClipsAlone(clips: Clip[], onClip?: (c: Clip | null) => void, make: () => HTMLAudioElement = () => new Audio()): StopHandle {
  const el = make();
  let i = -1;
  let over = false;
  let finish: (why: 'end' | 'stopped' | 'error') => void = () => {};
  const done = new Promise<'end' | 'stopped' | 'error'>((r) => (finish = r));
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  const end = (why: 'end' | 'stopped' | 'error') => {
    if (over) return;
    over = true;
    clearTimeout(endTimer);
    el.pause();
    el.removeAttribute('src');
    onClip?.(null);
    finish(why);
  };
  // Each clip ends once: a missing file both rejects play() and fires `error`, and a fragment's end comes by the timer
  // and by timeupdate; a callback for a clip already left (`left`) or no longer playing (k !== i) is stale. Before,
  // the second one ran next() again and skipped the clip after a missing one (review S7).
  let left = -1;
  let heard = false; // a clip played: a failure at the end is not «nothing could be played»
  const clipEnd = (k: number, failed: boolean) => {
    if (over || k !== i || left === k) return;
    left = k;
    clearTimeout(endTimer);
    endTimer = undefined;
    if (failed && k + 1 >= clips.length) return end(heard ? 'end' : 'error');
    el.pause();
    setTimeout(next, CLIP_GAP_MS);
  };
  const next = () => {
    if (over) return;
    if (++i >= clips.length) return end('end');
    const k = i;
    const c = clips[k];
    el.src = c.url + (c.end < Infinity ? `#t=${c.start},${c.end}` : c.start ? `#t=${c.start}` : '');
    onClip?.(c);
    el.play().then(
      () => void (heard = true),
      () => clipEnd(k, true),
    );
  };
  el.addEventListener('timeupdate', () => {
    const c = clips[i];
    const k = i;
    if (!c || c.end === Infinity || endTimer !== undefined || left === k) return;
    const ms = (c.end - el.currentTime) * 1000;
    if (ms <= 0) clipEnd(k, false);
    else if (ms < 400) endTimer = setTimeout(() => clipEnd(k, false), ms);
  });
  el.addEventListener('ended', () => clipEnd(i, false));
  el.addEventListener('error', () => clipEnd(i, true));
  next();
  return { stop: () => end('stopped'), done };
}

/**
 * The UI's entry (no Gemini session needed): the recorded translation of ayah `ayahId` (to `toAyahId`, same surah)
 * of the riwaya, in `lang`, optionally with the Arabic before each ayah. Returns a stop handle, or why nothing plays.
 */
export async function playTranslationAudio(o: {
  riwaya: RiwayaKey;
  ayahId: number;
  toAyahId?: number;
  lang: string;
  withArabic?: boolean;
  reader?: string;
  reciter?: string;
  mushaf?: MushafLike;
  base?: string;
  onClip?: (c: Clip | null) => void;
  make?: () => HTMLAudioElement;
  /** in a session: its own playback (session.playClips: stop word, echo guard, the page), instead of a plain element */
  play?: (clips: Clip[]) => void;
}): Promise<(StopHandle & { clips: Clip[]; source: TrSource }) | { error: string }> {
  const base = o.base ?? '';
  let man: TrManifest;
  try {
    man = await loadTranslationAudio(base);
  } catch {
    return { error: 'تعذّر تحميل قائمة الترجمات المسموعة' };
  }
  const src = sourceFor(man, o.lang, o.reader);
  if (!src) return { error: `لا تسجيل بشري لترجمة المعاني بهذه اللغة (${o.lang}). المسجَّل: ${translationLanguagesText()}.` };
  let m: MushafLike;
  try {
    // (the app holds the mushaf already and passes it: this fetch is the fallback, 2.6 MB)
    m = o.mushaf ?? { key: o.riwaya, quran: await fetch(`${base}/riwayat/${o.riwaya}/quran.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))) };
  } catch {
    return { error: 'تعذّر تحميل نص المصحف. تحقّق من الاتصال.' };
  }
  const first = m.quran.find((x) => x.id === o.ayahId);
  if (!first) return { error: 'لا توجد هذه الآية' };
  const last = m.quran.find((x) => x.id === (o.toAyahId ?? o.ayahId));
  const to = last && last.s === first.s && last.a >= first.a ? last.a : first.a;
  const ayat = m.quran.filter((x) => x.s === first.s && x.a >= first.a && x.a <= to);
  let clips: Clip[];
  try {
    clips = (await buildPlaylist({ mushaf: m, ayat, src, withArabic: !!o.withArabic, reciter: o.reciter, base })).clips;
  } catch {
    return { error: 'تعذّر تحميل جدول الآيات بعدّ حفص. تحقّق من الاتصال.' };
  }
  if (!clips.length) return { error: 'لا شيء يُشغَّل' };
  if (o.play) {
    o.play(clips);
    return { stop: () => {}, done: Promise.resolve('end'), clips, source: src };
  }
  return { ...playClipsAlone(clips, o.onClip, o.make), clips, source: src };
}
