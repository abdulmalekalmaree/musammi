// His lines on the talk screen as the session changes them: a mistake leaves with its «أعد», and a repeat rewrites what
// it reads again (user 2026-11-09: a dropped word shown in doubt, then «أعد»; «يصلح الوضع بعد ذلك لتكون الكتابة السابقة
// متسقة»; a riwaya difference marked in its letters only, «ثم يمحو التمييز بعد الإعادة»). Pure, for App.tsx and the tests.
import type { YouWord } from '../live/session';
import { normalizeTranscript } from './arabic';

export interface Written {
  id: number;
  who: 'you' | 'teacher';
  text: string;
  live?: boolean;
  m?: string;
  words?: YouWord[];
  gone?: boolean;
}

/** The correction word («أعد»; «سبحان الله» in salat). */
export const isRedo = (text: string) => {
  const n = normalizeTranscript(text);
  return n.split(' ').every((w) => w === 'اعد') || n === 'سبحان الله';
};

/** Written from the mushaf at his place: a word placed there (the tracker followed the stretch). */
const placed = (l: Written) => !!l.words?.some((w) => w.at !== undefined);

/** «أعد» number id leaves the screen, with the mistake it answered (the stretches before it not read right). His lines
 *  written from the mushaf at his place stay, their doubts and marks shown, until he reads the place again (rewritten). */
export function withoutMistake<L extends Written>(lines: L[], id: number): L[] {
  const at = lines.findIndex((l) => l.id === id);
  if (at < 0) return lines;
  let first = at;
  while (first > 0 && !lines[first - 1].m && !lines[first - 1].live && (lines[first - 1].who === 'you' || isRedo(lines[first - 1].text))) first--;
  return lines.map((l, i) => (i >= first && i <= at && !(l.who === 'you' && placed(l)) ? { ...l, gone: true } : l));
}

const LOOK_BACK = 12; // lines: the screen's last few remarks and stretches

/** A new stretch read again over words already written: the earlier lines end where it begins (what they had from
 *  there on, a word in doubt or a letter marked included, is now the new line's), so the writing reads once, in order.
 *  Only lines that hold some of the same words: a far move back leaves the writing alone. A line left with no word of
 *  the mushaf leaves the screen. */
export function rewritten<L extends Written>(lines: L[], words: YouWord[] | undefined): L[] {
  const at = (words ?? []).map((w) => w.at).filter((x): x is number => x !== undefined);
  if (!at.length) return lines;
  const from = Math.min(...at), to = Math.max(...at);
  return lines.map((l, i) => {
    if (i < lines.length - LOOK_BACK || l.who !== 'you' || l.gone || l.live || !l.words) return l;
    if (!l.words.some((w) => w.at !== undefined && w.at >= from && w.at <= to)) return l;
    const kept = l.words.filter((w) => w.at === undefined || w.at < from);
    // the isti'adha / basmala he opened with (no place) stay only before words that stay
    const lastPlaced = kept.reduce((n, w, k) => (w.at !== undefined ? k : n), -1);
    const left = kept.slice(0, lastPlaced + 1);
    return left.length ? { ...l, words: left, m: undefined } : { ...l, words: left, m: undefined, gone: true };
  });
}
