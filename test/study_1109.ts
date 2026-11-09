// Fixes of the 2026-11-09 recitation campaign (archive/campaign-2026-11-09/B-recitation-tests.md), through the real
// RecitationSession: its mic path (onMic: the segmenter's cuts, his voice counted) and handle() (the transcript).
// - a skipped ayah is trusted when his voice is all explained by the words followed (al-Kouchi skipping 36:5 was
//   «doubted» on the 4.9 s that 36:6's own words took), and doubted when a stretch of voice matched nothing (25:18
//   garbled, 11-05 17:51);
// - the isti'adha and the basmala are no ayah words: off the tracker, shown as said (the basmala as the riwaya prints
//   it), and the recitation they open keeps the short pauses (11-08 23:00 / 23:02);
// - a resume starts in recitation mode (the first stretch was cut as talk: 20–28 s).
// Build: client/node_modules/.bin/esbuild test/study_1109.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/s1109.mjs
// Run:   node /tmp/hw/s1109.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const load = (r: string) => JSON.parse(readFileSync(`client/public/riwayat/${r}/quran.json`, 'utf8'));
const warsh: any[] = load('warsh');
const hafs: any[] = load('hafs');
const words = (q: any[], s: number, a: number) => n(q.find((x) => x.s === s && x.a === a).c).split(' ').filter(Boolean);

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

/** A session with the mic: `voice(s)` streams that many seconds of voice then a pause (the segmenter cuts there),
 *  `hear` brings the stretch's transcript as Google does after a cut. */
function session(quran: any[], open?: [number, number], resume?: [number, number]) {
  const events: string[] = [], sent: any[] = [], lines: any[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onYou' ? (text: string, done: boolean, _m: string, w: any[]) => done && lines.push({ text, w }) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}),
  });
  const teacher: string[] = [];
  const s: any = new RecitationSession({ mushaf: { key: quran === warsh ? 'warsh' : 'hafs', quran, surahs: [], diffs: {} }, resume: resume && { riwaya: quran === warsh ? 'warsh' : 'hafs', s: resume[0], a: resume[1], w: 0, ago: 1 } } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send: (x: string) => sent.push(JSON.parse(x)), close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.outCtx = { currentTime: 100 };
  s.ev.onPosition = () => {};
  if (resume) s.resume();
  else if (open) {
    const t = new PositionTracker();
    t.setRange(rangeFrom(quran, open[0], open[1]), false, {});
    s.tracker = t;
  }
  s.closing = false;
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false; // the model answered at once: the turn is open again (no reopen timer in a test)
    s.onMic(f.slice());
  };
  const voice = (sec: number) => {
    for (let i = 0; i < sec * 10; i++) frame(loud);
    for (let i = 0; i < 6; i++) frame(new Float32Array(1600));
  };
  const hear = (text: string) => {
    now += 250;
    s.handle({ serverContent: { inputTranscription: { text } } });
  };
  const notes = () => sent.filter((m) => m.realtimeInput?.text).map((m) => m.realtimeInput.text as string);
  // the model's reply in chunks, as Google sends it (audio, then its transcript), then the generation's end
  const reply = (...chunks: string[]) => {
    for (const c of chunks) {
      s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
      s.handle({ serverContent: { outputTranscription: { text: c } } });
    }
    s.handle({ serverContent: { generationComplete: true } });
  };
  return { s, events, notes, voice, hear, lines, reply, teacher };
}

{
  // al-Kouchi from 36:1, 36:5 left out: 36:1–4 in one stretch, then 36:6's first words in a 4.9 s stretch
  const { s, events, notes, voice, hear } = session(warsh, undefined, [36, 1]);
  voice(18);
  hear([1, 2, 3, 4].flatMap((a) => words(warsh, 36, a)).join(' '));
  voice(4.5);
  hear(words(warsh, 36, 6).slice(0, 4).join(' '));
  const skip = events.find((e) => e.startsWith('skip 36:4'));
  const doubted = events.find((e) => e.startsWith('skip doubted'));
  check('36:5 left out, his voice all explained by his words: the skip asks for «أعد»', !!skip && !doubted && notes().some((x) => /قل له «أعِد» الآن/.test(x)), { skip, doubted });
  check('…and the stretch placed further on is recitation: the short pauses stay (it was «weak»: talk pauses)', s.reciting === true, { reciting: s.reciting });
}
{
  // the same jump just after a lost connection (11-09 campaign: al-Rahman, 23 s deaf, a reconnect, then 55:4 «left out»
  // and a false «أعد»): what he said into the dead link never came back as words, so the skip is only doubted
  const { s, events, notes, voice, hear } = session(warsh, undefined, [36, 1]);
  voice(18);
  hear([1, 2, 3, 4].flatMap((a) => words(warsh, 36, a)).join(' '));
  s.lostAt = now; // reconnect() → connectionLost()
  voice(4.5);
  hear(words(warsh, 36, 6).slice(0, 4).join(' '));
  const doubted = events.find((e) => e.startsWith('skip doubted'));
  check('36:5 «left out» right after a lost connection: doubted, no «أعد» asked', !!doubted && /connection lost/.test(doubted) && !notes().some((x) => /قل له «أعِد» الآن/.test(x)), { doubted });
}
{
  // 25:17 to its end; 25:18 said for 8 s and written as garbage; 25:19: the skip is doubted (his voice there is unexplained)
  const { events, notes, voice, hear } = session(warsh, undefined, [25, 17]);
  voice(6);
  hear(words(warsh, 25, 17).join(' '));
  voice(8);
  hear('تحتهم واباؤهم');
  voice(4);
  hear(words(warsh, 25, 19).slice(0, 6).join(' '));
  const doubted = events.find((e) => e.startsWith('skip doubted'));
  check('8 s of voice that matched nothing before the jump: a doubt, no «أعد» asked', !!doubted && !notes().some((x) => /قل له «أعِد» الآن/.test(x)), { doubted });
}
{
  // a stretch whose transcript holds only its end: the voice beyond its words could hold what was left out
  const { events, voice, hear } = session(warsh, undefined, [25, 17]);
  voice(6);
  hear(words(warsh, 25, 17).join(' '));
  voice(14);
  hear(words(warsh, 25, 19).slice(0, 6).join(' '));
  const doubted = events.find((e) => e.startsWith('skip doubted'));
  check('a 14 s stretch written as its last six words: a doubt', !!doubted, { doubted, ev: events.filter((e) => e.startsWith('skip')) });
}
{
  // the short 18:3 («ماكثين فيه أبدا») left out: the tracker calls it a move; no voice for it: asked as a skip
  const { events, notes, voice, hear } = session(warsh, undefined, [18, 1]);
  voice(12);
  hear([1, 2].flatMap((a) => words(warsh, 18, a)).join(' '));
  voice(3); // 18:4's six words at his pace (25 words in 12 s)
  hear(words(warsh, 18, 4).join(' '));
  const skip = events.find((e) => e.startsWith('skip 18:2'));
  check('a short ayah left out with no voice for it: a skip, «أعد» asked', !!skip && notes().some((x) => /قل له «أعِد» الآن/.test(x)), { ev: events.filter((e) => /skip|moved/.test(e)) });
}
{
  // the same, but a stretch of his voice came back with no words (Google lost 18:3): a move, followed silently
  const { events, notes, voice, hear } = session(warsh, undefined, [18, 1]);
  voice(12);
  hear([1, 2].flatMap((a) => words(warsh, 18, a)).join(' '));
  voice(3);
  voice(5);
  hear(words(warsh, 18, 4).join(' '));
  check('a short ayah the transcript lost (voice with no words): a move, no «أعد»', events.some((e) => e.startsWith('moved 18:2')) && !notes().some((x) => /قل له «أعِد» الآن/.test(x)), { ev: events.filter((e) => /skip|moved/.test(e)) });
}
{
  // 18:3 left out INSIDE one stretch («حسنا وينذر الذين قالوا»: 18:2's last word, then 18:4): the word loop jumped the
  // three words silently (11-09 campaign, al-Kouchi: never corrected, 0 of 3 runs); now reported like a placed stretch
  const at = (sec: number) => {
    const { events, notes, voice, hear } = session(warsh, undefined, [18, 1]);
    const two = [1, 2].flatMap((a) => words(warsh, 18, a));
    voice(11);
    hear(two.slice(0, -1).join(' '));
    voice(sec);
    hear([two.at(-1), ...words(warsh, 18, 4).slice(0, 3)].join(' '));
    return { ev: events.filter((e) => /skip|moved/.test(e)), asked: notes().some((x) => /قل له «أعِد» الآن/.test(x)) };
  };
  let r = at(2); // four words at his pace (about 0.45 s each)
  check('a short ayah left out inside a stretch, no voice for it: a skip, «أعد» asked', r.asked && r.ev.some((e) => e.startsWith('skip 18:2→18:4')), r);
  r = at(4); // voice for three more words: Google lost them
  check('…with voice for its words in that stretch: followed as a move, no «أعد»', !r.asked && r.ev.some((e) => e.startsWith('moved 18:2')), r);
  // a word or two matched ahead and back again is no skip: only a new place read on in order
  const { events, voice, hear } = session(warsh, undefined, [18, 1]);
  voice(11);
  hear([1, 2].flatMap((a) => words(warsh, 18, a)).slice(0, -1).join(' '));
  voice(3);
  hear(['حسنا', words(warsh, 18, 4)[0], ...words(warsh, 18, 3)].join(' '));
  check('…one word of 18:4, then 18:3 itself: no skip', !events.some((e) => /^(skip|moved) /.test(e)), { ev: events.filter((e) => /skip|moved/.test(e)) });
}
{
  // resumed at 26:2, he reads 26:1 again: the tracker comes back where it was, and it is still recitation
  const { s, hear } = session(warsh, undefined, [26, 2]);
  hear(words(warsh, 26, 1).join(' '));
  check('26:1 re-read after a resume at 26:2: recitation pauses kept', s.reciting === true && s.tracker.position()?.ayah.a === 2, { reciting: s.reciting });
}
{
  // a connection that acknowledges every turn and sends nothing else (11-09 campaign, 37 s): reconnected
  const { s, events, voice, hear } = session(warsh, undefined, [2, 1]);
  const why: string[] = [];
  s.reconnect = (w: string) => why.push(w);
  voice(4);
  hear(words(warsh, 2, 1).join(' '));
  for (let i = 0; i < 7 && !why.length; i++) {
    voice(3);
    s.handle({ voiceActivity: { type: 'ACTIVITY_END' } });
  }
  check('only turn acks for voiced stretches: reconnected once 15 s passed (any unheard cut from the third)', why.length === 1 && /no reply in \d+s with voice/.test(why[0]), { why, ev: events.filter((e) => /unheard/.test(e)) });
  // still deaf after the reconnect: not at the next cut (it reconnected 5 times in 17 s and ended the session), but after a
  // window of its own, and then in a new context
  s.resumeHandle = 'h';
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  s.ready = true;
  voice(3);
  s.handle({ voiceActivity: { type: 'ACTIVITY_END' } });
  check('…the next unheard cut does not reconnect again', why.length === 1, { why });
  for (let i = 0; i < 8 && why.length < 2; i++) {
    voice(3);
    s.handle({ voiceActivity: { type: 'ACTIVITY_END' } });
  }
  check('…a second time after its own 15 s and three cuts, in a new context', why.length === 2 && s.resumeHandle === null && /new context/.test(why[1]), { why, handle: s.resumeHandle });
}
{
  // the same with junk transcripts coming back (his quiet voice): the connection hears, no reconnect
  const { s, voice, hear } = session(warsh, undefined, [2, 1]);
  const why: string[] = [];
  s.reconnect = (w: string) => why.push(w);
  voice(4);
  hear(words(warsh, 2, 1).join(' '));
  for (let i = 0; i < 8; i++) {
    voice(3);
    hear(['troisième', 'posible', 'ही', 'mi'][i % 4]);
  }
  check('junk transcripts for 8 stretches: no reconnect (alive, the «unheard» ring instead)', why.length === 0 && s.cutsUnheard >= 5, { why, cutsUnheard: s.cutsUnheard });
}
{
  // a cold start: talk pauses, but the first stretch is cut at a dip after 6 s (not 20 s) while nothing has been heard
  const { s, events } = session(warsh);
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  let cutAt = 0;
  for (let f = 0; f < 250 && !cutAt; f++) {
    now += 100;
    s.closing = false;
    s.onMic((f % 40 >= 34 ? new Float32Array(1600) : loud).slice()); // 3.4 s of voice, 600 ms quiet (a talk pause is 1.3 s)
    if (events.some((e) => e.startsWith('cut '))) cutAt = f;
  }
  check('cold start: the first stretch cut at the first dip after 6 s', cutAt >= 60 && cutAt <= 125, { cutFrame: cutAt });
}
{
  // resumed: the first stretch is recitation (short pauses), not talk
  const { s } = session(warsh, undefined, [36, 1]);
  check('a resume starts in recitation mode', s.reciting === true, { reciting: s.reciting });
}
{
  // the isti'adha and the basmala before 36:1 (resumed there): followed from 36:1, written as said, not «الرحمن» elsewhere
  const { s, events, voice, hear, lines } = session(warsh, undefined, [36, 1]);
  voice(10);
  hear('أعوذ بالله من الشيطان الرجيم بسم الله الرحمن الرحيم ' + words(warsh, 36, 1).join(' '));
  voice(2);
  const p = s.tracker.position();
  check('after the opening, the tracker is past 36:1', p?.ayah.s === 36 && p.ayah.a === 2, { pos: p && `${p.ayah.s}:${p.ayah.a}:${p.word}`, ev: events.filter((e) => /skip|placed|moved/.test(e)) });
  const line = lines[0]?.w?.map((w: any) => w.t + (w.ok ? '' : '~')).join(' ') ?? '';
  check('his line: the isti\'adha, the basmala as Warsh prints it, then 36:1', line.startsWith('أعوذ بالله') && line.includes('بِسْمِ') && line.includes(warsh.find((x) => x.s === 36 && x.a === 1).t.split(' ')[0]) && !line.includes('~'), { line });
}
{
  // the basmala alone (11-08 23:02), with no place open: shown as the basmala, not placed at 27:30, reciting kept
  const { s, events, voice, hear, lines } = session(warsh);
  s.reciting = true;
  voice(4);
  hear('بسم الله الرحمن الرحيم.');
  voice(1);
  check('the basmala alone is not placed at 27:30', !events.some((e) => e.startsWith('placed')), { ev: events.filter((e) => e.startsWith('placed')) });
  check('the basmala alone keeps recitation pauses', s.reciting === true, { reciting: s.reciting });
  const line = lines[0]?.w?.map((w: any) => w.t + (w.ok ? '' : '~')).join(' ') ?? '';
  check('his line is the basmala, not «(تلاوة لم أتابعها)» nor 27:30', /بِسْمِ/.test(line) && !/٣٠|~/.test(line), { line });
}
{
  // Hafs counts the basmala as al-Fatiha's first ayah: there it is the mushaf's own words
  const { s, hear } = session(hafs, [1, 1]);
  hear('بسم الله الرحمن الرحيم الحمد لله رب العالمين');
  const p = s.tracker.position();
  check('Hafs al-Fatiha: the basmala is ayah 1 and followed', p?.ayah.a === 3 && p.word === 0 && s.tracker.hits.length === 8, { pos: p && `${p.ayah.a}:${p.word}`, hits: s.tracker.hits.length });
}
{
  // 2:255 (Warsh) as Google wrote al-Kouchi's stretches in the campaign (e-kou-002-254-skipw): half of them in Latin
  const { s, events, hear, lines } = session(warsh, undefined, [2, 255]);
  s.lastActiveAt = Date.now();
  for (const c of ['لا', 'ikraha fiddin', 'qad tabayyarar rusdu minal gha', 'فمن', 'بالطاغوت ويؤمن بالله فقد', 'istamsaka bil urwatil', 'wusqa lan fisama laha', "wallahu sami'un alim"]) {
    hear(c);
    s.finishYou();
  }
  const p = s.tracker.position();
  const got = new Set(s.tracker.hits);
  check('2:255 in Latin and Arabic chunks: followed to its end', p?.ayah.a === 256 && p.word === 0, { pos: p && `${p.ayah.a}:${p.word}`, ev: events.filter((e) => /unheard|skip/.test(e)) });
  check('…its words nearly all written (Latin ones too)', got.size >= 20, { hits: got.size, of: words(warsh, 2, 255).length, lines: lines.map((l) => l.w?.length ?? 0) });
  check('no «unheard» ring on Latin words', !events.some((e) => e.startsWith('unheard')), {});
}
{
  // the basmala in Latin before 36:1: the opening, then 36:1 followed
  const { s, hear, lines } = session(warsh, undefined, [36, 1]);
  hear('Bismillahirrahmanirrahim');
  s.finishYou();
  hear(words(warsh, 36, 1).join(' '));
  s.finishYou();
  const p = s.tracker.position();
  check('«Bismillahirrahmanirrahim» is the basmala; 36:1 followed after it', p?.ayah.a === 2 && /بِسْمِ/.test(lines[0]?.w?.map((w: any) => w.t).join(' ') ?? ''), { pos: p && `${p.ayah.a}:${p.word}`, line0: lines[0]?.w?.map((w: any) => w.t).join(' ') });
}
{
  // the basmala in two Latin chunks (11-08 23:00, his own audio): the opening, not «unheard»; junk letters stay unheard
  const { s, events, hear, lines } = session(warsh, undefined, [26, 1]);
  hear('Bismillah');
  hear('Rahmanir Rahim');
  s.finishYou();
  check('«Bismillah» + «Rahmanir Rahim»: the basmala, once', (lines[0]?.w ?? []).map((w: any) => w.t).join(' ').split('بِسْمِ').length === 2, { line: lines[0] });
  hear('الرحمن الرحیم'); // the basmala's tail in Arabic letters right after its Latin head: the opening still
  s.finishYou();
  check('…then «الرحمن الرحیم»: the basmala\'s tail, not «(تلاوة لم أتابعها)»', (lines[1]?.w ?? []).every((w: any) => w.ok) && s.tracker.hits.length === 0, { line: lines[1] });
  s.cutsUnheard = 3; // three stretches sent with no word back
  for (const j of ['Acha.', 'troisième', 'bilişim', 'posible']) hear(j);
  check('junk letters («troisième», «bilişim») follow nothing and leave «unheard» counting', s.tracker.hits.length === 0 && s.cutsUnheard === 3, { hits: s.tracker.hits.length, cutsUnheard: s.cutsUnheard, ev: events.filter((e) => /unheard/.test(e)) });
  hear(words(warsh, 26, 1).join(' '));
  check('…and Arabic words back clear it', s.cutsUnheard === 0, { cutsUnheard: s.cutsUnheard });
}
{
  // Latin that reads nowhere near (a wrong word, a stray letter): nothing followed, as before
  const { s, hear } = session(warsh, undefined, [36, 1]);
  hear('posible');
  hear('A');
  check('«posible», «A»: nothing followed', s.tracker.hits.length === 0, { hits: s.tracker.hits.length });
}
{
  // 11-08 23:04: his request, resumed at 26:2 in the mushaf mode: not followed, not written, his place kept
  const { s, hear, lines } = session(warsh, undefined, [26, 2]);
  const written: string[] = [];
  s.ev.onWords = (ws: any[]) => written.push(...ws.map((w) => `${w.id}:${w.k}`));
  hear('اقرا ثلاث ايات من سورة الشعراء.');
  s.finishYou();
  const p = s.tracker.position();
  check('«اقرأ ثلاث آيات من سورة الشعراء»: his place stays 26:2', p?.ayah.a === 2 && p.word === 0 && s.tracker.hits.length === 0, { pos: p && `${p.ayah.a}:${p.word}`, hits: s.tracker.hits.length });
  check('…nothing written on the page, and his line is talk', written.length === 0 && !lines[0]?.w, { written, line: lines[0] });
  hear(words(warsh, 26, 2).join(' '));
  const q = s.tracker.position();
  check('…then 26:2 recited is followed', q?.ayah.a === 3 && q.word === 0, { pos: q && `${q.ayah.a}:${q.word}` });
}
{
  // «اقرأ» is the mushaf's too: 96:1 recited is followed as before
  const { s, hear } = session(warsh, [96, 1]);
  hear('اقرأ باسم ربك الذي خلق');
  const p = s.tracker.position();
  check('96:1 «اقرأ باسم ربك الذي خلق» recited: followed', p?.ayah.a === 2 && p.word === 0, { pos: p && `${p.ayah.a}:${p.word}` });
}
{
  // an unasked fath whose first word arrives alone (11-09 campaign, 18:2 «أن لهم أجراً حسناً»): held, then not played
  const { s, events, hear, reply, teacher } = session(warsh, [18, 1]);
  s.wordBufs = new Map([['aad', {}]]);
  s.sayWord = () => true;
  s.startTurnAudio = () => {};
  hear(words(warsh, 18, 1).join(' ') + ' ' + words(warsh, 18, 2).slice(0, 8).join(' '));
  s.finishYou();
  reply('الذين', ' يعملون', ' الصالحات');
  check('a quote of his next words, word by word: not played (unasked fath)', teacher.length === 0 && events.some((e) => e.startsWith('muted (unasked fath)')), { teacher, ev: events.filter((e) => e.startsWith('muted')) });
  hear(words(warsh, 18, 2).slice(8, 12).join(' '));
  s.finishYou();
  reply('أن', ' لهم');
  check('a two-word quote to the generation end: not played', teacher.length === 0 && events.filter((e) => e.startsWith('muted (unasked fath)')).length === 2, { teacher });
  hear(words(warsh, 18, 2).slice(12).join(' '));
  s.finishYou();
  reply('أحسنت،', ' بارك الله فيك');
  check('«أحسنت، بارك الله فيك» after recitation: played', teacher.length === 1, { teacher });
  hear(words(warsh, 18, 3).join(' '));
  s.finishYou();
  reply('أعِد');
  check('«أعد» plays at once, never held', teacher.at(-1) === 'أعِد', { teacher });
}
{
  // a quote of his next words while the stretch it follows is still open (its transcript came after its cut)
  const { s, events, hear, reply, teacher } = session(warsh, [26, 1]);
  s.startTurnAudio = () => {};
  hear('بسم الله'); // a stretch of no recitation finished first: recitedLast is false
  s.finishYou();
  hear('تلك آيات الكتاب');
  reply('…الكتاب', ' المبين…');
  check('«…الكتاب المبين…» on the open stretch «تلك آيات الكتاب»: not played (unasked fath)', teacher.length === 0 && events.some((e) => e.startsWith('muted (unasked fath)')), { teacher, ev: events.filter((e) => e.startsWith('muted')) });
}
{
  // the model naming its silence (11-09 campaign: «<! السكوت» played on right recitation)
  const { s, hear, reply, teacher } = session(warsh, [18, 1]);
  s.startTurnAudio = () => {};
  hear(words(warsh, 18, 1).join(' '));
  s.finishYou();
  reply('<! السكوت');
  reply('<! السكوت هنا');
  reply('*صمت تام*');
  check('«<! السكوت», «<! السكوت هنا», «*صمت تام*»: none played', teacher.length === 0, { teacher });
}
{
  // the model's annotations spoken aloud (11-09 campaign: «🧠[ar]<already ar>وجعلنا الليل لباسا✨» played after 78:9)
  const { s, events, hear, reply, teacher } = session(warsh, [78, 1]);
  s.startTurnAudio = () => {};
  hear([6, 7, 8, 9].flatMap((a) => words(warsh, 78, a)).join(' '));
  s.finishYou();
  reply('🧠[ar]<already ar>وجعلنا ', 'الليل لباسا✨');
  reply('🧠[ِا۬لَارْضَ', ']...');
  check('«🧠[ar]… وجعلنا الليل لباسا✨», «🧠[ِا۬لَارْضَ]...»: not played (thinking)', teacher.length === 0 && events.filter((e) => e.startsWith('muted (thinking)')).length === 2, { teacher, ev: events.filter((e) => e.startsWith('muted')) });
  hear(words(warsh, 78, 10).join(' '));
  reply('The user stopped at "ويقيمون". ', 'I will remain silent.');
  check('its plan in English while he recites: not played (narration)', teacher.length === 0 && events.some((e) => e.startsWith('muted (narration)')), { teacher, ev: events.filter((e) => e.startsWith('muted')) });
  hear(words(warsh, 78, 11).join(' '));
  reply('ب');
  hear(words(warsh, 78, 12).join(' '));
  reply('ـ');
  check('«ب», «ـ» (no word), each after a stretch heard: not played', teacher.length === 0, { teacher });
}
{
  // his first sounds written as words before any recitation was followed (his 23:02 audio with the vocabulary: «قال»,
  // «قسيم» at 4–6 s, then «أعد»): not played; once a word of his is followed, a «أعد» on a stretch matching nothing plays
  const { s, events, hear, reply, teacher } = session(warsh, undefined, [26, 2]);
  s.startTurnAudio = () => {};
  hear('قال');
  reply('أعِد');
  check('«أعد» on «قال» before anything was followed: not played', teacher.length === 0 && events.some((e) => e.startsWith('muted (nothing followed yet)')), { teacher, ev: events.filter((e) => e.startsWith('muted')) });
  hear(words(warsh, 26, 2).join(' '));
  reply('');
  hear('الرحيم');
  reply('أعِد');
  check('…after his words were followed, «أعد» on «الرحيم» (nothing followed in it) plays', teacher.at(-1) === 'أعِد', { teacher, ev: events.filter((e) => e.startsWith('muted')) });
}
{
  // his 23:02 audio through the branch head: «قال», «وا» (answered: a muted «أعد»), then 26:1 read exact in the next
  // stretch, and «أعد» played («followed» failed on the «وا» of the stretch before, which the model had already answered)
  const { events, voice, hear, reply, teacher } = session(warsh, undefined, [26, 2]);
  voice(1);
  hear('قال');
  voice(1);
  hear('وا');
  reply('أعِد');
  voice(6);
  hear('تلك آيات الكتاب المبين');
  reply('أعِد');
  check('26:1 read exact after an answered stretch of noise: not played (followed)', teacher.length === 0 && events.some((e) => e.startsWith('muted (followed)')), { teacher, ev: events.filter((e) => e.startsWith('muted')) });
}
{
  // ...but a stretch not answered yet still counts: a wrong word in it keeps the «أعد» that comes after the next one
  const { voice, hear, reply, teacher } = session(warsh, undefined, [26, 1]);
  voice(3);
  hear('طسم تلك آيات الكتاب الحكيم');
  voice(4);
  hear(words(warsh, 26, 2).join(' '));
  reply('أعِد');
  check('«الحكيم» for «المبين» unanswered, then 26:2 right: the «أعد» plays', teacher.at(-1) === 'أعِد', { teacher });
}
{
  // the mushaf's next word behind an Urdu full stop (11-09 campaign: «۔۔۔ تَنظُرُونَ ۖ» played on «…وأنتم»)
  const { s, events, hear, reply, teacher } = session(warsh, [2, 47]);
  s.startTurnAudio = () => {};
  const ay = warsh.find((x) => x.s === 2 && n(x.c).startsWith('واذ فرقنا بكم البحر'));
  hear(n(ay.c).split(' ').slice(0, -1).join(' '));
  s.finishYou();
  reply('۔۔۔ تَنظُرُونَ ۖ');
  check('«۔۔۔ تَنظُرُونَ ۖ», his next word: not played (unasked fath)', teacher.length === 0 && events.some((e) => e.startsWith('muted (unasked fath)')), { teacher, ev: events.filter((e) => e.startsWith('muted')) });
}
console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
