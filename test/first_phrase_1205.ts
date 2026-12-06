// His first phrase after the greeting and the isti'adha (session 2026-12-05 15:56, the owner's phone, Warsh, build
// index-DcH2J8xb; his words: «it still removes my first phrase and don't count it»). On the talk screen, no last place:
// «السلام عليكم ورحمة الله وبركاته» (answered), «أعوذ بالله من الشيطان الرجيم», then «يا أيها الذين آمنوا أطيعوا الله
// ورسوله» (8:20's head, an opening other ayat share word for word less one), open_mushaf 8:20 a second later, and he read
// on «ولا تولوا عنه | وأنتم تسمعون». His first phrase was written with no word followed and never counted: the words
// kept to find his place (`unplaced`) still held the greeting (and hold an isti'adha written in pieces), so the app did
// not place him from the phrase (readsAtOne), and when the teacher opened 8:20 the words read there (heardBeforeOpen)
// began with five that are no ayah's.
// Now: a greeting, talk, a request, the isti'adha and the basmala are no words to place (W20); the phrase is placed at
// 8:20 as soon as it is written, or read there when the teacher opens it, and its line takes its words.
// Through the real RecitationSession (mic path, handle(), tool calls), as test/first_words.ts.
// Build: client/node_modules/.bin/esbuild test/first_phrase_1205.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/first_phrase_1205.mjs
// Run:   node /tmp/hw/first_phrase_1205.mjs   (from the repo root; exit 1 on a failure)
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
// (8:20 has the same number in both counts)
const fromHafs = async (s: number, a: number) => (({ s, a }));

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
const DBG = !!process.env.DBG;
async function run(label: string, greet: string[], isti: string[], phrase: string[], how: 'placed' | 'opened' | 'after') {
  const t = session();
  if (greet.length) {
    t.say(2.5);
    t.stop();
    t.hear(...greet);
    t.reply('وعليكم السلام ورحمة الله وبركاته.');
  }
  t.say(4);
  t.stop();
  t.hear(...isti);
  t.silent();
  check(`${label}: the greeting and the isti'adha place nothing`, t.has('placed').length === 0 && t.at() === null, [t.at(), t.s.unplaced]);
  t.say(5);
  t.stop();
  if (how !== 'after') t.hear(...phrase);
  if (DBG) console.log(label, 'before open', t.at(), t.s.unplaced, t.events.slice(-4));
  if (how === 'placed') check(`${label}: the phrase reads at 8:20 and nowhere else: placed there by the app, before any open_mushaf`, t.has('his words read at 8:20 and nowhere else').length === 1 && t.has('placed 8:20').length === 1 && t.at() === '8:20:6', [t.at(), t.s.unplaced, t.events.slice(-3)]);
  if (how === 'opened') check(`${label}: not placed by the app (a word that is no ayah's stands before the phrase)`, t.has('placed').length === 0 && t.at() === null, [t.at(), t.s.unplaced]);
  const ref = await t.tool('open_mushaf', { surah: 8, ayah: 20, numbering: 'hafs' });
  if (how === 'after') t.hear(...phrase);
  if (how === 'opened') check(`${label}: the teacher's open_mushaf 8:20: the phrase is read there, the word before it not`, t.has('open 8:20:').some((e) => e.includes('of his words before it read there')), t.events.slice(-3));
  if (DBG) console.log(label, 'after open', t.at(), t.events.slice(-4), t.you.slice(-2));
  check(`${label}: his first phrase is read at 8:20, from its first word to «ورسوله», and nothing else`, t.at() === '8:20:6' && t.s.tracker.hits.length === 6 && ref.includes('[8:20]'), [t.at(), t.s.tracker.hits, t.s.everFollowed, ref.slice(0, 80), t.events.slice(-3)]);
  const line = t.you.filter((l) => l.text.includes('ورسوله')).at(-1);
  check(`${label}: …and its line is written with its six words read`, !!line && okWords(line.words).join() === [0, 1, 2, 3, 4, 5].map((k) => 1182000 + k).join(), line);
  t.silent();
  t.say(2);
  t.stop();
  t.hear('ولا تولوا عنه ');
  t.say(2);
  t.stop();
  t.hear('وأنتم تسمعون ');
  const h = t.s.tracker.hits as number[];
  check(`${label}: he reads on to the ayah's end, nothing passed over`, t.at() === '8:21:0' && h.length === 11 && h.every((k, i) => i === 0 || k === h[i - 1] + 1) && !t.s.tracker.skipped, [t.at(), h]);
  const r = t.reply('أعِد.');
  check(`${label}: a «أعِد» after the whole ayah read right is not played (all of it followed)`, !r.played && r.muted.includes('followed'), r);
  return t;
}
const GREET = 'السلام عليكم ورحمة الله وبركاته. ', ISTI = 'أعوذ بالله من الشيطان الرجيم. ', PHRASE = 'يا أيها الذين آمنوا أطيعوا الله ورسوله. ';
const pieces = (s: string) => s.trim().split(' ').map((w) => w + ' ');
// as the session's lines show it: each stretch written whole, the phrase before the teacher's open_mushaf
await run('15:56, whole chunks', [GREET], [ISTI], [PHRASE], 'placed');
// the transcript word by word, or in halves (the isti'adha's pieces are no «opening» one by one)
await run('word by word', pieces(GREET), pieces(ISTI), pieces(PHRASE), 'placed');
await run('in halves', ['السلام عليكم ', 'ورحمة الله وبركاته. '], ['أعوذ بالله ', 'من الشيطان الرجيم. '], ['يا أيها الذين آمنوا ', 'أطيعوا الله ورسوله. '], 'placed');
// the phrase written after the open (the teacher hears before the transcript comes)
await run('phrase written after the open', [GREET], [ISTI], [PHRASE], 'after');
await run('no greeting', [], [ISTI], [PHRASE], 'placed');
await run('greeting «تعالى», isti\'adha «السميع العليم»', ['السلام عليكم ورحمة الله تعالى وبركاته. '], ['أعوذ بالله السميع العليم ', 'من الشيطان الرجيم. '], [PHRASE], 'placed');
// the isti'adha's last word written as another (the recording's own second reading: «أعوذ بالله من الشيطان قريب»): the
// app does not place him, the teacher's open does, from the ayah's first word
await run('isti\'adha written «…من الشيطان قريب»', [GREET], pieces('أعوذ بالله من الشيطان قريب. '), [PHRASE], 'opened');

// ── what is not the ayah's is not counted; the mushaf's own «سلام عليكم» and «أعوذ بالله» stay words to place ──
{
  // other words, then an opening many ayat share, and the teacher opens 8:20: only what reads from its first word on
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('قال الحمد لله كثيرا يا أيها الذين آمنوا ');
  await t.tool('open_mushaf', { surah: 8, ayah: 20, numbering: 'hafs' });
  check('«يا أيها الذين آمنوا» alone before the open (three words of the ayah): read there, the words before it not', t.at() === '8:20:3' && t.s.tracker.hits.length === 3, [t.at(), t.s.tracker.hits, t.events.slice(-2)]);
}
{
  // words of another place, and the teacher opens 8:20: nothing is read there
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('واعلموا أنما غنمتم من شيء فأن لله خمسه ');
  const at0 = t.at();
  await t.tool('open_mushaf', { surah: 8, ayah: 20, numbering: 'hafs' });
  check('words of another ayah before an open of 8:20: none counted there', t.s.tracker.hits.length === 0 || at0 !== null, [at0, t.at(), t.s.tracker.hits, t.events.slice(-2)]);
}
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('سلام عليكم بما صبرتم فنعم عقبى الدار ');
  check('13:24 «سلام عليكم بما صبرتم فنعم عقبى الدار» is the mushaf\'s: its words are kept, and it is placed', t.has('placed 13:2').length === 1, [t.at(), t.s.unplaced, t.events.slice(-2)]);
}
{
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('قال أعوذ بالله أن أكون من الجاهلين ');
  check('2:67 «قال أعوذ بالله أن أكون من الجاهلين» is the mushaf\'s: placed', t.has('placed 2:6').length === 1, [t.at(), t.s.unplaced, t.events.slice(-2)]);
}
{
  // the greeting still being said is left as it is; whole, it is taken out (so are the words kept in salat)
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('السلام عليكم ');
  const mid = [...t.s.unplaced];
  t.hear('ورحمة الله ');
  t.hear('قال الحمد لله ');
  check('a greeting cut short: left while it may go on, taken out once other words follow', mid.join(' ') === 'السلام عليكم' && t.s.unplaced.join(' ') === 'قال الحمد لله', [mid, t.s.unplaced]);
}

// ── Codex's review of 78060ad (2026-12-06, archive/campaign-2026-12-06/X7-codex-78060ad.md), its four inputs as given ──
// (X9's report, archive/campaign-2026-12-06/X9.md: which of them fail at 78060ad, which can happen in his use)
const known = (label: string, ok: boolean, info: unknown) => console.log(`${ok ? 'XPASS' : 'OPEN'} ${label} ${JSON.stringify(info)}`);
// §1 The end of 8:62 «وتوكل على الله إنه هو السميع العليم», then the teacher opens 26:219 «إنه هو السميع العليم».
// At 78060ad the app has placed him at 8:62 itself before the call (the seven words read there, and nowhere else); the
// call is run as the teacher asked, and four of the words are counted again in 26:219. Left as it is (OPEN): it takes
// the teacher opening another surah on words the app has just read at his place, which is the mistake (his place is
// gone with or without the four words); his next words bring him back, checked here.
for (const pieces1 of [['وتوكل على الله إنه هو السميع العليم '], ['وتوكل على الله ', 'إنه هو السميع العليم ']]) {
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear(...pieces1);
  check(`§1 «${pieces1.join('|')}»: placed by the app at 8:62, its seven words read`, t.has('placed 8:62').length === 1 && t.at() === '8:63:0' && t.s.tracker.hits.length === 7, [t.at(), t.s.tracker.hits, t.events.slice(-2)]);
  await t.tool('open_mushaf', { surah: 26, ayah: 219, numbering: 'hafs' });
  known('§1 …then open_mushaf 26:219: none of his words counted there (Codex)', t.s.tracker.hits.length === 0, [t.at(), t.s.tracker.hits, t.events.slice(-1)]);
  t.silent();
  t.say(5);
  t.stop();
  t.hear('وإن يريدوا أن يخدعوك فإن حسبك الله ');
  check('§1 …and his next words (8:63) bring him back to al-Anfal', t.has('placed 8:63').length === 1 && t.at()?.startsWith('8:63:') === true, [t.at(), t.events.slice(-3)]);
}
// §2 A request that names the place by the ayah's words, and the teacher opens it with no `announced`: he has not
// recited them. Codex's «من فضلك افتح عند يا أيها الذين آمنوا», and his own words of 10-31 13:30 and 10-30 07:27
// («سأقرأ من قول الله تعالى …», each time read from the ayah's first word after the teacher's «بسم الله، أسمعك»).
for (const [req, s, a, own, n] of [
  [['من فضلك افتح عند يا أيها الذين آمنوا '], 8, 20, 'يا أيها الذين آمنوا أطيعوا الله ورسوله ', 6],
  [['من فضلك افتح عند ', 'يا أيها الذين آمنوا '], 8, 20, 'يا أيها الذين آمنوا أطيعوا الله ورسوله ', 6],
  [['سأقرأ من قول الله تعالى يا أيها الذين آمنوا لا تتبعوا خطوات الشيطان '], 24, 21, 'يا أيها الذين آمنوا لا تتبعوا خطوات الشيطان ', 7],
  [['سأقرأ من قول الله تعالى ', 'يا أيها الذين آمنوا ', 'لا تتبعوا خطوات الشيطان '], 24, 21, 'يا أيها الذين آمنوا لا تتبعوا خطوات الشيطان ', 7],
  [['سأقرأ من قوله تعالى وإنك لتدعوهم إلى صراط مستقيم '], 23, 74, 'وإنك لتدعوهم إلى صراط مستقيم ', 5],
] as [string[], number, number, string, number][]) {
  for (const late of [false, true]) {
    const t = session();
    t.say(4);
    t.stop();
    t.hear(...req);
    if (late) t.reply('بسم الله، أسمعك.'); // (the call after the teacher's words: his line is closed by then)
    await t.tool('open_mushaf', { surah: s, ayah: a, numbering: 'hafs' });
    check(`§2 «${req.join('|')}»${late ? ', the call after the answer' : ''}: open_mushaf ${s}:${a}, no word of the request counted`, t.at() === `${s}:${a}:0` && t.s.tracker.hits.length === 0 && !t.s.everFollowed, [t.at(), t.s.tracker.hits, t.events.slice(-1)]);
    if (!late) t.silent();
    t.say(4);
    t.stop();
    t.hear(own);
    const h = t.s.tracker.hits as number[];
    check('§2 …then he recites it: read from the ayah\'s first word, each word once', h.length === n && h.every((k, i) => i === 0 || k === h[i - 1] + 1) && t.s.tracker.ayahAt(h[0])?.a === a, [t.at(), h]);
  }
}
{
  // ...a word of talk before his phrase is no request: the phrase is still read at the place the teacher opens
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('نعم. يا أيها الذين آمنوا أطيعوا الله ورسوله ');
  await t.tool('open_mushaf', { surah: 8, ayah: 20, numbering: 'hafs' });
  check('§2 «نعم.» before the phrase: read at 8:20 to «ورسوله»', t.at() === '8:20:6' && t.s.tracker.hits.length === 6, [t.at(), t.s.tracker.hits, t.events.slice(-2)]);
}
{
  // ...nor is an ayah that begins with a word a request has («اقرأ», 96:1): nothing asked stands before its words
  const t = session();
  t.say(6.5);
  t.stop();
  t.hear('اقرأ باسم ربك الذي خلق ');
  await t.tool('open_mushaf', { surah: 96, ayah: 1, numbering: 'hafs' });
  check('§2 «اقرأ باسم ربك الذي خلق», open_mushaf 96:1: its five words read', t.at() === '96:2:0' && t.s.tracker.hits.length === 5, [t.at(), t.s.tracker.hits, t.events.slice(-2)]);
}
// §3 «أعوذ بالله», the stretch ends, then «من الشيطان الرجيم» (Codex: 3:36's last words, swallowed). The five words
// are taken out, as meant: the isti'adha is cut by a stretch's end in his sessions (12-05 23:36 «أعوذ بالله من | الشيطان
// الرجيم», 11-02 19:34 «أعوذ بالله من الشيطان | الرجيم»), and 3:36's end is never said with nothing of the ayah before
// it. Kept apart across the stretch's end, the isti'adha would stand before his first phrase again (the 15:56 failure).
{
  const t = session();
  t.say(2);
  t.stop();
  t.hear('أعوذ بالله ');
  t.silent();
  t.say(3);
  t.stop();
  t.hear('من الشيطان الرجيم ');
  check('§3 «أعوذ بالله» | «من الشيطان الرجيم»: the isti\'adha, none of it kept to find his place', t.s.unplaced.length === 0 && t.at() === null, [t.at(), t.s.unplaced]);
  t.silent();
  t.say(4);
  t.stop();
  t.hear('فتقبلها ربها بقبول حسن وأنبتها نباتا حسنا ');
  check('§3 …were it 3:36\'s end, the next ayah places him all the same (3:37)', t.has('placed 3:37').length === 1 && t.s.tracker.hits.length === 7, [t.at(), t.s.tracker.hits]);
}
for (const isti of [['أعوذ بالله من ', 'الشيطان الرجيم '], ['أعوذ بالله ', 'من الشيطان الرجيم '], ['أعوذ بالله من الشيطان ', 'الرجيم ']]) {
  const t = session();
  for (const p of isti) {
    t.say(2);
    t.stop();
    t.hear(p);
    t.silent();
  }
  t.say(5);
  t.stop();
  t.hear(PHRASE);
  check(`§3 «${isti.join('|')}», a stretch's end inside the isti'adha, then his phrase: placed at 8:20 by the app`, t.has('placed 8:20').length === 1 && t.at() === '8:20:6', [t.at(), t.s.unplaced, t.events.slice(-2)]);
}
// §4 «السلام عليكم ورحمة الله تعالى » then «وبركاته »: the same greeting as in one chunk
{
  const t = session();
  t.say(3);
  t.stop();
  t.hear('السلام عليكم ورحمة الله تعالى ');
  const mid = [...t.s.unplaced];
  t.hear('وبركاته ');
  check('§4 the greeting cut after «تعالى»: left while it may go on, all of it taken out at «وبركاته»', mid.length === 5 && t.s.unplaced.length === 0, [mid, t.s.unplaced]);
}
await run('§4 greeting cut after «تعالى»', ['السلام عليكم ورحمة الله تعالى ', 'وبركاته. '], [ISTI], [PHRASE], 'placed');
await run('§4 greeting «تعالى» word by word', pieces('السلام عليكم ورحمة الله تعالى وبركاته. '), pieces(ISTI), pieces(PHRASE), 'placed');

process.exit(fails ? 1 : 0);
