// The mushaf mode's screen: the page (MushafView), and around it the teacher's last word, the eye that shows or hides
// the writing, the voice button, and what was only reachable by voice put within reach of a thumb: the ayah's menu
// (a tap on its end sign), «ماذا أستطيع أن أقول؟», the settings, the index with its go-to and bookmarks. App.tsx runs
// the session; this only draws, and keeps what belongs to the page alone (prefs.ts).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Eye, EyeOff, History as HistoryIcon, KeyRound, LifeBuoy, Menu, MessageCircleQuestion, MessageSquareText, Mic, Settings, Square } from 'lucide-react';
import type { Options, ShownCard, Verdict, VoiceLink } from '../live/session';
import type { CompactAyah, MutashabihGroup, SurahMeta } from '../services/quranData';
import { MushafView, type MushafMarks } from './MushafView';
import { PAGES, firstAyahOn, wordKey, type MushafLayout } from './layout';
import { AyahMenu } from './AyahMenu';
import { Commands } from './Commands';
import { IndexSheet } from './IndexSheet';
import { SettingsSheet } from './SettingsSheet';
import { Sheet } from './Sheet';
import { ayahCopy, ayahFacts, similarTo, type Athman } from './facts';
import { BOOKMARKS_KEY, REPEAT_KEY, TONE_KEY, ZOOM_KEY, nextRepeat, parseBookmarks, repeatOf, store, toggleBookmark, toneOf, type Tone } from './prefs';

// The teacher's remark stays over the page 7 s, longer when it is long (an answer from al-Budur, the session's review:
// 7 s cut them off unread); a tap opens it whole in «المحادثة».
const TEACHER_MS = 7000;
const TEACHER_MS_MAX = 25000;
const remarkMs = (text: string) => Math.min(TEACHER_MS_MAX, TEACHER_MS + Math.max(0, text.length - 60) * 70);
const TOAST_MS = 3800;
const POINT_MS = 2600; // an ayah the reader was taken to stays pointed at this long
// The hint that an ayah's sign can be tapped: shown for a moment on the first visits ('n1', 'n2': so many times shown),
// never again once the menu has been opened or the hint dismissed ('1').
const SIGN_HINT_KEY = 'hifz_warsh_sign_hint';
const SIGN_HINT_MS = 9000;
const SIGN_HINT_TIMES = 3;
const hintShown = () => {
  const v = store.get(SIGN_HINT_KEY);
  return v === '1' ? SIGN_HINT_TIMES : Number(v?.slice(1)) || 0;
};
const TONE_COLOR: Record<Tone, string> = { night: '#101634', paper: '#efe3c6', black: '#000000' };

/** What the page's controls do outside the page: the session's side of them (App.tsx). */
export interface PageControls {
  /** the voice settings as they stand (set_option: the reciter, the teacher's volume, the ayat per playback) */
  options: Options;
  onOption: (name: 'reciter' | 'voice' | 'ayat_per_play', value: string) => void;
  /** the second ear (live/ear.ts) */
  ear: boolean;
  onEar: (on: boolean) => void;
  /** the settings' «كتابة الحوار» (off: «القرآن وحده»): the dim words on the hidden page follow it */
  talkWriting: boolean;
  onTalkWriting: (on: boolean) => void;
  /** «استمع» (one ayah) / «من هنا» (on to the surah's end), `times` times; resolves to '' or why it does not play */
  onListen: (ayah: CompactAyah, onward: boolean, times: number) => Promise<string>;
  /** «أقرأ من هنا»: the teacher's place with a session, where the next one starts without; false: the place is not
   *  his to choose now (an exam's question, a recording that plays) */
  onReadFrom: (ayah: CompactAyah, page: number) => boolean;
  /** an example of the commands sheet, typed to the teacher; false when it was not sent */
  onSay: (text: string) => boolean;
  /** where the last session stopped */
  lastPlace?: { s: number; a: number };
  /** the ayah the next session starts from, chosen on the page */
  startFrom?: CompactAyah;
  // «الترجمة» and «الترجمة المسموعة» of an ayah: the menu shows each entry once its handler is given
  onTranslate?: (ayahId: number) => void;
  /** resolves to '' when it plays, else why not (shown) */
  onTranslationAudio?: (ayahId: number) => Promise<string>;
  /** something the page should say for a moment (a playlist that failed after it started) */
  notice?: { id: number; text: string } | null;
  /** a page setting changed by voice (set_option tone / zoom / repeat): taken at once, as from the settings sheet */
  pageSet?: PageSet | null;
}

export interface PageSet {
  name: 'tone' | 'zoom' | 'repeat';
  value: string;
  id: number;
}

interface Props {
  layout: MushafLayout | null;
  book: { quran: Map<number, CompactAyah>; surahs: SurahMeta[]; athman: Athman } | null;
  /** the page each printed word stands on (layout.ts pageIndex) */
  pageOf: Map<string, number> | null;
  page: number;
  onPage: (page: number, byUser: boolean) => void;
  hidden: boolean;
  onHidden: (hidden: boolean) => void;
  marks: MushafMarks;
  status: string;
  position: string;
  note: string;
  active: boolean;
  busy: boolean;
  lost: boolean; // the connection is lost and not back yet: the teacher does not hear him
  speaking: boolean;
  /** the recording that plays (its label), in a session or without one */
  playing: string | null;
  link: VoiceLink;
  heard: number;
  praying: boolean;
  veil: boolean;
  onVeil: () => void;
  onStop: () => void; // «إنهاء الجلسة», as the conversation screen's button
  orbRef: React.RefObject<HTMLButtonElement | null>;
  onOrb: () => void;
  orbLabel: string;
  verdict: Verdict | ''; // the tracker's word on the last stretch: the orb's colour, as in the conversation
  onTalk: () => void; // back to the conversation screen
  card: ShownCard | null;
  onCard: () => void;
  teacher: { id: number; text: string } | null;
  needsKey: boolean;
  history: unknown[];
  geminiKey: string | null;
  localOnly: string; // with a Gemini key alone: where the sessions are kept (this phone only)
  onKey: () => void;
  sheets: React.ReactNode;
  renderHistory: (onClose: () => void) => React.ReactNode;
  renderTalk: (onClose: () => void) => React.ReactNode; // this session as the conversation screen writes it
  controls: PageControls;
  /** an ayah to go to and point at once the page is drawn: a similar ayah picked in the talk screen's ayah menu (n: a
   *  new pick each time) */
  pointAt?: { id: number; n: number } | null;
  onPointed?: () => void;
}

// The mutashabihat built from the mushaf's text (half a megabyte): fetched when «المتشابهات» is first asked for (here,
// or in the talk screen's ayah menu in Warsh, App.tsx).
let groups: Promise<MutashabihGroup[]> | null = null;
export const loadGroups = () =>
  (groups ??= fetch('/riwayat/warsh/mutashabihat.json')
    .then((r) => (r.ok ? r.json() : []))
    .then((x) => (Array.isArray(x) ? (x as MutashabihGroup[]) : []))
    .catch(() => ((groups = null), [])));

type SheetName = 'index' | 'menu' | 'history' | 'talk' | 'say' | 'settings';

/** What holds the arrow keys while it is open: the page's own sheets and dialogs, and the translation sheet over the
 *  page, whose arrows move its ayah (review S5: they turned the mushaf too, and in a session moved his place). */
export const KEYS_HELD_BY = 'dialog[open], .sheet, .tr-sheet';

export const MushafScreen: React.FC<Props> = (p) => {
  const [said, setSaid] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [menu, setMenu] = useState<{ id: number; rect: DOMRect } | null>(null); // the ayah whose menu is open
  const [pointed, setPointed] = useState<number | null>(null); // the ayah the reader was just taken to
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [bookmarks, setBookmarks] = useState(() => parseBookmarks(store.get(BOOKMARKS_KEY)));
  const [tone, setTone] = useState<Tone>(() => toneOf(store.get(TONE_KEY)));
  const [zoom, setZoom] = useState(() => store.get(ZOOM_KEY) === '1');
  const [repeat, setRepeat] = useState(() => repeatOf(store.get(REPEAT_KEY)));
  const [signHint, setSignHint] = useState(() => hintShown() < SIGN_HINT_TIMES);
  const pointTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { book, pageOf, controls } = p;

  useEffect(() => {
    if (!p.teacher) return;
    setSaid(p.teacher.text);
    const t = setTimeout(() => setSaid(null), remarkMs(p.teacher.text));
    return () => clearTimeout(t);
  }, [p.teacher]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast]);
  const tell = useCallback((text: string) => setToast({ id: Date.now(), text }), []);
  useEffect(() => {
    if (controls.notice) tell(controls.notice.text);
  }, [controls.notice]);
  useEffect(() => {
    const x = controls.pageSet;
    if (!x) return;
    if (x.name === 'tone') setTone(toneOf(x.value));
    else if (x.name === 'zoom') setZoom(x.value === 'on');
    else setRepeat(repeatOf(x.value));
  }, [controls.pageSet]);

  // the page's own keeping
  useEffect(() => store.set(BOOKMARKS_KEY, bookmarks.length ? JSON.stringify(bookmarks) : null), [bookmarks]);
  useEffect(() => store.set(ZOOM_KEY, zoom ? '1' : null), [zoom]);
  useEffect(() => store.set(REPEAT_KEY, repeat > 1 ? String(repeat) : null), [repeat]);
  // the tone is the whole screen's while the page is on it (index.css reads it from the root), and the browser's bar's
  useEffect(() => {
    store.set(TONE_KEY, tone === 'night' ? null : tone);
    const root = document.documentElement;
    const bar = document.querySelector('meta[name=theme-color]');
    const was = bar?.getAttribute('content') ?? '';
    if (tone === 'night') delete root.dataset.tone;
    else root.dataset.tone = tone;
    bar?.setAttribute('content', TONE_COLOR[tone]);
    return () => {
      delete root.dataset.tone;
      bar?.setAttribute('content', was);
    };
  }, [tone]);

  const hintUp = signHint && !p.active && !!p.layout && !!book;
  useEffect(() => {
    if (!hintUp) return;
    const t = setTimeout(() => {
      setSignHint(false);
      store.set(SIGN_HINT_KEY, `n${hintShown() + 1}`);
    }, SIGN_HINT_MS);
    return () => clearTimeout(t);
  }, [hintUp]);

  // in salat the screen is the veil's: nothing stays open under it
  useEffect(() => {
    if (!p.praying) return;
    setSheet(null);
    setMenu(null);
  }, [p.praying]);

  const marked = useMemo(() => new Set(bookmarks.map((b) => b.id)), [bookmarks]);
  const byPlace = useMemo(() => new Map(book ? [...book.quran.values()].map((x) => [`${x.s}:${x.a}`, x]) : []), [book]);
  const list = useMemo(() => (book ? [...book.quran.values()] : []), [book]);
  const pageOfAyah = useCallback((id: number, k = 0) => pageOf?.get(wordKey(id, k)), [pageOf]);
  const surahName = useCallback((s: number) => book?.surahs.find((x) => x.no === s)?.name_ar ?? String(s), [book]);
  const firstHere = p.layout && book ? book.quran.get(firstAyahOn(p.layout, p.page) ?? 0) : undefined;

  /** To a page (the index, a bookmark, a similar ayah); the ayah meant is pointed at for a moment. */
  const go = useCallback(
    (page: number, ayahId?: number) => {
      p.onPage(page, true);
      setSheet(null);
      clearTimeout(pointTimer.current);
      setPointed(ayahId ?? null);
      if (ayahId) pointTimer.current = setTimeout(() => setPointed(null), POINT_MS);
    },
    [p.onPage],
  );
  const goAyah = (id: number) => {
    const page = pageOfAyah(id) ?? book?.quran.get(id)?.p;
    if (page) go(page, id);
  };
  // a similar ayah picked on the talk screen: as if picked from this page's own menu, once the page is there
  const pointedFor = useRef(0);
  useEffect(() => {
    if (!p.pointAt || pointedFor.current === p.pointAt.n || !p.layout || !book || !pageOf) return;
    pointedFor.current = p.pointAt.n;
    goAyah(p.pointAt.id);
    p.onPointed?.(); // used once: a page opened again later must not go back to it (RV16 B1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.pointAt, p.layout, book, pageOf]);

  // a laptop has no finger to swipe with: the arrows turn the page (the next one is to the left)
  const turn = useRef((_by: number) => {});
  turn.current = (by) => {
    const next = Math.min(PAGES, Math.max(1, p.page + by));
    if (next !== p.page) p.onPage(next, true);
  };
  const open = !!sheet || !!menu;
  useEffect(() => {
    if (open) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.altKey || e.ctrlKey || e.metaKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || document.querySelector(KEYS_HELD_BY)) return;
      if (e.key === 'ArrowLeft' || e.key === 'PageDown') turn.current(1);
      else if (e.key === 'ArrowRight' || e.key === 'PageUp') turn.current(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const openMenu = useCallback((id: number, sign: HTMLElement) => {
    setMenu({ id, rect: sign.getBoundingClientRect() });
    setPointed(null);
    setSignHint(false);
    store.set(SIGN_HINT_KEY, '1');
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const closeSheet = useCallback(() => setSheet(null), []);

  const menuAyah = menu && book ? book.quran.get(menu.id) : undefined;
  const listen = (x: CompactAyah, onward: boolean) => {
    controls.onListen(x, onward, onward ? 1 : repeat).then((why) => why && tell(why), () => tell('تعذّر تشغيل التسجيل.'));
  };
  const readFrom = (x: CompactAyah) => {
    if (!controls.onReadFrom(x, pageOfAyah(x.id) ?? x.p)) return tell('لا يتغيّر موضعك الآن: في اختبار، أو والتلاوة المسجّلة تُتلى.');
    tell(p.active ? `يتابعك شيخك من سورة ${surahName(x.s)}، الآية ${x.a}` : `تبدأ جلستك من سورة ${surahName(x.s)}، الآية ${x.a}: اضغط الدائرة واقرأ`);
  };
  const bookmark = (x: CompactAyah) => {
    setBookmarks((b) => toggleBookmark(b, x.id, Date.now()));
    tell(marked.has(x.id) ? 'أُزيلت العلامة' : 'وُضعت العلامة: تجدها في الفهرس');
  };
  const say = (text: string) => {
    const sent = controls.onSay(text);
    if (sent) tell(`أُرسل إلى شيخك: «${text}»`);
    return sent;
  };

  // one line, cut at its end: what to do first (a recording's label is long: the reciter, the surah, the ayah)
  const line = p.playing && !p.busy // (connecting, or the connection lost: that comes first)
    ? `المس الدائرة للإيقاف · ${p.playing}`
    : p.active
      ? p.status
      : controls.startFrom
        ? `تبدأ من ${surahName(controls.startFrom.s)} · ${controls.startFrom.a}`
        : p.position || 'ورش عن نافع';

  return (
    <div className="app mapp">
      <header className="mtop">
        <span className="mbrand">المُسَمِّع · وضع المصحف</span>
        <span className={`mstatus ${p.active ? 'on' : ''} ${p.lost ? 'lost' : ''}`} aria-live="polite">
          {p.praying && <span className="prayer">في الصلاة</span>}
          <span className="mstatus-text">{line}</span>
        </span>
        {/* back to the conversation at a glance, as its book button leads here (owner 2026-12-07 00:40, 01:33: «هناك
            طريقة مرئية للانتقال إلى وضع المصحف ولا توجد طريقة مرئية قريبة للانتقال إلى وضع الكلام») */}
        <button className="mode-btn mtalk" onClick={p.onTalk} aria-label="شاشة الكلام: الكلام بدل صفحة المصحف" title="شاشة الكلام">
          <Mic size={18} aria-hidden="true" />
        </button>
      </header>

      <main className="mstage">
        {p.layout && book ? (
          <MushafView
            layout={p.layout}
            quran={book.quran}
            surahs={book.surahs}
            page={p.page}
            onPage={p.onPage}
            hidden={p.hidden}
            marks={p.marks}
            athman={book.athman}
            zoom={zoom}
            sel={menu?.id ?? pointed}
            bookmarks={marked}
            onAyah={openMenu}
          />
        ) : (
          <p className="mloading">{p.note || 'يُفتح المصحف…'}</p>
        )}
        {p.card && (
          <button className="card mcard" onClick={p.onCard} aria-label="إخفاء">
            <span className="card-title">{p.card.title}</span>
            <span className="quran">{p.card.text}</span>
          </button>
        )}
        {said && (
          <button
            className="msaid"
            aria-live="polite"
            onClick={() => {
              setSaid(null);
              setSheet('talk');
            }}
          >
            {said}
          </button>
        )}
        {p.note && p.layout && <p className="note mnote" role={p.lost ? 'alert' : undefined}>{p.note}</p>}
        {toast && !p.note && (
          <p key={toast.id} className="mtoast" role="status">
            {toast.text}
          </p>
        )}
        {hintUp && !said && !toast && !p.note && (
          <button
            className="mhint"
            onClick={() => {
              setSignHint(false);
              store.set(SIGN_HINT_KEY, '1');
            }}
            aria-label="إخفاء التلميح"
          >
            اضغط علامة آخر الآية <span className="mhint-sign" aria-hidden="true">۝</span> للاستماع والعلامة وغيرهما
          </button>
        )}
      </main>

      {p.needsKey && !p.active && (
        <div className="mkey">
          <span>ليسمعك شيخك يحتاج التطبيق مفتاح Gemini، وهو مجاني من Google.</span>
          <button className="key-start" onClick={p.onKey}>أدخل مفتاحك</button>
        </div>
      )}

      <footer className="mbar">
        <button className={`mtool ${p.hidden ? 'lit' : ''}`} onClick={() => p.onHidden(!p.hidden)} aria-label={p.hidden ? 'أظهر الكتابة' : 'أخفِ الكتابة'} aria-pressed={p.hidden}>
          {p.hidden ? <EyeOff size={22} aria-hidden="true" /> : <Eye size={22} aria-hidden="true" />}
          <span>{p.hidden ? 'مخفية' : 'ظاهرة'}</span>
        </button>
        <button className="mtool" onClick={() => setSheet('say')} aria-label="ماذا أستطيع أن أقول؟">
          <MessageCircleQuestion size={22} aria-hidden="true" />
          <span>ماذا أقول؟</span>
        </button>
        <button
          ref={p.orbRef}
          className={`orb morb ${p.active ? 'on' : ''} ${p.speaking ? 'speaking' : ''} ${p.busy ? 'busy' : ''} ${p.lost ? 'lost' : ''} ${p.verdict} ${p.link !== 'quiet' ? p.link : ''}`}
          onClick={p.onOrb}
          aria-label={p.orbLabel}
        >
          <span className="halo" aria-hidden="true" />
          {p.heard > 0 && <span key={p.heard} className="ripple" aria-hidden="true" />}
          <span className="dot" aria-hidden="true" />
        </button>
        <button className="mtool" onClick={() => setSheet('index')} aria-label="الفهرس">
          <BookOpen size={22} aria-hidden="true" />
          <span>الفهرس</span>
        </button>
        <button className="mtool" onClick={() => setSheet('menu')} aria-label="المزيد">
          <Menu size={22} aria-hidden="true" />
          <span>المزيد</span>
        </button>
      </footer>

      {p.praying && p.veil && (
        <button className={`veil ${p.lost ? 'lost' : ''}`} onClick={p.onVeil} aria-label="إظهار الشاشة">
          <span>{p.lost ? 'في الصلاة · انقطع الاتصال' : 'في الصلاة'}</span>
        </button>
      )}

      {menu && menuAyah && book && (
        <AyahMenu
          ayah={menuAyah}
          facts={ayahFacts(menuAyah, book.surahs, book.athman, pageOfAyah(menuAyah.id))}
          anchor={menu.rect}
          bookmarked={marked.has(menuAyah.id)}
          repeat={repeat}
          active={p.active}
          onClose={closeMenu}
          onListen={(onward) => listen(menuAyah, onward)}
          onRepeat={() => setRepeat(nextRepeat)}
          onReadFrom={() => readFrom(menuAyah)}
          onBookmark={() => bookmark(menuAyah)}
          copyText={ayahCopy(menuAyah, book.surahs)}
          loadSimilar={() => loadGroups().then((g) => similarTo(menuAyah, list, g))}
          surahName={surahName}
          onGo={goAyah}
          onTranslate={controls.onTranslate && (() => controls.onTranslate!(menuAyah.id))}
          onTranslationAudio={controls.onTranslationAudio && (() => void controls.onTranslationAudio!(menuAyah.id).then((why) => why && tell(why), () => tell('تعذّر تشغيل الترجمة المسموعة.')))}
          praying={p.praying}
        />
      )}

      {sheet === 'index' && book && (
        <IndexSheet
          surahs={book.surahs}
          quran={book.quran}
          byPlace={byPlace}
          athman={book.athman}
          page={p.page}
          surahNow={firstHere?.s}
          pageOf={pageOfAyah}
          bookmarks={bookmarks}
          onUnmark={(id) => setBookmarks((b) => b.filter((x) => x.id !== id))}
          lastPlace={controls.lastPlace}
          onGo={go}
          onClose={closeSheet}
        />
      )}
      {sheet === 'say' && <Commands mode="mushaf" active={p.active && !p.praying} onSay={say} onClose={closeSheet} />}
      {sheet === 'settings' && (
        <SettingsSheet
          options={controls.options}
          onOption={controls.onOption}
          repeat={repeat}
          onRepeat={setRepeat}
          hidden={p.hidden}
          onHidden={p.onHidden}
          ear={controls.ear}
          onEar={controls.onEar}
          zoom={zoom}
          onZoom={setZoom}
          tone={tone}
          onTone={setTone}
          talkWriting={controls.talkWriting}
          onTalkWriting={controls.onTalkWriting}
          active={p.active}
          onClose={closeSheet}
        />
      )}
      {sheet === 'menu' && (
        <Sheet title="المزيد" onClose={closeSheet} className="mmore">
          {p.active && p.position && <p className="mwhere">{p.position}</p>}
          <p className="mmore-help">
            اضغط الدائرة واقرأ من الصفحة التي أمامك: يسكت شيخك ما دمتَ مصيباً، ويقول «أعِد» عند الخطأ. وإذا وقفتَ فقل «افتح» يفتح عليك بصوت القارئ المسجّل، أو أظهِر الصفحة بالعين، أو اضغط عليها مطوّلاً. واضغط علامة آخر الآية لقائمتها: «استمع» (بعدد مرات «التكرار»)، و«من هنا» إلى آخر السورة، و«أقرأ من هنا»، و«الترجمة» مكتوبةً و«ترجمة مسموعة»، و«المتشابهات»، و«علامة» تجدها في الفهرس، و«نسخ» و«مشاركة»، ومعها موضع الآية: صفحتها وجزؤها وحزبها.
          </p>
          <nav className="mmore-list" aria-label="المزيد">
            <button type="button" onClick={() => setSheet('say')}>
              <MessageCircleQuestion size={20} aria-hidden="true" />
              ماذا أستطيع أن أقول؟
            </button>
            <button type="button" onClick={() => setSheet('settings')}>
              <Settings size={20} aria-hidden="true" />
              الإعدادات
            </button>
            <button type="button" onClick={() => setSheet('talk')}>
              <MessageSquareText size={20} aria-hidden="true" />
              المحادثة
            </button>
            {p.history.length > 0 && (
              <button type="button" onClick={() => setSheet('history')}>
                <HistoryIcon size={20} aria-hidden="true" />
                الجلسات السابقة ({p.history.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSheet(null);
                p.onKey();
              }}
            >
              <KeyRound size={20} aria-hidden="true" />
              {p.geminiKey ? 'مفتاح Gemini' : 'أدخل مفتاح Gemini'}
            </button>
            <a href="/guide">
              <LifeBuoy size={20} aria-hidden="true" />
              دليل البدء
            </a>
            <button
              type="button"
              onClick={() => {
                setSheet(null);
                p.onTalk();
              }}
            >
              <Mic size={20} aria-hidden="true" />
              شاشة الكلام (المُسَمِّع برواياته الثماني)
            </button>
            {p.active && (
              <button
                type="button"
                className="mend"
                onClick={() => {
                  setSheet(null);
                  p.onStop();
                }}
              >
                <Square size={18} aria-hidden="true" />
                إنهاء الجلسة
              </button>
            )}
          </nav>
          {p.localOnly && <p className="faint">{p.localOnly}</p>}
        </Sheet>
      )}
      {sheet === 'history' && p.renderHistory(closeSheet)}
      {sheet === 'talk' && p.renderTalk(closeSheet)}
      {p.sheets}
    </div>
  );
};
