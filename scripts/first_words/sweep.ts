// X14 (12-06): every Warsh ayah of MIN words or more read right as his very first words (no place open). One line per
// reading: RES <s:a> | <n words> | <how> | ok / FAIL | why | placed events
// env: MIN (5), SHARD=i/n, HOW (whole,2,3,s3,s3x2), A (s:a only), V (events of the failures)
import { quran, ayahWords } from '../word_counts/lib';
import { firstRead } from './lib';

const min = +(process.env.MIN ?? 5);
const [shard, of] = (process.env.SHARD ?? '0/1').split('/').map(Number);
const hows = (process.env.HOW ?? 'whole,2,3,s3,s3x2').split(',');
const only = process.env.A ?? '';
const [lo, hi] = (process.env.IDX ?? '0-99999').split('-').map(Number); // (a range of ayat by index: one process each)
{
  let i = -1;
  for (const [idx, x] of quran.entries()) {
    if (ayahWords[idx].length < min) continue;
    if (only && only !== `${x.s}:${x.a}`) continue;
    if (idx < lo || idx > hi) continue;
    if (++i % of !== shard) continue;
    for (const h of hows) {
      // whole | 2 | 3 (breaths, one chunk each) | s3 (one breath in chunks of 3 words) | s3x2 (two breaths so)
      const [, sp, sx] = h.match(/^s(\d+)(?:x(\d+))?$/) ?? [];
      const parts = h === 'whole' ? 1 : sp ? +(sx ?? 1) : +h;
      if (parts > 1 && ayahWords[idx].length < parts * 4) continue;
      const r = firstRead(idx, parts, undefined, sp ? +sp : 0);
      console.log(`RES ${x.s}:${x.a} | ${r.n} | ${h} | ${r.ok ? 'ok' : 'FAIL'} | ${r.why.join('; ')} | ${r.placed.join(' / ')}`);
      if (process.env.V && !r.ok) console.log('   ', r.events.join('\n    '));
    }
  }
}
process.exit(0); // (the sessions' timers would keep it alive)
