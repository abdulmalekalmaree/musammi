// Fixes from the nine sessions of 2026-11-09 22:49–23:16 (archive/campaign-2026-11-10/N1-night-sessions.md), each as it
// happened, through the real RecitationSession (its mic path and handle()), with the transcripts Google gave:
// - «افتح. افتح.» (punctuation) asks the fath; after a «أعد» the fath starts where he left the text, not where his wrong
//   words happened to match further on («ما يافكون», «كذلك»); the next session resumes there too;
// - a «أعد» is not played on a stretch he put right himself, on a right re-reading from further back (in pieces), on
//   the same breath as the «أعد» before it, on «ائت» / «وعسيهم» written for «ايت» / «وعصيهم»;
// - «لماذا قلت؟» right after a «أعد» gets the facts of that «أعد»;
// - «اقرأ لي الآية التي تشبهها في سورة طه» plays the counterpart found in the mushaf, whatever number the model passed.
// Build: client/node_modules/.bin/esbuild test/study_1110.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/s1110.mjs
// Run:   node /tmp/hw/s1110.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json') as any[], surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
const quran = mushaf.quran;
g.fetch = async (url: string) => {
  if (String(url).startsWith('https://www.mp3quran.net/api/v3/ayat_timing')) {
    const s = Number(new URL(url).searchParams.get('surah'));
    return { ok: true, json: async () => quran.filter((x) => x.s === s).map((x, i) => ({ ayah: x.a, start_time: 1000 * i + 500, end_time: 1000 * i + 1500 })) };
  }
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')), arrayBuffer: async () => new ArrayBuffer(8) } : { ok: false, status: 404 };
};
const text = (s: number, a: number) => n(quran.find((x) => x.s === s && x.a === a).c);

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

/** A session resumed at (s, a, w): `say(sec)` is his voice, `stop()` the pause that cuts the stretch, `hear` its
 *  transcript (one call a piece, as Google sends them), `reply` the model's answer. */
function session(at: [number, number, number?]) {
  const events: string[] = [], sent: any[] = [], lines: any[] = [], teacher: string[] = [], played: string[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onYou' ? (t: string, done: boolean, _m: string, w: any[]) => done && lines.push({ t, w }) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}),
  });
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 } } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send: (x: string) => sent.push(JSON.parse(x)), close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.playFath = () => {}; // the words asked are in the «fath?» event; the recording itself is fath.ts's
  s.playMushaf = (_u: string, _a: number, _b: number, label: string) => played.push(label);
  s.outCtx = { currentTime: 100 };
  s.resume();
  s.noteOnReopen = '';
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
  const stop = () => {
    for (let i = 0; i < 6; i++) frame(new Float32Array(1600));
  };
  const hear = (...pieces: string[]) => {
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p } } });
    }
  };
  /** A stretch said, cut, and its transcript back. */
  const read = (sec: number, ...pieces: string[]) => {
    say(sec);
    stop();
    hear(...pieces);
  };
  const reply = (said: string) => {
    const before = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    s.handle({ serverContent: { generationComplete: true } });
    return { played: teacher.length > before, muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  const silent = () => s.handle({ serverContent: { generationComplete: true } }); // the model let the stretch pass
  const notes = () => sent.filter((m) => m.realtimeInput?.text).map((m) => m.realtimeInput.text as string);
  const fath = () => events.filter((e) => e.startsWith('fath?')).at(-1) ?? '';
  return { s, events, notes, say, stop, hear, read, reply, silent, lines, teacher, fath, played };
}

{
  // 23:02 at 67–101 s: 26:40–41 read right, then «قالوا يا موسى إما أن تلقي وإما أن نكون نحن الملقين» (al-Aʿraf's) where
  // 26:42 «قال لهم موسى ألقوا ما أنتم ملقون» is due; «أعد»; «افتح» → the app played «ما يافكون» (26:44's end)
  const t = session([26, 40]);
  t.read(8, text(26, 40));
  t.silent();
  t.read(5, text(26, 41));
  t.silent();
  t.read(10, 'قالوا يا موسى إما أن تلقي وإما أن نكون نحن الملقين');
  const r = t.reply('أعِد');
  check('«قالوا يا موسى إما أن تلقي…» for 26:42: «أعد» is played', r.played && !r.muted, r);
  const p = t.s.place();
  check('…and the place kept for the next session is 26:42, where he left the text', p?.s === 26 && p.a === 42 && p.w === 0, p);
  t.read(1, 'افتح.');
  check('«افتح.» → the fath is 26:42 from its first word, not «ما يافكون»', n(t.fath()).includes(text(26, 42)) && !/يافكون/.test(n(t.fath())), t.fath());
  // he reads it right from the fath on: followed there, and the place moves on
  t.read(6, 'قال لهم موسى', 'ألقوا ما أنتم ملقون');
  t.silent();
  t.read(1, 'افتح');
  check('…a second «افتح» after reading it gives what follows (26:43), not the same words again', n(t.fath()).startsWith(n('fath? (طلب القارئ الفتح) فالقوا حبالهم')), t.fath());
  t.read(8, 'فألقوا حبالهم وعصيهم', 'وقالوا بعزة فرعون إنا لنحن الغالبون');
  const q = t.s.tracker.position();
  check('…then 26:42–43 read right in pieces are followed from there', q?.ayah.a === 44 && q.word === 0, q && { a: q.ayah.a, w: q.word });
}
{
  // the 11-10 runs of the same audio (98 s, twice of twice): «افتح» said, nothing written by Google; the teacher heard it
  // and began «قال لهم موسى ألقوا…» itself, muted as a remark on nothing: he got no fath at all
  const t = session([26, 40]);
  t.read(8, text(26, 40));
  t.silent();
  t.read(5, text(26, 41));
  t.silent();
  t.read(10, 'قالوا يا موسى إما أن تلقي وإما أن نكون نحن الملقين');
  t.reply('أعِد');
  now += 15_000;
  t.say(0.8); // «افتح»
  t.stop();
  const n0 = t.events.filter((e) => e.startsWith('fath?')).length;
  const r = t.reply('قال لهم موسى ألقوا ما أنتم ملقون');
  check('«افتح» unwritten, the teacher begins the words: its voice is not played…', !r.played && r.muted.startsWith('muted (nothing heard)'), r);
  check('…and the recorded fath is asked from 26:42', t.events.filter((e) => e.startsWith('fath?')).length === n0 + 1 && n(t.fath()).includes(text(26, 42)) && t.events.some((e) => e.startsWith('fath asked')), t.fath());
  // the same words volunteered on his silence (no voice of his): muted, and no fath
  const u = session([26, 40]);
  u.read(8, text(26, 40));
  u.silent();
  u.read(5, text(26, 41));
  u.silent();
  u.read(10, 'قالوا يا موسى إما أن تلقي وإما أن نكون نحن الملقين');
  u.reply('أعِد');
  now += 15_000;
  const r2 = u.reply('قال لهم موسى ألقوا ما أنتم ملقون');
  check('the words volunteered on his silence: muted, no fath', !r2.played && !u.events.some((e) => e.startsWith('fath?')), { r2, ev: u.events.filter((e) => e.startsWith('fath')) });
}
{
  // the 11-10 replay of the same audio on the deployed build: «افتح. افتح.» (the vocabulary's punctuation) asked no fath,
  // and the teacher recited 26:48 in its own voice
  const t = session([26, 48]);
  t.read(2, 'افتح. افتح.');
  check('«افتح. افتح.» asks the fath (the recorded words)', /^fath\? \(طلب القارئ الفتح\)/.test(t.fath()) && n(t.fath()).includes('قال ءاامنتم له قبل'), t.fath());
}
{
  // 23:10 at 104–122 s: «فأخرجناهم من جنات وعيون» then «وزروع ونخل كريم» (al-Dukhan's) for 26:58 «وكنوز ومقام كريم»;
  // «أعد»; «افتح» → the app played «كذلك» (26:59)
  const t = session([26, 57]);
  t.read(5, text(26, 57));
  t.silent();
  t.read(4, 'وزروع ونخل كريم');
  const r = t.reply('أعِد');
  t.read(1, 'افتح');
  check('«وزروع ونخل كريم» for 26:58, «أعد», «افتح» → «وكنوز ومقام كريم», not «كذلك»', r.played && n(t.fath()).endsWith(text(26, 58)), t.fath());
}
{
  // the 11-10 live run of 23:10 on the fixed tree: a false «أعد» on «وإنهم لنا لغائبون» (Google's ب for ظ), he reads on
  // 26:56–57 right, then «وزروع ونخل كريم» → «أعد» → «افتح» gave «لغائظون» (the older place)
  const t = session([26, 55]);
  t.read(4, 'وإنهم لنا لغائبون');
  t.reply('أعِد');
  now += 31_000;
  t.read(4, 'وإنا لجميع حاذرون');
  t.silent();
  t.read(5, text(26, 57));
  t.silent();
  t.read(4, 'وزروع ونخل كريم');
  const r = t.reply('أعِد');
  t.read(1, 'افتح');
  check('a «أعد» he read on from, then a real one two ayat later: the fath is at the later place', r.played && n(t.fath()).endsWith(text(26, 58)), t.fath());
}
{
  // 23:14 at 28–43 s: «…أن اضرب بعصاك الحجر. أن اضرب بعصاك البحر فانفلق فانفلق فكان كل فرق كالطود العظيم» → «أعد»
  const t = session([26, 63]);
  t.read(12, 'فأوحينا إلى موسى أن اضرب بعصاك الحجر.', 'أن اضرب بعصاك البحر فانفلق فانفلق', 'فكان كل فرق كالطود العظيم.');
  let r = t.reply('أعِد');
  check('«…الحجر. أن اضرب بعصاك البحر…» put right by himself: «أعد» not played (corrected)', !r.played && r.muted.startsWith('muted (corrected)'), r);
  const u = session([26, 63]);
  u.read(10, 'فأوحينا إلى موسى أن اضرب بعصاك الحجر', 'فانفلق فكان كل فرق كالطود العظيم.');
  r = u.reply('أعِد');
  check('«…بعصاك الحجر فانفلق…» not put right: played', r.played && !r.muted, r);
  u.read(1, 'افتح');
  check('…and the fath is «البحر…»', n(u.fath()).includes('البحر فانفلق'), u.fath());
}
{
  // the 11-10 replay, 23:02 at 54–66 s: «قال نعم وإنكم لمن المقربين» («إذا» left out), «وإنكم إذا لمن المقربين» → «أعد»
  const t = session([26, 41]);
  t.read(5, 'قال نعم وإنكم لمن المقربين.');
  t.read(4, 'وإنكم إذا لمن المقربين');
  const r = t.reply('أعِد');
  check('a word left out, then the phrase read again with it: not played (corrected)', !r.played && r.muted.startsWith('muted (corrected)'), r);
}
{
  // 23:14 at 56–71 s: after «أعد» at 26:64 he goes back to 26:60 and reads on right, the transcript in pieces:
  // «فأتبعوهم مشرقين.» | «فلما تراءى» «الجمعان قال أصحاب» «موسى إنا لمدركون» → «أعد» (and only «موسى» was followed, at 26:65)
  const t = session([26, 63]);
  t.read(10, text(26, 63));
  t.silent();
  t.read(3, text(26, 64));
  t.silent();
  t.read(2.5, 'فأتبعوهم مشرقين.');
  t.read(8, 'فلما تراءى', 'الجمعان قال أصحاب', 'موسى إنا لمدركون');
  const p = t.s.tracker.position();
  check('back to 26:60–61 in pieces: followed there (his place is 26:62)', p?.ayah.a === 62 && p.word === 0, p && { a: p.ayah.a, w: p.word });
  const r = t.reply('أعِد');
  check('…and a «أعد» on that right re-reading is not played (followed)', !r.played && r.muted.startsWith('muted (followed)'), { r, since: t.s.tracker.since(t.s.guardFrom()), from: t.s.guardFrom(), trail: t.s.tracker.trail.slice(-14) });
  t.say(1);
  t.stop();
  const line = t.lines.at(-1)?.w?.map((x: any) => (x.ok ? '' : '~') + x.t).join(' ') ?? '';
  check('…his line is 26:61 as the mushaf has it', !line.includes('~') && n(line).includes(text(26, 61)), line);
}
{
  // 23:02 at 253–266 s: «أعد» (26:48), then «قال آمنتم له قبل أن آذن لكم» again from the ayah's start, 12 words back → «أعد»
  const t = session([26, 48]);
  t.read(10, 'قال آمنتم له قبل أن آذن لهم إنه لكبيركم الذي علمكم السحر');
  let r = t.reply('أعِد');
  check('«آذن لهم» for «لكم»: played', r.played, r);
  now += 5000;
  t.read(5, 'قال آمنتم له', 'قبل أن آذن لكم');
  r = t.reply('أعِد');
  // (since 11-21 its first piece is followed at the place the «أعد» sent him back to with no jump counted: «breath»)
  check('the ayah read again from its start, right, in pieces: not played (followed)', !r.played && /^muted \((followed|corrected|breath)\)/.test(r.muted), r);
}
{
  // 22:52 at 437–445 s: «قالوا أرجه وابعث» («وأخاه» left out) → «أعد» at 442 s while he says «في المدائن حاشرين» → «أعد»
  // again at 445 s; one «أعد» for one mistake
  const t = session([26, 35]);
  t.say(3.5);
  t.stop();
  t.hear('قالوا أرجه وابعث');
  t.say(1); // he is finishing the phrase when the «أعد» plays
  let r = t.reply('أعِد');
  check('«قالوا أرجه وابعث» («وأخاه» left out): played', r.played, r);
  t.say(1.5);
  t.stop();
  t.hear('في المدائن حاشرين');
  r = t.reply('أعِد');
  check('a second «أعد» on the rest of the same breath: not played', !r.played && r.muted.startsWith('muted'), r);
  // the replay, 23:02 at 226–231 s: «قال فرعون آمنتم له قبل أن آذن لكم» → «أعد» while he goes on «إن هذا لمكر مكرتموه»
  // (al-Aʿraf's, followed nowhere) → «أعد» again 4.5 s later
  const b = session([26, 48]);
  b.say(5);
  b.stop();
  b.hear('قال فرعون آمنتم له قبل أن آذن لكم');
  b.say(1);
  r = b.reply('أعِد');
  b.say(2);
  b.stop();
  b.hear('إن هذا لمكر مكرتموه');
  const r2 = b.reply('أعِد');
  check('«قال فرعون آمنتم…» → «أعد»; «إن هذا لمكر مكرتموه» in the same breath: the second is not played (same breath)', r.played && !r2.played && r2.muted.startsWith('muted (same breath)'), { r, r2 });
  // …but when he reads on for long after the «أعد», the next one is his due
  const c = session([26, 48]);
  c.say(5);
  c.stop();
  c.hear('قال فرعون آمنتم له قبل أن آذن لكم');
  c.say(1);
  c.reply('أعِد');
  c.say(7);
  c.stop();
  c.hear('إن هذا لمكر مكرتموه في المدينة لتخرجوا منها أهلها');
  now += 31_000;
  r = c.reply('أعِد');
  check('…reading on for seven seconds past it: the next «أعد» is played', r.played, r);
  // he starts again two seconds later and leaves the word out again: that one is played
  now += 2000;
  t.read(4, 'قالوا أرجه وابعث في المدائن حاشرين');
  now += 31_000; // (past the repeat guard's window: the same remark with fewer than 3 new words)
  r = t.reply('أعِد');
  check('…the mistake made again after going back: played', r.played, r);
}
{
  // the 11-10 replay: 26:8–10 read right, «أن ائت» written with the hamza (Warsh's «ايت») → «أعد»; 26:43 «وعسيهم»
  const t = session([26, 9]);
  t.read(7, 'وإذ نادى ربك موسى أن ائت القوم الظالمين');
  t.read(2, 'قوم فرعون');
  const l9 = t.lines.find((l: any) => /نادى/.test(l.t));
  check('«ائت» is followed at «اِ۪يتِ»', l9?.w?.length >= 8 && l9.w.every((x: any) => x.ok), l9?.w?.filter((x: any) => !x.ok));
  let r = t.reply('أعِد');
  check('26:9 with «ائت» then «قوم فرعون»: «أعد» not played', !r.played && r.muted.startsWith('muted'), r);
  const u = session([26, 43]);
  u.read(9, 'فألقوا حبالهم وعسيهم وقالوا بعزة فرعون إنا لنحن الغالبون.');
  r = u.reply('أعِد');
  check('«وعسيهم» for «وعصيهم» (the letter\'s emphatic twin): not played (followed)', !r.played && r.muted.startsWith('muted (followed)'), r);
  const v = session([26, 43]);
  v.read(9, 'فألقوا حبالهم وعصيهم وقالوا بعزة فرعون إنا لنحن الغالبين.');
  r = v.reply('أعِد');
  check('«الغالبين» for «الغالبون»: played', r.played, r);
}
{
  // 22:52 at 207–267 s: «وأنت من الضالين» for «الكافرين» → «أعد»; «لماذا قلت؟» (the «أعد» lost; in the replay «لماذا قلت
  // آت؟») was answered «تكررت منك بعض الآيات…» / «تركت جزءاً من الآية»
  const t = session([26, 18]);
  t.read(8, 'وفعلت فعلتك التي فعلت وأنت من الضالين');
  const r = t.reply('أعِد');
  now += 4000;
  t.read(1.5, 'لماذا قلت آت؟');
  const why = t.events.find((e) => e.startsWith('why «أعد»'));
  const note = t.notes().find((x) => x.includes('يسأل القارئ عن سبب آخر')) ?? '';
  check('«لماذا قلت آت؟» right after a «أعد»: the facts are sent', r.played && !!why, { why });
  check('…what was heard, the mushaf there, and the first word not followed («الكافرين»)', note.includes('وأنت من الضالين') && n(note).includes('من الكافرين') && n(note.split('أول ما لم يُتابَع')[1] ?? '').slice(0, 60).includes('«الكافرين'), note.slice(0, 400));
  const u = session([26, 18]);
  u.read(8, 'وفعلت فعلتك التي فعلت وأنت من الضالين');
  u.reply('أعِد');
  now += 60_000;
  u.read(1.5, 'لماذا قلت ذلك');
  check('a bare why a minute later is not about the «أعد»', !u.events.some((e) => e.startsWith('why «أعد»')), {});
  const v = session([26, 18]);
  v.read(8, 'وفعلت فعلتك التي فعلت وأنت من الضالين');
  v.reply('أعِد');
  now += 3000;
  v.read(1.5, 'لم يتم شيء');
  check('«لم يتم شيء» is no why', !v.events.some((e) => e.startsWith('why «أعد»')), {});
  const w = session([26, 18]);
  w.read(8, 'وفعلت فعلتك التي فعلت وأنت من الضالين');
  w.reply('أعِد');
  now += 3000;
  w.read(2, 'لا، لكن ما الذي قرأته خطأ؟');
  check('«ما الذي قرأته خطأ؟» asks for the facts too', w.events.some((e) => e.startsWith('why «أعد»')), {});
}
{
  // 23:09 (three sessions): at 26:51 (26:50 just read), «اقرأ لي الآية التي تشبهها في سورة طه، وليس التي بعدها» → the
  // model named Taha 73 (72 the session before): the app plays 71, the counterpart of 26:50
  const t = session([26, 51]);
  t.read(5, 'اقرأ لي الآية التي تشبهها في سورة طه، وليس التي بعدها.');
  await t.s.onTools([{ id: '1', name: 'play_recitation', args: { surah: 20, from_ayah: 73, to_ayah: 73 } }]);
  const res = t.s.ws && (t as any);
  check('«التي تشبهها في سورة طه» at 26:51 → Taha 71 is played, not 73', t.played.length === 1 && / طه 71$/.test(t.played[0].replace(/\s+«.*$/, '')), { played: t.played, ev: t.events.filter((e) => e.startsWith('similar')) });
  check('…the event says how it was found', t.events.some((e) => e === 'similar 26:50 → 20:71 (by place)'), t.events.filter((e) => e.startsWith('similar')));
  void res;
  // mid-ayah: the ayah he is in; the model passing similar=true alone is enough
  const u = session([26, 51, 4]);
  u.read(3, 'هاتِ نظيرتها');
  await u.s.onTools([{ id: '2', name: 'play_recitation', args: { surah: 20, similar: true } }]);
  check('inside 26:51, similar=true → Taha 72', u.played.length === 1 && / طه 72$/.test(u.played[0].replace(/\s+«.*$/, '')), u.played);
  // 23:10:19: «اقرأ الآية في سورة طه التي فيها قالوا لا ضير»: the model passes the words with surah 20; they are 26:50's
  const v = session([26, 50, 5]);
  v.read(4, 'اقرأ الآيات في سورة طه التي فيها قالوا لا ضير.');
  await v.s.onTools([{ id: '3', name: 'play_recitation', args: { surah: 20, from_words: 'قالوا لا ضير' } }]);
  check('words of al-Shuʿaraʾ quoted for Taha → Taha 71, not 26:50 itself', v.played.length === 1 && / طه 71$/.test(v.played[0].replace(/\s+«.*$/, '')), v.played);
  // words that are in the surah named: played from there, as before
  const x = session([26, 50, 5]);
  x.read(4, 'اقرأ من قوله قالوا لن نؤثرك في سورة طه');
  await x.s.onTools([{ id: '4', name: 'play_recitation', args: { surah: 20, from_words: 'قالوا لن نؤثرك' } }]);
  check('words that are in the surah named play from there', x.played.length === 1 && /طه 71/.test(x.played[0]) && !x.events.some((e) => e.startsWith('similar')), x.played);
}
{
  // 23:14 at 56–60 s (and its replay): after «أعد» at 26:64, «فأتبعوهم مشرقين» (26:60, two words) → «أعد» again
  const t = session([26, 63]);
  t.read(10, text(26, 63));
  t.silent();
  t.read(3, text(26, 64));
  t.silent();
  t.read(2.5, 'فأتبعوهم مشرقين.');
  const p = t.s.tracker.position();
  check('«فأتبعوهم مشرقين» alone: he is back at 26:60 (two words, an ayah\'s beginning behind him)', p?.ayah.a === 61 && p.word === 0, p && { a: p.ayah.a, w: p.word });
  const r = t.reply('أعِد');
  check('…and a «أعد» on it is not played (short)', !r.played && r.muted.startsWith('muted (short)'), r);
}
{
  // 22:52 at 459 s: 26:35 «…في المدائن حاشرين», then 26:54 «إن هؤلاء لشرذمة قليلون», which follows 26:53 «…في المدائن
  // حاشرين»: a slide between two endings, followed in silence as a deliberate move
  const t = session([26, 35]);
  t.read(7, text(26, 34));
  t.silent();
  t.read(6, text(26, 35));
  t.silent();
  t.read(5, 'إن هؤلاء لشرذمة قليلون');
  const ev = t.events.filter((e) => /^(moved|skip) /.test(e));
  check('26:35 → 26:54 after the twin ending «في المدائن حاشرين»: a skip, not a move', ev.some((e) => e.startsWith('skip 26:35→26:54')) && !ev.some((e) => e.startsWith('moved')), ev);
  check('…and the teacher is told', t.notes().some((x) => /انتقل في سورة الشعراء من نحو الآية 35 إلى نحو الآية 54/.test(x)), t.notes().slice(-1)[0]?.slice(0, 160));
  // a real move: a finished ayah, then the beginning of another whose neighbour does not end like it
  const u = session([26, 35]);
  u.read(7, text(26, 34));
  u.silent();
  u.read(6, text(26, 35));
  u.silent();
  u.read(6, text(26, 61));
  const eu = u.events.filter((e) => /^(moved|skip) /.test(e));
  check('26:35 → 26:61 (no twin ending): a move, as before', eu.some((e) => e.startsWith('moved 26:35→26:61')), eu);
}
{
  // the replay of 23:16: 26:65, then 26:67 «إن في ذلك لآية» (26:66 «ثم أغرقنا الآخرين» left out); three unfollowed words
  // a minute before, the model silent since: the skip was «doubted» on them
  const t = session([26, 63]);
  t.read(10, text(26, 63));
  t.read(3, 'وازلفناثا كذا كذا');
  t.read(4, text(26, 64));
  t.read(5, text(26, 65));
  t.read(4, 'إن في ذلك لآية وما كان');
  const ev = t.events.filter((e) => /^skip/.test(e));
  check('26:66 left out: asked as a skip, not doubted on unfollowed words of three stretches before', ev.some((e) => e.startsWith('skip 26:65→26:67')) && !ev.some((e) => e.startsWith('skip doubted')), ev);
}
{
  // the tracker alone: the trail and since()
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 26, 63), false, mushaf.diffs);
  const m = t.mark();
  t.feed('فأوحينا إلى موسى أن اضرب بعصاك الحجر ');
  let r = t.since(m);
  check('since(): a word that fits nowhere breaks at the word due («البحر»)', r.broke && r.brk === 6, r);
  t.feed('أن اضرب بعصاك البحر فانفلق ');
  r = t.since(m);
  check('…going back and reading through it mends the break', r.broke && r.brk === -1 && r.pass >= 5, r);
}
{
  // 23:14 replayed, 26–31 s: after a «أعد» on 26:63, «…كالطود العظيم», then back to the ayah's middle «أن اضرب بعصاك الحجر»
  // (the slip itself: «الحجر» for «البحر»). Three words of four fit the slip's own ayah; the word loop alone took «أن»
  // to 26:67's «إن», and the «corrected» guard could not see him put it right in the same breath.
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 26, 60), false, mushaf.diffs);
  t.matched = 6;
  t.startAt(quran.find((x) => x.s === 26 && x.a === 63), 0);
  t.feed('فأوحينا إلى موسى أن اضرب بعصاك البحر فانفلق فكان كل فرق ');
  t.slipAt(t.at() - 4); // the «أعد»: back to «فانفلق»
  t.feed('كالطود العظيم ');
  t.feed('ان اضرب بعصاك الحجر ');
  const p = t.position();
  // (26:63: فأوحينا إلى موسى أن اضرب بعصاك | البحر: «البحر» is the word due)
  check('after «أعد», «أن اضرب بعصاك الحجر» is placed back at 26:63, «البحر» due, not at 26:67', p?.ayah.a === 63 && p.word === 6, p && `${p.ayah.s}:${p.ayah.a}:${p.word}`);
  // ...and with no «أعد» before it, three words of four behind are not enough to move him back
  const u = new PositionTracker();
  u.setRange(rangeFrom(quran, 26, 60), false, mushaf.diffs);
  u.matched = 6;
  u.startAt(quran.find((x) => x.s === 26 && x.a === 63), 0);
  u.feed('فأوحينا إلى موسى أن اضرب بعصاك البحر فانفلق فكان كل فرق كالطود العظيم ');
  u.feed('ان اضرب بعصاك الحجر ');
  const q = u.position();
  check('…no «أعد» before it: the rule of four words stands', !(q?.ayah.a === 63 && q.word === 6), q && `${q.ayah.s}:${q.ayah.a}:${q.word}`);
}
console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
