// His lines on the talk screen as a repeat changes them (user 2026-11-09): a dropped word shown in doubt, then «أعد»;
// after he repeats right «يصلح الوضع بعد ذلك لتكون الكتابة السابقة متسقة»; a riwaya difference marked in its letters,
// «ثم يمحو التمييز بعد الإعادة». client/src/utils/writing.ts (rewritten, withoutMistake), as App.upsertYou uses them.
// Build: client/node_modules/.bin/esbuild test/writing.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/writing.mjs
// Run:   node /tmp/hw/writing.mjs   (exit 1 on a failure)
import { rewritten, withoutMistake, isRedo, type Written } from '../client/src/utils/writing';
import type { YouWord } from '../client/src/live/session';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
/** Words of ayah id 25017 from printed word `from` to `to` (inclusive); `dim` not followed; `marked` with letters in Hafs's ink. */
const ws = (from: number, to: number, dim: number[] = [], marked: number[] = [], id = 25017): YouWord[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ t: `w${from + i}`, ok: !dim.includes(from + i), at: id * 1000 + from + i, ...(marked.includes(from + i) && { d: [[0, 1]] as [number, number][] }) }));
const shown = (lines: Written[]) => lines.filter((l) => !l.gone).map((l) => (l.words ? l.words.map((w) => (w.ok ? (w.d ? `${w.t}*` : w.t) : `[${w.t}]`)).join(' ') : `${l.who}:${l.text}`));

// 1. A dropped word: shown in doubt, the «أعد» comes, he repeats from two words before it.
{
  let lines: Written[] = [{ id: 1, who: 'you', text: 'x', words: ws(0, 6, [4]) }, { id: 2, who: 'teacher', text: 'أعِد.' }];
  lines = withoutMistake(lines, 2);
  check('«أعد»: its mark goes, his line written from the mushaf stays with the word in doubt', shown(lines).join(' / ') === 'w0 w1 w2 w3 [w4] w5 w6', shown(lines));
  const again = ws(2, 8);
  lines = [...rewritten(lines, again), { id: 3, who: 'you', text: 'y', words: again }];
  check('…his repeat: the earlier line ends where it begins, the new one bright; no doubt left', shown(lines).join(' / ') === 'w0 w1 / w2 w3 w4 w5 w6 w7 w8', shown(lines));
}
// 2. A riwaya difference: the letter marked; the repeat over it erases the mark.
{
  let lines: Written[] = [{ id: 1, who: 'you', text: 'x', words: ws(0, 5, [], [5]) }, { id: 2, who: 'teacher', text: 'أعد' }];
  lines = withoutMistake(lines, 2);
  check('Hafs letters marked, «أعد»: the line stays, the mark shown', shown(lines).join(' / ') === 'w0 w1 w2 w3 w4 w5*', shown(lines));
  lines = rewritten(lines, ws(5, 5));
  check('…he reads the word again: the earlier line ends before it, the mark gone', shown(lines).join(' / ') === 'w0 w1 w2 w3 w4', shown(lines));
}
// 3. A line read again whole: it leaves the screen.
{
  const lines = rewritten([{ id: 1, who: 'you', text: 'x', words: ws(3, 5, [4]) }], ws(2, 7));
  check('a line all read again: gone', shown(lines).length === 0, shown(lines));
}
// 4. A far move back (no word in common): the writing is left alone.
{
  const before: Written[] = [{ id: 1, who: 'you', text: 'x', words: ws(0, 6, [3], [], 25018) }];
  const lines = rewritten(before, ws(0, 4));
  check('a move back to another ayah: earlier lines untouched', lines === before || shown(lines).join() === shown(before).join(), shown(lines));
}
// 5. Only the words from his new start on: words before it stay; lines without places (talk) are never touched.
{
  const lines = rewritten(
    [{ id: 1, who: 'you', text: 'هل أخطأت' }, { id: 2, who: 'you', text: 'x', words: [{ t: 'أعوذ', ok: true }, ...ws(0, 3)] }],
    ws(0, 2),
  );
  check('the opening (no place) leaves with the words after it; talk stays', shown(lines).join(' / ') === 'you:هل أخطأت', shown(lines));
}
// 6. withoutMistake still takes talk and unplaced stretches with the «أعد».
{
  const lines = withoutMistake([{ id: 1, who: 'you', text: 'كلام غير متابع' }, { id: 2, who: 'teacher', text: 'أعد' }, { id: 3, who: 'teacher', text: 'أحسنت', m: 'x' }], 2);
  check('«أعد» takes the stretch not written from the mushaf', shown(lines).join(' / ') === 'teacher:أحسنت', shown(lines));
  check('isRedo: «أعد», «أعِد أعِد», «سبحان الله»', isRedo('أعد') && isRedo('أعِد أعِد') && isRedo('سبحان الله') && !isRedo('أعد الآية'));
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
