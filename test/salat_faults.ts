// Salat faults found by S1 (archive/campaign-2026-11-13/S1-skill-notes.md, «App faults» 1–4), through the real
// RecitationSession's handle():
// - «سبحان الله» in pieces («سبحان», then « الله»): the recorded word, not muted as «not a fath» on its first piece
//   (11-10 19:01: 34, 97, 142, 150 s), and not the model's own audio where «سبحان…» is near his place; «أعِ», «د» too;
// - an ayah holding «الله أكبر» (Warsh 9:73, 29:45, 40:9), recited outside salat: no salat; a takbir of his own: salat;
// - in salat, the prayer's own words («سمع الله لمن حمده، الله أكبر») do not place him at 2:215 (11-10 19:01, 129 s);
// - «ماذا بعد؟» asks the fath (11-09 23:10, 135 s).
// Build: client/node_modules/.bin/esbuild test/salat_faults.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/salat_faults.mjs
// Run:   node /tmp/hw/salat_faults.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const words = (s: number, a: number) => n(quran.find((x) => x.s === s && x.a === a).c).split(' ').filter(Boolean);

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

/** A session at S:A (8 words in, or `fed`), praying or not, with the real tracker; what it played, muted and was told. */
function session(S: number, A: number, praying: boolean, fed = 8) {
  const events: string[] = [], teacher: string[] = [], played: string[] = [], notes: string[] = [], faths: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {} } } as any, ev);
  s.ws = { readyState: 1, send: (m: string) => { try { const t = JSON.parse(m)?.realtimeInput?.text; if (t) notes.push(t); } catch {} } };
  s.ready = true;
  s.praying = praying;
  s.reciting = true;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.askFath = (why: string) => faths.push(why);
  s.play = () => !s.wordPlayed && played.push('audio');
  s.wordBufs = new Map([['aad', {}], ['subhan', {}]]);
  s.outCtx = { currentTime: 100, createBufferSource: () => ({ connect: () => ({ connect() {} }), start() {} }), createGain: () => ({ gain: {}, connect: () => ({ connect() {} }) }), destination: {} };
  s.sayWord = (x: string) => (s.wordBufs?.has(x) ? (played.push('word:' + x), true) : false);
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, S, A));
  s.tracker = t;
  if (fed) t.feed(words(S, A).slice(0, Math.min(fed, words(S, A).length - 1)).join(' ') + ' ');
  s.stretchFrom = t.mark();
  return { s, t, events, teacher, played, notes, faths };
}

let now = 1_000_000;
const realNow = Date.now;
Date.now = () => now;

// ── «سبحان الله» in pieces ──────────────────────────────────────────────
/** A slip, then the reply in `chunks`; what was played and muted. */
function reply(chunks: string[], { praying = true, S = 25, A = 17, slip = 'فيقول ااتم اضلل ', fed = 8 } = {}) {
  const x = session(S, A, praying, fed);
  now += 3000;
  x.s.handle({ serverContent: { inputTranscription: { text: slip } } });
  x.s.finishYou();
  x.s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
  for (const c of chunks) {
    x.s.handle({ serverContent: { outputTranscription: { text: c } } });
    x.s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
  }
  x.s.handle({ serverContent: { generationComplete: true } });
  return { teacher: x.teacher, played: x.played, muted: x.events.filter((e) => e.startsWith('muted')).map((e) => e.match(/\((.*?)\)/)?.[1] ?? 'muted') };
}

let r = reply(['سبحان الله']);
check('salat: «سبحان الله» in one piece: the recorded word', r.played.join() === 'word:subhan' && !r.muted.length, r);
r = reply(['سبحان', ' الله']);
check('salat: «سبحان», « الله»: the recorded word', r.played.join() === 'word:subhan' && !r.muted.length, r);
r = reply(['سب', 'حان الله']);
check('salat: «سب», «حان الله»: the recorded word', r.played.join() === 'word:subhan' && !r.muted.length, r);
r = reply(['سبحان', ' الله'], { S: 1, A: 4, slip: 'اياك نعبد واياك يا كنيسه ', fed: 0 });
check('salat at al-Fatiha (11-10 19:01, 34 s): «سبحان», « الله»: the recorded word, not «not a fath»', r.played.join() === 'word:subhan' && !r.muted.length, r);
r = reply(['سبحان ', 'الله'], { S: 111, A: 3, slip: 'سيصلي نارا ذات كذا ', fed: 0 });
check('salat at 111:3: «سبحان », «الله»: the recorded word', r.played.join() === 'word:subhan' && !r.muted.length, r);
r = reply(['سبحان', ' الله'], { S: 17, A: 1, slip: 'سبحان الذي اسري بعبده ليلا من المسجد الحرام الي المسجد الاقصا الذي باركنا حولها لنريه من ءاياتنا انه هو السميع البسير ', fed: 0 });
check('salat where «سبحان…» is near his place: the recorded word, not the model audio', r.played.join() === 'word:subhan' && !r.muted.length, r);
r = reply(['أعِ', 'د'], { praying: false });
check('outside salat: «أعِ», «د»: the recorded word', r.played.join() === 'word:aad' && !r.muted.length, r);
// (at 1:4: at 25:17, 25:18 «قالوا سبحانك…» is near, and a reply that starts it may be the fath)
r = reply(['سبحان'], { S: 1, A: 4, slip: 'اياك نعبد واياك يا كنيسه ', fed: 0 });
check('salat: «سبحان» alone, the whole reply: muted (not a fath)', !r.played.length && r.muted.join() === 'not a fath', r);
r = reply(['سبحان', 'ك ربنا'], { S: 1, A: 4, slip: 'اياك نعبد واياك يا كنيسه ', fed: 0 });
check('salat: «سبحانك ربنا» in pieces: muted (not a fath)', !r.played.length && r.muted.join() === 'not a fath', r);
r = reply(['تقبّل', ' الله']);
check('salat: another remark: muted (not a fath) on its first piece', !r.played.length && r.muted.join() === 'not a fath', r);

// ── «الله أكبر» inside an ayah, outside salat ─────────────────────────────
/** He recites S:A (from its start) outside salat in `pieces` stretches of `per` words; prayer events and notes. */
function recite(S: number, A: number, per: number, cutAt = -1) {
  const x = session(S, A, false, 0);
  const ws = words(S, A);
  const prev = quran.find((y) => y.s === S && y.a === A - 1);
  if (prev) x.t.setRange(rangeFrom(quran, S, A - 1));
  if (prev) {
    // the ayah before, read: his place is at S:A's first word
    now += 3000;
    x.s.handle({ serverContent: { inputTranscription: { text: words(S, A - 1).join(' ') + ' ' } } });
    x.s.finishYou();
  }
  for (let i = 0; i < ws.length; i += per) {
    now += 1500;
    x.s.handle({ serverContent: { inputTranscription: { text: ws.slice(i, i + per).join(' ') + ' ' } } });
    if (cutAt >= 0 && i + per === cutAt) x.s.finishYou(); // a cut (his breath) right before «الله أكبر»
  }
  x.s.finishYou();
  return { praying: x.s.praying, events: x.events.filter((e) => /prayer/.test(e)), told: x.notes.filter((t) => /تكبيرة/.test(t)).length };
}

for (const [S, A] of [[9, 73], [29, 45], [40, 9]]) {
  const ws = words(S, A);
  const k = ws.findIndex((w, i) => w === 'الله' && ws[i + 1] === 'اكبر');
  check(`Warsh ${S}:${A} holds «الله اكبر»`, k > 0, ws.slice(Math.max(0, k - 1), k + 3).join(' '));
  for (const per of [ws.length, 3, 2]) {
    const x = recite(S, A, per);
    check(`outside salat, ${S}:${A} recited in pieces of ${per}: no salat`, !x.praying && !x.events.length && !x.told, x);
  }
  // the stretch cut right before «الله أكبر», which then opens the next one
  const x = recite(S, A, k, k);
  check(`outside salat, ${S}:${A} with a cut right before «الله أكبر»: no salat`, !x.praying && !x.events.length, x);
}

/** A takbir of his own, as a stretch: at `S:A` (after reading `fed` words of it), or with no place at all. */
function takbir(S: number, A: number, fed: number, said = 'الله أكبر. ') {
  const x = session(S, A, false, fed);
  if (!fed) x.t.setRange([]);
  now += 3000;
  x.s.handle({ serverContent: { inputTranscription: { text: said } } });
  x.s.finishYou();
  return { praying: x.s.praying, events: x.events.filter((e) => /prayer|placed/.test(e)) };
}
let tk = takbir(25, 17, 0);
check('a takbir with no place: salat', tk.praying && tk.events.join() === 'prayer-on', tk);
tk = takbir(25, 17, 8);
check('a takbir while reciting 25:17: salat', tk.praying, tk);
tk = takbir(29, 40, 4);
check('a takbir while reciting 29:40 (29:45 «…الله اكبر…» in the range): salat', tk.praying, tk);
tk = takbir(29, 40, 4, 'الله اكبر الحمد لله رب العالمين ');
check('a takbir and al-Fatiha in one stretch, at 29:40: salat', tk.praying, tk);

// ── in salat, the prayer's own words are not placed (2:215) ───────────────
{
  const x = session(111, 5, true, 0);
  const placed: string[] = [];
  for (const st of ['حبل من مسد.', 'سمع الله لمن حمده، الله أكبر.', 'أعد.', 'الله', 'الله أكبر.', 'الله أكبر.', 'الحمد لله', 'بالعالمين', 'الرحمن الرحيم', 'مالك يوم الدين.']) {
    now += 4000;
    x.s.handle({ serverContent: { inputTranscription: { text: st + ' ' } } });
    x.s.finishYou();
  }
  placed.push(...x.events.filter((e) => e.startsWith('placed')));
  check('salat, 11-10 19:01 129 s: the rak‘a\'s words and al-Fatiha placed at 1:1, not 2:215', placed.join() === 'placed 1:1', placed);
  const at = x.t.current();
  check('…and he is followed in al-Fatiha', at?.s === 1 && at.a >= 3, at && `${at.s}:${at.a}`);
}
{
  // the takbir heading al-Fatiha in one stretch (not stripped: al-Fatiha's words outweigh it)
  const x = session(111, 5, true, 0);
  for (const st of ['حبل من مسد.', 'سمع الله لمن حمده', 'الله أكبر الحمد لله', 'رب العالمين', 'الرحمن الرحيم', 'مالك يوم الدين.']) {
    now += 4000;
    x.s.handle({ serverContent: { inputTranscription: { text: st + ' ' } } });
    x.s.finishYou();
  }
  const placed = x.events.filter((e) => e.startsWith('placed'));
  const at = x.t.current();
  check('salat: «الله أكبر الحمد لله» after the rak‘a: placed at 1:1, followed in al-Fatiha', placed.join() === 'placed 1:1' && at?.s === 1, { placed, at: at && `${at.s}:${at.a}` });
}
{
  // in salat, the ayah's own «الله أكبر» is still recitation: 29:45 followed through it
  const x = session(29, 45, true, 0);
  const ws = words(29, 45);
  const k = ws.findIndex((w, i) => w === 'الله' && ws[i + 1] === 'اكبر');
  for (const st of [ws.slice(0, k), ws.slice(k, k + 2), ws.slice(k + 2)]) {
    now += 1500;
    x.s.handle({ serverContent: { inputTranscription: { text: st.join(' ') + ' ' } } });
    x.s.finishYou();
  }
  check('salat, 29:45 with «الله أكبر» as its own stretch: followed to the ayah\'s end', x.t.at() >= ws.length && x.s.praying, { at: x.t.at(), of: ws.length });
}

// ── «ماذا بعد؟» asks the fath ──────────────────────────────────────────────
for (const [said, want] of [['ماذا بعد؟ ', true], ['وماذا بعدها؟ ', true], ['ما بعدها؟ ', true], ['افتح. ', true], ['ماذا أعيد؟ ', false]] as const) {
  const x = session(25, 17, false);
  now += 3000;
  x.s.handle({ serverContent: { inputTranscription: { text: said } } });
  check(`«${said.trim()}»: ${want ? 'the fath' : 'no fath'}`, (x.faths.length > 0) === want, x.faths);
}
{
  // 10:32 «فماذا بعد الحق الا الضلال» recited: no fath asked
  const x = session(10, 32, false, 0);
  x.t.setRange(rangeFrom(quran, 10, 31));
  now += 3000;
  x.s.handle({ serverContent: { inputTranscription: { text: words(10, 31).join(' ') + ' ' } } });
  x.s.finishYou();
  const ws = words(10, 32);
  const k = ws.indexOf('فماذا');
  now += 3000;
  x.s.handle({ serverContent: { inputTranscription: { text: ws.slice(k, k + 4).join(' ') + ' ' } } });
  check('10:32 «فماذا بعد الحق…» recited: no fath', k >= 0 && !x.faths.length, { k, faths: x.faths });
}

Date.now = realNow;
console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
