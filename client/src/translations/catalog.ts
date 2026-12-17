// The catalog of stored translations (client/public/translations/index.json, scripts/build_translations.py) and the
// files behind it, fetched lazily, each once. Plain module (no DOM, no React): the session's tool and the Node test use
// it too, the test through setFetcher.

export interface TranslationEntry {
  key: string; // QuranEnc's key, also the file name: /translations/<key>.json.gz
  lang: string; // BCP-47
  native: string; // the language's own name
  ar: string; // its Arabic name
  dir: 'ltr' | 'rtl';
  translator: string;
  title: string; // QuranEnc's title
  description: string; // QuranEnc's «transcript information» (kept and shown: its terms, 4)
  publisher: string;
  source: string; // the page on QuranEnc
  version: string | null; // QuranEnc's version; null when QuranEnc publishes none for this key (then `fetched` + sha256)
  updated: string | null;
  fetched: string;
  sha256: string;
  voice: boolean; // the Live voice speaks the language (its docs' list): read aloud, else shown only
  notes: number; // ayat with footnotes
  bytes: number;
  gzip: number;
  notes_gzip: number;
  alt: string[];
}

export interface Catalog {
  source: string;
  terms: string;
  numbering: 'hafs';
  footnotes: string;
  built: string;
  translations: TranslationEntry[];
}

export interface TranslationFile {
  key: string;
  version: string;
  t: string[]; // t[hafsId − 1]
}

// ---- fetching ----

type Fetcher = (path: string) => Promise<Uint8Array>;
let fetcher: Fetcher = async (path) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
};
/** The Node test reads the files from disk. */
export function setFetcher(f: Fetcher): void {
  fetcher = f;
  files.clear();
  notes.clear();
  catalog = null;
}

/** JSON from bytes, gzipped or not: the server may have inflated it already (Content-Encoding), or not. */
async function parse(bytes: Uint8Array, path: string): Promise<any> {
  let raw = bytes;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('هذا المتصفح لا يفكّ ملفات الترجمة (DecompressionStream)');
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
    raw = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const text = new TextDecoder().decode(raw);
  // the Worker answers an unknown path with index.html (single-page app): that is no translation
  if (!/^\s*[[{]/.test(text)) throw new Error(`${path}: not found`);
  return JSON.parse(text);
}

let catalog: Promise<Catalog> | null = null;
const files = new Map<string, Promise<TranslationFile>>();
const notes = new Map<string, Promise<Record<string, string>>>();

const once = <T,>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> => {
  let p = cache.get(key);
  if (!p) {
    p = load();
    p.catch(() => cache.delete(key)); // a failed fetch is tried again next time
    cache.set(key, p);
  }
  return p;
};

export function loadCatalog(): Promise<Catalog> {
  if (!catalog) {
    const p: Promise<Catalog> = fetcher('/translations/index.json').then((b) => parse(b, 'index.json'));
    p.catch(() => (catalog = null));
    catalog = p;
  }
  return catalog;
}

/** One translation's text, 6236 strings by Hafs id. */
export function loadTranslation(key: string): Promise<TranslationFile> {
  return once(files, key, async () => {
    const f = (await parse(await fetcher(`/translations/${key}.json.gz`), key)) as TranslationFile;
    if (!Array.isArray(f.t) || f.t.length !== 6236) throw new Error(`${key}: ${f.t?.length} ayat`);
    return f;
  });
}

/** Its footnotes by Hafs id (only the ayat that have any; {} for a translation without). */
export function loadNotes(key: string, entry?: TranslationEntry): Promise<Record<string, string>> {
  if (entry && !entry.notes) return Promise.resolve({});
  return once(notes, key, async () => parse(await fetcher(`/translations/${key}.notes.json.gz`), key + ' notes'));
}

// ---- finding a language by what was said ----

// The languages' English names (the model often passes them) and other names a request may use.
const NAMES: Record<string, string[]> = {
  fr: ['french', 'francais', 'française', 'francaise', 'فرنساوي', 'فرنساوية'],
  en: ['english', 'anglais', 'انكليزي', 'انجليزي', 'انقليزي', 'نجليزي'],
  es: ['spanish', 'espanol', 'castellano', 'اسباني', 'سبنيولي'],
  de: ['german', 'deutsch', 'allemand', 'الماني'],
  it: ['italian', 'italiano', 'طلياني'],
  pt: ['portuguese', 'portugues', 'برتغالي'],
  tr: ['turkish', 'turkce', 'turc', 'تركي'],
  ur: ['urdu', 'اوردو', 'اردو'],
  id: ['indonesian', 'bahasa indonesia', 'indonesia', 'اندونيسي'],
  ms: ['malay', 'melayu', 'bahasa melayu', 'ملايو', 'ماليزي', 'ملاوي'],
  fa: ['persian', 'farsi', 'فارسي'],
  ru: ['russian', 'русский', 'روسي'],
  bn: ['bengali', 'bangla', 'بنغالي'],
  hi: ['hindi', 'هندي'],
  zh: ['chinese', 'mandarin', '中文', 'صيني'],
  ha: ['hausa', 'هوسا', 'هاوسا'],
  sw: ['swahili', 'kiswahili', 'سواحيلي'],
  so: ['somali', 'صومالي'],
  am: ['amharic', 'امهري', 'امهرية'],
  yo: ['yoruba', 'يوروبا'],
  ff: ['fulani', 'fula', 'fulfulde', 'peul', 'pulaar', 'فولاني', 'فلاني'],
  nl: ['dutch', 'nederlands', 'هولندي'],
  bs: ['bosnian', 'bosanski', 'بوسني'],
  sq: ['albanian', 'shqip', 'الباني'],
  ja: ['japanese', '日本語', 'ياباني'],
  ko: ['korean', '한국어', 'كوري'],
  ta: ['tamil', 'تاميلي', 'تاميل'],
  uz: ['uzbek', 'اوزبكي', 'اوزبك'],
  ps: ['pashto', 'pushto', 'بشتو', 'پښتو'],
  ku: ['kurdish', 'كردي', 'کوردی'],
  az: ['azerbaijani', 'azeri', 'اذري', 'اذربيجاني'],
  kk: ['kazakh', 'كازاخي', 'قازاقي'],
  th: ['thai', 'تايلندي', 'تايلاندي'],
  vi: ['vietnamese', 'فيتنامي'],
  fil: ['filipino', 'tagalog', 'tl', 'فلبيني', 'تاغالوغ'],
  uk: ['ukrainian', 'اوكراني'],
};

/** A name as said, for comparison: Latin lower case without accents; Arabic without marks, «بال»/«ال», and «ية». */
export function langWord(x: string): string {
  let w = x.normalize('NFKD').replace(/[̀-ًͯ-ٰٟ]/g, '').toLowerCase().trim();
  w = w.replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ـ/g, '');
  w = w.replace(/^(language|langue|اللغه|لغه)\s+/, '').replace(/\s+(language|langue)$/, '');
  if (/[؀-ۿ]/.test(w)) w = w.replace(/^(بال|ال|ب)/, '').replace(/(يه|ي|ه)$/, '');
  return w.replace(/[^\p{L}\p{N} -]/gu, '').trim();
}

/** The stored translation of the language asked for (its BCP-47 code, a key, or a name in any language), or none. */
export function findTranslation(cat: Catalog, asked: string): TranslationEntry | null {
  const raw = String(asked ?? '').trim();
  if (!raw) return null;
  const byKey = cat.translations.find((e) => e.key === raw);
  if (byKey) return byKey;
  const code = raw.toLowerCase().replace('_', '-').split('-')[0];
  const byCode = cat.translations.find((e) => e.lang.toLowerCase() === code || (code === 'tl' && e.lang === 'fil'));
  if (byCode && /^[a-z]{2,3}([-_][a-z0-9]+)*$/i.test(raw)) return byCode;
  const w = langWord(raw);
  if (!w) return null;
  return (
    cat.translations.find((e) =>
      [e.native, e.ar, ...(NAMES[e.lang] ?? [])].some((n) => {
        const nw = langWord(n);
        return nw === w || (nw.length >= 4 && (w.startsWith(nw) || nw.startsWith(w)) && Math.abs(nw.length - w.length) <= 3);
      }),
    ) ?? null
  );
}

/** The translation for the browser's language, to put first in the picker (never chosen by itself). */
export function guessTranslation(cat: Catalog, languages: readonly string[]): TranslationEntry | null {
  for (const l of languages) {
    const code = l.toLowerCase().split('-')[0];
    if (code === 'ar') continue;
    const e = cat.translations.find((x) => x.lang === code || (code === 'tl' && x.lang === 'fil'));
    if (e) return e;
  }
  return null;
}

/** The line that cites a translation wherever it is shown or read (QuranEnc's terms 2 and 3). */
export function citation(e: TranslationEntry): string {
  const v = e.version ? `النسخة ${e.version}` : `كما نُشرت في ${e.fetched}`;
  return `${e.translator} · ${e.publisher} · ${v}`;
}
