// The ayah's menu: a tap on an ayah's end sign opens it beside the sign (MushafView marks the ayah's words while it
// is open). What the voice can ask of an ayah, within reach of a thumb: hear it, recite from it, its translation, the
// ayat that read like it, a bookmark, a copy. A modal <dialog> placed by the sign's rectangle: Escape, the back
// gesture and a tap elsewhere close it, and the focus goes back to the sign.
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, BookmarkCheck, Check, Copy, Headphones, Languages, Layers, ListEnd, Mic, Play, Repeat, Share2 } from 'lucide-react';
import type { CompactAyah } from '../services/quranData';
import { ayahTitle, factsLine, type AyahFacts, type SimilarAyah } from './facts';
import { useLightDismiss, useModal } from './Sheet';

interface Props {
  ayah: CompactAyah;
  facts: AyahFacts;
  /** the sign's rectangle on the screen when it was tapped */
  anchor: DOMRect;
  bookmarked: boolean;
  repeat: number;
  /** «أقرأ من هنا» with a session running sets the teacher's place; without one it is where the next session starts */
  active: boolean;
  onClose: () => void;
  onListen: (onward: boolean) => void;
  onRepeat: () => void;
  // the page's own entries: absent on the talk screen outside Warsh (owner's lean 2026-12-16, d-ayah-menu), and the
  // menu shows them only when given, as «الترجمة»
  onReadFrom?: () => void;
  onBookmark?: () => void;
  copyText: string;
  loadSimilar?: () => Promise<SimilarAyah[]>;
  /** name of the surah an ayah is in, for the similar list */
  surahName: (s: number) => string;
  onGo: (ayahId: number) => void;
  onTranslate?: () => void;
  onTranslationAudio?: () => void;
  /** salat: nothing of the translations is offered (review M1: the veil lifted, a tap on a sign, «ترجمة مسموعة» played) */
  praying?: boolean;
}

const GAP = 10; // between the sign and the menu
const EDGE = 8; // between the menu and the screen's edge

/** The grid's columns for n actions: rows that end clean (10 → 5 + 5, 9 → 3 × 3, 8 → 4 + 4, 6 → 3 + 3); else four
 *  columns and a short last row, centred (7 → 4 + 3). The main session's look at 9 in 4 columns: a row of one. */
export const gridCols = (n: number): number => (n > 5 && n % 5 === 0 ? 5 : n % 4 === 0 ? 4 : n % 3 === 0 ? 3 : Math.min(4, n));

export const AyahMenu: React.FC<Props> = (p) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<{ top: number; left: number; caret: number; above: boolean } | null>(null);
  const [similar, setSimilar] = useState<SimilarAyah[] | 'loading' | null>(null);
  const [copied, setCopied] = useState(false);
  useModal(ref, p.onClose);
  useLightDismiss(ref, p.onClose);

  // beside the sign: under it where there is room, else over it; never off the screen
  const place = useCallback(() => {
    const d = ref.current;
    if (!d) return;
    const { width: w, height: h } = d.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const x = p.anchor.left + p.anchor.width / 2;
    const below = p.anchor.bottom + GAP;
    const above = p.anchor.top - GAP - h;
    const fitsBelow = below + h <= vh - EDGE;
    const top = fitsBelow ? below : above >= EDGE ? above : Math.max(EDGE, vh - h - EDGE);
    const left = Math.max(EDGE, Math.min(x - w / 2, vw - w - EDGE));
    setAt({ top, left, caret: Math.max(18, Math.min(x - left, w - 18)), above: !fitsBelow && above >= EDGE });
  }, [p.anchor]);
  useLayoutEffect(() => {
    place();
    const d = ref.current;
    if (!d || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(place); // the similar list is longer than the actions
    ro.observe(d);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [place]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(p.copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* no clipboard here (an insecure page): nothing to say */
    }
  };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const share = () => {
    navigator.share({ text: p.copyText }).catch(() => {});
    p.onClose();
  };
  const showSimilar = () => {
    setSimilar('loading');
    p.loadSimilar?.().then(setSimilar, () => setSimilar([]));
  };

  const act = (fn: () => void) => () => {
    fn();
    p.onClose();
  };

  const actions = [
    <button key="listen" type="button" autoFocus onClick={act(() => p.onListen(false))}>
      <Play size={20} aria-hidden="true" />
      <span>استمع</span>
    </button>,
    <button key="onward" type="button" onClick={act(() => p.onListen(true))} aria-label="استمع من هنا إلى آخر السورة">
      <ListEnd size={20} aria-hidden="true" />
      <span>من هنا</span>
    </button>,
    <button key="repeat" type="button" onClick={p.onRepeat} aria-label={`مرات الاستماع: ${p.repeat}، اضغط للتغيير`}>
      <Repeat size={20} aria-hidden="true" />
      <span>
        التكرار <bdi>×{p.repeat}</bdi>
      </span>
    </button>,
    p.onReadFrom && <button key="read" type="button" onClick={act(p.onReadFrom)} aria-label={p.active ? 'أقرأ من هنا: يتابعك شيخك من هذه الآية' : 'أقرأ من هنا: تبدأ الجلسة من هذه الآية'}>
      <Mic size={20} aria-hidden="true" />
      <span>أقرأ من هنا</span>
    </button>,
    p.onTranslate && !p.praying && (
      <button key="tr" type="button" onClick={act(p.onTranslate)}>
        <Languages size={20} aria-hidden="true" />
        <span>الترجمة</span>
      </button>
    ),
    p.onTranslationAudio && !p.praying && (
      <button key="tr-audio" type="button" onClick={act(p.onTranslationAudio)} aria-label="الترجمة المسموعة">
        <Headphones size={20} aria-hidden="true" />
        <span>ترجمة مسموعة</span>
      </button>
    ),
    p.loadSimilar && <button key="similar" type="button" onClick={showSimilar}>
      <Layers size={20} aria-hidden="true" />
      <span>المتشابهات</span>
    </button>,
    p.onBookmark && <button key="mark" type="button" className={p.bookmarked ? 'lit' : ''} onClick={p.onBookmark} aria-pressed={p.bookmarked} aria-label={p.bookmarked ? 'أزل العلامة' : 'ضع علامة'}>
      {p.bookmarked ? <BookmarkCheck size={20} aria-hidden="true" /> : <Bookmark size={20} aria-hidden="true" />}
      <span>علامة</span>
    </button>,
    <button key="copy" type="button" onClick={copy} aria-label="انسخ نص الآية ومرجعها">
      {copied ? <Check size={20} aria-hidden="true" /> : <Copy size={20} aria-hidden="true" />}
      <span aria-live="polite">{copied ? 'نُسخت' : 'نسخ'}</span>
    </button>,
    canShare && (
      <button key="share" type="button" onClick={share}>
        <Share2 size={20} aria-hidden="true" />
        <span>مشاركة</span>
      </button>
    ),
  ].filter(Boolean);
  const cols = gridCols(actions.length);

  return (
    <dialog
      ref={ref}
      className={`amenu ${at?.above ? 'above' : ''} ${cols === 5 ? 'wide' : ''}`}
      aria-label={`${ayahTitle(p.facts)}: خيارات الآية`}
      // (not yet placed: unseen, but not `visibility: hidden`, or the browser could not give its first button the focus)
      style={{ top: at?.top ?? 0, left: at?.left ?? 0, opacity: at ? undefined : 0, '--caret': `${at?.caret ?? 0}px` } as React.CSSProperties}
    >
      <header className="amenu-head">
        <h2>{ayahTitle(p.facts)}</h2>
        <p>{factsLine(p.facts)}</p>
      </header>
      {similar === null ? (
        <div className="amenu-grid" style={{ '--cols': cols } as React.CSSProperties}>
          {actions}
        </div>
      ) : (
        <div className="amenu-similar">
          {similar === 'loading' ? (
            <p className="faint">يُبحث في المصحف…</p>
          ) : similar.length ? (
            similar.map((x) => (
              <button key={x.ayah.id} type="button" onClick={act(() => p.onGo(x.ayah.id))}>
                <span className="amenu-sim-cue">{x.cue ?? x.ayah.t.split(/\s+/).slice(0, 5).join(' ')}</span>
                <span className="amenu-sim-where">
                  {p.surahName(x.ayah.s)} · {x.ayah.a}
                </span>
              </button>
            ))
          ) : (
            <p className="faint">لا آية في المصحف تشبه هذه في ألفاظها.</p>
          )}
          <button type="button" className="link" onClick={() => setSimilar(null)}>
            رجوع
          </button>
        </div>
      )}
    </dialog>
  );
};
