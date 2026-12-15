// FE (2026-12-15): S1's SAFE bugs on the «أعِد»/fath path, each from the session's own words (archive/campaign-2026-12-15/
// S1.md §4, FE.md). Sessions of the owner's phone, Warsh, build index-CXqtzFCK (d5ee158).
//  #1  12-07 16:59, 126 s: a slip mid 33:17 into 33:9's look-alike ENDING: the «أعِد» named «بصيرا» (33:9), the fath gave it
//  #8  12-07 01:35, 17 s: a correction stated in words, unasked, after its «أعِد» was muted
//  #9  12-07 16:59, 199-201 s: «لماذا فتحت؟» (his «ما فتحت») sent as a why-«أعِد» note; a why-note's answer muted as «fath played»
//  #10 12-06 21:24, 79 s: «أعِد» on French talk to a companion (the second ear's reading has no Arabic letter)
//  #11 12-07 00:36, 20 s: the app's own «أعِد» coming back through the mic, written as his line «أعد.»
//  #15 12-07 16:55, 44 s and 49 s: «سکوت» (Persian kaf) spoken
// Build/run: scripts/run_tests.sh fe_1215
import { readFileSync } from 'node:fs';
import { RecitationSession, cleanSpoken } from '../client/src/live/session';
import { type Heard } from '../client/src/live/ear';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const mushaf = { key: 'warsh', quran: load('warsh', 'quran.json'), surahs: load('warsh', 'surahs.json'), diffs: load('warsh', 'diff.json'), toHafs: {} };
const ayah = (s: number, a: number) => mushaf.quran.find((x: any) => x.s === s && x.a === a);

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
let now = 1_000_000;
Date.now = () => now;

/** As test/fx1_ear_1205.ts: a session resumed at (s, a, w); read(sec, heard, …pieces); reply(…pieces) streams the
 *  model's words in those pieces. Also: his lines as written (onYou), and the notes sent. */
function session(at: [number, number, number?], withEar = false) {
  const events: string[] = [], teacher: string[] = [], lines: { text: string; done: boolean }[] = [], notes: string[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onEvent' ? (e: string) => events.push(e)
      : k === 'onTeacher' ? (t: string) => teacher.push(t)
      : k === 'onYou' ? (text: string, done: boolean) => lines.push({ text, done })
      : () => {},
  });
  let next: Heard | null = null;
  const ear = { feed() {}, cut: () => Promise.resolve(next), warm() {}, close() {} };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 }, ear: withEar ? ear : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send: (x: string) => { const o = JSON.parse(x); if (o.realtimeInput?.text) notes.push(o.realtimeInput.text); }, close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.playFath = () => {};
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
  const reply = async (...pieces: string[]) => {
    const p0 = events.filter((e) => e.startsWith('«أعِد» on')).length, m0 = events.filter((e) => e.startsWith('muted')).length, t0 = teacher.length;
    const playedAfter: boolean[] = [];
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    for (const p of pieces) {
      s.handle({ serverContent: { outputTranscription: { text: p } } });
      await tick();
      playedAfter.push(!!s.voiced);
    }
    now += 600;
    await tick();
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    await tick();
    return { redo: events.filter((e) => e.startsWith('«أعِد» on')).length > p0, said: teacher.length > t0, playedAfter, muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  return { s, events, read, silent, reply, teacher, lines, notes };
}

// ── #15 «سکوت» ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  check('#15 «سکوت» (Persian kaf U+06A9): nothing spoken', cleanSpoken('سکوت') === '', cleanSpoken('سکوت'));
  check('#15 «(سکوت تام)»: nothing spoken', cleanSpoken('(سکوت تام)') === '', cleanSpoken('(سکوت تام)'));
  check('#15 control: «سكوت» (Arabic kaf) still nothing', cleanSpoken('سكوت') === '', cleanSpoken('سكوت'));
  check('#15 control: «أعِد» kept', cleanSpoken('أعِد') === 'أعِد', cleanSpoken('أعِد'));
  check('#15 control: an answer with a Persian kaf in it kept', cleanSpoken('السکوت علامة الرضا') !== '', cleanSpoken('السکوت علامة الرضا'));
}

// ── #1 a slip into a look-alike ENDING behind ───────────────────────────────────────────────────────────────────────
{
  // the tracker alone, his words as Google wrote them (16:59, 101-126 s), the range opened at 33:9
  const t = new PositionTracker();
  t.setRange(rangeFrom(mushaf.quran, 33, 9), false, mushaf.diffs);
  t.matched = 6;
  t.startAt(ayah(33, 16), 0);
  const pos = () => { const p = t.position(); return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : ''; };
  let m: any;
  for (const x of ['لا يؤمنون إلا قليلا', 'قل من ذا الذي يعصمكم من', 'الله إن أراد بكم', 'وان أراد', 'ورحمة']) { t.cut(); m = t.mark(); t.feed(x + ' '); }
  check('#1 «…أو أراد بكم رحمة»: at 33:17 «ولا»', pos() === '33:17:15', pos());
  t.cut(); m = t.mark(); t.feed('وكان الله بما تعملون خبيرا. ');
  check('#1 «وكان الله بما تعملون خبيرا» mid 33:17: followed back to 33:9\'s ending, as before', pos() === '33:9:20', pos());
  const was = t.wentBackSince(m);
  check('#1 …noted as a going back that a «أعِد» may undo (wentBackSince)', was >= 0, was);
  t.undoBack();
  check('#1 …undone by the «أعِد»: his place is 33:17 «ولا» again', pos() === '33:17:15', pos());
  // controls: a deliberate return to an ayah's FIRST word stays a return (study_1119's 27:35 case), and the ending of
  // the ayah just before his (one behind) is no slide
  const u = new PositionTracker();
  u.setRange(rangeFrom(mushaf.quran, 33, 9), false, mushaf.diffs);
  u.matched = 6;
  u.startAt(ayah(33, 17), 15);
  u.cut(); m = u.mark(); u.feed('يا أيها الذين آمنوا اذكروا نعمة الله عليكم إذ جاءتكم جنود ');
  check('#1 control: a return to 33:9\'s first word from mid 33:17 is no slide (no undo)', u.wentBackSince(m) < 0, { pos: u.position()?.ayah.a, was: u.wentBackSince(m) });
}
{
  // the session: the «أعِد» names 33:17 and the fath he asks for gives «ولا يجدون…» (live: «بصيرا», 33:9)
  const x = session([33, 10, 7]); // (as live: «resumed 33:10 w7», the range from 33:5)
  x.s.tracker.startAt(ayah(33, 16), 0);
  for (const p of ['لا تمتعون إلا قليلا', 'قل من ذا الذي يعصمكم من', 'الله إن أراد بكم سوءا', 'أو أراد بكم رحمة']) { await x.read(3, null, p); x.silent(); }
  await x.read(3, null, 'وكان الله بما تعملون خبيرا.');
  const r = await x.reply('أعِد');
  const on = x.events.find((e) => e.startsWith('«أعِد» on')) ?? '';
  check('#1 the «أعِد» on «وكان الله بما تعملون خبيرا» plays', r.redo, { r, ev: x.events.slice(-6) });
  check('#1 …and names 33:17 «ولا يجدون…», not 33:9 «بصيرا»', on.includes('الآية 17') && on.includes('يَجِدُونَ') && x.events.some((e) => e === 'went back on a slip: his place stays 33:17'), on);
  await x.read(1, null, 'افتح');
  const f = x.events.find((e) => e.startsWith('fath? ')) ?? '';
  check('#1 …the fath he asks for gives «وَلَا يَجِدُونَ…»', f.includes('يَجِدُونَ') && !f.includes('بَصِير'), f);
}

// ── #8 a correction stated in words, unasked ────────────────────────────────────────────────────────────────────────
{
  const x = session([4, 168, 0], true);
  await x.read(4, { text: 'إن الذين كفروا وظلموا لم يكن الله ليغفر لهم', stretches: 1 }, 'إن الذين كفروا وظلموا لم يكن الله', 'غير الله');
  const a = await x.reply('أعِد');
  check('#8 its «أعِد» on 4:168 read right: muted (second ear: followed), as live', !a.redo && a.muted.startsWith('muted (second ear'), a);
  await x.read(1.5, null, 'نذهب اداه.');
  const b = await x.reply('لقد قلت "غير الله"، ', 'والصواب هو: "ليغفر لهم".');
  check('#8 «لقد قلت "غير الله"، والصواب هو: "ليغفر لهم"» next: not played (not even its first words)', !b.said && !b.playedAfter.some(Boolean) && b.muted.startsWith('muted (correction unasked)'), b);
}
{
  // he asked what he got wrong: the same words are his answer
  const x = session([4, 168, 0], true);
  await x.read(4, { text: 'إن الذين كفروا وظلموا لم يكن الله ليغفر لهم', stretches: 1 }, 'إن الذين كفروا وظلموا لم يكن الله', 'غير الله');
  await x.reply('أعِد');
  await x.read(1.5, null, 'هل أخطأت؟');
  const b = await x.reply('لقد قلت "غير الله"، ', 'والصواب هو: "ليغفر لهم".');
  check('#8 control: after «هل أخطأت؟» the correction in words plays', b.said && !b.muted, b);
}
{
  // a reply that only begins like one is held a moment, then played
  const x = session([4, 168, 0]);
  await x.read(3, null, 'إن الذين كفروا وظلموا لم يكن الله ليغفر لهم');
  x.silent();
  await x.read(1.5, null, 'هل تسمعني؟');
  const b = await x.reply('قلت ', 'إنك تسمعني؟ نعم، أسمعك.');
  check('#8 control: «قلت إنك تسمعني؟ نعم، أسمعك.» plays', b.said && !b.muted, b);
}

// ── #9 why-notes and the fath ──────────────────────────────────────────────────────────────────────────────────────
{
  const x = session([33, 17, 0]);
  await x.read(3, null, 'قل من ذا الذي ينصركم من الله');
  const a = await x.reply('أعِد');
  check('#9 setup: a played «أعِد»', a.redo, a);
  x.s.fathClipEnd = now - 500; // (a fath clip just ended)
  await x.read(1, null, 'لماذا فتحت؟');
  x.silent();
  check('#9 «لماذا فتحت؟» (his «ما فتحت») 2 s later: no why-«أعِد» note', !x.events.some((e) => e.startsWith('why «أعد»')), x.events.slice(-4));
}
{
  const x = session([33, 17, 0]);
  await x.read(3, null, 'قل من ذا الذي ينصركم من الله');
  await x.reply('أعِد');
  x.s.fathClipEnd = now - 500; // (a fath clip just ended)
  await x.read(1, null, 'لماذا؟');
  check('#9 control: «لماذا؟» right after a fath clip: the why-note goes', x.events.some((e) => e.startsWith('why «أعد»')), x.events.slice(-4));
  const b = await x.reply('قلت "ينصركم"، والصواب "يعصمكم".');
  check('#9 …and its answer, within 4 s of the fath clip, is played (not «fath played»)', b.said && !b.muted, b);
}
{
  // control: with no why-note, the model's words just after a fath clip stay muted
  const x = session([33, 17, 0]);
  await x.read(3, null, 'قل من ذا الذي يعصمكم من الله');
  x.silent();
  x.s.fathClipEnd = now - 500;
  const b = await x.reply('وَلَا يَجِدُونَ لَهُم');
  check('#9 control: its own words right after a fath clip: muted (fath played)', !b.said && b.muted.startsWith('muted (fath played)'), b);
}

// ── #10 «أعِد» on talk in another language ──────────────────────────────────────────────────────────────────────────
{
  const x = session([2, 123, 0], true);
  x.s.everFollowed = true; // (he had recited earlier in that session: 2:1 on, then 2:123)
  await x.read(4, { text: 'intéressant. Si je peux me permettre de dire que la vérité telle quelle ne va pas produire', stretches: 1 }, 'قدير');
  const a = await x.reply('أعِد');
  check('#10 «أعِد» on «قدير» where the second ear wrote French: not played', !a.redo && a.muted.startsWith('muted (talk (second ear: another language))'), a);
  const y = session([2, 123, 0], true);
  await y.read(4, { text: 'واتقوا يوما لا تجزي نفس عن نفس شيئا ولا يقبل منها عدل ولا تنفعها شفاعة ولا هم يعلمون', stretches: 1 }, 'واتقوا يوما لا تجزي نفس عن نفس شيئا ولا يقبل منها عدل ولا تنفعها شفاعة ولا هم يعلمون');
  const b = await y.reply('أعِد');
  check('#10 control: an Arabic reading the ear finds wrong («يعلمون» for «ينصرون»): played', b.redo, { b, ev: y.events.filter((e) => e.startsWith('second ear')) });
}

// ── RV 12-15 #3: a stretch the first hearing followed, written in Latin letters by the second ear, keeps its «أعِد» ──
{
  const x = session([2, 123, 0], true);
  x.s.everFollowed = true;
  await x.read(4, { text: 'wattaqu yawman la tajzi nafsun an nafsin shay an wa la yuqbalu minha adlun wa la tanfa uha shafa atun wa la hum ya lamun', stretches: 1 },
    'واتقوا يوما لا تجزي نفس عن نفس شيئا ولا يقبل منها عدل ولا تنفعها شفاعة ولا هم يعلمون');
  const a = await x.reply('أعِد');
  check('RV#3 «أعِد» on a stretch followed as recitation, the ear writing it in Latin letters: played', a.redo && !String(a.muted).includes('another language'), a);
}

// ── RV 12-15 #5: the FE hold, when the first streamed piece is «لقد» alone ───────────────────────────────────────────
{
  const x = session([4, 168, 0], true);
  await x.read(4, { text: 'إن الذين كفروا وظلموا لم يكن الله ليغفر لهم', stretches: 1 }, 'إن الذين كفروا وظلموا لم يكن الله', 'غير الله');
  await x.reply('أعِد');
  await x.read(1.5, null, 'نذهب اداه.');
  const b = await x.reply('لقد ', 'قلت "غير الله"، ', 'والصواب هو: "ليغفر لهم".');
  check('RV#5 «لقد» | «قلت…» | «والصواب…»: not played (not even «لقد»)', !b.said && !b.playedAfter.some(Boolean) && String(b.muted).startsWith('muted (correction unasked)'), b);
}
{
  const x = session([4, 168, 0]);
  await x.read(3, null, 'إن الذين كفروا وظلموا لم يكن الله ليغفر لهم');
  x.silent();
  await x.read(1.5, null, 'هل تسمعني؟');
  const b = await x.reply('لقد ', 'سمعتك جيدا.');
  check('RV#5 control: «لقد» | «سمعتك جيدا.» plays (held one piece only)', b.said && !b.muted, b);
}

// ── #11 the app's «أعِد» coming back as his line ────────────────────────────────────────────────────────────────────
{
  const x = session([89, 18, 0]);
  await x.read(3, null, 'كلا بل لا تكرمون اليتيم ولا تحاضون');
  const a = await x.reply('أعِد');
  check('#11 setup: a played «أعِد»', a.redo, a);
  await x.read(0.6, null, 'أعد.');
  await x.read(2, null, 'ولا تحضون على طعام المسكين');
  check('#11 «أعد.» heard a moment after the app\'s own: not written as his line', !x.lines.some((l) => /^أعد/.test(l.text)), x.lines);
  now += 10_000;
  await x.read(0.8, null, 'أعد');
  check('#11 control: his own «أعد» 10 s later is written', x.lines.some((l) => /^أعد/.test(l.text)), x.lines.slice(-2));
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
