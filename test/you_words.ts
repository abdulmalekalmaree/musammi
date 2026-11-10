// His line is written from the mushaf, word by word, as the tracker follows him (user 2026-11-06): the words his stretch
// reached, each followed or not (a doubt), the ayah number after its last word; talk stays as transcribed; a stretch of
// recitation nothing of which was followed is written as heard, all in doubt. The verdict per stretch colours the orb:
// right / doubt / talk, and redo when the «أعد» plays. Drives RecitationSession.handle() like test/feedback_guard.ts.
// Build: client/node_modules/.bin/esbuild test/you_words.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/you.mjs
// Run:   node /tmp/hw/you.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession, type YouWord } from '../client/src/live/session';
import { PositionTracker, rangeFrom, riwayaMarks } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);
const words = (s: number, a: number) => n(ayah(s, a).c).split(' ').filter(Boolean);

const diffs = JSON.parse(readFileSync('client/public/riwayat/warsh/diff.json', 'utf8'));

function session(s0: number, a0: number, fed: number, withDiffs = false) {
  const you: { text: string; done: boolean; m?: string; words?: YouWord[] }[] = [], verdicts: string[] = [], events: string[] = [], played: string[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onYou' ? (text: string, done: boolean, m?: string, w?: YouWord[]) => you.push({ text, done, m, words: w })
      : k === 'onVerdict' ? (v: string) => verdicts.push(v)
      : k === 'onEvent' ? (e: string) => events.push(e)
      : () => {},
  });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs: [], diffs: {} } } as any, ev);
  s.ws = { readyState: 1, send: () => {} };
  s.ready = true;
  s.reciting = true;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.wordBufs = new Map([['aad', {}]]);
  s.outCtx = { currentTime: 100, createBufferSource: () => ({ connect: () => ({ connect() {} }), start() {} }), createGain: () => ({ gain: {}, connect: () => ({ connect() {} }) }), destination: {} };
  s.sayWord = (x: string) => (played.push(x), true);
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, s0, a0), false, withDiffs ? diffs : {});
  s.tracker = t;
  t.feed(words(s0, a0).slice(0, fed).join(' ') + ' ');
  s.stretchFrom = t.mark();
  const hear = (...chunks: string[]) => {
    for (const h of chunks) s.handle({ serverContent: { inputTranscription: { text: h } } });
    s.finishYou();
  };
  const reply = (said: string) => {
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    s.handle({ serverContent: { generationComplete: true } });
  };
  return { s, t, you, verdicts, events, played, hear, reply };
}

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const line = (ws?: YouWord[]) => ws?.map((w) => (w.ok ? w.t : `[${w.t}]`)).join(' ');

// 25:17 «ويوم يحشرهم وما يعبدون من دون الله فيقول ءأنتم أضللتم عبادي هؤلاء أم هم ضلوا السبيل» — 8 words fed, he goes on.
{
  const w = words(25, 17);
  const { you, verdicts, hear } = session(25, 17, 8);
  hear(w.slice(8, 11).join(' ') + ' ', w.slice(11, 14).join(' ') + ' ');
  const last = you.at(-1)!;
  check('a stretch followed word by word: the mushaf\'s words, all bright, verdict right', last.done && last.words?.length === 6 && last.words.every((x) => x.ok) && verdicts.at(-1) === 'right', { line: line(last.words), verdicts });
  check('the live line carries the words too', you[0].words?.length === 3 && !you[0].done && verdicts[0] === 'right', { live: line(you[0].words) });
}
// A word the transcript lost in the middle: the mushaf's word stays in the line, dim; verdict doubt.
{
  const w = words(25, 17);
  const { you, verdicts, hear } = session(25, 17, 8);
  hear([...w.slice(8, 10), ...w.slice(11, 14)].join(' ') + ' ');
  const last = you.at(-1)!;
  check('one word not followed in the middle: written dim between the others, verdict doubt', last.words?.length === 6 && last.words.filter((x) => !x.ok).length === 1 && !last.words[2].ok && verdicts.at(-1) === 'doubt', { line: line(last.words), verdicts });
}
// The ayah's end: its number follows the last word.
{
  const w = words(25, 17);
  const { you, hear } = session(25, 17, 10);
  hear(w.slice(10).join(' ') + ' ');
  const last = you.at(-1)!;
  check('the ayah number after its last word', last.words?.at(-1)?.t === '١٧' && last.words.at(-1)?.ok, { line: line(last.words) });
}
// Talk: no words, the transcript is his line; verdict talk.
{
  const { you, verdicts, hear } = session(25, 17, 8);
  hear('هل أخطأت يا شيخ ');
  const last = you.at(-1)!;
  check('talk: no words, the transcript stays, verdict talk', last.words === undefined && last.text === 'هل أخطأت يا شيخ' && verdicts.at(-1) === 'talk', { last, verdicts });
}
// Garbled recitation after an on-track stretch: never Google's letters (user 2026-11-08), all in doubt.
{
  const w = words(25, 17);
  const { you, verdicts, hear } = session(25, 17, 8);
  hear(w.slice(8, 12).join(' ') + ' '); // on track
  hear('ويوم نحشرهم قال ');
  const last = you.at(-1)!;
  check('nothing followed, found nowhere: «(تلاوة لم أتابعها)», verdict doubt', last.words?.length === 1 && last.words[0].t === '(تلاوة لم أتابعها)' && !last.words[0].ok && verdicts.at(-1) === 'doubt', { line: line(last.words), verdicts });
}
// 2026-11-07 15:52: after 25:32 he recited 22:18; it was shown in Google's letters
{
  const w = words(25, 32);
  const { you, hear } = session(25, 32, 6);
  hear(w.slice(6, 10).join(' ') + ' '); // on track
  hear('الم تر ان الله يسجد له من في السماوات ومن في الارض ');
  const last = you.at(-1)!;
  const ws = last.words ?? [];
  check('found elsewhere (22:18): the mushaf\'s own vowelled words, all dim', ws.length >= 8 && ws.every((x) => !x.ok) && ws.some((x) => /يَسْجُدُ/.test(x.t)), { line: line(ws) });
}
// The «أعد»: verdict redo.
{
  const w = words(25, 17);
  const { verdicts, played, hear, reply } = session(25, 17, 8);
  hear(w.slice(8, 11).join(' ') + ' ', 'ضلوا ');
  reply('أعِد.');
  check('the «أعد» played: verdict redo', played.join() === 'aad' && verdicts.at(-1) === 'redo', { verdicts, played });
}
// Words left out between two stretches (user 2026-11-09: «في الكلمات الساقطة يظهرها ويلونها بما يوحي أنه لم يسمعها
// بيقين»): written in place, in doubt, at the next stretch's start — up to GAP_SHOWN (4) words; a farther jump is not.
{
  const w = words(25, 17);
  const { you, verdicts, hear } = session(25, 17, 6);
  hear(w.slice(6, 9).join(' ') + ' '); // up to «فيقول»
  hear(w.slice(11, 15).join(' ') + ' '); // «أضللتم عبادي» left out
  const last = you.at(-1)!;
  const ws = last.words ?? [];
  check('two words dropped between stretches: written first, dim, then the stretch bright; verdict doubt', ws.length >= 6 && !ws[0].ok && !ws[1].ok && ws.slice(2).every((x) => x.ok) && n(ws[0].t) === w[9] && verdicts.at(-1) === 'doubt', { line: line(ws), verdicts });
  check('…each word carries its mushaf place (ayah id × 1000 + printed word)', ws.every((x) => typeof x.at === 'number') && ws[1].at! - ws[0].at! === 1, ws.map((x) => x.at));
}
{
  const w = words(25, 17);
  const { you, hear } = session(25, 17, 2);
  hear(w.slice(2, 4).join(' ') + ' ');
  hear(w.slice(10, 15).join(' ') + ' '); // six words left out: a jump, not a drop
  const ws = you.at(-1)!.words ?? [];
  check('a jump of six words: not filled in, the stretch alone', ws.length > 0 && ws[0].ok, { line: line(ws) });
}
// riwayaMarks: the letter or two Hafs reads otherwise, in the printed word (marks included).
{
  const cases: [string, string, string, string][] = [
    ['يَعْمَلُونَۖ', 'يعملون', 'تعملون', 'يَ'],
    ['يُغْفَرْ', 'يغفر', 'نغفر', 'يُ'],
    ['نُنشِرُهَا', 'ننشرها', 'ننشزها', 'رُ'],
  ];
  const got = cases.map(([p, o, h]) => riwayaMarks(p, o, h).map(([a, b]) => p.slice(a, b)).join('|'));
  check('riwayaMarks: one differing letter marked with its vowel', got.every((g, i) => g === cases[i][3]), got);
  const whole = riwayaMarks('كَلِمَةٌ', 'غيرها', 'كلمه');
  check('riwayaMarks: letters that do not line up with the word: the whole word', whole.length === 1 && whole[0][0] === 0 && whole[0][1] === 'كَلِمَةٌ'.length, whole);
}
// A robust farsh read the Hafs way (2:84 «تعملون» for Warsh's «يَعْمَلُونَ»): the word is written as Warsh prints it,
// its first letter in Hafs's ink (d), verdict doubt; read again the Warsh way, the mark goes (user 2026-11-09).
{
  const w = words(2, 84);
  const { you, verdicts, hear } = session(2, 84, w.length - 6, true);
  hear([...w.slice(w.length - 6, w.length - 1), 'تعملون'].join(' ') + ' ');
  const ws = you.at(-1)!.words ?? [];
  const word = ws.find((x) => n(x.t) === 'يعملون');
  check('Hafs form at a robust farsh: the word bright, its differing letter marked, verdict doubt', !!word?.ok && word.d?.length === 1 && word.t.slice(...word.d[0]) === 'يَ' && verdicts.at(-1) === 'doubt', { word, verdicts });
  hear(w.slice(w.length - 4).join(' ') + ' '); // he repeats the ayah's end, the Warsh way
  const again = (you.at(-1)!.words ?? []).find((x) => n(x.t) === 'يعملون');
  check('…read again the Warsh way: no mark', !!again?.ok && !again.d, { again });
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
