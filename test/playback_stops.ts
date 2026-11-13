// No recorded playback stops inside a jumla, with any reciter (owner 2026-11-13: «must end at the end of an ayah or
// at a waqf», after al-Kouchi's faths and ayat that stopped mid-phrase; archive/campaign-2026-11-13/K1-kouchi-stops.md).
// 1. The rule (audio.ts stopsAfter / wordsSpan), on every Warsh recording of the app that has word timings: from every
//    word of the mushaf, the clip ends after an ayah's last word (unless the reciter joins the next ayah to it) or
//    after a waqf mark at which he stops, inside his pause, and a clip the app places itself starts at such a stop.
// 2. The timings: each recording's audit on the audio (scripts/timings/stops.py --review, on hifz-vm) is the one of the
//    files in the repo, and lists no cut in the voice. Change a words file (overrides.py, stopfix.py, a re-alignment)
//    and this fails until the audit is run again.
// 3. Whole ayat play from the recording's own word timings, not mp3quran's ayah times (their end of a surah's last
//    ayah falls before the voice stops in most surahs), and the fath of an ayah held without word times is left to
//    the teacher's whisper.
// Build: client/node_modules/.bin/esbuild test/playback_stops.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/stops.mjs
// Run:   node /tmp/hw/stops.mjs   (from the repo root; exit 1 on a failure)
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { ayahSpan, marksOf, phraseSpan, RECITERS, stopsAfter, stretchStart, waqfWords, wordsSpan, type AyahWords } from '../client/src/live/audio';
import type { Ayah } from '../client/src/live/reference';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${ok && typeof info !== 'string' ? '' : typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const R = 'client/public/riwayat/warsh/';
const quran: Ayah[] = JSON.parse(readFileSync(R + 'quran.json', 'utf8'));
const file = (words: string, s: number) => `${R}words/${words}/${String(s).padStart(3, '0')}.json`;
const load = (words: string, s: number): AyahWords[] => JSON.parse(readFileSync(file(words, s), 'utf8'));

// ── the marks ──
check('waqfWords: on the word («أَلَٓمِّٓۖ», «رَيْبَۖ» in 2:1, whose end has none)', waqfWords(quran.find((x) => x.s === 2 && x.a === 1)!.t).join() === '0,4', waqfWords(quran.find((x) => x.s === 2 && x.a === 1)!.t));
check('waqfWords: inside a word before its last alif («مَفْعُولۖاً» 4:46), and as a token of its own', waqfWords(quran.find((x) => x.s === 4 && x.a === 46)!.t).length > 0 && waqfWords('كلمة كلمة ۖ كلمة').join() === '1');
const total = quran.reduce((n, x) => n + waqfWords(x.t).length, 0);
check('the Warsh mushaf: 9946 waqf marks', total === 9946, total);

// ── 1. the rule, on every recording ──
// al-Jazairi's file of surah 111 ends 1.2 s into its last word, «مَّسَدٍ», with no pause after it (mp3quran's file)
const CUT_FILES: Record<string, string[]> = { 'yassen-jazairi': ['111:5'] };
const recs = RECITERS.warsh.filter((r) => r.words);
check('the Warsh recordings with word timings', recs.map((r) => r.words).join() === 'laayoun-kouchi,mahmoud-husary,omar-kazabri,yassen-jazairi,abdelmoujib-benkirane', recs.map((r) => r.words));
for (const rec of recs) {
  const bad: string[] = [];
  let from = 0, stops = 0, inner = 0, joined = 0, tight = 0, longest = 0, where = '';
  for (let s = 1; s <= 114; s++) {
    if (!existsSync(file(rec.words!, s))) { bad.push(`${s}: no words file`); continue; }
    const list = load(rec.words!, s), M = marksOf(quran, s);
    list.forEach((x, i) => {
      if (x.w[0] == null) return; // not in the recording
      if (!x.j.includes(0)) joined++;
      const n = x.w.length;
      for (let m = 0; m < n; m++) {
        const stop = stopsAfter(list, i, m, M);
        if (stop) stops++;
        if (stop && m < n - 1) {
          inner++;
          // inside an ayah a stop is a waqf mark with his pause after it: the word after it begins a jumla, and the
          // pause is long enough for a cut with silence on both sides
          if (!M(x.a).includes(m) || !x.j.includes(m + 1)) bad.push(`${s}:${x.a}@${m}: a stop with no mark or no jumla after it`);
          if ((x.g[m + 1] ?? 0) < 200) tight++;
        }
        if (x.w[m] == null) continue; // held for a listen: the ayah plays whole
        from++;
        // a clip from this word through this word (a fath of one word): it runs on to a stop
        const r = wordsSpan(list, { ayah: x.a, word: m }, { ayah: x.a, word: m }, 'word', M);
        if (!r) { bad.push(`${s}:${x.a}@${m}: no span`); continue; }
        const j = list.findIndex((y) => y.a === r.to.ayah), B = list[j], k = r.to.word!;
        if (!stopsAfter(list, j, k, M)) bad.push(`${s}:${x.a}@${m}: ends after ${r.to.ayah}@${k}, which is no stop`);
        if (r.from.ayah !== x.a || r.from.word !== m) bad.push(`${s}:${x.a}@${m}: starts at ${r.from.ayah}@${r.from.word}`);
        const end = Math.round(r.end * 1e4) / 10; // ms (seconds × 1000 is not exact)
        if (k === B.w.length - 1 ? end !== B.e : !(end <= B.w[k + 1]! - 30 && end >= B.w[k + 1]! - 400 && end >= B.w[k + 1]! - Math.max(30, B.g[k + 1]! / 2) - 1))
          bad.push(`${s}:${x.a}@${m}: ends at ${end}, not in the pause after ${r.to.ayah}@${k}`);
        if (r.end <= r.start) bad.push(`${s}:${x.a}@${m}: nothing to play`);
        if (r.end - r.start > longest) (longest = r.end - r.start), (where = `${s}:${x.a}@${m}`);
        // a clip the app places itself for this word starts at a stop
        if (m === 0 || stop) {
          const g = wordsSpan(list, { ayah: x.a, word: m }, { ayah: x.a, word: m }, 'jumla', M)!;
          const a = stretchStart(list, i, m, M);
          const A = list[a.i];
          if (g.from.ayah !== A.a || g.from.word !== a.k || !(a.k === 0 ? a.i === 0 || stopsAfter(list, a.i - 1, list[a.i - 1].w.length - 1, M) : stopsAfter(list, a.i, a.k - 1, M)))
            bad.push(`${s}:${x.a}@${m}: a placed clip starts at ${g.from.ayah}@${g.from.word}, which follows no stop`);
        }
      }
    });
  }
  check(`${rec.name}: a clip from each of ${from} words ends at one of his ${stops} stops (${inner} at a waqf mark inside an ayah, ${joined} ayat joined to the one before; the longest ${longest.toFixed(0)} s from ${where})`, !bad.length && from > 60000, bad.slice(0, 6));
  check(`${rec.name}: every stop inside an ayah has a pause of 200 ms or more in the timings`, tight === 0, tight);

  // ── 2. the timings as audited on the audio ──
  const p = `scripts/timings/review/warsh/${rec.words}-stops.json`;
  if (!existsSync(p)) { check(`${rec.name}: audited on the audio (${p})`, false, 'no audit: run scripts/timings/stops.py --review on hifz-vm'); continue; }
  const audit = JSON.parse(readFileSync(p, 'utf8')) as { words: string; counts: Record<string, number>; faults: { s: number; a: number; kind: string; where: string; why: string }[] };
  const h = createHash('sha256');
  for (let s = 1; s <= 114; s++) if (existsSync(file(rec.words!, s))) h.update(readFileSync(file(rec.words!, s)));
  const same = h.digest('hex').slice(0, 16) === audit.words;
  check(`${rec.name}: the audit on the audio is of these files`, same, same ? '' : 'the words files changed since the audit: run scripts/timings/stops.py ' + rec.words + ' --review on hifz-vm');
  // why 'file': the file itself ends while the voice sounds, the recording's own cut. The clip plays all there is and
  // no timing can do more: the known ones only, so that a new one is seen
  const cut = audit.faults.filter((f) => f.why === 'file').map((f) => `${f.s}:${f.a}`);
  check(`${rec.name}: files that themselves end in the voice: ${CUT_FILES[rec.words!]?.join(' ') ?? 'none'}`, cut.join() === (CUT_FILES[rec.words!] ?? []).join(), cut);
  const ends = audit.faults.filter((f) => f.kind === 'end' && f.why !== 'file');
  const starts = audit.faults.filter((f) => f.kind === 'start');
  const n = (k: string) => audit.counts[k] ?? 0;
  check(`${rec.name}: no clip ends in the voice (${n('end ayah')} ayah ends, ${n('end waqf')} waqf stops inside ayat on the audio; ${n('ayah ends joined to the next (no cut there)')} ayah ends he joins to the next)`,
    ends.length === 0 && n('end ayah') + n('end waqf') > 8000, ends.slice(0, 5));
  check(`${rec.name}: no clip the app places starts in the voice`, starts.length === 0, starts.slice(0, 5));
}

// ── 3. ayat from the recording's own timings; a held ayah's fath ──
const ms = (seconds: number) => Math.round(seconds * 1e4) / 10;
let timingCalls = 0;
(globalThis as any).fetch = async (url: string) => {
  if (url.startsWith('https://www.mp3quran.net/api/v3/ayat_timing')) {
    timingCalls++;
    return { ok: true, json: async () => quran.filter((x) => x.s === Number(new URL(url).searchParams.get('surah'))).map((x, i) => ({ ayah: x.a, start_time: 1000 * i + 500, end_time: 1000 * i + 1500 })) };
  }
  const path = 'client/public' + url;
  const body = existsSync(path) && !url.endsWith('/018.json') ? readFileSync(path, 'utf8') : '<!doctype html><html></html>';
  return { ok: true, json: async () => JSON.parse(body) };
};
{
  const mulk = load('laayoun-kouchi', 67);
  const lastAyah = mulk[mulk.length - 1];
  let s: any = await ayahSpan('warsh', 67, lastAyah.a, lastAyah.a, undefined, marksOf(quran, 67));
  check('al-Kouchi, a surah\'s last ayah: to its end in the words file', ms(s.end) === lastAyah.e && ms(s.start) === lastAyah.w[0], s);
  s = await ayahSpan('warsh', 67, 2, 4, undefined, marksOf(quran, 67));
  check('…ayat 2–4: his pause before 2 to his pause after 4', ms(s.start) === mulk[1].w[0] && ms(s.end) === mulk[3].e, s);
  check('…mp3quran\'s ayah timings are not asked for a surah that has word timings', timingCalls === 0, timingCalls);
  s = await ayahSpan('warsh', 18, 2, 3);
  check('…a surah with no words file: mp3quran\'s timings, as before', timingCalls === 1 && s.start === 1.5 && s.end === 3.5, s);
  // an ayah held without word times (boundaries only): a fath in it cannot be cut from the recording
  const held: AyahWords[] = [
    { a: 1, e: 9000, w: [1000, 3000, 6000], g: [0, 60, 500], j: [0] },
    { a: 2, e: 20000, w: [9000, null, null, null], g: [0, null, null, null], j: [0] },
  ];
  const r = wordsSpan(held, { ayah: 2, word: 2 }, { ayah: 2, word: 2 }, 'word', () => [])!;
  check('a held ayah: the span starts at its first word, not at the word asked (the session then lets the teacher whisper the fath)', r.from.word === 0 && r.start === 9 && r.end === 20, r);
  s = await phraseSpan('warsh', 67, { ayah: 3, word: 14 }, { ayah: 3, word: 14 }, { at: 'word', marks: marksOf(quran, 67) });
  check('phraseSpan says the last word played', s.exact && s.to.ayah === 3 && s.to.word === 17 && s.from.word === 14, s);
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
