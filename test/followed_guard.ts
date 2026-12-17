// The «followed» guard, through handle(): out of salat a «أعد» on a stretch whose every word the tracker followed at his
// place (a letter changed by the transcription, a whole ayah read again after a resume) is not played; a word left out,
// a word that fits nowhere near, a Hafs form at a farsh word, a jump into another ayah are still corrected.
// Build: client/node_modules/.bin/esbuild test/followed_guard.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/followed.mjs
// Run:   node /tmp/hw/followed.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { noiseLike, PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const diffs = JSON.parse(readFileSync('client/public/riwayat/warsh/diff.json', 'utf8'));

/** The tracker opened at `open` (s, a), placed at (s, a, w) as a resume does, the stretch before fed and cut, then the
 *  stretch heard; the teacher says `said`. */
function reply(said: string, stretch: string, opts: { open: [number, number]; at?: [number, number, number]; before?: string; praying?: boolean }) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs: [], diffs } } as any, ev);
  s.ws = { readyState: 1, send: () => {} };
  s.ready = true;
  s.heardWords = 4;
  s.praying = !!opts.praying;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, opts.open[0], opts.open[1]), false, diffs);
  if (opts.at) t.startAt(quran.find((x) => x.s === opts.at![0] && x.a === opts.at![1]), opts.at[2]);
  s.tracker = t;
  if (opts.before) t.feed(opts.before + ' ');
  s.stretchFrom = t.mark();
  s.stretchMark = { reached: t.reached, matched: t.matched, seen: t.seen, exact: t.exact };
  t.feed(stretch + ' ');
  s.handle({ serverContent: { outputTranscription: { text: said } } });
  s.handle({ serverContent: { generationComplete: true } });
  return { played: teacher.length > 0, muted: events.find((e) => e.startsWith('muted')) ?? '' };
}

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
let r = reply('أعِد', 'إن نشأ ينزل عليهم من السماء ايه فظلت', { open: [26, 1], at: [26, 3, 0] });
check('«ينزل» for «ننزل», every word followed: not played', !r.played && r.muted.startsWith('muted (followed)'), r);
r = reply('أعِد', 'طسم تلك آيات الكتاب المبين', { open: [26, 1], at: [26, 2, 0] });
check('resumed at 26:2, 26:1 read whole (11-08 23:02): not played', !r.played && r.muted.startsWith('muted'), r);
r = reply('أعِد', 'إن نشأ ننزل عليهم آية فظلت أعناقهم', { open: [26, 1], at: [26, 3, 0] });
check('«من السماء» left out: played', r.played && !r.muted, r);
r = reply('أعِد', 'تبارك الذي بيده الملك وهو على كل شيء قدير الذي خلق الموت والحياة ليبلوكم أيكم أحسن عملا وهو العزيز الرحيم', { open: [67, 1] });
check('«العزيز الرحيم» for «العزيز الغفور» (a word from elsewhere): played', r.played && !r.muted, r);
r = reply('أعِد', 'مالك يوم الدين', { open: [1, 1], at: [1, 3, 0], before: 'الحمد لله رب العالمين الرحمن الرحيم' });
check('Hafs «مالك» at Warsh «ملك»: played', r.played && !r.muted, r);
r = reply('أعِد', 'وإذ قيل لهم اسكنوا هذه القرية وكلوا منها', { open: [2, 55], at: [2, 57, 0], before: 'ثم بعثناكم من بعد موتكم لعلكم تشكرون' });
check('7:161 read for 2:57 (mutashabih): played', r.played && !r.muted, r);
r = reply('بارك الله فيك', 'إن نشأ ينزل عليهم من السماء ايه فظلت', { open: [26, 1], at: [26, 3, 0] });
check('another answer on a followed stretch: played', r.played && !r.muted, r);
r = reply('أعِد', 'إن نشأ ينزل عليهم من السماء ايه فظلت', { open: [26, 1], at: [26, 3, 0], praying: true });
check('in salat: as before (only the exact breath guard)', r.played && !r.muted, r);
r = reply('أعِد', 'تلك آيات', { open: [26, 1], at: [26, 2, 0] });
check('two exact words read again before his place, stopped mid-ayah: not played (short)', !r.played && r.muted.startsWith('muted (short)'), r);
r = reply('أعِد', 'تلك ايه', { open: [26, 1], at: [26, 2, 0] });
check('two words, one not exact: played (two words tell nothing for «followed»)', r.played && !r.muted, r);
r = reply('أعِد', 'وقولوا آمنا بالتي أنزل إلينا', { open: [29, 46], before: 'ولا تجادلوا اهل الكتاب الا بالتي هي احسن الا الذين ظلموا منهم' });
check('«بالتي» for «بالذي» (a letter changed inside the word): played', r.played && !r.muted, r);
r = reply('أعِد', 'ويوم نحشرهم وما يعبدون من دون الله قيقول', { open: [25, 17] });
check('«قيقول» for «فيقول» (its first letter, not a prefix letter): played', r.played && !r.muted, r);
r = reply('أعِد', 'طسم', { open: [26, 1], at: [26, 2, 0] });
check('«طسم» alone, resumed at 26:2 (a word read again, stopped mid-ayah): not played (short)', !r.played && r.muted.startsWith('muted (short)'), r);
r = reply('أعِد', 'تلك آيات', { open: [26, 1], at: [26, 1, 1] });
check('two exact words, stopped mid-ayah: not played', !r.played && r.muted.startsWith('muted'), r);
r = reply('أعِد', 'تلك الكتاب', { open: [26, 1], at: [26, 1, 1] });
check('two words with one left out between them: played', r.played && !r.muted, r);
r = reply('أعِد', 'ننزل', { open: [26, 1], at: [26, 3, 1] });
check('one word that is not the next one (a word skipped before it): played', r.played && !r.muted, r);
r = reply('أعِد', 'خاضعين', { open: [26, 1], at: [26, 3, 9] });
check('one exact word ending the ayah: played (the stop is no breath inside it)', r.played && !r.muted, r);
// a whole short ayah read as printed (his 11-08 23:00 / 23:02 sessions: «أعد» on «طسم» and on 26:1–2 read right)
r = reply('أعِد', 'طسم', { open: [26, 1], at: [26, 1, 0] });
check('«طسم» read whole at 26:1: not played (short)', !r.played && r.muted.startsWith('muted (short)'), r);
r = reply('أعِد', 'ط س م', { open: [26, 1], at: [26, 1, 0] });
check('«ط س م» (Google spells the letters): followed as «طسم», not played', !r.played && r.muted.startsWith('muted (short)'), r);
const jibal = quran.find((x) => x.s === 78 && n(x.c).startsWith('والجبال')).a; // 78:7 in both counts
r = reply('أعِد', 'والجبال أوتادا', { open: [78, 1], at: [78, jibal, 0] });
check('«والجبال أوتادا» read whole: not played (short)', !r.played && r.muted.startsWith('muted (short)'), r);
const furqan = n(quran.find((x) => x.s === 25 && x.a === 77).c);
r = reply('أعِد', 'طه', { open: [25, 77], at: [25, 77, 0], before: furqan });
check('«طه» where 26:1 «طسم» is due (25:77 read before): played', r.played && !r.muted, r);
r = reply('أعِد', 'طه', { open: [26, 1], at: [26, 1, 0] });
check('…as the first words of the session (nothing of his followed yet): not played', !r.played && r.muted.startsWith('muted (nothing followed yet)'), r);
r = reply('أعِد', 'والجبال أوتارا', { open: [78, 1], at: [78, jibal, 0] });
check('«والجبال أوتارا» for «والجبال أوتادا»: played', r.played && !r.muted, r);
r = reply('أعِد', 'يس', { open: [36, 1], at: [36, 1, 0] });
check('«يس» alone (Warsh: one ayah with «والقرءان الحكيم»), stopped inside it: not played (short)', !r.played && r.muted.startsWith('muted (short)'), r);
// the transcription's kind of difference, and a slip's
const cases: [string, string, boolean][] = [
  ['ينزل', 'ننزل', true], ['اانتم', 'ءانتم', true], ['يجارون', 'يجرون', true], ['نحيي', 'لنحيي', true], ['كتاب', 'الكتاب', true],
  ['مؤمنين', 'مومنين', true], ['يجارو', 'يجارون', true], ['السموات', 'السماوات', true],
  ['بالتي', 'بالذي', false], ['قال', 'وقال', false], ['فقال', 'قال', false], ['ربكم', 'ربك', false], ['ربك', 'ربكم', false], ['عليما', 'حكيما', false],
  ['الغفار', 'الغفور', false], ['قادر', 'قدير', false], ['علم', 'عليم', false], ['شيئا', 'شيا', true], ['الذئب', 'الذيب', true], ['يؤمنون', 'يومنون', true],
  // 11-10: the emphatic twin of a letter («وعسيهم» for «وعصيهم»), the rasm's last alif written ى («تراءى» for «تراءا»)
  ['وعسيهم', 'وعصيهم', true], ['الطالمين', 'الظالمين', false], ['اضلم', 'اظلم', false], ['تراءى', 'تراءا', true], ['الى', 'الا', false], ['صراط', 'سراط', true],
  ['الضالين', 'الظالمين', false], ['الكافرين', 'الظالمين', false],
];
for (const [h, o, want] of cases) check(`noiseLike(${h}, ${o}) = ${want}`, noiseLike(n(h), n(o)) === want, {});
console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
