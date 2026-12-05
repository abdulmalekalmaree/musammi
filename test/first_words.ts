// The first ayah on the talk screen (session 2026-12-05 03:54, the owner's phone, Warsh, build index-DrzHEwCK; his words:
// «musammi appears ready when not really ready; I recited but it didn't catch»). He began reciting at once, with no last
// place: «لكن الله يشهد بما | أنزل إليك» (4:165 in Warsh, 4:166 in Hafs; read right: the last word ends in a stop and its
// burst, as his «إليك» of 03:21, not in a breath). What the app did:
// - the first stretch was written at 8 s, before any place was open, and open_mushaf came at 9 s: its four words were
//   never followed (at 03:21 the same words came back after the tool call and were);
// - open_mushaf 4:166, Hafs's number with no numbering: Warsh's 166 was opened, the ayah after his, and the text sent to
//   the teacher did not hold his ayah;
// - «بسم الله، أسمعك» was played over him (an invitation, after a recitation), his next words were held 2.2 s for it and
//   came back «سلام إليك», answered «وعليكم السلام ورحمة الله», played too;
// - the invitation's echo came back «بسم الله.», was written as his, followed five words behind him, and stopped the
//   greeting («stopped by voice»).
// Now (on W4's 20f9575: heardNear opens the ayah his words read in, heardBeforeOpen reads them there): the session knows
// he is reciting and writes his line from the mushaf (firstWordsRead); no invitation and no greeting over a recitation;
// words written late over an answer, with no voice on the mic, do not stop it; the teacher's own small words coming back
// are not his. Through the real RecitationSession (mic path, handle(), tool calls), as test/mutashabih_anchor.ts.
// Build: client/node_modules/.bin/esbuild test/first_words.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/first_words.mjs
// Run:   node /tmp/hw/first_words.mjs   (from the repo root; exit 1 on a failure)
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
// Hafs's number → Warsh's, around the place (4:166 → 4:165: Warsh counts one ayah fewer before it)
const fromHafs = async (s: number, a: number) => (s === 4 && a > 44 ? { s, a: a - 1 } : { s, a });

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

function session(mode?: 'mushaf') {
  const events: string[] = [], sent: any[] = [], teacher: string[] = [];
  const you: { text: string; done: boolean; words?: { t: string; ok: boolean; at?: number }[] }[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onEvent' ? (e: string) => events.push(e)
      : k === 'onTeacher' ? (t: string) => teacher.push(t)
      : k === 'onYou' ? (text: string, done: boolean, _m?: string, words?: any[]) => you.push({ text, done, words })
      : () => {},
  });
  const s: any = new RecitationSession({ mushaf, fromHafs, mode } as any, ev);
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
    s.closing = false; // the turn is open again (no reopen timer in a test)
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
    const before = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    s.handle({ serverContent: { generationComplete: true } });
    return { played: teacher.length > before, muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  const silent = () => s.handle({ serverContent: { generationComplete: true } });
  const tool = async (name: string, args: Record<string, unknown>) => {
    const k = sent.length;
    s.handle({ toolCall: { functionCalls: [{ id: String(k), name, args }] } });
    for (let i = 0; i < 200 && !sent.slice(k).some((x) => x.toolResponse); i++) await new Promise((r) => setTimeout(r, 2));
    const r = sent.slice(k).find((x) => x.toolResponse)?.toolResponse.functionResponses[0].response ?? {};
    return String(r.result ?? r.error ?? '');
  };
  const notes = () => sent.filter((m) => m.realtimeInput?.text).map((m) => m.realtimeInput.text as string);
  const at = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : null;
  };
  const has = (start: string) => events.filter((e) => e.startsWith(start));
  return { s, events, you, notes, hear, say, stop, reply, silent, tool, at, has, teacher };
}
const okWords = (ws?: { ok: boolean; at?: number }[]) => (ws ?? []).filter((w) => w.ok && w.at !== undefined && w.at % 1000 !== 999).map((w) => w.at);

// ── 03:54 as it happened: the first stretch written before the place is open, then open_mushaf 4:166 (Hafs's number) ──
{
  const t = session();
  t.say(6.5); // (a cold start: the first stretch is cut at its first half-second dip after 6 s)
  t.stop();
  check('the first stretch is cut', t.has('cut').length === 1, t.events);
  t.hear('لكن الله يشهد بما ');
  check('…and nothing of it is followed: no place is open', t.at() === null && !t.s.everFollowed, t.at());
  const ref = await t.tool('open_mushaf', { surah: 4, ayah: 166 });
  check('open_mushaf 4:166 with no numbering, his words read at Hafs\'s 166 (Warsh 4:165): opened there', t.has('open 4:166 asked, his words read in 4:165').length === 1 && ref.includes('[4:165]'), [t.events.slice(-3), ref.slice(0, 40)]);
  check('…the text sent to the teacher holds his ayah', ref.includes('أَنزَلَ إِلَيْكَ'), ref.slice(0, 120));
  check('his four words said before the place was open are followed in it', t.has('open 4:165: 4 of his words before it read there').length === 1 && t.at() === '4:165:4' && t.s.everFollowed, [t.at(), t.events.slice(-2)]);
  const line = t.you.at(-1);
  check('…and his line is written from the mushaf, its four words read', !!line && !line.done && line.text === 'لكن الله يشهد بما' && okWords(line.words).join() === '657000,657001,657002,657003', line);
  let r = t.reply('بسم الله، أسمعك.');
  check('«بسم الله، أسمعك» after it is not played: he has begun (unasked invite)', !r.played && r.muted.includes('unasked invite'), r);
  // the words held while the tool ran, sent at the reopen and cut at once: «أنزل إليك» written «سلام إليك»
  t.say(1.4);
  t.stop();
  t.hear('سلام إليك. ');
  check('«سلام إليك» is followed at «إليك», his place goes on', t.at() === '4:165:6', t.at());
  r = t.reply('وعليكم السلام ورحمة الله.');
  check('«وعليكم السلام» to it is not played: no greeting in his words, and he recites (unasked greeting)', !r.played && r.muted.includes('unasked greeting'), r);
  // he reads on: followed from there, and a slip in it is the teacher's to correct («يسجدون» for «يشهدون»)
  t.say(3);
  t.stop();
  t.hear('أنزله بعلمه والملائكة يسجدون ');
  r = t.reply('أعِد.');
  check('a «أعِد» on a word changed in the first ayah is played (not «nothing followed yet»)', r.played, [r, t.events.slice(-3)]);
}

// ── the stretch was closed (another cut, a silent generation) before the place was opened: its line takes its words ──
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('لكن الله يشهد بما ');
  t.silent();
  t.say(1.4);
  t.stop(14); // (talk's pause: nothing tells yet that he recites; its words are still to come)
  check('the first stretch is closed with nothing followed', t.you.at(-1)?.done === true && !t.you.at(-1)?.words?.length, t.you.at(-1));
  await t.tool('open_mushaf', { surah: 4, ayah: 165 });
  check('the Warsh number given: opened as asked', t.has('open 4:165 asked').length === 0 && t.has('open 4:165: 4 of his words before it read there').length === 1, t.events.slice(-3));
  const line = t.you.at(-1);
  check('the closed line is given its words (the same text, done)', !!line && line.done && line.text === 'لكن الله يشهد بما' && okWords(line.words).length === 4, line);
  t.hear('أنزل إليك. ');
  check('the stretch after it is followed on from there', t.at() === '4:165:6', t.at());
}

// ── an announcement is no recitation: the place is opened at its first word and the invitation plays ──
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('سأقرأ من سورة النساء من قوله لكن الله يشهد ');
  await t.tool('open_mushaf', { surah: 4, ayah: 165, announced: true });
  check('«سأقرأ من سورة النساء…»: nothing read into the place', t.has('open 4:165:').length === 0 && t.at() === '4:165:0', [t.at(), t.events.slice(-2)]);
  const r = t.reply('بسم الله، أسمعك.');
  check('…and the invitation plays', r.played, r);
  // its echo, heard through the mic a stretch later, is not his
  now += 2500;
  t.say(0.6);
  t.stop();
  t.hear('بسم الله. ');
  check('«بسم الله.» right after «بسم الله، أسمعك» is the teacher\'s own voice coming back: not written, not followed', t.has('echo of the teacher').length === 1 && !t.you.some((l) => l.text.includes('بسم')) && t.at() === '4:165:0', [t.events.slice(-2), t.at()]);
  t.say(3);
  t.stop();
  t.hear('لكن الله يشهد بما أنزل إليك ');
  check('his recitation after it is followed', t.at() === '4:165:6', t.at());
  // a real greeting is still answered
  t.say(1.5);
  t.stop(14);
  t.hear('السلام عليكم يا شيخ ');
  const g2 = t.reply('وعليكم السلام ورحمة الله.');
  check('«السلام عليكم» is answered, in the middle of a recitation too', g2.played, g2);
}

// ── his basmala after the invitation is his: the whole of it is not the teacher's two words ──
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('سأقرأ سورة النبأ ');
  await t.tool('open_mushaf', { surah: 78, ayah: 1, announced: true });
  t.reply('بسم الله، أسمعك.');
  t.say(4);
  t.stop();
  t.hear('بسم الله الرحمن الرحيم عم يتساءلون ');
  check('«بسم الله الرحمن الرحيم عم يتساءلون» after the invitation: no echo, followed', t.has('echo of the teacher').length === 0 && t.at() === '78:2:0' && t.you.some((l) => l.text.includes('بسم')), [t.at(), t.events.slice(-2)]);
}

// ── a request is no recitation: «رواية ورش» then open_mushaf with nothing announced, and the invitation plays ──
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('رواية ورش رواية ورش ');
  await t.tool('open_mushaf', { surah: 1, ayah: 1 });
  const r = t.reply('بسم الله، أسمعك.');
  check('«رواية ورش»، open_mushaf 1:1, «بسم الله، أسمعك»: played (his words are not the place\'s)', r.played, r);
  t.say(0.8);
  t.stop(14);
  t.hear('سلام. ');
  const g = t.reply('وعليكم السلام ورحمة الله.');
  check('a bare «سلام» said alone, with a place open, is answered', g.played, g);
}

// ── a number that is the riwaya's own stays: his words read there ──
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('إن الذين كفروا وصدوا عن سبيل الله قد ضلوا ');
  const ref = await t.tool('open_mushaf', { surah: 4, ayah: 166 });
  check('«إن الذين كفروا وصدوا…» and open_mushaf 4:166: Warsh\'s 166 is his ayah, opened as asked, his words followed', ref.includes('[4:166]') && !ref.includes('[4:165]') && t.at() === '4:166:9', [t.at(), ref.slice(0, 30)]);
}

// ── the answer cut by his recitation: no «answer what he says now» ──
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('لكن الله يشهد بما ');
  await t.tool('open_mushaf', { surah: 4, ayah: 165 });
  t.s.spoken = { text: 'تفضل يا بني، اقرأ على مهلك وأنا أتابعك في المصحف كلمة كلمة', t0: 99 };
  t.s.playEnd = 104;
  t.s.bargeIn();
  check('his recitation over an answer stops it, and no note asks the teacher to answer him', t.has('stopped by voice').length === 1 && !t.notes().some((x) => x.includes('قاطعك')) && !t.s.noteOnReopen.includes('قاطعك'), [t.notes(), t.s.noteOnReopen]);
}
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('ما معنى هذه الآية يا شيخ ');
  t.s.spoken = { text: 'معنى الآية أن الله تعالى يشهد بما أنزل على نبيه من الوحي والملائكة يشهدون', t0: 99 };
  t.s.playEnd = 104;
  t.s.bargeIn();
  check('his talk over an answer still tells the teacher how much he heard', t.notes().some((x) => x.includes('قاطعك')) || t.s.noteOnReopen.includes('قاطعك'), [t.notes(), t.s.noteOnReopen]);
}

// ── words written while an answer plays: an interruption only with a voice on the mic since it began ──
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('ما معنى هذه الآية يا شيخ ');
  const answer = () => {
    t.s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    t.s.handle({ serverContent: { outputTranscription: { text: 'معنى الآية أن الله تعالى يشهد بما أنزل على نبيه من الوحي والملائكة يشهدون' } } });
    t.s.playEnd = 104; // (it plays for four seconds)
    t.s.spoken.t0 = 100;
  };
  answer();
  t.stop(8); // (silence on the mic)
  t.hear('وما معنى يشهد ');
  check('words written over an answer with a silent mic were said before it: the answer is not stopped', t.has('stopped by voice').length === 0, t.events.slice(-3));
  t.say(0.6);
  t.hear('لحظة يا شيخ عندي سؤال آخر ');
  check('…with his voice on the mic since it began, they stop it', t.has('stopped by voice').length === 1, t.events.slice(-3));
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
