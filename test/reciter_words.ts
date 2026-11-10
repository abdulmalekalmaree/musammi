// A recording that mp3quran has no ayah timings for (Benkirane, 2026-11-10): the ayah times come from its word
// timings (scripts/timings), an ayah held for a listen (no word times) still plays whole, and the files themselves
// are sound (every ayah, every printed word, increasing onsets, jumlas at timed words).
// Build: client/node_modules/.bin/esbuild test/reciter_words.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/reciter_words.mjs
// Run:   node /tmp/hw/reciter_words.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { ayahSpan, phraseSpan, reciterOf, RECITERS, recitersText, type AyahWords } from '../client/src/live/audio';
import type { Ayah } from '../client/src/live/reference';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${ok ? '' : typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};

const SLUG = 'abdelmoujib-benkirane';
// a made surah: ayah 3 is held for a listen (boundaries only), ayah 4 has a jumla at its third word
const made: AyahWords[] = [
  { a: 1, e: 9000, w: [5000, 6000, 7000], g: [0, 40, 60], j: [0] },
  { a: 2, e: 14000, w: [9000, 10000, 12000], g: [0, 80, 500], j: [0, 2] },
  { a: 3, e: 20000, w: [14000, null, null, null], g: [0, null, null, null], j: [0] },
  { a: 4, e: 30000, w: [20000, 22000, 25000, 27000], g: [0, 20, 700, 60], j: [0, 2] },
];
let timingCalls = 0;
(globalThis as any).fetch = async (url: string) => {
  if (url.startsWith('https://www.mp3quran.net/api/v3/ayat_timing')) {
    timingCalls++;
    return { ok: true, json: async () => [] };
  }
  if (url === `/riwayat/warsh/words/${SLUG}/200.json`) return { ok: true, json: async () => made };
  if (url === `/riwayat/warsh/words/${SLUG}/201.json`) return { ok: true, json: async () => JSON.parse('<!doctype html>') }; // SPA fallback
  const path = 'client/public' + url;
  return { ok: true, json: async () => JSON.parse(existsSync(path) ? readFileSync(path, 'utf8') : '<!doctype html>') };
};

const r = reciterOf('warsh', 'بنكيران');
check('found by name', r?.words === SLUG && !r.read, r);
check('listed without «السور كاملة فقط»', !recitersText('warsh').includes('بنكيران (السور كاملة فقط)') && recitersText('warsh').includes('عبد الصمد (السور كاملة فقط)'), recitersText('warsh'));

let s: any = await ayahSpan('warsh', 200, 2, 2, 'بنكيران');
check('one ayah: its first onset to its end', s.start === 9 && s.end === 14 && s.url.endsWith(`${SLUG}/r1/200.mp3`) && !s.missing, s);
s = await ayahSpan('warsh', 200, 1, 1, 'بنكيران');
check('ayah 1 plays from the file start (the basmala)', s.start === 0 && s.end === 9, s);
s = await ayahSpan('warsh', 200, 2, 4, 'بنكيران');
check('a range ends at the last ayah\'s end', s.start === 9 && s.end === 30, s);
s = await ayahSpan('warsh', 200, 3, 3, 'بنكيران');
check('an ayah held for a listen plays whole', s.start === 14 && s.end === 20, s);
s = await ayahSpan('warsh', 200, 9, 9, 'بنكيران');
check('an ayah the file lacks: said', 'error' in s, s);
check('mp3quran\'s timings are never asked for it', timingCalls === 0, timingCalls);
s = await ayahSpan('warsh', 201, 5, 5, 'بنكيران');
check('no words file: from ayah 1 only, as before', 'error' in s, s);
s = await ayahSpan('warsh', 201, 1, 1, 'بنكيران');
check('no words file: the whole surah', s.start === 0 && s.end === Infinity, s);

s = await phraseSpan('warsh', 200, { ayah: 4, word: 3 }, undefined, { reciter: 'بنكيران' });
check('from a word: its jumla, 100 ms before the voice returns', s.exact && s.start === 24.9 && s.end === 30, s);
s = await phraseSpan('warsh', 200, { ayah: 3, word: 2 }, undefined, { reciter: 'بنكيران' });
check('from a word of a held ayah: the ayah start', s.start === 14 && s.end === 20, s);

// ── the files as published ──
const LETTERS = /[ء-يٱ-ۓ]/;
for (const [key, list] of Object.entries(RECITERS)) {
  for (const rec of list) {
    if (rec.read || !rec.words) continue;
    const dir = `client/public/riwayat/${key}/words/${rec.words}/`;
    if (!existsSync(dir)) {
      check(`${rec.words}: word timings folder`, false, 'missing');
      continue;
    }
    const quran: Ayah[] = JSON.parse(readFileSync(`client/public/riwayat/${key}/quran.json`, 'utf8'));
    const files = readdirSync(dir).filter((f) => /^\d{3}\.json$/.test(f));
    const bad: string[] = [];
    let ayat = 0, timed = 0;
    for (const f of files) {
      const sn = Number(f.slice(0, 3));
      const rows: AyahWords[] = JSON.parse(readFileSync(dir + f, 'utf8'));
      const text = quran.filter((x) => x.s === sn);
      if (rows.map((x) => x.a).join() !== text.map((x) => x.a).join()) bad.push(`${sn}: ayat differ from quran.json`);
      rows.forEach((x, i) => {
        ayat++;
        const n = (text.find((t) => t.a === x.a)?.t ?? '').split(/\s+/).filter((t) => LETTERS.test(t)).length;
        if (x.w.length !== n || x.g.length !== n) bad.push(`${sn}:${x.a}: ${x.w.length} onsets for ${n} words`);
        if (x.w[0] == null) bad.push(`${sn}:${x.a}: no start`);
        const known = x.w.filter((v): v is number => v != null);
        if (known.some((v, k) => k > 0 && v <= known[k - 1])) bad.push(`${sn}:${x.a}: onsets do not increase`);
        if (known[known.length - 1] >= x.e) bad.push(`${sn}:${x.a}: ends before its last word`);
        if (x.j[0] !== 0 || x.j.some((k) => x.w[k] == null)) bad.push(`${sn}:${x.a}: jumla at an untimed word`);
        if (i && x.w[0]! < rows[i - 1].e - 1) bad.push(`${sn}:${x.a}: starts before the previous ayah ends`);
        if (known.length === n) timed++;
      });
    }
    check(`${rec.words}: ${files.length} surahs, ${ayat} ayat sound (${timed} with word times)`, files.length > 0 && !bad.length, bad.slice(0, 8));
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
