// I1 (campaign 2026-12-15): the 12-07 01:07-01:09 sessions (they ran the 11-21 build index-BFcY9nRn: I1.md), replayed
// on this code with the session's own transcript lines (V1 #22, #23).
// #22 12-07 01:07:56, 13 s: 90:2-3 read right, Google wrote «ووالدي وما ولد» (the open tanween of «وَوَالِدٖ» merged into
//     «وَمَا»: «ووالدِوّما»; the Quran whisper on the VM wrote «وَوَالِدٍ وَمَا»): the «أعِد» was played and 90:3 not written.
//     Now: the word's idgham form («ووالدي») is the word read right (reference.ts idghamForm), the «أعِد» is muted.
// #23 12-07 01:08:45: 90:8-9, «قل أعوذ برب الفلق» in 90:10's place (open_mushaf 113:1 announced), then «فلا اقتحم
//     العقبة» (90:11), then 90:10 and 90:11-16. The 11-21 build placed 90:11 silently at once; this code follows nothing
//     at the return and places him at 90:10 when he reads it. What it does not do (not coded, I1.md): say «أعِد» itself
//     at a return that leaves out the rest of the ayah he left; a model's «أعِد» there is played.
// Build: client/node_modules/.bin/esbuild test/i1_1207.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/i1.mjs
import { readFileSync } from 'node:fs';
import * as S from '../client/src/live/session';
const { RecitationSession } = S;
import { type Heard } from '../client/src/live/ear';
import { PositionTracker, rangeFrom, idghamForm } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const mushaf = { key: 'warsh', quran: load('warsh', 'quran.json'), surahs: load('warsh', 'surahs.json'), diffs: load('warsh', 'diff.json'), toHafs: load('warsh', 'to_hafs.json') };
const hafsTo = load('hafs', 'to_hafs.json');
// App.tsx fromHafs: a Kufi number → the same ayah in this riwaya's count
const fromHafs = async (s: number, a: number) => {
  const hid = hafsTo[`${s}:${a}`];
  if (!hid) return null;
  let best: string | null = null;
  for (const [k, id] of Object.entries(mushaf.toHafs) as [string, number][]) if (id <= hid && (!best || id > mushaf.toHafs[best])) best = k;
  if (!best) return null;
  const [bs, ba] = best.split(':').map(Number);
  return { s: bs, a: ba };
};

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
let now = 1_000_000;
Date.now = () => now;

/** A session (resumed at `at`, or with no place), as int_1205.ts's, with tool calls and the real fromHafs. */
function session(at: [number, number, number?] | null, withEar = false) {
  const events: string[] = [], teacher: string[] = [], notes: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  let next: Heard | null = null;
  const ear = { feed() {}, cut: () => Promise.resolve(next), warm() {}, close() {} };
  const resume = at ? { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 } : undefined;
  const s: any = new RecitationSession({ mushaf, resume, fromHafs, ear: withEar ? ear : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send(m: string) { const t = JSON.parse(m)?.realtimeInput?.text; if (t) notes.push(t); }, close() {} };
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
  const silent = () => s.handle({ serverContent: { generationComplete: true } });
  const quiet = (sec: number) => { for (let i = 0; i < sec * 10; i++) frame(new Float32Array(1600)); };
  const hear = async (text: string) => { now += 60; s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } }); await tick(); };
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
  const tool = async (name: string, args: Record<string, unknown>) => {
    const sent: any[] = [];
    const send = s.send.bind(s);
    s.send = (m: any) => (m.toolResponse ? sent.push(m) : send(m));
    await s.onTools([{ id: String(Math.random()), name, args }]);
    s.send = send;
    s.afterTool = false;
    s.toolAt = 0;
    return JSON.stringify(sent.at(-1)?.toolResponse?.functionResponses?.[0]?.response ?? sent.at(-1) ?? '');
  };
  return { s, events, read, silent, quiet, hear, reply, tool, teacher, notes };
}
const cur = (x: any) => { const c = x.s.tracker.current(); return c ? `${c.s}:${c.a}` : ''; };


const shown = (x: any) => x.events.filter((e: string) => !/^cut|^gen/.test(e));

// ── idghamForm ──
check('idghamForm «وَوَالِدٖ» before «وَمَا» → «ووالدي»', idghamForm('وَوَالِدٖ', 'وَمَا', 'ووالد') === 'ووالدي', idghamForm('وَوَالِدٖ', 'وَمَا', 'ووالد'));
check('idghamForm «غِشَٰوَةٞۖ» before «وَلَهُمْ» → «غشاوةو»', idghamForm('غِشَٰوَةٞۖ', 'وَلَهُمْ', 'غشاوه') === 'غشاوهو', idghamForm('غِشَٰوَةٞۖ', 'وَلَهُمْ', 'غشاوه'));
check('idghamForm «لِقَوْمٖ» before «يُوقِنُونَۖ» → «لقومي»', idghamForm('لِقَوْمٖ', 'يُوقِنُونَۖ', 'لقوم') === 'لقومي', '');
check('idghamForm: not before another letter («رَقَبَةٍ» «أَوِ»)', idghamForm('رَقَبَةٍ', 'اَوِ', 'رقبه') === undefined, '');
check('idghamForm: not without a tanween («وَلَدَ» «لَقَدْ»)', idghamForm('وَلَدَ', 'وَلَقَدْ', 'ولد') === undefined, '');

// ── #22 ──
{
  const x = session([90, 1, 0], true);
  await x.read(3, { text: 'لا أقسم بهذا البلد', stretches: 1 }, 'لا أقسم بهذا البلد.');
  x.silent();
  await x.read(4, { text: 'وأنت حل بهذا البلد ووالدي وما ولد', stretches: 1 }, 'وأنت حل بهذا البلد.', 'ووالدي وما ولد');
  const r = await x.reply('أعِد');
  check('#22 90:2-3 read right, written «ووالدي وما ولد»: the «أعِد» is not played', !r.played, { r, cur: cur(x), ev: shown(x).slice(-3) });
  check('#22 …and he is followed past 90:3', x.s.tracker.current()?.a >= 3, cur(x));
}
{
  const x = session([90, 1, 0], true);
  await x.read(3, { text: 'لا أقسم بهذا البلد', stretches: 1 }, 'لا أقسم بهذا البلد.');
  x.silent();
  await x.read(4, { text: 'وأنت حل بهذا البلد ووالده وما ولد', stretches: 1 }, 'وأنت حل بهذا البلد.', 'ووالده وما ولد');
  const r = await x.reply('أعِد');
  check('#22 control: «ووالده» (a letter changed, not the idgham form): the «أعِد» is played', r.played, { r, ev: shown(x).slice(-3) });
}

// ── #23 ──
{
  const x = session([90, 8, 0], true);
  await x.read(2, { text: 'ألم نجعل له عينين', stretches: 1 }, 'ألم نجعل له عينين');
  x.silent();
  await x.read(2, { text: 'ولسانا وشفتين وهديناه', stretches: 1 }, 'وأنول شفتين وهديناه');
  x.silent();
  await x.read(2, { text: 'قل أعوذ برب الفلق', stretches: 1 }, 'قل أعوذ برب الفلق.');
  await x.tool('open_mushaf', { announced: true, surah: 113, ayah: 1 });
  await x.reply('بسم الله، أسمعك.');
  await x.read(2, { text: 'فلا اقتحم العقبة', stretches: 1 }, 'فلا اقتحم العقبة.');
  check('#23 the return «فلا اقتحم العقبة» (90:10 left out) is not written as 90:11 at once (the 11-21 build did)', !shown(x).some((e: string) => /^placed 90:11/.test(e)) && cur(x) !== '90:11', { cur: cur(x), ev: shown(x) });
  const r = await x.reply('أعِد');
  check('#23 a model\'s «أعِد» at the return is played', r.played, r);
  x.silent();
  await x.read(2, { text: 'وهديناه النجدين', stretches: 1 }, 'وهديناه النجدين');
  x.silent();
  await x.read(5, { text: 'فلا اقتحم العقبة وما أدراك ما العقبة فك رقبة أو إطعام في يوم ذي مسغبة يتيما ذا مقربة', stretches: 1 }, 'العقبة وما أدراك ما العقبة فك رقبة أو طعام في يوم ذي مسغبة يتيما ذا مقربة');
  check('#23 then 90:10 read: placed there and followed on to 90:15-16', shown(x).some((e: string) => e === 'placed 90:10') && (x.s.tracker.current()?.a ?? 0) >= 15, { cur: cur(x), ev: shown(x) });
}
console.log(fails ? `${fails} FAILED` : 'all OK');
process.exit(fails ? 1 : 0);
