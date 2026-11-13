// play_recitation from a phrase: finding the words named (inside an ayah, Hafs forms, ambiguous) and the span in
// the recording from the word timings (client/public/riwayat/warsh/words/laayoun-kouchi, al-Kouchi).
// Build: client/node_modules/.bin/esbuild test/phrase_span.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/phrase.mjs
// Run:   node /tmp/hw/phrase.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { bestHits, findPhrase } from '../client/src/live/phrase';
import { marksOf, namesAnEnd, recitationSpan, stopsAfter, stopWord, stretchStart, wordsSpan, type AyahWords } from '../client/src/live/audio';
import type { Ayah, HafsDiffs, SurahInfo } from '../client/src/live/reference';

const R = 'client/public/riwayat/warsh/';
const quran: Ayah[] = JSON.parse(readFileSync(R + 'quran.json', 'utf8'));
const diffs: HafsDiffs = JSON.parse(readFileSync(R + 'diff.json', 'utf8'));
const surahs: SurahInfo[] = JSON.parse(readFileSync(R + 'surahs.json', 'utf8'));
const words = (s: number): AyahWords[] => JSON.parse(readFileSync(`${R}words/laayoun-kouchi/${String(s).padStart(3, '0')}.json`, 'utf8'));

// the app's files as the browser gets them; a missing one is index.html (SPA fallback), as al-Kahf's word timings
// are made to be here; mp3quran's ayah timings faked
(globalThis as any).fetch = async (url: string) => {
  if (url.startsWith('https://www.mp3quran.net/api/v3/ayat_timing')) {
    const s = Number(new URL(url).searchParams.get('surah'));
    const ayat = quran.filter((x) => x.s === s);
    return { ok: true, json: async () => ayat.map((x, i) => ({ ayah: x.a, start_time: 1000 * i + 500, end_time: 1000 * i + 1500 })) };
  }
  const path = 'client/public' + url;
  const body = existsSync(path) && !url.endsWith('/018.json') ? readFileSync(path, 'utf8') : '<!doctype html><html></html>';
  return { ok: true, json: async () => JSON.parse(body) };
};

const ms = (seconds: number) => Math.round(seconds * 1e4) / 10; // seconds × 1000 is not exact
let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const at = (h: { ayah: Ayah; word: number }) => `${h.ayah.s}:${h.ayah.a}#${h.word}`;

// ── finding the phrase ──
let h = findPhrase(quran, diffs, 'وجعلناها رجوما للشياطين', { surah: 67, ayah: 5 });
check('inside an ayah (67:5, from its 6th word)', h.length === 1 && at(h[0]) === '67:5#5' && h[0].last.word === 7, h.map(at));
h = findPhrase(quran, diffs, 'وجعلناها رجوما للشياطين');
check('same phrase, whole mushaf', bestHits(h).length === 1 && at(h[0]) === '67:5#5', h.map(at));
h = findPhrase(quran, diffs, 'قوله تعالى ولقد زينا السماء الدنيا بمصابيح', { surah: 67 });
check('«قوله تعالى» dropped', at(h[0]) === '67:5#0' && h[0].score > 0.95, h.map(at));
h = findPhrase(quran, diffs, 'مالك يوم الدين');
check('Hafs form «مالك» (Warsh «ملك»)', at(h[0]) === '1:3#0', h.slice(0, 3).map(at));
h = findPhrase(quran, diffs, 'نغفر لكم خطاياكم', { surah: 2 });
check('Hafs form «نغفر» (Warsh «يغفر», 2:57 in the Madani count)', at(h[0]) === '2:57#15', h.slice(0, 3).map((x) => [at(x), x.score.toFixed(2)]));
h = findPhrase(quran, diffs, 'لا اكراه في الدين');
check('Warsh 2:255 = Hafs 2:256', at(h[0]) === '2:255#0', h.slice(0, 2).map(at));
h = findPhrase(quran, diffs, 'ثم ارجع البصر كرتين ينقلب اليك البصر');
check('transcription without hamzat al-wasl marks', at(h[0]) === '67:4#0', h.map(at));
h = bestHits(findPhrase(quran, diffs, 'فبأي آلاء ربكما تكذبان', { surah: 55 }));
check('ambiguous in a surah (Rahman refrain)', h.length >= 30, h.length);
h = bestHits(findPhrase(quran, diffs, 'ان الله غفور رحيم'));
check('ambiguous in the mushaf', h.length > 5, h.length);
check('nonsense is not found', findPhrase(quran, diffs, 'الحاسوب المحمول الجديد').length === 0);

// ── the span in the recording (pilot: al-Mulk) ──
// A clip ends at the reciter's next stop, never inside a jumla (owner 2026-11-13; audio.ts stopsAfter): after an ayah's
// last word (unless he joins the next ayah to it) or after a waqf mark where he stops (the next word begins a jumla).
const mulk = words(67);
const M67 = marksOf(quran, 67);
const a5 = mulk.find((x) => x.a === 5)!;
const lead = (x: AyahWords, k: number) => Math.max(30, Math.min(100, x.g[k]!)); // before a word inside a jumla
const rest = (x: AyahWords, m: number) => x.w[m + 1]! - Math.max(30, Math.min(400, x.g[m + 1]! / 2)); // after a stop: mid-pause, ≤ 400 ms before the voice
const pauseLead = (x: AyahWords, k: number) => (x.g[k]! > 160 ? Math.min(250, x.g[k]! - 60) : lead(x, k)); // after a stop
const a3 = mulk.find((x) => x.a === 3)!;
const i3 = mulk.indexOf(a3);
// 67:3 «اَ۬لذِے خَلَقَ سَبْعَ سَمَٰوَٰتٖ طِبَاقاٗۖ مَّا تَر۪ىٰ فِے خَلْقِ اِ۬لرَّحْمَٰنِ مِن تَفَٰوُتٖۖ فَارْجِعِ اِ۬لْبَصَرَ هَلْ تَر۪ىٰ مِن فُطُورٖۖ»: marks on
// words 4 («طباقا», which he joins to «ما»), 11 («تفاوت», where he stops) and at its end
check('67:3: he stops after «تفاوت» (word 11) and at the ayah end, nowhere else', a3.w.map((_, m) => m).filter((m) => stopsAfter(mulk, i3, m, M67)).join() === '11,17', a3.j);
let sp = wordsSpan(mulk, { ayah: 3, word: 5 }, { ayah: 3, word: 6 }, 'word', M67)!;
check('exact word: just before its onset, not into the word before', Math.abs(sp.start * 1000 - (a3.w[5]! - lead(a3, 5))) < 1 && sp.start * 1000 > a3.w[4]!, sp);
check('…through word 6 («ترى», mid-jumla): on to his stop after word 11, in the middle of his pause', sp.to.word === 11 && Math.abs(sp.end * 1000 - rest(a3, 11)) < 1 && sp.end * 1000 < a3.w[12]! - 100, sp);
sp = wordsSpan(mulk, { ayah: 3, word: 5 }, { ayah: 3, word: 11 }, 'word', M67)!;
check('…through word 11: the same end', sp.to.word === 11 && Math.abs(sp.end * 1000 - rest(a3, 11)) < 1, sp);
sp = wordsSpan(mulk, { ayah: 3, word: 5 }, { ayah: 3, word: 12 }, 'word', M67)!;
check('…through word 12: no stop before the ayah end', sp.to.word === a3.w.length - 1 && ms(sp.end) === a3.e, sp);
sp = wordsSpan(mulk, { ayah: 5, word: 5 }, undefined, 'word', M67)!;
check('no end: to the end of the ayah', ms(sp.end) === a5.e, sp);
sp = wordsSpan(mulk, { ayah: 3, word: 13 }, undefined, 'jumla', M67)!;
check('a clip placed after a stop starts in his pause, up to 250 ms before the voice returns', sp.from.word === 12 && Math.abs(sp.start * 1000 - (a3.w[12]! - pauseLead(a3, 12))) < 1 && sp.start * 1000 > rest(a3, 11) - 1, sp);
sp = wordsSpan(mulk, { ayah: 3, word: 14 }, { ayah: 4 }, 'jumla', M67)!;
check('jumla: back to his stop before «فَارْجِعِ» (67:3 word 12; he joins «طِبَاقاٗ مَّا» at the waqf mark)', sp.from.word === 12 && a3.j.includes(12) && ms(sp.end) === mulk.find((x) => x.a === 4)!.e, sp);
sp = wordsSpan(mulk, { ayah: 5, word: 7 }, undefined, 'jumla', M67)!;
check('jumla with no stop before in the ayah: the ayah start', sp.from.word === 0 && ms(sp.start) === a5.w[0], sp);
sp = wordsSpan(mulk, { ayah: 3, word: 12 }, undefined, 'jumla', M67)!;
check('jumla at the word after a stop: that word', sp.from.word === 12, sp);
check('end before start → null', wordsSpan(mulk, { ayah: 5, word: 5 }, { ayah: 4 }, 'word', M67) === null);
const gap = structuredClone(mulk);
gap.find((x) => x.a === 5)!.w[5] = null;
sp = wordsSpan(gap, { ayah: 5, word: 5 }, undefined, 'word', M67)!;
check('a word with no time: from the word before it', sp.from.word === 4, sp);
const baqara = words(2);
const M2 = marksOf(quran, 2);
const b255 = baqara.find((x) => x.a === 255)!;
sp = wordsSpan(baqara, { ayah: 255, word: 11 }, undefined, 'jumla', M2)!;
check('jumla in 2:255 (his stop at the mark of «الغي», before «فَمَنْ يَّكْفُرْ», word 9)', sp.from.word === 9 && b255.j.includes(9), sp);
const i255 = baqara.indexOf(b255);
check('stretchStart / stopWord: 2:255 word 11 is in the stretch from word 9 to his next stop', stretchStart(baqara, i255, 11, M2).k === 9 && stopWord(baqara, i255, 11, M2).k > 11, [stretchStart(baqara, i255, 11, M2), stopWord(baqara, i255, 11, M2)]);
sp = wordsSpan(mulk, { ayah: 3, word: 0 }, { ayah: 3, word: 2 }, 'jumla', M67)!;
check('67:3 from its start through word 2: on past the mark he reads through (word 4) to his stop after «تفاوت» (word 11)', sp.to.word === 11 && Math.abs(sp.end * 1000 - rest(a3, 11)) < 1, sp);
check('default is jumla-first', wordsSpan(mulk, { ayah: 3, word: 14 }, undefined, undefined, M67)!.from.word === 12);
check('no marks given: only an ayah end ends a clip, only an ayah start begins one', wordsSpan(mulk, { ayah: 3, word: 14 }, { ayah: 3, word: 14 })!.from.word === 0 && ms(wordsSpan(mulk, { ayah: 3, word: 0 }, { ayah: 3, word: 2 })!.end) === a3.e);
// every ayah of the pilot surahs: jumla starts are sorted (no 0: the ayah is joined to the one before), and every
// stretch plays forward and ends at a stop
let bad = 0;
for (const s of [1, 2, 3, 67]) {
  const list = words(s), M = marksOf(quran, s);
  list.forEach((x, i) => {
    if (x.j.some((m, n) => n && m <= x.j[n - 1])) bad++;
    for (let k = 0; k < x.w.length; k++) {
      if (k && !stopsAfter(list, i, k - 1, M)) continue;
      if (!k && !x.j.includes(0)) continue;
      const r = wordsSpan(list, { ayah: x.a, word: k }, { ayah: x.a, word: k }, 'jumla', M);
      if (!r || r.end - r.start < 0.2 || r.from.word !== k || r.from.ayah !== x.a) bad++;
      else if (!stopsAfter(list, list.findIndex((y) => y.a === r.to.ayah), r.to.word!, M)) bad++;
    }
  });
}
check('pilot surahs: jumla lists well-formed, every stretch plays and ends at a stop', bad === 0, bad);

// ── the tool call ──
const m = { key: 'warsh' as const, quran, diffs, surahs };
const run = async () => {
  let r = await recitationSpan(m, { surah: 67, from_ayah: 5, from_words: 'وجعلناها رجوما للشياطين' });
  check('tool: phrase in the ayah given', 'span' in r && ms(r.span.start) === a5.w[5]! - lead(a5, 5) && ms(r.span.end) === a5.e && r.span.url.endsWith('laayoun-kouchi/r1/067.mp3') && !r.note, r);
  r = await recitationSpan(m, { from_words: 'وجعلناها رجوما للشياطين', to_ayah: 6 });
  check('tool: no surah → found in the whole mushaf, to ayah 6', 'span' in r && ms(r.span.end) === mulk.find((x) => x.a === 6)!.e, 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 67, from_ayah: 3, from_words: 'في خلق الرحمن', start_at: 'jumla' });
  check('tool: start_at jumla says where it starts', 'span' in r && r.note.includes('أول الجملة') && r.span.start * 1000 < a3.w[9]! - 1000, r);
  r = await recitationSpan(m, { surah: 67, from_ayah: 3, from_words: 'الذي خلق سبع سماوات', to_words: 'من تفاوت' });
  check('tool: to_words («…إلى قوله: من تفاوت», a waqf where he stops): ends in his pause after it', 'span' in r && Math.abs(r.span.end * 1000 - rest(a3, 11)) < 1, r);
  r = await recitationSpan(m, { surah: 67, from_ayah: 3, from_words: 'الذي خلق سبع سماوات', to_words: 'في خلق الرحمن' });
  check('tool: to_words in the middle of a jumla («…إلى قوله: في خلق الرحمن»): on to the waqf, never cut inside it', 'span' in r && Math.abs(r.span.end * 1000 - rest(a3, 11)) < 1, r);
  r = await recitationSpan(m, { surah: 67, from_ayah: 5, from_words: 'ولقد زينا السماء', to_words: 'رجوما للشياطين' });
  check('tool: to_words where the mushaf has no waqf before the ayah end (67:5): the ayah end', 'span' in r && ms(r.span.end) === a5.e, r);
  r = await recitationSpan(m, { surah: 55, from_words: 'فبأي آلاء ربكما تكذبان' });
  check('tool: ambiguous → ask which', 'error' in r && r.error.includes('أكثر من موضع'), r);
  r = await recitationSpan(m, { surah: 55, from_ayah: 11, from_words: 'فبأي آلاء ربكما تكذبان' });
  check('tool: ambiguous but the ayah given', 'span' in r && r.span.url.endsWith('055.mp3'), 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 18, from_ayah: 10, from_words: 'ربنا آتنا من لدنك رحمة' });
  check('tool: no word timings for the surah → the ayah start, said', 'span' in r && r.note.includes('توقيت للكلمات') && r.span.start === 9.5, r);
  r = await recitationSpan(m, { surah: 67, from_ayah: 2, to_ayah: 4 });
  // whole ayat: from the recording's own word timings (the middle of his pause between two ayat), not mp3quran's
  check('tool: plain ayat, from the words file', 'span' in r && ms(r.span.start) === mulk.find((x) => x.a === 2)!.w[0] && ms(r.span.end) === mulk.find((x) => x.a === 4)!.e && !r.note, r);
  r = await recitationSpan(m, { surah: 67, from_ayah: 1, to_ayah: 1 });
  check('tool: ayah 1 from the file\'s start (the basmala before it)', 'span' in r && r.span.start === 0 && ms(r.span.end) === mulk[0].e, r);
  // 2:217 «…لعلكم تتفكرون» and 2:218 «في الدنيا والآخرة ۖ …» are read in one breath: neither is cut from the other
  r = await recitationSpan(m, { surah: 2, from_ayah: 217, to_ayah: 217 });
  const b217 = baqara.find((x) => x.a === 217)!, b218 = baqara.find((x) => x.a === 218)!;
  check('tool: an ayah he joins to the next plays on to his stop in it, and says so', 'span' in r && ms(r.span.start) === b217.w[0] && Math.abs(r.span.end * 1000 - rest(b218, 2)) < 1 && r.note.includes('بلا وقف') && r.ayat.length === 1 && r.heard!.length === 2, r);
  r = await recitationSpan(m, { surah: 2, from_ayah: 218, to_ayah: 218 });
  check('tool: an ayah he joins to the one before starts at his last stop in that one', 'span' in r && Math.abs(r.span.start * 1000 - (b217.w[19]! - pauseLead(b217, 19))) < 1 && ms(r.span.end) === b218.e && r.note.includes('قبلها') && r.heard!.length === 2, r);
  r = await recitationSpan(m, { surah: 67, from_ayah: 9, from_words: 'وجعلناها رجوما للشياطين' });
  check('tool: wrong ayah given → found in the surah, said', 'span' in r && r.note.includes('الآية 5'), r);
  // what he said on 2026-10-30, with the range the model chose
  r = await recitationSpan(m, { surah: 23, from_ayah: 72, to_ayah: 119 }, 23, 'شغل الايه التي وقفت عندها');
  check('range: no end named → one ayah, said', 'span' in r && r.note.includes('الآية 72') && r.label.endsWith(' 72'), 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 23, from_ayah: 65, to_ayah: 119 }, 23, 'واصل واصل، شغلي من قوله تعالى حتى اذا اخذنا مترفيهم بالعذاب');
  check('range: «حتى» of the verse names no end', 'span' in r && r.label.endsWith(' 65'), 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 2, from_ayah: 123, to_ayah: 144 }, 2, 'شغل من قوله تعالى واذ ابتلى ابراهيم ربه');
  check('range: from a place, no end → one ayah', 'span' in r && r.label.endsWith(' 123'), 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 23, from_ayah: 1, to_ayah: 118 }, 23, 'شغل سورة المؤمنون');
  check('range: the whole surah stays whole', 'span' in r && !r.note && r.label.endsWith('1–118'), 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 23, from_ayah: 76, to_ayah: 110 }, 23, 'شغل الى اخر السورة');
  check('range: «إلى آخر…» stays', 'span' in r && !r.note, r);
  r = await recitationSpan(m, { surah: 23, from_ayah: 76, to_ayah: 90 }, 23, 'شغل عشرين آية');
  check('range: a number of ayat stays', 'span' in r && !r.note, r);
  r = await recitationSpan(m, { surah: 67, from_ayah: 2, to_ayah: 4 }, 67, 'شغل هذه');
  check('range: a short one too', 'span' in r && r.label.endsWith(' 2'), 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 10, from_ayah: 3, to_ayah: 4 }, 10, 'انا اريد ان تشغل في كل مرة ايتين فقط من سورة يونس. اكمل');
  check('range: a standing request holds', 'span' in r && !r.note && r.label.endsWith('3–4'), 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 23, from_ayah: 65, to_ayah: 70, from_words: 'حتى اذا اخذنا مترفيهم' }, 23, 'شغل من قوله حتى اذا اخذنا مترفيهم');
  check('range: from words, no end → that ayah', 'span' in r && r.span.end > r.span.start && !r.label.includes('–'), 'label' in r ? r.label : r);
  r = await recitationSpan(m, { surah: 23, from_ayah: 5, to_ayah: 8 }, 23, 'شغل من خمسه الى ثمانيه');
  check('range: an end said in words stays', 'span' in r && !r.note, r);
  r = await recitationSpan(m, { surah: 23, from_ayah: 50, to_ayah: 95 }, 23);
  check('range: last_read is not cut', 'span' in r && !r.note, r);
};
// a number of ayat as spoken and transcribed (2026-11-03 16:04: «ثلاثة آيات» played one ayah, twice)
for (const said of ['ثلاث آيات', 'ثلاثة آيات', 'خمسة آيات', 'الآيات الثلاث الأولى', 'من الأولى إلى الثالثة', 'آيتين'])
  check(`names an end: «${said}»`, namesAnEnd(said));
for (const said of ['شغل الآية التي وقفت عندها', 'الآية التالية', 'اقرأ الآية التي بعدها'])
  check(`no end: «${said}»`, !namesAnEnd(said));
run().then(() => {
  console.log(fails ? `${fails} failing` : 'all ok');
  process.exit(fails ? 1 : 0);
});
