// The talk screen's place line follows him across surahs (V2 N1, campaign 2026-12-15). Session 12-08 10:23:15 (owner's
// recording Screenrecorder-2026-12-08-10-20-09-957): open_mushaf 35:1 at s1426 set «سورة فاطر · من الآية 1», and the
// line stayed so for 41 minutes while he recited Ya-Sin and as-Saffat on from Fatir (frames 46:00, 58:00, 67:37):
// onPosition was called only on resume, open_mushaf and placement, never when the tracker followed him into the next
// surah. Now the line names the surah of the last word read (followLine), changed only when the surah does.
// Build: client/node_modules/.bin/esbuild test/place_line_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/pl.mjs
// Run:   node /tmp/hw/pl.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const bare = (x: string) => x.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};

function session(s: number, a: number) {
  const events: string[] = [], sent: any[] = [], lines: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onPosition' ? (l: string) => lines.push(l) : () => {}) });
  const x: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {} }, fromHafs: async () => null } as any, ev);
  x.ws = { readyState: 1, send: (m: string) => sent.push(JSON.parse(m)) };
  x.ready = true;
  for (const k of ['startTurnAudio', 'reopen', 'prefetchFath', 'play']) x[k] = () => {};
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, s, a), false, {});
  x.tracker = t;
  const hear = (text: string) => {
    x.handle({ serverContent: { inputTranscription: { text } } });
    x.finishYou();
  };
  const open = async (surah: number, ayah: number) => {
    sent.length = 0;
    x.handle({ toolCall: { functionCalls: [{ id: '1', name: 'open_mushaf', args: { surah, ayah, announced: true, numbering: 'riwaya' } }] } });
    for (let i = 0; i < 50 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { x, hear, open, events, lines: { at: (i: number) => bare(lines.at(i) ?? ''), get length() { return lines.length; }, slice: (i: number) => lines.slice(i).map(bare), all: lines } };
}

// 12-08 10:23:15, his own lines (session lines 230–238) at the end of Fatir and the head of Ya-Sin
{
  const r = session(35, 1);
  await r.open(35, 43);
  check('open_mushaf 35:43: the line names Fatir', r.lines.at(-1) === 'سورة فاطر · من الآية 43', r.lines.all);
  const n0 = r.lines.length;
  for (const l of ['ولن تجد لسنة الله تحويلا أولم يسيروا في الأرض فينظروا كيف كان عاقبة الذين من قبلهم وكانوا أشد من', 'هم قوة. وما كان الله ليعجزه من شيء', 'في السماوات ولا في الأرض. إنه كان عليما قديرا. ولو يؤاخذ الله الناس بظلمهم', 'ولو يؤاخذ الله الناس بما كسبوا ما ترك على ظهرها من دابة. ولكن يؤخرهم إلى أجل', 'مسمى.', 'فإذا جاء أجل', 'هم فإن الله كان بعباده', 'بصيرا.'])
    r.hear(l);
  check('…reading on inside Fatir: the line is not set again (no cost per chunk)', r.lines.length === n0, r.lines.slice(n0));
  r.hear('ياسين.');
  r.hear('والقرآن الحكيم. إنك لمن المرسلين. على صراط مستقيم. تنزيل العزيز الرحيم. لتنذر قوما ما أنذر آباؤهم. فهم غافلون.');
  check('…read on into Ya-Sin: the line names Ya-Sin from the ayah he entered it at', /^سورة يس · من الآية 1$/.test(r.lines.at(-1) ?? ''), r.lines.all);
  check('…set once on the surah change', r.lines.length === n0 + 1, r.lines.slice(n0));
  check('…and the session log says so', r.events.some((e) => e.startsWith('place line: 36:')), r.events.filter((e) => e.includes('place line')));
}
// the end of Ya-Sin into as-Saffat (session lines 281–283)
{
  const r = session(36, 77);
  await r.open(36, 77);
  r.hear('أولم ير الإنسان أنا خلقناه من نطفة فإذا هو خصيم مبين وضرب لنا مثلا ونسي خلقه قال من يحيي العظام وهي رميم قل يحييها الذي أنشأها أول مرة وهو بكل خلق عليم');
  r.hear('الذي جعل لكم من الشجر الأخضر نارا فإذا أنتم منه توقدون أوليس الذي خلق السماوات والأرض بقادر على أن يخلق مثلهم بلى وهو الخلاق العليم');
  r.hear('إنما أمره إذا أراد شيئا أن يقول له كن فيكون فسبحان الذي بيده ملكوت كل شيء وإليه ترجعون');
  check('Ya-Sin read to its end: still Ya-Sin (not the next surah before he reads it)', r.lines.at(-1) === 'سورة يس · من الآية 77', r.lines.all);
  r.hear('والصافات صفا. فالزاجرات زجرا.');
  r.hear('فالتاليات ذكرا إن إلهكم لواحد');
  check('…then «والصافات صفا»: as-Saffat', r.lines.at(-1) === 'سورة الصافات · من الآية 1', r.lines.all);
}
// an exam's line is its question's: not overwritten by the words of his answer
{
  const r = session(36, 77);
  await r.open(36, 77);
  r.x.lineS = 0; // (as the exam_question tool leaves it, with «الاختبار · السؤال n» on the line)
  r.x.exam = { ayat: [], near: new Set(), told: new Set() };
  const n0 = r.lines.length;
  r.x.followLine();
  check('in an exam: the line is left alone', r.lines.length === n0);
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
