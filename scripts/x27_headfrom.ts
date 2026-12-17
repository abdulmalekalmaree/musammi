// X27: the worst-case time of session.ts headFrom (Codex #3): his first words, one long chunk of N words that read at no
// place, then a phrase the locator places alone («تبت يدا أبي لهب وتب»): headFrom tries every start before it.
// Build: client/node_modules/.bin/esbuild scripts/x27_headfrom.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/x27h.mjs
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { normalizeTranscript } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const mushaf = { key: 'warsh', quran, surahs: load('warsh', 'surahs.json'), diffs: load('warsh', 'diff.json'), toHafs: {} };
const ev: any = new Proxy({}, { get: () => () => {} });
const s: any = new RecitationSession({ mushaf } as any, ev);
const target = quran.find((x) => x.s === 111 && x.a === 1);
// unrelated words: other surahs' words (a long stretch he read elsewhere, or talk the transcript wrote as Quran words)
const pool = quran.filter((x) => x.s === 2).flatMap((x) => normalizeTranscript(x.c).split(' ')).filter((w: string) => w.length >= 2);
const tail = normalizeTranscript(target.c).split(' ');
for (const N of [24, 50, 100, 200, 400]) {
  let worst = 0;
  for (const off of [0, 997, 3001, 5003]) {
    s.unplaced = [...pool.slice(off, off + N), ...tail];
    const t0 = performance.now();
    s.headFrom({ ayah: target, from: N });
    worst = Math.max(worst, performance.now() - t0);
  }
  // a pool of the same surah's neighbours (the ayah before it is tried too)
  s.unplaced = [...Array(N).keys()].map((i) => tail[i % tail.length] + (i % 3 ? '' : 'ا')).concat(tail);
  const t1 = performance.now();
  s.headFrom({ ayah: target, from: N });
  const rep = performance.now() - t1;
  console.log(`headFrom N=${N} words before the phrase: other words, worst ${worst.toFixed(1)} ms; the phrase's own words over and over ${rep.toFixed(1)} ms`);
}
