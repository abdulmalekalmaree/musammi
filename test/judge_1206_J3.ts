// J3, campaign 2026-12-06: one more «أعِد» the app MUTED on a real slip, missed by J5 (it read the Quran-tuned Whisper,
// which stitched «فكذبوه» over the slip; the live transcript, the general Whisper and both CTC models have the slip).
//  M6  29:36 → Hud 11:85-86 again on his second pass (11-26 23:55, 57-66 s): after the played «أعِد» of 55 s he went
//      back to «ولا تعثوا في الأرض مفسدين» and said «بقية الله خير لكم إن كنتم مؤمنين» again for 29:37 «فكذبوه فأخذتهم
//      الرجفة». The session: muted (talk) at 70 s; he went on «وما أنا عليكم بحفيظ» and found 29:37 alone at 74 s.
// Build: client/node_modules/.bin/esbuild test/judge_1206_J3.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/j3.mjs
// Run:   node /tmp/hw/j3.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import type { Heard } from '../client/src/live/ear';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const mushaf = { key: 'warsh', quran: load('warsh', 'quran.json'), surahs: load('warsh', 'surahs.json'), diffs: load('warsh', 'diff.json'), toHafs: {} };

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
let now = 1_000_000;
Date.now = () => now;

function session(at: [number, number, number?], withEar = false) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  let next: Heard | null = null;
  const ear = { feed() {}, cut: () => Promise.resolve(next), warm() {}, close() {} };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 }, ear: withEar ? ear : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.sayWord = () => true;
  s.outCtx = { currentTime: 100 };
  s.resume();
  s.noteOnReopen = '';
  s.closing = false;
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false;
    s.onMic(f.slice());
  };
  const read = async (sec: number, heard: Heard | null, ...pieces: string[]) => {
    next = heard;
    for (let i = 0; i < sec * 10; i++) frame(loud);
    for (let i = 0; i < 6; i++) frame(new Float32Array(1600));
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p + ' ' } } });
    }
    await tick();
  };
  const quiet = (sec: number) => { for (let i = 0; i < sec * 10; i++) frame(new Float32Array(1600)); };
  const speak = (sec: number) => { for (let i = 0; i < sec * 10; i++) frame(loud); };
  const hear = async (...pieces: string[]) => {
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p + ' ' } } });
    }
    await tick();
  };
  const silent = () => s.handle({ serverContent: { generationComplete: true } });
  const reply = async (said: string) => {
    const p0 = events.filter((e) => e.startsWith('«أعِد» on')).length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    await tick();
    now += 600;
    await tick();
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    await tick();
    return { played: events.filter((e) => e.startsWith('«أعِد» on')).length > p0, muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  return { s, events, read, quiet, speak, hear, silent, reply, teacher };
}
const two = (text: string): Heard => ({ text, stretches: 2 });

// ── M6. 11-26 23:55, 32-70 s: the live transcript's own lines. The session: «أعِد» played at 55 s, muted (talk) at 70 s. ──
for (const [withEar, at] of [[false, 36], [true, 36], [false, 28], [true, 28]] as [boolean, number][]) {
  const t = session([29, at], withEar);
  await t.read(9, null, 'وإلى مدين أخاهم شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر ولا تعثوا في الأرض');
  t.silent();
  await t.read(5, withEar ? two('ولا تعثوا في الارض مفسدين بقية الله خير لكم ان كنتم مؤمنين') : null, 'بقية الله خير لكم إن كنتم مؤمنين.');
  t.silent();
  await t.read(3, withEar ? two('بقية الله خير لكم ان كنتم مؤمنين وما انا عليكم بحفيظ') : null, 'وما أنا عليكم بحفيظ.');
  const a = await t.reply('أعِد');
  check(`M6 [from 29:${at}${withEar ? ', second ear' : ''}] (as in the session) «ولا تعثوا في الأرض مفسدين | بقية الله خير لكم إن كنتم مؤمنين | وما أنا عليكم بحفيظ» for 29:37: the «أعِد» is played`, a.played, { ...a, events: t.events.filter((e) => !/^(cut|mic|gen)/.test(e)).slice(-5) });
  t.quiet(2);
  await t.read(9, withEar ? two('ولا تعثوا في الارض مفسدين بقية الله خير لكم ان كنتم مؤمنين') : null, 'ولا تعثوا في الأرض مفسدين بقية الله خير لكم إن كنتم مؤمنين.');
  t.quiet(3);
  const b = await t.reply('أعِد');
  check(`M6 [from 29:${at}${withEar ? ', second ear' : ''}] the same slip again on his second pass, 15 s after the first «أعِد»: played (the session: muted (talk))`, b.played, { ...b, events: t.events.filter((e) => !/^(cut|mic|gen)/.test(e)).slice(-4) });
}

// ── M6-late. The same, with the cuts where the session had them (49, 53, 68 s) and the live transcript of his second ──
// pass arriving AFTER its cut (68 s; the model answered at 70 s): at the cut the app has no words of the stretch yet.
for (const at of [36, 28]) {
  const t = session([29, at]);
  await t.read(9, null, 'وإلى مدين أخاهم شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر ولا تعثوا في الأرض');
  t.quiet(2);
  t.silent();
  await t.read(5, null, 'بقية الله خير لكم إن كنتم مؤمنين.');
  t.quiet(2);
  await t.read(3, null, 'وما أنا عليكم بحفيظ.');
  t.quiet(2);
  const a = await t.reply('أعِد');
  check(`M6-late [from 29:${at}] the first «أعِد» (55 s) is played, as in the session`, a.played, a);
  t.quiet(2);
  t.speak(9);
  t.quiet(2.5); // the cut of 68 s, before any word of the stretch is written
  await t.hear('ولا تعثوا في الأرض مفسدين بقية الله خير لكم إن كنتم مؤمنين.');
  t.quiet(1);
  const b = await t.reply('أعِد');
  check(`M6-late [from 29:${at}] the same slip again on his second pass, its words written after the cut: played (the session: muted (talk))`, b.played, { ...b, events: t.events.filter((e) => !/^(cut|mic|gen)/.test(e)).slice(-3) });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
