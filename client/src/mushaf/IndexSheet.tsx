// The index: the surahs, the mushaf's own division (30 ajza', 60 ahzab), the reader's bookmarks, and a field that
// goes to a page or to an ayah («300», «الكهف 10», «18:10»).
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { CompactAyah, SurahMeta } from '../services/quranData';
import { ayahText, hizbStart, juzStart, parseAyahRef, type Athman } from './facts';
import { PAGES } from './layout';
import type { Bookmark } from './prefs';
import { Sheet } from './Sheet';

type Tab = 'surahs' | 'parts' | 'marks';

interface Props {
  surahs: SurahMeta[];
  quran: Map<number, CompactAyah>;
  byPlace: Map<string, CompactAyah>; // «s:a» → ayah
  athman: Athman;
  page: number;
  /** the surah of the first ayah on the page shown */
  surahNow?: number;
  /** the page a word of an ayah stands on (k: its printed word, 0 by default) */
  pageOf: (ayahId: number, k?: number) => number | undefined;
  bookmarks: Bookmark[];
  onUnmark: (ayahId: number) => void;
  /** where the last session stopped, if it is known */
  lastPlace?: { s: number; a: number };
  /** ayahId: the ayah to point at on the page once there */
  onGo: (page: number, ayahId?: number) => void;
  onClose: () => void;
}

export const IndexSheet: React.FC<Props> = (p) => {
  const [tab, setTab] = useState<Tab>('surahs');
  const [q, setQ] = useState('');
  const [miss, setMiss] = useState(false);
  const here = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (tab === 'surahs') here.current?.scrollIntoView({ block: 'center' });
  }, [tab]);

  const name = (s: number) => p.surahs.find((x) => x.no === s)?.name_ar ?? String(s);
  const goAyah = (x: CompactAyah | undefined, k = 0) => {
    const page = x && (p.pageOf(x.id, k) ?? x.p);
    if (x && page) p.onGo(page, x.id);
    return !!(x && page);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = q.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
    if (/^\d+$/.test(t)) {
      const n = Number(t);
      if (n >= 1 && n <= PAGES) return p.onGo(n);
      return setMiss(true);
    }
    const at = parseAyahRef(t, p.surahs, p.surahNow);
    if (!at || !goAyah(p.byPlace.get(`${at.s}:${at.a}`))) setMiss(true);
  };

  const last = p.lastPlace && p.byPlace.get(`${p.lastPlace.s}:${p.lastPlace.a}`);
  return (
    <Sheet title="الفهرس" tall onClose={p.onClose} className="mindex-sheet">
      <form className="mgoto" onSubmit={submit} role="search">
        <label htmlFor="mgoto-q">اذهب إلى</label>
        <input
          id="mgoto-q"
          enterKeyHint="go"
          autoComplete="off"
          placeholder={`صفحة (${p.page})، أو «الكهف 10»`}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setMiss(false);
          }}
          aria-invalid={miss}
          aria-describedby={miss ? 'mgoto-miss' : undefined}
        />
        <button type="submit" className="mgoto-go" disabled={!q.trim()}>
          اذهب
        </button>
      </form>
      {miss && (
        <p id="mgoto-miss" className="mgoto-miss" role="alert">
          لم أجد هذا الموضع. اكتب رقم صفحة من 1 إلى {PAGES}، أو اسم سورة ورقم آية.
        </p>
      )}
      <div className="mtabs" role="group" aria-label="أقسام الفهرس">
        {(
          [
            ['surahs', 'السور'],
            ['parts', 'الأجزاء والأحزاب'],
            ['marks', `العلامات${p.bookmarks.length ? ` (${p.bookmarks.length})` : ''}`],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'surahs' && (
        <div className="mindex">
          {p.surahs.map((s) => (
            <button key={s.no} ref={s.no === p.surahNow ? here : undefined} type="button" className={`mindex-row ${s.no === p.surahNow ? 'here' : ''}`} onClick={() => p.onGo(s.start_page, p.byPlace.get(`${s.no}:1`)?.id)}>
              <span className="mindex-no">{s.no}</span>
              <span className="mindex-name">{s.name_ar}</span>
              <span className="mindex-page">
                {s.ayah_count} آية · ص {s.start_page}
              </span>
            </button>
          ))}
        </div>
      )}

      {tab === 'parts' && (
        <div className="mindex">
          {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => {
            const x = juzStart(p.quran.values(), j);
            return (
              <div key={j} className="mpart">
                <button type="button" className="mpart-juz" onClick={() => goAyah(x)}>
                  <span className="mindex-name">الجزء {j}</span>
                  <span className="mindex-page">{x ? `${name(x.s)} · ص ${p.pageOf(x.id) ?? x.p}` : ''}</span>
                </button>
                {[2 * j - 1, 2 * j].map((h) => {
                  const at = hizbStart(p.athman, h);
                  const y = at && p.byPlace.get(`${at.s}:${at.a}`);
                  return y ? (
                    <button key={h} type="button" className="mpart-hizb" onClick={() => goAyah(y, at!.k)} aria-label={`الحزب ${h}، الصفحة ${p.pageOf(y.id, at!.k) ?? y.p}`}>
                      الحزب {h}
                    </button>
                  ) : null;
                })}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'marks' && (
        <div className="mindex">
          {last && (
            <button type="button" className="mindex-row mark-row last" onClick={() => goAyah(last)}>
              <span className="mindex-name">حيث وقفتَ في آخر جلسة</span>
              <span className="mindex-page">
                {name(last.s)} · {last.a}
              </span>
            </button>
          )}
          {p.bookmarks.map((b) => {
            const x = p.quran.get(b.id);
            if (!x) return null;
            return (
              <div key={b.id} className="mark">
                <button type="button" className="mindex-row mark-row" onClick={() => goAyah(x)}>
                  <span className="mark-text">{ayahText(x).split(/\s+/).slice(0, 6).join(' ')}</span>
                  <span className="mindex-page">
                    {name(x.s)} · {x.a} · ص {p.pageOf(x.id) ?? x.p}
                  </span>
                </button>
                <button type="button" className="mark-del" onClick={() => p.onUnmark(b.id)} aria-label={`أزل علامة سورة ${name(x.s)}، الآية ${x.a}`}>
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            );
          })}
          {!p.bookmarks.length && <p className="faint mark-none">لا علامات بعد. اضغط علامة آخر الآية في الصفحة ثم «علامة».</p>}
        </div>
      )}
    </Sheet>
  );
};
