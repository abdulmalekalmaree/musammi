// W4, 2026-12-05: the 12-05 03:21 session (Warsh, talk screen, index-C_UKUGxW) and the open_mushaf numbering mix-up.
// He recited 4:165 (Warsh; Hafs 4:166) «لكن الله يشهد بما أنزل إليك | أنزله بعلمه والملائكة يشهدون وكفى بالله شهيدا»
// whole and right (both Whisper models), then, 1.1 s later, «من يطع الرسول فقد أطاع الله ومن تولى فما أرسلناك عليهم
// حفيظا» (4:79), the ayah after 4:78, whose ending «وكفى بالله شهيدا» is 4:165's own. The model opened 4:166 with
// numbering=riwaya (its number is Hafs's: Warsh 4:166 is «إن الذين كفروا وصدوا…»), and the «أعِد» on «أنزله بعلمه
// والملائكة» was played at 20 s, «nothing of the mushaf left unread». Then it opened Hafs 166 (= 4:165), and at 30 s
// the «أعِد» on «من يطع الرسول…» was played: the slide over the shared ending, what the standing rules call a slip.
// Build: client/node_modules/.bin/esbuild test/move_1205.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/move.mjs
// Run:   node /tmp/hw/move.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import * as S from '../client/src/live/session';
const { RecitationSession } = S;
import { type Heard } from '../client/src/live/ear';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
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

// ── 1. open_mushaf with the Hafs number given as the riwaya's: the ayah his words read in is opened ──────────────────
{
  const x = session(null);
  await x.read(5, null, 'لكن الله يشهد بما أنزل إليك.');
  const ref = await x.tool('open_mushaf', { numbering: 'riwaya', ayah: 166, surah: 4 });
  check('1 «لكن الله يشهد بما أنزل إليك», open_mushaf 4:166 numbering=riwaya: 4:165 is opened (his words are there)', cur(x) === '4:165' && ref.includes('[4:165]'), { cur: cur(x), ev: x.events.filter((e) => /^open|^placed|^numbering/.test(e)), ref: ref.slice(0, 80) });
}
{
  // control: the number he asked for, nothing recited: opened as asked
  const x = session(null);
  await x.read(2, null, 'افتح سورة النساء الآية مائة وستة وستين');
  await x.tool('open_mushaf', { numbering: 'riwaya', ayah: 166, surah: 4, announced: true });
  check('1 control: «افتح سورة النساء الآية 166» (no ayah recited): 4:166 opened as asked', cur(x) === '4:166', { cur: cur(x), ev: x.events });
}
{
  // control: his words read in the ayah asked for: kept
  const x = session(null);
  await x.read(5, null, 'إن الذين كفروا وصدوا عن سبيل الله');
  await x.tool('open_mushaf', { numbering: 'riwaya', ayah: 166, surah: 4 });
  check('1 control: «إن الذين كفروا وصدوا…» (4:166 in Warsh), open_mushaf 4:166: kept', cur(x) === '4:166', { cur: cur(x), ev: x.events.filter((e) => /^open|^numbering/.test(e)) });
}
{
  // Hafs number with numbering=hafs, already right: no change
  const x = session(null);
  await x.read(5, null, 'لكن الله يشهد بما أنزل إليك.');
  await x.tool('open_mushaf', { numbering: 'hafs', ayah: 166, surah: 4 });
  check('1 control: numbering=hafs 4:166 → 4:165', cur(x) === '4:165', { cur: cur(x) });
}

{
  // 12-05 03:54 (S5 in W6.md): «لكن الله يشهد بما», open_mushaf 4:166 (no numbering): 4:166 was saved as his place
  const x = session(null);
  await x.read(4, null, 'لكن الله يشهد بما');
  await x.tool('open_mushaf', { surah: 4, ayah: 166 });
  check('1 03:54: «لكن الله يشهد بما», open_mushaf 4:166: 4:165 opened, his four words read there', cur(x) === '4:165' && x.s.tracker.position()?.word === 4, { cur: cur(x), pos: x.s.tracker.position()?.word, ev: x.events.filter((e) => /^open/.test(e)) });
}

// ── 2. The session as it went (no ear: none answered in time at 20 s) ─────────────────────────────────────────────────
{
  const x = session(null, true);
  await x.read(5, null, 'لكن الله يشهد بما أنزل إليك.');
  await x.tool('open_mushaf', { numbering: 'riwaya', ayah: 166, surah: 4 });
  x.silent();
  await x.read(5, null, 'أنزله بعلمه والملائكة');
  const a = await x.reply('أعِد');
  check('2 20 s: «أنزله بعلمه والملائكة» (4:165 read right so far): the «أعِد» is not played', !a.played, { a, ev: x.events.filter((e) => /أعِد|muted|second/.test(e)) });
  // he read on «يشهدون وكفى بالله شهيدا» (lost by the live transcript but «هدون»), then 4:79's first words
  await x.read(3, null, 'هدون');
  x.silent();
  await x.read(5, { text: 'من يطع الرسول فقد طاع الله', stretches: 1 }, 'من يطع', 'الرسول فقد أطاع الله.');
  const b = await x.reply('أعِد');
  check('2 30 s: 4:165 finished, then «من يطع الرسول…» (4:79, after 4:78 that ends as 4:165 does): the «أعِد» stays', b.played, { b, ev: x.events.filter((e) => /أعِد|muted|second|slip|placed|move/.test(e)) });
  // (his place is confirmed: the slip changes no timing, the stretch is cut at the talk pauses, 1.3 s)
  await x.read(5, null);
  x.quiet(1.5);
  await x.hear('ومن تولى فما أرسلناك عليهم حفيظا.');
  check('2 …he reads on there: followed at 4:79', /^4:(79|80)$/.test(cur(x)), { cur: cur(x), ev: x.events.slice(-6) });
}

/** The plain words of ayat (s, a) … (s, b), as a transcript that wrote every word as the mushaf has it. */
function words(s: number, a: number, b = a): string[] {
  const t = new PositionTracker();
  t.setRange(rangeFrom(mushaf.quran, s, a), false, mushaf.diffs);
  const out: string[] = [];
  for (let k = 0; t.ayahAt(k) && t.ayahAt(k).s === s && t.ayahAt(k).a <= b; k++) out.push(t.plainAt(k));
  return out;
}
/** Resumed at 4:163, 4:163–164 read, then 4:165 (`whole`: to its end; else its first six words), then `then`. */
async function after165(whole: boolean, then: string[], ear = false, pause = 4) {
  const x = session([4, 163], ear);
  await x.read(9, null, words(4, 163, 164).join(' '));
  x.silent();
  const w = words(4, 165);
  await x.read(6, null, (whole ? w : w.slice(0, 6)).join(' '));
  x.silent();
  x.quiet(pause - 0.6); // (read() ends with 0.6 s of silence)
  await x.read(5, null, then.join(' '));
  const a = await x.reply('أعِد');
  return { x, a };
}

// ── 3. A move to a new place, recited right, from a confirmed place: followed; a skip or a slide: «أعِد» ──────────────
{
  const { x, a } = await after165(true, words(36, 13));
  check('3 4:165 read whole, then 36:13 «واضرب لهم مثلا أصحاب القرية…» (a new place): followed, the «أعِد» not played', !a.played && cur(x).startsWith('36:'), { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|muted|أعِد/.test(e)) });
}
{
  const { x, a } = await after165(false, words(36, 13));
  check('3 4:165 left after six words, then 36:13 from its first word: followed as a move too', !a.played && cur(x).startsWith('36:'), { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|muted|أعِد/.test(e)) });
}
{
  const { x, a } = await after165(true, words(36, 13), false, 1);
  check('3 control: 4:165 read whole, then 36:13 after a pause of 1.6 s (run on, as J5 M1\'s al-Hijr 15:89): the «أعِد» played', a.played && !cur(x).startsWith('36:'), { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|muted|أعِد/.test(e)) });
}
{
  const { x, a } = await after165(true, words(36, 13).slice(2));
  check('3 control: 36:13 begun at its third word (no ayah\'s beginning): not followed there', !cur(x).startsWith('36:'), { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|muted|أعِد/.test(e)) });
}
{
  const { x, a } = await after165(true, words(4, 79), false, 1.1);
  check('3 4:165 read whole, then 1.1 s later 4:79 (after 4:78, which ends as 4:165 does): a slide, the «أعِد» played', a.played && !cur(x).startsWith('4:79'), { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|muted|أعِد/.test(e)) });
}
{
  const { x, a } = await after165(true, words(4, 79), false, 4);
  check('3 4:165 read whole, then 4 s later 4:79: still the slide (a pause does not make it a move), the «أعِد» played', a.played && !cur(x).startsWith('4:79'), { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|muted|أعِد/.test(e)) });
}
{
  // a jump inside a stretch (no pause before the place's first word): not a move
  const x = session([4, 163]);
  await x.read(9, null, words(4, 163, 164).join(' '));
  x.silent();
  x.quiet(3.4);
  await x.read(9, null, [...words(4, 165).slice(0, 6), ...words(36, 13)].join(' '));
  const a = await x.reply('أعِد');
  check('3 control: after a 4 s pause, 4:165\'s first six words and 36:13 in one stretch: not followed as a move', !cur(x).startsWith('36:'), { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|muted|أعِد/.test(e)) });
}
{
  const { x, a } = await after165(true, words(4, 167));
  check('3 4:165 read whole, then 4:167 (4:166 left out, inside the passage): the «أعِد» played', a.played, { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|skip|muted|أعِد/.test(e)) });
}
{
  const { x, a } = await after165(false, words(4, 167));
  check('3 4:165 left after six words, then 4:167: the «أعِد» played', a.played, { a, cur: cur(x), ev: x.events.filter((e) => /moved|placed|slip|skip|muted|أعِد/.test(e)) });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
