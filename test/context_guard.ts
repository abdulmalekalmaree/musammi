// The teacher speaks or judges only with the data it needs (N4, 2026-11-10; archive/campaign-2026-11-10/N4-skills-data.md):
// - a note that asks for no reply opens no «asked» window (probe: such notes were answered «Understood.» 5 of 5), so the
//   answer to it on nothing is muted; it stays realtimeInput text (as clientContent the next spoken turn went unheard);
// - a resumed session keeps its first prompt and tools (probe), so after a mode or riwaya switch the handover opens a new
//   context and tells it where we are, with the mushaf text; a reconnect's context note is kept for the next turn when the
//   turn is not open (it was dropped);
// - no «أعد» while the context has no mushaf text of the riwaya (a new context, a riwaya switch before open_mushaf);
// - a refused tool is not reported done; a call repeated on nothing is not run again; a reply on nothing after the tool's
//   answer was already spoken is muted (11-09 22:51: «تم الانتقال…», «كيف يمكنني مساعدتك الآن؟», «تمت العودة…»);
// - «أين بقيت آخر مرة؟» / «راجع الجلسة» answered from the tool or the app's note, never from memory.
// Build: client/node_modules/.bin/esbuild test/context_guard.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/ctx.mjs
// Run:   node /tmp/hw/ctx.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';

const sockets: FakeWS[] = [];
class FakeWS {
  static OPEN = 1;
  readyState = 0;
  bufferedAmount = 0;
  binaryType = '';
  sent: any[] = [];
  onopen: any;
  onmessage: any;
  onclose: any;
  onerror: any;
  constructor(public url: string) {
    sockets.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
      setTimeout(() => this.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) }), 5);
    }, 5);
  }
  send(x: string) {
    this.sent.push(JSON.parse(x));
  }
  close() {
    this.readyState = 3;
  }
}
(globalThis as any).WebSocket = FakeWS;

const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const words = (s: number, a: number) => n(quran.find((x) => x.s === s && x.a === a).c).split(' ').filter(Boolean);
let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const textOf = (m: any) => m.realtimeInput?.text ?? m.clientContent?.turns?.[0]?.parts?.[0]?.text ?? '';

function session(mode?: 'mushaf') {
  const events: string[] = [], sent: any[] = [], teacher: string[] = [], tokens: (string | null)[] = [];
  const ev: any = new Proxy(
    { onEvent: (e: string) => events.push(e), onTeacher: (t: string) => teacher.push(t) },
    { get: (t: any, k) => t[k] ?? (() => {}) },
  );
  const m = { key: 'warsh', quran, surahs, diffs: {}, toHafs: {} };
  const deps: any = {
    mushaf: m,
    mode,
    getToken: async (handle: string | null) => (tokens.push(handle), { token: 't', model: 'models/gemini-3.8-live' }),
    setOption: () => {},
    switchRiwaya: async (k: string) => ({ ...m, key: k }),
    pastSessions: () => 'آخر جلسة: سورة الملك، من الآية 1 إلى الآية 12، وقيل «أعِد» في الآية 7.',
  };
  const s: any = new RecitationSession(deps, ev);
  s.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)), close() {} };
  s.ready = true;
  s.reciting = true;
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.playFath = () => {};
  s.lessonCheck = () => {};
  s.outCtx = { currentTime: 100, createBufferSource: () => ({ connect: () => ({ connect() {} }), start() {} }), createGain: () => ({ gain: {}, connect: () => ({ connect() {} }) }), destination: {} };
  s.connectedAt = Date.now();
  s.everUp = true; // the session's first connection is up
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 25, 17), false, {});
  s.tracker = t;
  const hear = (text: string) => {
    s.handle({ serverContent: { inputTranscription: { text } } });
  };
  const reply = (said: string) => {
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    s.handle({ serverContent: { generationComplete: true } });
  };
  const tool = async (name: string, args: any) => {
    const k = sent.length;
    s.handle({ toolCall: { functionCalls: [{ id: String(Math.random()), name, args } ] } });
    for (let i = 0; i < 100 && !sent.slice(k).some((x) => x.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
    return sent.slice(k).find((x) => x.toolResponse)?.toolResponse.functionResponses[0].response as any;
  };
  const muted = () => events.filter((e) => e.startsWith('muted')).map((e) => e.match(/\((.*?)\)/)?.[1] ?? 'muted');
  return { s, deps, events, sent, teacher, tokens, hear, reply, tool, muted };
}
let now = Date.now();
const realNow = Date.now;
const tick = (ms: number) => (now += ms);

// 1. Silent notes stay realtimeInput text (clientContent left the next spoken turn unheard, probe 3) but open no «asked»
// window: a reply on nothing after one is muted; a note that wants a reply still opens it
{
  const { s, sent, reply, muted, teacher } = session();
  s.closing = true;
  s.send({ realtimeInput: { text: '(ملاحظة آلية من التطبيق: تتمة النص المرجعي. لا تقل شيئاً بسبب هذه الملاحظة.)' } });
  check('a silent note goes as realtimeInput text', !!sent.at(-1).realtimeInput?.text && !sent.at(-1).clientContent, sent.at(-1));
  check('…and opens no «asked» window', s.noteAt === 0, { noteAt: s.noteAt });
  reply('حسناً، فهمت.');
  check('…so «Understood» on nothing after it is muted (nothing heard)', teacher.length === 0 && muted().includes('nothing heard'), muted());
  s.send({ realtimeInput: { text: '(ملاحظة آلية من التطبيق: يسأل القارئ عن سبب آخر «أعِد». الحقائق: …)' } });
  check('a note that wants a reply opens it', s.noteAt > 0, { noteAt: s.noteAt });
  reply('لعلي أخطأت السمع، أكمل.');
  check('…and its answer plays', teacher.length === 1, teacher);
}

// 2. A reconnect whose turn could not open: the context note waits for the next turn instead of being dropped
{
  const { s, sent, events } = session();
  s.closing = true;
  s.afterReconnect();
  check('turn not open: no note sent now', !sent.some((m) => /انقطع الاتصال/.test(textOf(m))), sent.length);
  check('…kept for the next turn', /انقطع الاتصال ثم عاد/.test(s.noteOnReopen) && /REFERENCE TEXT/.test(s.noteOnReopen), events.at(-1));
  s.reopen();
  const i = sent.findIndex((m) => m.realtimeInput?.activityStart);
  check('…sent inside the next activity', i >= 0 && sent.slice(i).some((m) => /انقطع الاتصال ثم عاد/.test(m.realtimeInput?.text ?? '')), sent.map((m) => Object.keys(m.realtimeInput ?? m)[0]));
}

// 3. A mode switch: the next handover is a new context (no handle), told where we are with its text; a plain one resumes
{
  const { s, tokens, events } = session('mushaf');
  s.resumeHandle = 'h1';
  s.answered = true;
  s.closing = true;
  s.setMode(undefined, 'button');
  check('the switch makes the handover due', s.handoverDue(), { age: Date.now() - s.connectedAt });
  await s.handOver(false);
  const ws: FakeWS = sockets.at(-1)!;
  check('the handover after a switch asks a token with no handle', tokens.at(-1) === null, tokens);
  check('…event «new context»', events.some((e) => e.startsWith('new context: screen talk')), events.filter((e) => /context|handover/.test(e)));
  const note = ws.sent.map(textOf).find((x: string) => /اتصال جديد بالجلسة نفسها/.test(x)) ?? '';
  check('…the new context gets the place and its mushaf text', /الآية 17/.test(note) && /REFERENCE TEXT \(KFGQPC، رواية ورش\)/.test(note), note.slice(0, 120));
  check('…the switch note reaches it too (in the first activity)', ws.sent.some((m: any) => /عادت شاشة الكلام/.test(m.realtimeInput?.text ?? '')), ws.sent.length);
  check('…and its text is known to be there', s.refMissing === false, { refMissing: s.refMissing });
  s.resumeHandle = 'h2';
  s.connectedAt = Date.now() - 460_000;
  s.closing = true;
  s.answered = true;
  await s.handOver(false);
  const ws2: FakeWS = sockets.at(-1)!;
  check('an ordinary handover resumes the handle and sends no context note', tokens.at(-1) === 'h2' && !ws2.sent.some((m: any) => /اتصال جديد|انقطع الاتصال/.test(textOf(m))), tokens);
}

// 4. No «أعد» without the riwaya's mushaf text in this context
{
  const { s, hear, reply, muted, tool } = session();
  s.everFollowed = true;
  s.refMissing = true; // a new context with no place to tell it
  hear(words(25, 17).slice(0, 5).join(' ') + ' فلان ');
  s.finishYou();
  reply('أعِد');
  check('a new context with no text: «أعد» muted (no reference)', muted().includes('no reference'), muted());
  await tool('open_mushaf', { surah: 25, ayah: 17 });
  check('…open_mushaf sends the text', s.refMissing === false, { refMissing: s.refMissing });
  s.stretchMark = null;
  hear(words(25, 18).slice(0, 4).join(' ') + ' فلان فلان فلان ');
  s.finishYou();
  reply('أعِد');
  check('…then a «أعد» plays', muted().length === 1, muted());
}
{
  const { s, tool } = session();
  await tool('set_riwaya', { riwaya: 'hafs' });
  check('a riwaya switch: no text of the new riwaya yet, and a new context due', s.refMissing === true && s.promptStale === 'riwaya hafs' && Date.now() - s.connectedAt >= 450_000, { refMissing: s.refMissing, stale: s.promptStale });
}

// 5. 11-09 22:51 from the page: «انتقل إلى الوضع العادي» → set_option; a reply on nothing after the answer; the same call again
{
  const { s, hear, reply, tool, muted, teacher, events } = session('mushaf');
  Date.now = () => now;
  try {
    hear('انتقل إلى الوضع العادي ');
    s.finishYou();
    tick(1000);
    let r = await tool('set_option', { name: 'screen', value: 'الوضع العادي' });
    check('«الوضع العادي» is the conversation screen', s.deps.mode === undefined && /عادت شاشة الكلام/.test(r.result ?? ''), r);
    check('the tool event carries its arguments', events.some((e) => e.startsWith('tool set_option {"name":"screen"')), events.filter((e) => e.startsWith('tool')));
    tick(500);
    reply('تم الانتقال إلى شاشة الكلام.');
    tick(7000);
    s.voiceSinceGen = 0;
    reply('حسنًا، كيف يمكنني مساعدتك الآن؟');
    check('a reply on nothing after the tool was answered is muted (nothing heard)', teacher.length === 1 && muted().includes('nothing heard'), { teacher, muted: muted() });
    tick(7000);
    r = await tool('set_option', { name: 'screen', value: 'الوضع العادي' });
    check('the same call again on nothing is not run', events.some((e) => e.startsWith('tool set_option repeated on nothing')) && /لا تُعِده/.test(r.result ?? ''), r);
    tick(500);
    reply('تمت العودة إلى شاشة الكلام.');
    check('…and its reply is muted (repeated tool)', teacher.length === 1 && muted().includes('repeated tool'), muted());
    tick(40_000);
    hear('لم يتم شيء ');
    s.finishYou();
    tick(800);
    reply('عذراً، لم يتغيّر شيء، أعد طلبك.');
    check('his own words are answered', teacher.length === 2, teacher);
  } finally {
    Date.now = realNow;
  }
}
{
  const { s, hear, reply, tool, muted, teacher } = session('mushaf');
  Date.now = () => now;
  try {
    hear('غير الشاشة ');
    s.finishYou();
    tick(1000);
    const r = await tool('set_option', { name: 'screen', value: 'xyz' });
    check('a refused value: the answer says nothing changed', /mushaf أو talk/.test(r.error ?? '') && /لم يتمّ شيء/.test(r.result ?? ''), r);
    tick(500);
    reply('تم الانتقال إلى شاشة الكلام.');
    check('…and «تم الانتقال» is muted (tool failed)', teacher.length === 0 && muted().includes('tool failed: set_option'), muted());
    tick(500);
    reply('لم أستطع تغيير الشاشة، قل «ارجع إلى الكلام».');
    check('…a reply that says so plays', teacher.length === 1, teacher);
  } finally {
    Date.now = realNow;
  }
}

// 5b. On the page the talk screen's set_riwaya is still declared until the new context: refused there; the tafsir is
// the page's too (owner 2026-12-07 01:08, 01:58: «كل المزايا الموجودة في وضع الكلام لا يوجد مسوغ لإلغائها في وضع المصحف»)
{
  const { s, tool } = session('mushaf');
  s.deps.tafsir = async (id: number, book?: string) => ({ ayah_hafs: id, book: book ?? 'ibn_juzay', text: '…' });
  s.deps.mushaf.toHafs = { '25:17': 2872 };
  let r = await tool('set_riwaya', { riwaya: 'hafs' });
  check('on the page set_riwaya is refused (Warsh only)', /بورش وحدها/.test(r.error ?? '') && s.deps.mushaf.key === 'warsh', r);
  r = await tool('tafsir', { surah: 25, ayah: 17 });
  check('…the tafsir answers there', !r.error && r.ayah_hafs === 2872 && r.book === 'ibn_juzay', r);
}

// 6. «في أي آية بقيت؟» answered from memory: muted, and the app sends the past sessions; with the tool called it plays
{
  const { s, hear, reply, sent, muted, teacher, events } = session();
  Date.now = () => now;
  try {
    hear('في أي آية بقيت آخر مرة؟ ');
    s.finishYou();
    s.closing = true; // (his stretch was cut: the mic's turn is closed until the reply ends)
    tick(900);
    reply('بقيت في سورة البقرة، الآية خمس وعشرين.');
    check('an answer before past_sessions is muted (no data)', teacher.length === 0 && muted().includes('no data: past_sessions'), { muted: muted(), ev: events.filter((e) => e.startsWith('asks')) });
    const note = sent.map(textOf).find((x: string) => /سجلّها على هذا الجهاز/.test(x)) ?? '';
    check('…the app sends the past sessions to answer from', /سورة الملك، من الآية 1 إلى الآية 12/.test(note), note.slice(0, 80));
    // (the note is a turn of its own: a new activity opened behind it would take its answer away, 11-21 live)
    const opened = () => sent.filter((x: any) => x.realtimeInput?.activityStart).length;
    check('…and keeps the mic\'s turn closed for its answer', opened() === 0, opened());
    // (the muted reply's own turn ends right after the note, as the server sends it: «interrupted», «turnComplete»)
    s.handle({ serverContent: { interrupted: true } });
    s.handle({ serverContent: { turnComplete: true } });
    check('…also when the muted reply\'s turn ends behind the note', opened() === 0, opened());
    tick(1200);
    reply('بقيت في سورة الملك عند الآية الثانية عشرة.');
    check('…the answer from it plays', teacher.length === 1, teacher);
    check('…and the mic\'s turn opens again when that answer ends', opened() === 1, opened());
  } finally {
    Date.now = realNow;
  }
}
{
  const { s, hear, reply, tool, muted, teacher, sent } = session();
  Date.now = () => now;
  try {
    hear('فين بقيت؟ ');
    s.finishYou();
    tick(500);
    await tool('past_sessions', {});
    tick(500);
    reply('بقيت في سورة الملك عند الآية الثانية عشرة.');
    check('with past_sessions called the answer plays, no extra note', teacher.length === 1 && muted().length === 0 && !sent.some((m) => /سجلّها على هذا الجهاز/.test(textOf(m))), { teacher, muted: muted() });
  } finally {
    Date.now = realNow;
  }
}
{
  const { s, hear, reply, muted, sent } = session();
  Date.now = () => now;
  try {
    hear('راجع الجلسة ');
    s.finishYou();
    tick(900);
    reply('قرأت سورة الفرقان من الآية سبع عشرة، ولم تخطئ.');
    check('«راجع الجلسة» answered from memory is muted and the app sends the review', muted().includes('no data: session_review') && sent.some((m) => /وهذه وقائعها من سجلّ التطبيق/.test(textOf(m))), muted());
  } finally {
    Date.now = realNow;
  }
}
{
  const { s, hear } = session();
  hear(words(25, 17).slice(0, 6).join(' ') + ' ');
  hear('أين أنا؟ ');
  check('recitation and «أين أنا؟» ask no tool data', s.dataAsk === null, s.dataAsk);
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
