// No invitation to start twice (user 2026-11-07: «سورة الغاشية» got «بسم الله، تفضّل، أنا معك» three times, 23:38): a reply
// that is only an invitation («تفضل»، «أنا معك»، «أسمعك»، «بسم الله»، «خذ وقتك»…) within 60 s of one that played is muted
// («invite again»); an invitation with content, or after 60 s, plays. Drives handle() like test/feedback_guard.ts.
// Build: client/node_modules/.bin/esbuild test/invite_guard.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/invite.mjs
// Run:   node /tmp/hw/invite.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const w = n(quran.find((x) => x.s === 88 && x.a === 1).c).split(' ').filter(Boolean);

interface Turn {
  heard?: string[];
  said: string;
  gap?: number;
}
function run(turns: Turn[]) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs: [], diffs: {} } } as any, ev);
  s.ws = { readyState: 1, send: () => {} };
  s.ready = true;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.outCtx = { currentTime: 100, createBufferSource: () => ({ connect: () => ({ connect() {} }), start() {} }), createGain: () => ({ gain: {}, connect: () => ({ connect() {} }) }), destination: {} };
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 88, 1));
  s.tracker = t;
  let now = 1_000_000;
  const realNow = Date.now;
  Date.now = () => now;
  try {
    for (const turn of turns) {
      now += turn.gap ?? 5000;
      for (const h of turn.heard ?? []) s.handle({ serverContent: { inputTranscription: { text: h } } });
      if (turn.heard?.length) s.finishYou();
      s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
      s.handle({ serverContent: { outputTranscription: { text: turn.said } } });
      s.handle({ serverContent: { generationComplete: true } });
    }
  } finally {
    Date.now = realNow;
  }
  return { teacher, muted: events.filter((e) => e.startsWith('muted')).map((e) => e.match(/\((.*?)\)/)?.[1] ?? 'muted') };
}

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

let r = run([
  { heard: ['سورة الغاشية '], said: 'بسم الله، تفضّل، أنا معك.' },
  { heard: ['يلا بتاع '], said: 'تفضل، أنا معك.' },
  { heard: ['اريدك ان تحفظني '], said: 'تفضل، أنا معك، أسمعك.' },
]);
check('three invitations in a row: the first plays, the next two are muted (invite again)', r.teacher.length === 1 && r.muted.join() === 'invite again,invite again', r);
r = run([
  { heard: ['سورة الغاشية '], said: 'بسم الله، تفضّل، أنا معك.' },
  { heard: ['اريدك ان تحفظني '], said: 'تفضل يا بني، ابدأ بقراءة الآية الأولى من سورة الغاشية، وأنا معك.' },
]);
check('an invitation with content plays', r.teacher.length === 2 && r.muted.length === 0, r);
r = run([
  { heard: ['سورة الغاشية '], said: 'تفضل، أنا معك.' },
  { heard: [w.slice(0, 4).join(' ') + ' '], said: 'أعِد.' },
]);
check('a correction right after an invitation plays', r.teacher.length === 2 && r.muted.length === 0, r);
r = run([
  { heard: ['سورة الغاشية '], said: 'تفضل، أنا معك.' },
  { heard: ['يلا '], said: 'خذ وقتك، أنا معك.', gap: 70000 },
]);
check('after 70 s an invitation plays again', r.teacher.length === 2 && r.muted.length === 0, r);
// 11-09 22:52 (and its replay on 11-10): «طيب», then he recites: «تفضّل، أسمعك» came over his first words
r = run([{ heard: ['طيب. '], said: 'تفضّل، أسمعك.' }]);
check('an invitation in answer to «طيب» alone is not played (unasked invite)', r.teacher.length === 0 && r.muted.join() === 'unasked invite', r);
r = run([{ heard: ['لا، لا، خلاص. '], said: 'تفضّل، أنا معك.' }]);
check('…nor to «لا، لا، خلاص»', r.teacher.length === 0 && r.muted.join() === 'unasked invite', r);
r = run([{ heard: ['سأقرأ سورة الغاشية '], said: 'تفضّل، أنا معك.' }]);
check('an invitation after his announcement plays', r.teacher.length === 1 && r.muted.length === 0, r);
r = run([{ heard: ['نعم '], said: 'نعم، هي في سورة الشعراء.' }]);
check('an answer with content after «نعم» plays', r.teacher.length === 1 && r.muted.length === 0, r);
// V1 #1 (owner, recording 12-07 00:20): after his isti'adha or basmala alone the teacher says nothing and listens, and
// the welcome is said once. The replies are the sessions' own.
const ISTI = 'أعوذ بالله من الشيطان الرجيم. ';
r = run([{ heard: [ISTI], said: 'أعوذ بالله من الشيطان الرجيم.' }]);
check('12-06 23:11: his isti\'adha echoed back is not played (after his opening)', r.teacher.length === 0 && r.muted.join() === 'after his opening', r);
r = run([{ heard: ['بسم الله الرحمن الرحيم '], said: 'بسم الله الرحمن الرحيم، تفضل، أنا معك.' }]);
check('12-06 23:11: «بسم الله الرحمن الرحيم، تفضل، أنا معك» to his basmala is not played', r.teacher.length === 0 && r.muted.join() === 'after his opening', r);
r = run([{ heard: ['أعوذ بالله '], said: 'أعوذ بالله من الشيطان الرجيم، بسم الله الرحمن الرحمن الرحيم.' }]);
check('11-29 18:19: his isti\'adha cut short, the teacher\'s isti\'adha and basmala are not played', r.teacher.length === 0 && r.muted.join() === 'after his opening', r);
r = run([{ heard: [ISTI], said: 'بسم الله، أسمعك.' }]);
check('11-26 23:30: «بسم الله، أسمعك» to his isti\'adha is not played', r.teacher.length === 0 && r.muted.join() === 'after his opening', r);
r = run([{ heard: [ISTI, 'بسم الله الرحمن الرحيم '], said: 'بسم الله، ابدأ.' }]);
check('«بسم الله، ابدأ» to both is not played', r.teacher.length === 0 && r.muted.join() === 'after his opening', r);
// (r2-f5/s1241 replayed: the muted invitation tried again 14 s later is «invite again», as when the first had played)
r = run([{ heard: [ISTI], said: 'بسم الله، أسمعك.' }, { heard: ['قصة كذا. '], said: 'تفضل، أسمعك.', gap: 14000 }]);
check('an invitation muted after his opening counts for «invite again»', r.teacher.length === 0 && r.muted.join() === 'after his opening,invite again', r);
r = run([{ heard: [ISTI + w.slice(0, 4).join(' ') + ' '], said: 'أعِد.' }]);
check('a «أعِد» on his recitation after the isti\'adha still plays', r.teacher.length === 1 && r.muted.length === 0, r);
r = run([{ heard: [ISTI], said: 'ما السورة التي تريد أن تقرأها؟' }]);
check('a question after the isti\'adha alone is not this rule\'s (plays)', r.teacher.length === 1 && r.muted.length === 0, r);
r = run([
  { heard: ['كيف حالك يا شيخ '], said: 'أهلاً بك. أنا هنا في مجلسنا للقرآن، بكل ود ورحمة، أستمع لك متى شئت. كيف يمكنني مساعدتك اليوم؟' },
  { heard: ['أهلاً بك. '], said: 'أهلاً بك. أنا هنا في مجلسنا للقرآن، أستمع إليك بكل رحابة صدر.' },
]);
check('12-07 00:20: the welcome plays once; again to his «أهلاً بك» it is not played (welcome again)', r.teacher.length === 1 && r.muted.join() === 'welcome again', r);
r = run([
  { heard: ['كيف حالك يا شيخ '], said: 'أهلاً بك. أنا هنا في مجلسنا للقرآن.' },
  { heard: ['أهلا، كم آية في سورة الغاشية؟ '], said: 'أهلاً بك، فيها ست وعشرون آية.' },
]);
check('…but an answer that begins with «أهلاً» to his question plays', r.teacher.length === 2 && r.muted.length === 0, r);
// 12-07 01:08:45: «قل أعوذ برب الفلق.» → open_mushaf 113:1 announced=true → «بسم الله، أسمعك.» played over him: his
// words are the opened ayah's head, he has begun (unasked invite); after «سأقرأ سورة الفلق» the invitation still plays
async function opened(heard: string, said: string) {
  const events: string[] = [], teacher: string[] = [], sent: any[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const surahs = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {} }, fromHafs: async () => null } as any, ev);
  s.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)) };
  s.ready = true;
  for (const k of ['startTurnAudio', 'reopen', 'extendReference', 'prefetchFath', 'play']) s[k] = () => {};
  s.outCtx = { currentTime: 100, createBufferSource: () => ({ connect: () => ({ connect() {} }), start() {} }), createGain: () => ({ gain: {}, connect: () => ({ connect() {} }) }), destination: {} };
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 90, 8));
  s.tracker = t;
  s.handle({ serverContent: { inputTranscription: { text: heard } } });
  s.finishYou();
  s.handle({ toolCall: { functionCalls: [{ id: '1', name: 'open_mushaf', args: { surah: 113, ayah: 1, announced: true } }] } });
  for (let i = 0; i < 50 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
  s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
  s.handle({ serverContent: { outputTranscription: { text: said } } });
  s.handle({ serverContent: { generationComplete: true } });
  return { teacher, muted: events.filter((e) => e.startsWith('muted')).map((e) => e.match(/\((.*?)\)/)?.[1] ?? 'muted') };
}
r = await opened('قل أعوذ برب الفلق. ', 'بسم الله، أسمعك.');
check('12-07 01:08:45: «بسم الله، أسمعك» after he recited the opened ayah\'s head is not played (unasked invite)', r.teacher.length === 0 && r.muted.join() === 'unasked invite', r);
r = await opened('سأقرأ سورة الفلق. ', 'بسم الله، أسمعك.');
check('…after «سأقرأ سورة الفلق» it plays (an announcement)', r.teacher.length === 1 && r.muted.length === 0, r);
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
