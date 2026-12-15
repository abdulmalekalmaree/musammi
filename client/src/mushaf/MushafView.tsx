// The mushaf, page by page, as the Madina mushaf sets it (layout.ts), in the app's Warsh font. Swiped like a printed
// mushaf (the next page is to the left). Hidden, only the words recited right are written (the rest keep their place);
// pressing and holding the page shows it while held. A tap on an ayah's end sign asks for its menu (AyahMenu.tsx).
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CompactAyah, SurahMeta } from '../services/quranData';
import { PAGES, printedWords, wordKey, type MushafLayout, type PageLine } from './layout';
import { ayahNumberLayout } from './ayahNumber';
import { pageLine, type Athman } from './facts';
import { zoomedFont } from './prefs';
import './mushaf.css';

const BASMALA = 'بِسْمِ اِ۬للَّهِ اِ۬لرَّحْمَٰنِ اِ۬لرَّحِيمِ';
const NEAR = 1; // pages rendered on each side of the one shown
const PEEK_MS = 350;

export interface MushafMarks {
  on: Set<string>; // recited right (wordKey)
  fresh: Set<string>; // just written: in the ink colour for a moment
  missed: Set<string>; // where a «أعد» fell this session (stays marked, faintly)
  miss: string | null; // where the last «أعد» fell
  expect?: string | null; // the word that «أعد» sent him back to, until he reads it (session.ts onExpected)
  play: string | null; // the word the recording is at
  hafs: Map<string, HafsMark>; // read the Hafs way: those letters in Hafs's ink, as the conversation marks them
  doubt: Set<string>; // his stretch reached it and it was not followed: written dim on a hidden page, as the conversation does
}

/** A word read the Hafs way: the word as the tracker writes it, and the ranges of its letters that differ. */
export interface HafsMark {
  t: string;
  d: [number, number][];
}

interface Props {
  layout: MushafLayout;
  quran: Map<number, CompactAyah>;
  surahs: SurahMeta[];
  page: number;
  /** byUser: swiped there (not moved by the recitation or a recording) */
  onPage: (page: number, byUser: boolean) => void;
  hidden: boolean;
  marks: MushafMarks;
  athman: Athman;
  /** the larger page: it scrolls inside its frame (prefs.ts zoomedFont) */
  zoom: boolean;
  /** the ayah pointed at: its menu is open, or the reader was just taken to it */
  sel: number | null;
  /** the ayat that carry the reader's bookmark */
  bookmarks: Set<number>;
  /** an ayah's end sign was tapped: its menu opens beside it */
  onAyah: (ayahId: number, sign: HTMLElement) => void;
}

/** What the page's ayah signs need. */
interface Signs {
  sel: number | null;
  bookmarks: Set<number>;
  tap: (ayahId: number, sign: HTMLElement) => void;
}

export const MushafView: React.FC<Props> = ({ layout, quran, surahs, page, onPage, hidden, marks, athman, zoom, sel, bookmarks, onAyah }) => {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [peek, setPeek] = useState(false);
  const shown = useRef(page); // the page the scroll position shows
  const moving = useRef(false); // a scroll the app asked for: not the reciter's
  const peekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const peeked = useRef(false); // the press that just ended showed the page: it is not a tap on a sign

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // the page changed from outside (recitation, a recording, the index), or the width did: scroll there. A swipe
  // already shows the page it reports, and scrolling it again mid-swipe would jerk it.
  const placedAt = useRef(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !size.w || (shown.current === page && placedAt.current === size.w)) return;
    placedAt.current = size.w;
    moving.current = true;
    shown.current = page;
    el.scrollTo({ left: -(page - 1) * size.w, behavior: 'instant' as ScrollBehavior });
    requestAnimationFrame(() => (moving.current = false));
  }, [page, size.w]);

  // the ayah pointed at on a larger page may be below what is seen: brought into view
  useEffect(() => {
    if (sel === null || !zoom) return;
    box.current?.querySelector('.w.sel')?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [sel, zoom, page]);

  // the larger page follows the writing by itself (owner 2026-12-07 00:40, 14:06: «في وضع التكبير هذا… تتحرك الصفحة
  // لوحدها… حتى يمكن للقارئ أن يتابع ما يكتب… دون تدخل منه»): the word the recording is at, else the newest written,
  // else the one «أعِد» sent him back to. Only that page's own frame moves (not the pager), and only when the word is
  // out of sight or on its last line: a page he scrolled himself stays where he put it until the next word needs it.
  const follow = marks.play ?? (marks.fresh.size ? [...marks.fresh].at(-1)! : null) ?? marks.expect ?? null;
  useEffect(() => {
    if (!zoom || !follow) return;
    const frame = box.current?.children[page - 1] as HTMLElement | undefined;
    const sel = marks.play ? '.w.play' : marks.fresh.size ? '.w.fresh' : '.w.expect';
    const word = frame ? [...frame.querySelectorAll<HTMLElement>(sel)].at(-1) : undefined;
    if (!frame || !word) return;
    const w = word.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    const top = w.top - f.top, bottom = f.bottom - w.bottom;
    const dy = top < 0 || bottom < w.height ? top - f.height / 3 : 0; // its line a third of the way down
    const dx = w.left < f.left || w.right > f.right ? w.left + w.width / 2 - (f.left + f.width / 2) : 0; // centred
    if (!dx && !dy) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    frame.scrollBy({ left: dx, top: dy, behavior: still ? 'instant' as ScrollBehavior : 'smooth' });
  }, [follow, zoom, page, size.w]);

  function scrolled() {
    const el = box.current;
    if (!el || !size.w || moving.current) return;
    const p = Math.min(PAGES, Math.max(1, Math.round(Math.abs(el.scrollLeft) / size.w) + 1));
    if (p !== shown.current) {
      shown.current = p;
      onPage(p, true);
    }
  }

  const holdStart = (e: React.PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY };
    clearTimeout(peekTimer.current);
    peeked.current = false;
    if (hidden)
      peekTimer.current = setTimeout(() => {
        peeked.current = true;
        setPeek(true);
      }, PEEK_MS);
  };
  const holdMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) clearTimeout(peekTimer.current);
  };
  const holdEnd = () => {
    clearTimeout(peekTimer.current);
    start.current = null;
    setPeek(false);
    setTimeout(() => (peeked.current = false), 80); // after the click this press ends in
  };

  // the font: a full line fills the page's width, and 15 lines its height; the larger page goes past one of the two
  const font = useMemo(() => {
    if (!size.w) return 0;
    const byWidth = (size.w - 8) / layout.width;
    const byHeight = (size.h - 64) / layout.lines / 2.05;
    const fit = Math.max(10, Math.min(byWidth, byHeight));
    return zoom ? zoomedFont(fit, byWidth) : fit;
  }, [size, layout, zoom]);

  const tap = useRef(onAyah);
  tap.current = onAyah;
  const signs = useMemo<Signs>(() => ({ sel, bookmarks, tap: (id, el) => void (!peeked.current && tap.current(id, el)) }), [sel, bookmarks]);

  return (
    <div
      ref={box}
      className={`mushaf ${hidden && !peek ? 'is-hidden' : ''} ${zoom ? 'zoom' : ''}`}
      onScroll={scrolled}
      onPointerDown={holdStart}
      onPointerMove={holdMove}
      onPointerUp={holdEnd}
      onPointerCancel={holdEnd}
      onContextMenu={(e) => e.preventDefault()}
    >
      {Array.from({ length: PAGES }, (_, i) => (
        <section key={i} className="mpage" aria-label={`الصفحة ${i + 1}`}>
          {Math.abs(i + 1 - page) <= NEAR && font > 0 && (
            <Page n={i + 1} layout={layout} quran={quran} surahs={surahs} font={font} marks={marks} athman={athman} signs={signs} />
          )}
        </section>
      ))}
    </div>
  );
};

const Page: React.FC<{ n: number; layout: MushafLayout; quran: Map<number, CompactAyah>; surahs: SurahMeta[]; font: number; marks: MushafMarks; athman: Athman; signs: Signs }> = React.memo(
  ({ n, layout, quran, surahs, font, marks, athman, signs }) => {
    const p = layout.pages[n - 1];
    const first = p.l.find((l): l is [number, number, number][] => Array.isArray(l) && l.length > 0)?.[0]?.[0];
    // the page's own line: the surah it opens in, its juz and hizb (the mushaf's division, athman.json)
    const head = useMemo(() => pageLine(first ? quran.get(first) : undefined, surahs, athman), [first, quran, surahs, athman]);
    const opening = n <= 2; // al-Fatiha and the start of al-Baqara: centred, as in print
    const size = font * (p.f ?? 1);
    const kashida = useMemo(() => new Map((p.k ?? []).map(([id, k, at, n]) => [wordKey(id, k), [at, n] as const])), [p]);
    return (
      <div className={`mpage-in ${opening ? 'opening' : ''}`} style={{ '--mf': `${size}px`, '--mw': `${font * layout.width}px` } as React.CSSProperties}>
        <header className="mhead">
          <span>{head.surah}</span>
          <span>{head.part}</span>
        </header>
        <div className="mlines">
          {p.l.map((line, i) => (
            <Line key={i} line={line} short={!!p.c?.includes(i)} kashida={kashida} quran={quran} surahs={surahs} marks={marks} signs={signs} />
          ))}
        </div>
        <footer className="mfoot">{n}</footer>
      </div>
    );
  },
);

type Kashida = Map<string, readonly [at: number, n: number]>;

const Line: React.FC<{ line: PageLine; short: boolean; kashida: Kashida; quran: Map<number, CompactAyah>; surahs: SurahMeta[]; marks: MushafMarks; signs: Signs }> = ({ line, short, kashida, quran, surahs, marks, signs }) => {
  if (!line) return <div className="ml empty" />;
  if (!Array.isArray(line)) {
    if ('h' in line)
      return (
        <div className="ml sh">
          <span className="sh-frame">سُورَةُ {surahs.find((s) => s.no === line.h)?.name_ar ?? ''}</span>
        </div>
      );
    return <div className="ml bsm">{BASMALA}</div>;
  }
  const items: React.ReactNode[] = [];
  for (const [id, k0, k1] of line) {
    const x = quran.get(id);
    if (!x) continue;
    const words = printedWords(x);
    const sel = signs.sel === id ? ' sel' : '';
    for (let k = k0; k <= k1; k++) {
      const key = wordKey(id, k);
      const cls = `w${marks.on.has(key) ? ' on' : ''}${marks.fresh.has(key) ? ' fresh' : ''}${marks.missed.has(key) ? ' missed' : ''}${marks.miss === key ? ' miss' : ''}${marks.expect === key ? ' expect' : ''}${marks.play === key ? ' play' : ''}${marks.doubt.has(key) ? ' doubt' : ''}${sel}`;
      const st = kashida.get(key);
      const text = st ? words[k].slice(0, st[0]) + 'ـ'.repeat(st[1]) + words[k].slice(st[0]) : words[k];
      const h = marks.hafs.get(key);
      const word = <span className={cls}>{h ? hafsLetters(words[k], text, st, h) : text}</span>;
      items.push(
        k === words.length - 1 ? (
          <span key={key} className="wend">
            {word}
            <AyahNumber n={x.a} id={id} surah={surahs.find((s) => s.no === x.s)?.name_ar ?? ''} sel={!!sel} marked={signs.bookmarks.has(id)} onTap={signs.tap} />
          </span>
        ) : (
          React.cloneElement(word, { key })
        ),
      );
    }
  }
  return <div className={`ml${short ? ' short' : ''}`}>{items}</div>;
};

/** The word with its letters read the Hafs way in their own span (mushaf.css .riwaya-diff). The tracker's word is the
 *  printed one, or its end («۞» goes before it on the page); the kashida's tatweels shift what follows them. A word
 *  that does not match is marked whole. */
function hafsLetters(printed: string, text: string, st: readonly [number, number] | undefined, h: HafsMark): React.ReactNode {
  const off = printed.endsWith(h.t) ? printed.length - h.t.length : -1;
  if (off < 0) return <span className="riwaya-diff">{text}</span>;
  const [at, n] = st ?? [Infinity, 0];
  const out: React.ReactNode[] = [];
  let k = 0;
  for (const [a0, b0] of h.d) {
    const a = a0 + off < at ? a0 + off : a0 + off + n;
    const b = b0 + off <= at ? b0 + off : b0 + off + n;
    if (a < k || b <= a || b > text.length) continue;
    if (a > k) out.push(text.slice(k, a));
    out.push(<span key={a} className="riwaya-diff">{text.slice(a, b)}</span>);
    k = b;
  }
  if (k < text.length) out.push(text.slice(k));
  return out;
}

// The ayah's end: the font's ornament (۝) and the number in plain digits, one SVG with one baseline (ayahNumber.ts).
// The SVG is one em of the ornament's font tall, 0.793em above the baseline and 0.207em below: the box the glyph had
// as text (line-height 1, the KFGQPC fonts' ascent and descent), so the lines keep their height. mushaf.css .num.
// The text is centred on its advance (text-anchor middle), which holds whatever the inherited direction.
// It is a button: a tap opens the ayah's menu (a pseudo-element widens what the finger can hit to 44 px without
// moving a word); `marked` draws the reader's bookmark as an ink dot over it.
const AyahNumber: React.FC<{ n: number; id: number; surah: string; sel: boolean; marked: boolean; onTap: (ayahId: number, sign: HTMLElement) => void }> = React.memo(
  ({ n, id, surah, sel, marked, onTap }) => {
    const { text, size, x, y } = ayahNumberLayout(n);
    return (
      <button
        type="button"
        className={`num${sel ? ' sel' : ''}${marked ? ' marked' : ''}`}
        aria-label={`الآية ${text} من سورة ${surah}${marked ? '، عليها علامة' : ''}: خيارات`}
        aria-haspopup="dialog"
        onClick={(e) => onTap(id, e.currentTarget)}
      >
        <svg viewBox="0 -793 779 1000" aria-hidden="true">
          <text className="o" x="389.5" y="0">
            {'۝'}
          </text>
          <text className="d" x={(x * 1000).toFixed(1)} y={(-y * 1000).toFixed(1)} fontSize={(size * 1000).toFixed(1)}>
            {text}
          </text>
        </svg>
      </button>
    );
  },
);
