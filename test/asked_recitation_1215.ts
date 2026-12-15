// S2 bug 8 (FG-1215): a question made of his recitation is not answered over it. 12-08 11:50:36 188 s: he recited 38:19
// (Warsh numbering) «وشددنا ملكه وآتيناه الحكمة» then «وفصل الخطاب», written «متى وفصل الخطاب؟», and the teacher answered
// aloud with tafsir over his recitation («قال ابن جُزَيّ: فصل الخطاب هو الحكمُ البَيِّن…»). The guard (whyMute
// 'question of his recitation') takes a stretch written as a question that is his recitation at his place and one
// word more at most, a word that asks nothing. A question in words («ما معنى…», «ماذا بعدها؟»), a «أعِد», a stretch
// not written as a question and a request still go as before. Drives handle() like test/invite_guard.ts.
// Build: client/node_modules/.bin/esbuild test/asked_recitation_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/ar.mjs
// Run:   node /tmp/hw/ar.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));

interface Turn {
  heard?: string[];
  said: string;
  gap?: number;
  open?: boolean; // the stretch is still open when the reply comes (no cut yet)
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
  t.setRange(rangeFrom(quran, 38, 17));
  s.tracker = t;
  let now = 1_000_000;
  const realNow = Date.now;
  Date.now = () => now;
  try {
    for (const turn of turns) {
      now += turn.gap ?? 5000;
      for (const h of turn.heard ?? []) s.handle({ serverContent: { inputTranscription: { text: h } } });
      if (turn.heard?.length && !turn.open) s.finishYou();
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
const OWN = 'question of his recitation';
// the session's own lines before it (38:17–19 as written), then the stretch and the reply
const before: Turn[] = [
  { heard: ['اصبر على ما يقولون. واذكر عبدنا داود ذا الأيد '], said: '' },
  { heard: ['إنه أواب. إنا سخرنا الجبال معه يسبحن بالعشي والإشراق والطير محشورة. كل له أواب. وشددنا ملكه وآتيناه الحكمة '], said: '' },
];
const TAFSIR = 'قال ابن جُزَيّ: فصل الخطاب هو الحكمُ البَيِّن الصريح في القضاء والخصومات. تابع بارك الله فيك.';

let r = run([...before, { heard: ['متى وفصل الخطاب؟ '], said: TAFSIR }]);
check('11:50:36 188 s: «متى وفصل الخطاب؟» on his recitation: the tafsir is not played', r.teacher.length === 0 && r.muted.at(-1) === OWN, r);
r = run([...before, { heard: ['متى وفصل الخطاب؟ '], said: TAFSIR, open: true }]);
check('…the same while his stretch is still open', r.teacher.length === 0 && r.muted.at(-1) === OWN, r);
r = run([...before, { heard: ['وفصل الخطاب؟ وهل أتاك نبأ الخصم '], said: 'ما معنى نبأ الخصم؟ هو خبرهم.' }]);
check('…a stretch not ending as a question is not this guard’s', !r.muted.includes(OWN), r);
r = run([...before, { heard: ['ما معنى فصل الخطاب؟ '], said: TAFSIR }]);
check('«ما معنى فصل الخطاب؟»: his question is answered', r.teacher.length === 1 && !r.muted.includes(OWN), r);
r = run([...before, { heard: ['ما فصل الخطاب؟ '], said: TAFSIR }]);
check('«ما فصل الخطاب؟»: answered', r.teacher.length === 1 && !r.muted.includes(OWN), r);
r = run([...before, { heard: ['وفصل الخطاب ماذا بعدها؟ '], said: 'وهل أتاك نبأ الخصم.' }]);
check('«…ماذا بعدها؟» (a fath asked) is not this guard’s', !r.muted.includes(OWN), r);
r = run([...before, { heard: ['متى وفصل الخطاب؟ '], said: 'أعِد.' }]);
check('a «أعِد» on it is not this guard’s', !r.muted.includes(OWN), r);
r = run([{ heard: ['متى وفصل الخطاب؟ '], said: TAFSIR }]);
check('the same words with nothing followed before (his place unknown, not followed): answered', !r.muted.includes(OWN), r);

// RV 12-15 #4: a question that quotes the ayah with أين/وين/فين/كم is answered
for (const q of ['أين فصل الخطاب؟ ', 'وين فصل الخطاب؟ ', 'فين فصل الخطاب؟ ', 'كم فصل الخطاب؟ ']) {
  r = run([...before, { heard: [q], said: TAFSIR }]);
  check(`RV#4 «${q.trim()}»: his question is answered`, r.teacher.length === 1 && !r.muted.includes(OWN), r);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
