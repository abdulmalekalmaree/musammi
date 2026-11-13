// A recording that mp3quran has no ayah timings for (Benkirane, 2026-11-10): the ayah times come from its word
// timings (scripts/timings), an ayah held for a listen (no word times) still plays whole, and the files themselves
// are sound (every ayah, every printed word, increasing onsets, jumlas at timed words).
// Build: client/node_modules/.bin/esbuild test/reciter_words.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/reciter_words.mjs
// Run:   node /tmp/hw/reciter_words.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { ayahSpan, phraseSpan, reciterOf, RECITERS, recitersText, SEAM_MS, seamIn, type AyahWords } from '../client/src/live/audio';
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
  // 5 and 6 are not in the recording (a gap in the published file: reciters.json "absent"), 7 follows 4 in the audio
  { a: 5, e: 30000, w: [null, null], g: [null, null], j: [0] },
  { a: 6, e: 30000, w: [null, null, null], g: [null, null, null], j: [0] },
  { a: 7, e: 36000, w: [30500, 32000], g: [0, 40], j: [0] },
];
// a made surah whose file has a stretch left out between ayat 2 and 3 (reciters.json "skip": a passage the file has
// twice, al-Hadidi 2:126–167): ayah 3 starts 900 s after ayah 2 ends
const seam: AyahWords[] = [
  { a: 1, e: 9000, w: [5000, 6000], g: [0, 40], j: [0] },
  { a: 2, e: 14000, w: [9000, 11000], g: [0, 80], j: [0] },
  { a: 3, e: 921000, w: [914000, 916000, 918000], g: [0, 60, 400], j: [0, 2] },
  { a: 4, e: 930000, w: [921000, 925000], g: [0, 40], j: [0] },
];
let timingCalls = 0;
(globalThis as any).fetch = async (url: string) => {
  if (url.startsWith('https://www.mp3quran.net/api/v3/ayat_timing')) {
    timingCalls++;
    return { ok: true, json: async () => [] };
  }
  if (url === `/riwayat/warsh/words/${SLUG}/200.json`) return { ok: true, json: async () => made };
  if (url === `/riwayat/warsh/words/${SLUG}/201.json`) return { ok: true, json: async () => JSON.parse('<!doctype html>') }; // SPA fallback
  if (url === `/riwayat/warsh/words/${SLUG}/202.json`) return { ok: true, json: async () => seam };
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

s = await ayahSpan('warsh', 200, 5, 5, 'بنكيران');
check('an ayah the file lacks (absent): said, by number', 'error' in s && s.error.includes('الآية 5') && s.error.includes('ليست في تسجيل'), s);
s = await ayahSpan('warsh', 200, 4, 7, 'بنكيران');
check('a range across a gap in the file: refused, not played skipping ayat', 'error' in s && s.error.includes('الآيات 5–6'), s);
s = await ayahSpan('warsh', 200, 7, 7, 'بنكيران');
check('the ayah after the gap: from its own onset', s.start === 30.5 && s.end === 36, s);
s = await phraseSpan('warsh', 200, { ayah: 6, word: 1 }, undefined, { reciter: 'بنكيران' });
check('from a word of an absent ayah: refused (not played from 0 s)', 'error' in s, s);
s = await phraseSpan('warsh', 200, { ayah: 4, word: 0 }, { ayah: 7, word: 1 }, { reciter: 'بنكيران' });
check('words across the gap: refused', 'error' in s, s);

s = await ayahSpan('warsh', 202, 1, 4, 'بنكيران');
check('a range across a stretch left out of the file: refused, said where', 'error' in s && s.error.includes('بين الآيتين 2 و3'), s);
s = await ayahSpan('warsh', 202, 1, 2, 'بنكيران');
check('up to the stretch: played', s.start === 0 && s.end === 14, s);
s = await ayahSpan('warsh', 202, 3, 4, 'بنكيران');
check('from the ayah after it: from its own onset', s.start === 914 && s.end === 930, s);
s = await phraseSpan('warsh', 202, { ayah: 2, word: 1 }, { ayah: 3, word: 0 }, { reciter: 'بنكيران' });
check('words across the stretch: refused', 'error' in s, s);
// (the made surahs have no text: the waqf mark is said here, on the word before the jumla)
const marked = (ayah: number, word: number) => (a: number) => (a === ayah ? [word] : []);
s = await phraseSpan('warsh', 202, { ayah: 3, word: 2 }, undefined, { reciter: 'بنكيران', marks: marked(3, 1) });
check('a jumla after the stretch: exact', s.exact && s.start === 917.75 && s.end === 921, s);
check('two ayat that follow each other are far under the seam', SEAM_MS >= 20_000 && seamIn(made, 0, made.length - 1) === null && seamIn(seam, 0, 3) === 2);

s = await phraseSpan('warsh', 200, { ayah: 4, word: 3 }, undefined, { reciter: 'بنكيران', marks: marked(4, 1) });
check('from a word: the stretch it is in, from the reciter\'s stop before it (a waqf mark and a pause), 250 ms before the voice returns', s.exact && s.start === 24.75 && s.end === 30 && s.from.word === 2, s);
s = await phraseSpan('warsh', 200, { ayah: 4, word: 3 }, undefined, { reciter: 'بنكيران' });
check('…his breath where the mushaf has no mark starts no clip: the ayah start', s.exact && s.start === 20 && s.from.word === 0, s);
s = await phraseSpan('warsh', 200, { ayah: 4, word: 0 }, { ayah: 4, word: 0 }, { reciter: 'بنكيران', at: 'word', marks: marked(4, 1) });
check('a clip through a word ends at his stop after it, in the middle of the pause (350 ms before the voice returns)', s.exact && s.end === 24.65 && s.to.word === 1, s);
s = await phraseSpan('warsh', 200, { ayah: 3, word: 2 }, undefined, { reciter: 'بنكيران' });
check('from a word of a held ayah: the ayah start', s.start === 14 && s.end === 20, s);

// ── the files as published ──
const LETTERS = /[ء-يٱ-ۓ]/;
// the app's reciters timed from the audio alone, and every recording of scripts/timings/reciters.json whose files are
// published, in the app or not yet (al-Hadidi, al-Nabulsi, Belalia, al-Kouchi v2: hosting or tareeq not decided)
// (and al-Kouchi's, the default: since 11-10 they hold v2 entries where those are clearly better, kouchi_swap.py)
const TIMINGS = JSON.parse(readFileSync('scripts/timings/reciters.json', 'utf8')) as Record<string, { riwaya: string; words?: string; skip?: Record<string, number[][]> }>;
const toCheck = new Map<string, { key: string; words: string }>();
for (const [key, list] of Object.entries(RECITERS)) for (const rec of list) if (!rec.read && rec.words) toCheck.set(rec.words, { key, words: rec.words });
for (const [slug, c] of Object.entries(TIMINGS)) {
  const words = c.words ?? slug;
  if (existsSync(`client/public/riwayat/${c.riwaya}/words/${words}/`)) toCheck.set(words, { key: c.riwaya, words });
}
check('the recordings timed by scripts/timings are all checked here', ['abdelmoujib-benkirane', 'abdelkebir-hadidi', 'abderrahim-naboulsi', 'rachid-belalia', 'laayoun-kouchi-v2', 'laayoun-kouchi'].every((x) => toCheck.has(x)), [...toCheck.keys()]);
{
  for (const rec of toCheck.values()) {
    const key = rec.key;
    const dir = `client/public/riwayat/${key}/words/${rec.words}/`;
    if (!existsSync(dir)) {
      check(`${rec.words}: word timings folder`, false, 'missing');
      continue;
    }
    const quran: Ayah[] = JSON.parse(readFileSync(`client/public/riwayat/${key}/quran.json`, 'utf8'));
    const files = readdirSync(dir).filter((f) => /^\d{3}\.json$/.test(f));
    const bad: string[] = [];
    let ayat = 0, timed = 0, gaps = 0, joined = 0;
    // the ayat the published audio lacks, as scripts/timings/reciters.json lists them ("absent": {"13": [[15, 26]]})
    const cfg = JSON.parse(readFileSync('scripts/timings/reciters.json', 'utf8'))[rec.words] ?? {};
    const listed = new Set(Object.entries((cfg.absent ?? {}) as Record<string, number[][]>).flatMap(([sn, spans]) => spans.flatMap(([lo, hi]) => Array.from({ length: hi - lo + 1 }, (_, d) => `${sn}:${lo + d}`))));
    for (const f of files) {
      const sn = Number(f.slice(0, 3));
      const rows: AyahWords[] = JSON.parse(readFileSync(dir + f, 'utf8'));
      const text = quran.filter((x) => x.s === sn);
      if (rows.map((x) => x.a).join() !== text.map((x) => x.a).join()) bad.push(`${sn}: ayat differ from quran.json`);
      rows.forEach((x, i) => {
        ayat++;
        const n = (text.find((t) => t.a === x.a)?.t ?? '').split(/\s+/).filter((t) => LETTERS.test(t)).length;
        if (x.w.length !== n || x.g.length !== n) bad.push(`${sn}:${x.a}: ${x.w.length} onsets for ${n} words`);
        if (x.w[0] == null) {
          // not in the recording: only where reciters.json says so, with no time at all, its end the one before
          gaps++;
          if (!listed.has(`${sn}:${x.a}`)) bad.push(`${sn}:${x.a}: no start, and not listed as absent`);
          if (x.w.some((v) => v != null) || (i && x.e !== rows[i - 1].e)) bad.push(`${sn}:${x.a}: absent but timed`);
          return;
        }
        if (listed.has(`${sn}:${x.a}`)) bad.push(`${sn}:${x.a}: listed as absent but timed`);
        const known = x.w.filter((v): v is number => v != null);
        if (known.some((v, k) => k > 0 && v <= known[k - 1])) bad.push(`${sn}:${x.a}: onsets do not increase`);
        if (known[known.length - 1] >= x.e) bad.push(`${sn}:${x.a}: ends before its last word`);
        if (x.j.some((k, n) => (n > 0 && k <= x.j[n - 1]) || x.w[k] == null)) bad.push(`${sn}:${x.a}: jumla at an untimed word, or out of order`);
        // no 0 in j: the reciter joins the ayah to the one before (overrides.py, stopfix.py): there must be one, in the
        // file, and the file must go on from it (the app's own measure, SEAM_MS: seconds between the two are words he
        // said and took up again, cliphold.py's end mark on the ayah before, which the clip plays through)
        if (!x.j.includes(0)) {
          joined++;
          if (!i || rows[i - 1].w[0] == null || x.w[0]! - rows[i - 1].e > SEAM_MS) bad.push(`${sn}:${x.a}: joined to an ayah that is not there`);
        }
        if (i && x.w[0]! < rows[i - 1].e - 1) bad.push(`${sn}:${x.a}: starts before the previous ayah ends`);
        // minutes between two ayat (a stretch the timings leave out): only over a "skip" of reciters.json
        const skips = cfg.skip?.[String(sn)] ?? [];
        if (i && x.w[0]! - rows[i - 1].e > SEAM_MS && !skips.some(([k0, k1]: number[]) => rows[i - 1].e <= k0 + 1 && k1 <= x.w[0]! + 1))
          bad.push(`${sn}:${x.a}: starts ${Math.round((x.w[0]! - rows[i - 1].e) / 1000)} s after the ayah before ends, and no "skip" there`);
        if (known.length === n) timed++;
      });
    }
    check(`${rec.words}: ${files.length} surahs, ${ayat} ayat sound (${timed} with word times, ${gaps} not in the recording, ${joined} joined to the ayah before)`, files.length > 0 && !bad.length && gaps === listed.size, bad.slice(0, 8));
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
