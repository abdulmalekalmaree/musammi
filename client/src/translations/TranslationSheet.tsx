// The translation sheet: an ayah of the riwaya, its translation in the chosen language (with that language's
// direction), the source QuranEnc's terms ask for, the language picker, and the next and previous ayat. Self-contained
// (its own CSS, its own data loading) so either screen can open it: App mounts <TranslationRoot> once, and anything
// calls openTranslation(ayahId).
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { loadRiwaya, type RiwayaData } from '../services/quranData';
import type { RiwayaKey } from '../live/riwayat';
import { guessTranslation, loadCatalog, langWord, type Catalog, type TranslationEntry } from './catalog';
import { registerRiwaya, hafsMapLoaded, ayahIdOf } from './hafs';
import { translationOf, type Translated } from './loader';
import { closeTranslation, openTranslation, setTranslationLang, setTranslationLine, subscribeTr, trState } from './store';
import './translations.css';

export const FARSH_LABEL = 'الترجمة على قراءة حفص';

const useTr = () => useSyncExternalStore(subscribeTr, trState, trState); // (the third: a static render, test/review_fixes.ts)

const fonts = new Set<string>();
function mushafFont(key: string) {
  if (fonts.has(key) || typeof FontFace === 'undefined') return;
  fonts.add(key);
  const face = new FontFace(`Mushaf-${key}`, `url(/riwayat/${key}/font.woff2)`, { display: 'swap' });
  face.load().then((f) => void document.fonts.add(f)).catch(() => fonts.delete(key));
}

/** The riwaya's text and the catalog, once; the Hafs map registered from the same data. */
function useData(riwaya: string) {
  const [data, setData] = useState<RiwayaData | null>(null);
  const [cat, setCat] = useState<Catalog | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    mushafFont(riwaya);
    loadRiwaya(riwaya as RiwayaKey).then(
      (d) => {
        if (!hafsMapLoaded(riwaya)) registerRiwaya(riwaya, d.toHafs, d.diffs);
        if (live) setData(d);
      },
      () => live && setError('تعذّر تحميل نص المصحف'),
    );
    loadCatalog().then((c) => live && setCat(c), () => live && setError('تعذّر تحميل قائمة الترجمات'));
    return () => void (live = false);
  }, [riwaya]);
  return { data, cat, error };
}

/** «[1]» marks of the published text as small links to its footnotes (the text itself unchanged). */
function withMarks(text: string, onMark: () => void): React.ReactNode[] {
  return text.split(/(\[\p{Nd}{1,4}\])/gu).map((piece, i) =>
    /^\[\p{Nd}{1,4}\]$/u.test(piece) ? (
      <button key={i} className="tr-mark" onClick={onMark} aria-label="حاشية">
        {piece.slice(1, -1)}
      </button>
    ) : (
      <React.Fragment key={i}>{piece}</React.Fragment>
    ),
  );
}

export interface TranslationSheetProps {
  riwaya: string;
  ayahId: number;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  lang?: string; // this translation (a key) rather than the chosen one
  noLine?: boolean; // the screen has no line under the recitation (the mushaf page): not offered
}

export const TranslationSheet: React.FC<TranslationSheetProps> = ({ riwaya, ayahId, onClose, onPrev, onNext, lang: asked, noLine }) => {
  const { lang: chosen, line } = useTr();
  const lang = asked ?? chosen;
  const { data, cat, error } = useData(riwaya);
  const entry = useMemo(() => cat?.translations.find((e) => e.key === lang) ?? null, [cat, lang]);
  const [picking, setPicking] = useState(false);
  const [tr, setTr] = useState<{ key: string; id: number; t: Translated } | null>(null);
  const [trError, setTrError] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const ayah = data?.quran[ayahId - 1];
  const surah = ayah && data?.surahs.find((x) => x.no === ayah.s);

  useEffect(() => {
    setNotesOpen(false);
    setTrError('');
    if (!entry || !data) return;
    let live = true;
    translationOf(entry.key, riwaya, ayahId, { notes: true, entry }).then(
      (t) => live && setTr({ key: entry.key, id: ayahId, t }),
      () => live && setTrError('تعذّر تحميل الترجمة؛ تحقّق من الاتصال ثم أعد المحاولة'),
    );
    return () => void (live = false);
  }, [entry, data, riwaya, ayahId]);

  // Escape closes; the arrows go to the next and previous ayah (in reading order: ← is the next one in Arabic)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') (picking ? setPicking(false) : onClose());
      else if (!picking && e.key === 'ArrowLeft') onNext?.();
      else if (!picking && e.key === 'ArrowRight') onPrev?.();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [picking, onClose, onNext, onPrev]);

  const shown = tr && entry && tr.key === entry.key && tr.id === ayahId ? tr.t : null;
  const choose = !entry || picking;

  return (
    <div className="tr-sheet" role="dialog" aria-label="ترجمة معاني الآية" dir="rtl">
      <div className="tr-head">
        <span className="tr-title">
          الترجمة
          {surah && ayah && <span className="tr-where"> · سورة {surah.name_ar} · {ayah.a}</span>}
        </span>
        <button className="tr-link" onClick={onClose}>إغلاق</button>
      </div>

      {error && <p className="tr-error">{error}</p>}

      {choose && cat ? (
        <LanguagePicker cat={cat} current={entry} onPick={(e) => (setTranslationLang(e.key), setPicking(false))} onCancel={entry ? () => setPicking(false) : undefined} />
      ) : (
        <div className="tr-body">
          {ayah && (
            <p className="tr-ayah" style={{ fontFamily: `'Mushaf-${riwaya}', 'Amiri', serif` }}>
              {ayah.t}
            </p>
          )}
          {shown?.farsh && <p className="tr-farsh">{FARSH_LABEL}</p>}
          {entry && (
            <div className="tr-text" dir={entry.dir} lang={entry.lang}>
              {shown ? (
                shown.parts.map((p, i) =>
                  p.text ? (
                    <p key={i}>
                      {shown.parts.length > 1 && <span className="tr-num" dir="ltr">{p.hafs.s}:{p.hafs.a}</span>}
                      {withMarks(p.text, () => setNotesOpen(true))}
                    </p>
                  ) : (
                    <p key={i} className="tr-shared" dir="rtl" lang="ar">
                      ترجمتها مع الآية السابقة (الآية {p.hafs.a} في عدّ حفص)
                    </p>
                  ),
                )
              ) : trError ? (
                <p className="tr-error" dir="rtl" lang="ar">{trError}</p>
              ) : (
                <p className="tr-wait" dir="rtl" lang="ar">…</p>
              )}
              {shown?.footnotes && (
                <details className="tr-notes" open={notesOpen} onToggle={(e) => setNotesOpen((e.target as HTMLDetailsElement).open)}>
                  <summary dir="rtl" lang="ar">الحواشي</summary>
                  {shown.footnotes.map((n, i) => (
                    <p key={i}>{n}</p>
                  ))}
                </details>
              )}
            </div>
          )}
          {entry && <Source entry={entry} hafs={shown?.hafs ?? []} riwaya={riwaya} />}
        </div>
      )}

      {!choose && (
        <div className="tr-foot">
          <button className="tr-step" onClick={onPrev} disabled={!onPrev || ayahId <= 1} aria-label="الآية السابقة">
            السابقة
          </button>
          <button className="tr-lang" onClick={() => setPicking(true)} aria-label="لغة الترجمة">
            {entry?.native ?? 'اللغة'}
          </button>
          <button className="tr-step" onClick={onNext} disabled={!onNext || (!!data && ayahId >= data.quran.length)} aria-label="الآية التالية">
            التالية
          </button>
        </div>
      )}
      {!choose && !noLine && (
        <label className="tr-line-toggle">
          <input type="checkbox" checked={line} onChange={(e) => setTranslationLine(e.target.checked)} />
          اكتب ترجمة كل آية أُتمّها تحت ما أقرأ (لا في الصلاة)
        </label>
      )}
    </div>
  );
};

/** Who translated it, who publishes it, its version, QuranEnc's transcript information: shown under every ayah. Each
 *  Latin piece isolated (<bdi>), or the line's directions mix («· 2026-11-21 · بعدّ»). */
const Source: React.FC<{ entry: TranslationEntry; hafs: { s: number; a: number }[]; riwaya: string }> = ({ entry, hafs, riwaya }) => (
  <div className="tr-source">
    <p>
      <bdi>{entry.translator}</bdi>
    </p>
    <p>
      <a href={entry.source} target="_blank" rel="noreferrer">
        <bdi dir="ltr">{entry.publisher}</bdi>
      </a>
      {' · '}
      {entry.version ? (
        <>
          النسخة <bdi dir="ltr">{entry.version}</bdi>
        </>
      ) : (
        <>
          كما نُشرت في <bdi dir="ltr">{entry.fetched}</bdi>
        </>
      )}
      {riwaya !== 'hafs' && riwaya !== 'shouba' && hafs.length > 0 && (
        <>
          {' · '}بعدّ حفص <bdi dir="ltr">{hafs.map((h) => `${h.s}:${h.a}`).join(', ')}</bdi>
        </>
      )}
    </p>
    {entry.description && (
      <p dir="auto" className="tr-desc">
        {entry.title} — {entry.description}
      </p>
    )}
  </div>
);

/** Searchable by any of its names (native, Arabic, English, code); the device's language first, never chosen alone. */
const LanguagePicker: React.FC<{ cat: Catalog; current: TranslationEntry | null; onPick: (e: TranslationEntry) => void; onCancel?: () => void }> = ({ cat, current, onPick, onCancel }) => {
  const [q, setQ] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const guess = useMemo(() => guessTranslation(cat, typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]), [cat]);
  const list = useMemo(() => {
    const w = langWord(q);
    const all = cat.translations.filter((e) => !w || [e.native, e.ar, e.lang, e.translator].some((n) => langWord(n).includes(w) || n.toLowerCase().includes(q.trim().toLowerCase())));
    return guess && !w ? [guess, ...all.filter((e) => e !== guess)] : all;
  }, [cat, q, guess]);
  return (
    <div className="tr-picker">
      <p className="tr-ask">{current ? 'لغة الترجمة' : 'اختر لغة الترجمة'}</p>
      <input ref={box} className="tr-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث: Français، اردو، 中文…" aria-label="ابحث عن لغة" />
      <div className="tr-list" role="listbox">
        {list.map((e) => (
          <button key={e.key} role="option" aria-selected={e === current} className={`tr-row ${e === current ? 'current' : ''}`} onClick={() => onPick(e)}>
            <span className="tr-native" lang={e.lang} dir={e.dir}>
              {e.native}
            </span>
            <span className="tr-ar">
              {e.ar}
              {e === guess && !q && <span className="tr-guess"> · لغة جهازك</span>}
              {!e.voice && <span className="tr-guess"> · كتابةً فقط</span>}
            </span>
            <span className="tr-by" dir="auto">{e.translator}</span>
          </button>
        ))}
        {!list.length && <p className="tr-wait">لا توجد ترجمة بهذه اللغة في التطبيق.</p>}
      </div>
      {onCancel && (
        <button className="tr-link" onClick={onCancel}>
          رجوع
        </button>
      )}
    </div>
  );
};

/**
 * Mounted once by App: shows the sheet when anything calls openTranslation(ayahId), on the riwaya given (the app's).
 * `?tr=2:255` (the riwaya's count) opens it at load, `&trl=<key>` with that translation: links and screenshots.
 * `praying`: salat, where it draws nothing. `noLine`: a screen with no line under the recitation (the mushaf page), so the
 * sheet does not offer it (review S2).
 */
export const TranslationRoot: React.FC<{ riwaya: string; praying?: boolean; noLine?: boolean }> = ({ riwaya, praying, noLine }) => {
  const { open } = useTr();
  const r = open?.riwaya ?? riwaya;
  useEffect(() => {
    const u = new URLSearchParams(location.search);
    const at = u.get('tr')?.match(/^(\d+):(\d+)$/);
    if (!at) return;
    loadRiwaya(riwaya as RiwayaKey).then((d) => {
      if (!hafsMapLoaded(riwaya)) registerRiwaya(riwaya, d.toHafs, d.diffs);
      const id = ayahIdOf(riwaya, +at[1], +at[2]);
      if (id) openTranslation(id, { lang: u.get('trl') ?? undefined, riwaya });
    });
  }, []);
  // in salat nothing of it is drawn, over the veil or under it (App also closes it when salat begins: review M1)
  if (!open || praying) return null;
  const go = (id: number) => openTranslation(id, { riwaya: open.riwaya });
  return <TranslationSheet riwaya={r} ayahId={open.ayahId} lang={open.lang} noLine={noLine} onClose={closeTranslation} onPrev={() => go(Math.max(1, open.ayahId - 1))} onNext={() => go(open.ayahId + 1)} />;
};

/**
 * «Translation under what he recites»: the translation of the last ayah he finished, one line under the conversation,
 * when he turned it on in the sheet and chose a language. Never in salat. A tap opens the sheet on it.
 */
export const TranslationLine: React.FC<{ riwaya: string; praying: boolean }> = ({ riwaya, praying }) => {
  const { line, lang, recited } = useTr();
  const [cat, setCat] = useState<Catalog | null>(null);
  const [t, setT] = useState<{ id: number; text: string; a?: number } | null>(null);
  const on = line && !!lang && !praying && !!recited && (recited.riwaya ?? riwaya) === riwaya;
  useEffect(() => {
    if (on) loadCatalog().then(setCat, () => {});
  }, [on]);
  const entry = cat?.translations.find((e) => e.key === lang) ?? null;
  useEffect(() => {
    if (!on || !entry || !recited) return;
    let live = true;
    Promise.all([translationOf(entry.key, riwaya, recited.id, { entry }), loadRiwaya(riwaya as RiwayaKey)]).then(
      ([x, d]) => live && setT({ id: recited.id, text: x.text, a: d.quran[recited.id - 1]?.a }),
      () => {},
    );
    return () => void (live = false);
  }, [on, entry, recited, riwaya]);
  if (!on || !entry || !t || t.id !== recited?.id) return null;
  return (
    <div className="tr-line" dir="rtl">
      <button className="tr-line-text" onClick={() => openTranslation(t.id, { riwaya })} dir={entry.dir} lang={entry.lang}>
        {t.a && <span className="tr-num">{t.a}</span>}
        {t.text}
      </button>
      <button className="tr-line-off" onClick={() => setTranslationLine(false)} aria-label="إيقاف الترجمة تحت التلاوة">
        ×
      </button>
    </div>
  );
};
