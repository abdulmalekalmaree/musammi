// His first phrase after «من سورة العنكبوت» and the isti'adha (session 2026-11-26 23:30, the owner's phone, Warsh, build
// index-BFcY9nRn, installed app, talk screen). The audio (whisper, both models): 1.7-3.4 s «من سورة العنكبوت», 3.4-6.3 s
// «أعوذ بالله من الشيطان الرجيم», the teacher opens 29:1 (open_mushaf {surah:29, announced:true, ayah:1}) and says «بسم
// الله، أسمعك», then at 22.0-25.5 s he begins, once, «ووصينا الإنسان بوالديه»: 29:7 in Warsh (the head of a thumn, the
// page after 29:1; the same three words open 31:13 and 46:14 too). The line was written with
// no word followed («ووصينا الإنسان بوالديه.») and stayed so for some 14 s (cut at 26 s, the next stretch written at
// 41 s); the next line then took the same three words again with the rest of the ayah, all read.
// 78060ad (the greeting and the isti'adha are no words to place) does not change it: the isti'adha is not what stood
// in the way. The phrase is three words, 66 words after the place the teacher opened, and a stretch of fewer than
// four words is placed nowhere but at the due word (reference.ts placeStretch `ws.length < 4`; session.ts readsAtOne
// `said.length < 4`). Kept as an OPEN case (printed, not failed; XPASS if a change makes it pass): the lead's call,
// since three words that open 31:13 and 46:14 as well are a thin ground for a leap (here the open surah decides). With «حسنا» in the same stretch
// (four words) he is placed at once. X8, campaign 2026-12-06.
// Build: client/node_modules/.bin/esbuild test/first_phrase_1126.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/first_phrase_1126.mjs
// Run:   node /tmp/hw/first_phrase_1126.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json') as any[], surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
g.fetch = async (url: string) => {
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')), arrayBuffer: async () => new ArrayBuffer(8) } : { ok: false, status: 404 };
};
// (29:1 has the same number in both counts)
const fromHafs = async (s: number, a: number) => ({ s, a });

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
// a known open case: printed, not failed (scripts/run_tests.sh counts OPEN and XPASS)
const open = (label: string, ok: boolean, info: unknown) => console.log(`${ok ? 'XPASS' : 'OPEN'} ${label} ${JSON.stringify(info)}`);

function session() {
  const events: string[] = [], sent: any[] = [], teacher: string[] = [];
  const you: { text: string; done: boolean; words?: { t: string; ok: boolean; at?: number }[] }[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onEvent' ? (e: string) => events.push(e)
      : k === 'onTeacher' ? (t: string) => teacher.push(t)
      : k === 'onYou' ? (text: string, done: boolean, _m?: string, words?: any[]) => you.push({ text, done, words })
      : () => {},
  });
  const s: any = new RecitationSession({ mushaf, fromHafs } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send: (x: string) => sent.push(JSON.parse(x)), close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.playFath = () => {};
  s.outCtx = { currentTime: 100 };
  s.closing = false;
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false;
    s.onMic(f.slice());
  };
  const say = (sec: number) => {
    for (let i = 0; i < sec * 10; i++) frame(loud);
  };
  const stop = (frames = 6) => {
    for (let i = 0; i < frames; i++) frame(new Float32Array(1600));
  };
  const hear = (...pieces: string[]) => {
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p } } });
    }
  };
  const reply = (said: string) => {
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
  };
  const silent = () => {
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
  };
  const tool = async (name: string, args: Record<string, unknown>) => {
    const k = sent.length;
    s.handle({ toolCall: { functionCalls: [{ id: String(k), name, args }] } });
    for (let i = 0; i < 200 && !sent.slice(k).some((x) => x.toolResponse); i++) await new Promise((r) => setTimeout(r, 2));
    const r = sent.slice(k).find((x) => x.toolResponse)?.toolResponse.functionResponses[0].response ?? {};
    return String(r.result ?? r.error ?? '');
  };
  const at = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : null;
  };
  const has = (start: string) => events.filter((e) => e.startsWith(start));
  return { s, events, you, hear, say, stop, reply, silent, tool, at, has, teacher };
}

const okWords = (ws?: { ok: boolean; at?: number }[]) => (ws ?? []).filter((w) => w.ok && w.at !== undefined && w.at % 1000 !== 999).map((w) => w.at!);
const DBG = !!process.env.DBG;
const ISTI = 'أعوذ بالله من الشيطان الرجيم. ', PHRASE = 'ووصينا الإنسان بوالديه. ';
const REST = ' حسنا وإن جاهداك لتشرك بي ما ليس لك به علم فلا تطعهما ';
const pieces = (s: string) => s.trim().split(' ').map((w) => w + ' ');
// 29:7 is ayah id 3343: its words are 3343000…
const W = (n: number, from = 0) => Array.from({ length: n - from }, (_, k) => 3343000 + from + k).join();

async function run(label: string, o: { isti: string[]; phrase: string[]; rest?: string; toolFirst?: boolean; request?: string; wait?: number; four?: boolean }) {
  const t = session();
  // 1.7-6.3 s: «من سورة العنكبوت أعوذ بالله من الشيطان الرجيم», one stretch; cut at 7 s
  t.say(4.6);
  t.stop();
  if (!o.toolFirst) t.hear(...(o.request ? [o.request] : []), ...o.isti);
  // 8 s: the teacher's open_mushaf, 9 s «بسم الله، أسمعك.» (gen heard=29 said=16 afterTool)
  const ref = await t.tool('open_mushaf', { surah: 29, announced: true, ayah: 1 });
  if (o.toolFirst) t.hear(...(o.request ? [o.request] : []), ...o.isti);
  t.reply('بسم الله، أسمعك.');
  check(`${label}: the isti'adha places nothing; the teacher's open_mushaf opens 29:1`, t.has('placed').length === 0 && ref.includes('[29:1]') && t.at() === '29:1:0', [t.at(), t.s.unplaced, ref.slice(0, 40)]);
  // 9-22 s: quiet
  t.stop(Math.round((o.wait ?? 13) * 10));
  // 22.0-25.5 s «ووصينا الإنسان بوالديه», cut at 26 s, «gen heard=23 said=0» at 28 s
  t.say(3.5);
  t.stop();
  t.hear(...o.phrase);
  if (DBG) console.log(label, 'phrase heard', t.at(), t.s.unplaced, t.events.slice(-6), t.you.slice(-2));
  const n = o.four ? 4 : 3;
  const line = t.you.filter((l) => l.text.includes('بوالديه')).at(-1);
  // (four words: placed at once, a check; three, as he said them: the open case)
  (o.four ? check : open)(`${label}: his first phrase is read at 29:7 as soon as it is written, its ${n} words on the screen`, t.at() === `29:7:${n}` && !!line && okWords(line.words).join() === W(n), [t.at(), t.s.tracker.hits, line]);
  t.silent();
  // 27.3-38.4 s «حسنا وإن جاهداك لتشرك بي ما ليس لك به علم فلا تطعهما», cut at 40 s, written at 41 s
  t.say(11);
  t.stop();
  t.hear(o.rest ?? REST);
  if (DBG) console.log(label, 'rest heard', t.at(), t.events.slice(-6), t.you.slice(-3));
  const h = [...(t.s.tracker.hits as number[])].sort((a, b) => a - b);
  check(`${label}: with the next stretch «حسنا … فلا تطعهما» the ayah's first fifteen words are all read, the first three among them, none passed over`, t.at() === '29:7:15' && h.length === 15 && h.every((k, i) => i === 0 || k === h[i - 1] + 1) && !t.s.tracker.skipped, [t.at(), t.s.tracker.hits, t.s.tracker.skipped]);
  const all = [...new Set(t.you.flatMap((l) => okWords(l.words)))].sort((a, b) => a - b);
  check(`${label}: …and the fifteen words are on the screen as read`, all.join() === W(15), all);
  const r0 = t.teacher.length;
  t.reply('أعِد.');
  check(`${label}: a «أعِد» after them is not played (all followed)`, t.teacher.length === r0, [t.teacher.slice(r0), t.events.slice(-2)]);
  return t;
}

// as the session's lines show it: each stretch's transcript whole, the isti'adha before the teacher's open_mushaf
await run('23:30, whole chunks', { isti: [ISTI], phrase: [PHRASE] });
await run('the isti\'adha written after the open', { isti: [ISTI], phrase: [PHRASE], toolFirst: true });
await run('word by word', { isti: pieces(ISTI), phrase: pieces(PHRASE) });
// what he really said first, had Google written it (it did not: heard=29 is the isti'adha alone)
await run('«من سورة العنكبوت» written too', { request: 'من سورة العنكبوت ', isti: [ISTI], phrase: [PHRASE] });
// the 13 s of quiet before the phrase are not what decides
await run('no quiet before the phrase', { isti: [ISTI], phrase: [PHRASE], wait: 1 });
// no isti'adha at all: the same (78060ad's change is not concerned)
await run('no isti\'adha', { isti: [], phrase: [PHRASE] });
// the contrast: «حسنا» in the same stretch (four words) and he is placed at once
await run('four words in the first stretch', { isti: [ISTI], phrase: ['ووصينا الإنسان بوالديه حسنا '], rest: ' وإن جاهداك لتشرك بي ما ليس لك به علم فلا تطعهما ', four: true });

process.exit(fails ? 1 : 0);
