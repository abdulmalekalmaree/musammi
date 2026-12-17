// S2 bug 9 (FG-1215): the ayah before his place is heard from the recording, not recited by the model. 12-08 12:15:07:
// resumed at 39:9 (Warsh), he read «وإذا مس الإنسان ضر دعا ربه منيبا إليه» then asked «أسألك ما الآية التي قبلها؟», and
// the model recited 39:8 in its own voice (165 characters, Hafs spelling) against the prompt («لا تتلُ القرآن بصوتك…»).
// Now the question is a data ask (askedData): a reply before play_recitation is called is muted ('no data:
// play_recitation') and the app's note tells the model to call it for 39:8. A call it makes at once is not muted.
// (Harness of test/asked_recitation_1215.ts, bug 8.) 12-08 11:50:36 188 s: he recited 38:19
// (Warsh numbering) «وشددنا ملكه وآتيناه الحكمة» then «وفصل الخطاب», written «متى وفصل الخطاب؟», and the teacher answered
// aloud with tafsir over his recitation («قال ابن جُزَيّ: فصل الخطاب هو الحكمُ البَيِّن…»). The guard (whyMute
// 'question of his recitation') takes a stretch written as a question that is his recitation at his place and one
// word more at most, a word that asks nothing. A question in words («ما معنى…», «ماذا بعدها؟»), a «أعِد», a stretch
// not written as a question and a request still go as before. Drives handle() like test/invite_guard.ts.
// Build: client/node_modules/.bin/esbuild test/prev_ayah_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/pa.mjs
// Run:   node /tmp/hw/pa.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));

interface Turn {
  heard?: string[];
  said: string;
  tool?: string; // the model calls this tool before it speaks
  gap?: number;
  open?: boolean; // the stretch is still open when the reply comes (no cut yet)
}
function run(turns: Turn[]) {
  const events: string[] = [], teacher: string[] = [], sent: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs: [], diffs: {} } } as any, ev);
  s.ws = { readyState: 1, send: (x: string) => sent.push(x) };
  s.ready = true;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.outCtx = { currentTime: 100, createBufferSource: () => ({ connect: () => ({ connect() {} }), start() {} }), createGain: () => ({ gain: {}, connect: () => ({ connect() {} }) }), destination: {} };
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 39, 9));
  s.tracker = t;
  let now = 1_000_000;
  const realNow = Date.now;
  Date.now = () => now;
  try {
    for (const turn of turns) {
      now += turn.gap ?? 5000;
      for (const h of turn.heard ?? []) s.handle({ serverContent: { inputTranscription: { text: h } } });
      if (turn.heard?.length && !turn.open) s.finishYou();
      if (turn.tool) s.onTools([{ id: '1', name: turn.tool, args: { surah: 39, from_ayah: 8, to_ayah: 8 } }]).catch(() => {});
      s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
      s.handle({ serverContent: { outputTranscription: { text: turn.said } } });
      s.handle({ serverContent: { generationComplete: true } });
    }
  } finally {
    Date.now = realNow;
  }
  return { nudged: s.nudgedAt as number, sent: sent.map((x) => JSON.parse(x)?.realtimeInput?.text).filter(Boolean) as string[], events: events.filter((e) => /asks|data note/.test(e)), teacher, muted: events.filter((e) => e.startsWith('muted')).map((e) => e.match(/\((.*?)\)/)?.[1] ?? 'muted') };
}

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const READ: Turn = { heard: ['وإذا مس الإنسان ضر دعا ربه منيبا إليه '], said: '' };
const OWN_VOICE = 'إِن تَكْفُرُوا فَإِنَّ اللَّهَ غَنِيٌّ عَنكُمْۖ وَلَا يَرْضَىٰ لِعِبَادِهِ الْكُفْرَۖ وَإِن تَشْكُرُوا يَرْضَهُ لَكُمْۖ';
let r = run([READ, { heard: ['أسألك ما الآية التي قبلها؟ '], said: OWN_VOICE }]);
const note = r.sent.find((x) => x.includes('play_recitation')) ?? '';
check('12:15:07 26 s: the model reciting 39:8 itself is not played', r.teacher.length === 0 && r.muted.at(-1) === 'no data: play_recitation', r);
check('…and it is told to call play_recitation for 39:8 (the recording)', /surah=39 و from_ayah=8 و to_ayah=8/.test(note) && r.events.some((e) => e.startsWith('data note: play_recitation')), { note, events: r.events });
check('…the call it then makes counts as asked (the note brings it: nudgedAt, askedToPlay)', r.nudged > 0, r.nudged);
r = run([READ, { heard: ['يا شيخ ما هي الآية السابقة؟ '], said: OWN_VOICE }]);
check('«يا شيخ ما هي الآية السابقة؟»: the same', r.teacher.length === 0 && r.muted.at(-1) === 'no data: play_recitation', r);
r = run([READ, { heard: ['أسألك ما الآية التي قبلها؟ '], said: 'تفضّل.', tool: 'play_recitation' }]);
check('the model calls play_recitation at once: its words are not muted as «no data», no note', !r.muted.some((m) => m.startsWith('no data')) && !r.sent.some((x) => x.includes('سأل عن الآية التي قبل')), r);
r = run([{ heard: ['أسألك ما الآية التي قبلها؟ '], said: OWN_VOICE }]);
check('his place unknown (nothing read): not this ask', !r.muted.includes('no data: play_recitation'), r);
r = run([READ, { heard: ['أسألك ما الآية التي قبلها؟ '], said: 'أعِد.' }]);
check('a «أعِد» is never this ask’s', !r.muted.includes('no data: play_recitation'), r);

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
