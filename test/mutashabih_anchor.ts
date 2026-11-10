// A slip into a similar ayah of another surah does not move his place (session 2026-11-10 12:41, the owner on the laptop,
// Warsh; archive/campaign-2026-11-10/R2-mutashabih.md). The place was opened at 26:69 on his word; he read 26:69, then
// «إذ جاء ربه بقلب سليم» (al-Ṣāffāt 84) where 26:70 «إذ قال لأبيه وقومه ما تعبدون» is due. The app placed him at 37:84
// (four words followed: «not confirmed»), told the teacher so, and for a minute judged by al-Ṣāffāt: a false «أعِد» on
// 26:70 read right (37:85 has «ماذا تعبدون»), which made him say «ماذا», and two fath of 37:86. Through the real
// RecitationSession (its mic path, handle() and tool calls), with the transcripts Google gave:
// - the slip is not placed: his place stays, the «أعِد» and the fath come from it, and he is followed there again;
// - a move is still followed: to a place that does not read like his, or into the similar passage once he reads on there;
// - the model opening the similar place unannounced is refused as a slip (announced: opened);
// - the passage taken up again from its first ayah and left at the same word, in one piece, is followed back there;
// - a place opened again holds the ayat just behind it, and «افتح» right after it is the recording's.
// Build: client/node_modules/.bin/esbuild test/mutashabih_anchor.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/muta.mjs
// Run:   node /tmp/hw/muta.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { twinSlip, twinWording } from '../client/src/live/similar';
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
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')), arrayBuffer: async () => new ArrayBuffer(8) } : { ok: false, status: 404 };
};
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);
const text = (s: number, a: number) => n(ayah(s, a).c);

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

/** A session started cold: `tool` is a call of the model's, `read(sec, …pieces)` a stretch said, cut, and its transcript
 *  back (one call a piece, as Google sends them), `reply` the model's answer, `silent` a generation with none.
 *  `withEar`: a second ear whose reading of the next stretch is set with `ear(text, stretches)`. */
function session(withEar = false) {
  const events: string[] = [], sent: any[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}),
  });
  let heard: { text: string; stretches: number } | null = null;
  const fake = { feed() {}, warm() {}, rest() {}, close() {}, cut: () => Promise.resolve(heard) };
  const s: any = new RecitationSession({ mushaf, ear: withEar ? fake : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send: (x: string) => sent.push(JSON.parse(x)), close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.playFath = () => {}; // the words asked are in the «fath?» event; the recording itself is fath.ts's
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
  const stop = () => {
    for (let i = 0; i < 6; i++) frame(new Float32Array(1600));
  };
  const hear = (...pieces: string[]) => {
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p } } });
    }
  };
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
  const silent = () => s.handle({ serverContent: { generationComplete: true } });
  /** `end`: the tool's turn ends silent (false: the model's reply to the tool's answer follows, as `reply`). */
  const tool = async (name: string, args: Record<string, unknown>, end = true) => {
    const k = sent.length;
    s.handle({ toolCall: { functionCalls: [{ id: String(k), name, args }] } });
    for (let i = 0; i < 200 && !sent.slice(k).some((x) => x.toolResponse); i++) await new Promise((r) => setTimeout(r, 2));
    const r = sent.slice(k).find((x) => x.toolResponse)?.toolResponse.functionResponses[0].response ?? {};
    if (end) s.handle({ serverContent: { generationComplete: true } });
    return String(r.result ?? r.error ?? '');
  };
  const notes = () => sent.filter((m) => m.realtimeInput?.text).map((m) => m.realtimeInput.text as string);
  const fath = () => events.filter((e) => e.startsWith('fath?')).at(-1) ?? '';
  const at = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : null;
  };
  const redo = () => events.filter((e) => e.startsWith('«أعِد» on')).at(-1) ?? '';
  const ear = (text: string, stretches = 1) => (heard = { text, stretches });
  return { s, events, notes, read, hear, say, stop, reply, silent, tool, fath, at, redo, teacher, ear };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const has = (events: string[], start: string) => events.filter((e) => e.startsWith(start));

// ── the rule itself, on the mushaf (similar.ts twinSlip) ──
{
  const due = ayah(26, 70), done = ayah(26, 69);
  check('37:84 «إذ جاء ربه بقلب سليم» after 26:69: the ayah before the twin of 26:70 → a slip', twinSlip(quran, due, done, ayah(37, 84)) === 'before', twinSlip(quran, due, done, ayah(37, 84)));
  check('37:85 «إذ قال لأبيه وقومه ماذا تعبدون»: the twin of 26:70 itself → a slip', twinSlip(quran, due, done, ayah(37, 85)) === 'instead', twinSlip(quran, due, done, ayah(37, 85)));
  check('37:83 «وإن من شيعته لإبراهيم», the head of that passage: a move', twinSlip(quran, due, done, ayah(37, 83)) === null, twinSlip(quran, due, done, ayah(37, 83)));
  check('18:60 «وإذ قال موسى لفتاه…»: a move', twinSlip(quran, due, done, ayah(18, 60)) === null, twinSlip(quran, due, done, ayah(18, 60)));
  // what follows the twin of the ayah he just finished: after al-Naḥl 23 «…أن الله يعلم ما يسرون وما يعلنون…» he goes on
  // with what follows al-Baqara 76 «أولا يعلمون أن الله يعلم ما يسرون وما يعلنون» (the ayat by their words, Warsh's count)
  const by = (s: number, starts: string) => quran.find((x) => x.s === s && n(x.c).startsWith(n(starts)));
  const nahl = by(16, 'لا جرم ان الله يعلم ما يسرون وما يعلنون'), baqara = by(2, 'اولا يعلمون ان الله يعلم ما يسرون وما يعلنون');
  const after = nahl && baqara && twinSlip(quran, quran[quran.indexOf(nahl) + 1], nahl, quran[quran.indexOf(baqara) + 1]);
  check('the ayah after al-Baqara «أولا يعلمون أن الله يعلم ما يسرون وما يعلنون», after al-Naḥl «لا جرم أن الله يعلم ما يسرون…» → a slip', after === 'after', { after, nahl: nahl?.a, baqara: baqara?.a });
  // a short ayah inside many long ones is no twin: nothing reads like al-Fatiha's «الرحمن الرحيم» for this rule
  check('2:162 («…هو الرحمن الرحيم» ends the ayah before) is no slip from al-Fatiha', twinSlip(quran, ayah(1, 2), ayah(1, 1), ayah(2, 162)) === null && twinSlip(quran, ayah(1, 2), ayah(1, 1), ayah(2, 163)) === null, [ayah(2, 162).c.slice(-30)]);
}

// ── 12:41 as it happened: 26 s open_mushaf 26:69; 58–61 s 26:69; 61–66 s the slip; 66–71 s 26:70 right; 71–74 s 26:71 ──
{
  const t = session();
  const ref = await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  check('open_mushaf 26:69 gives the text from 26:69 (the teacher\'s reference is not widened)', ref.includes('[26:69]') && !ref.includes('[26:68]'), ref.slice(0, 0));
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  check('26:69 read: followed, his place is 26:70', t.at() === '26:70:0', t.at());
  const notes0 = t.notes().length;
  t.read(5, 'إذ جاء ربه بقلب سليم');
  check('«إذ جاء ربه بقلب سليم» (37:84) is not placed', has(t.events, 'placed').length === 0, has(t.events, 'placed'));
  check('…it is kept as a slip into the similar passage', has(t.events, 'slip 37:84').length === 1 && /before the twin of 26:70, his place\): not placed/.test(has(t.events, 'slip 37:84')[0]), has(t.events, 'slip'));
  check('…his place stays in al-Shuʿaraʾ 70 (its «إذ» said)', t.at() === '26:70:1' && t.s.tracker.ayat[0].s === 26, t.at());
  check('…and the teacher is told nothing (no «يقرأ الآن من سورة الصافات»)', t.notes().length === notes0, t.notes().slice(notes0).map((x: string) => x.slice(0, 60)));
  const r = t.reply('أعِد');
  check('the teacher\'s «أعِد» on the slip is played', r.played && !r.muted, r);
  check('…and falls on 26:70: «قال لأبيه وقومه ما», not on al-Ṣāffāt', /سورة الشعراء، الآية 70/.test(t.redo()) && n(t.redo()).includes(n('قال لأبيه وقومه')), t.redo());
  const p = t.s.place();
  check('…the place kept for the next session is 26:70', p?.s === 26 && p.a === 70, p);
  // he puts it right himself, as he did: 26:70, then the head of 26:71
  t.read(5, 'إذ قال لأبيه وقومه ما تعبدون');
  check('26:70 read right is followed at 26:70', t.at() === '26:71:0', t.at());
  const r2 = t.reply('أعِد');
  check('a «أعِد» on 26:70 read right (the false one of 72 s) is not played', !r2.played && /^muted/.test(r2.muted), r2);
  t.read(3, 'قالوا نعبد أصناما');
  t.silent();
  check('«قالوا نعبد أصناما» is followed at 26:71', t.at() === '26:71:3', t.at());
  // 82–103 s: 26:69 again, then «افتح» (113 s: the app played al-Ṣāffāt 86 «أئفكا آلهة دون الله تريدون», twice)
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  t.read(1, 'افتح.');
  check('«افتح» after 26:69 read again → the fath is 26:70 «إذ قال لأبيه وقومه ما تعبدون»', n(t.fath()).includes(text(26, 70)) && !/تريدون/.test(n(t.fath())), t.fath());
}
{
  // the teacher silent on the slip, and its «أعِد» only after he has put it right himself (the lag of 72 s): not played
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  t.read(5, 'إذ جاء ربه بقلب سليم');
  t.silent();
  t.read(5, 'إذ قال لأبيه وقومه ما تعبدون');
  const r = t.reply('أعِد');
  check('a late «أعِد» after he put the slip right himself is not played (corrected)', !r.played && /corrected|followed/.test(r.muted), r);
  check('…his place: after 26:70', t.at() === '26:71:0', t.at());
}
{
  // the slip's transcript in pieces, as some live runs gave it («إذ جاء» | «ربه بقلب سليم»)
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  t.read(5, 'إذ جاء ', 'ربه بقلب ', 'سليم.');
  check('in pieces too: not placed, his place stays 26:70', has(t.events, 'placed').length === 0 && t.at()?.startsWith('26:70'), { placed: has(t.events, 'placed'), at: t.at() });
}

// ── a move is still followed ──
{
  // a finished ayah, then the start of an ayah elsewhere that does not read like his place: a deliberate move
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  t.read(8, text(18, 60));
  check('26:69, then 18:60 «وإذ قال موسى لفتاه…»: placed there (a move across surahs is followed)', has(t.events, 'placed 18:60').length === 1 && t.s.tracker.current()?.s === 18, { ev: has(t.events, 'placed'), at: t.at() });
  check('…and the teacher gets that place\'s text', t.notes().some((x: string) => x.includes('يقرأ الآن من سورة') && x.includes('[18:60]')), t.notes().length);
  t.read(8, text(18, 61));
  t.silent();
  check('…he is followed there', t.at() === '18:62:0', t.at());
}
{
  // the slip, and he reads on in al-Ṣāffāt (37:86, 37:87: nothing of them reads in al-Shuʿaraʾ): a move after all
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  t.read(5, 'إذ جاء ربه بقلب سليم');
  t.reply('أعِد');
  check('the slip first: not placed', has(t.events, 'placed').length === 0, has(t.events, 'placed'));
  t.read(6, text(37, 86));
  const placed = has(t.events, 'placed');
  check('…then 37:86 «أئفكا آلهة دون الله تريدون» in a later stretch: he read on there → placed in al-Ṣāffāt', placed.length === 1 && /^placed 37:8[46]/.test(placed[0]) && has(t.events, 'read on at 37:').length === 1, { placed, readOn: has(t.events, 'read on') });
  t.read(5, text(37, 87));
  t.silent();
  check('…and followed there (37:87 read → 37:88)', t.at() === '37:88:0', t.at());
}
{
  // nothing of his followed at the opened place yet (it was a guess): the similar passage is where he is → placed
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  t.read(5, 'إذ جاء ربه بقلب سليم');
  check('the place opened but nothing read there: «إذ جاء ربه بقلب سليم» is placed at 37:84', has(t.events, 'placed 37:84').length === 1, { ev: [...has(t.events, 'placed'), ...has(t.events, 'slip')], at: t.at() });
}

// ── the model opens the similar place itself, unannounced ──
{
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  t.read(5, 'إذ قال لأبيه وقومه ما تعبدون');
  t.silent();
  t.read(6, 'قالوا نعبد أصناما فنظل لها عاكفين');
  t.silent();
  // 183–192 s: back to 26:69 and the same slip, the transcript in one piece (as the session got it)
  t.read(8, 'واتل عليهم نبأ إبراهيم إذ جاء ربه بقلب سليم.');
  check('26:69 again and the slip in one piece: followed back to 26:70 (its «إذ» said)', t.at() === '26:70:1', t.at());
  let res = await t.tool('open_mushaf', { surah: 37, ayah: 84 }, false);
  check('open_mushaf 37:84 unannounced → not opened, «أعِد» asked', /لم يُفتح/.test(res) && /أعِد/.test(res) && t.s.tracker.ayat[0].s === 26 && has(t.events, 'slip 37:84').some((e) => e.endsWith('not opened')), { res: res.slice(0, 90), ev: has(t.events, 'slip') });
  res = await t.tool('open_mushaf', { surah: 37, ayah: 83 }, false);
  check('…nor 37:83, the ayah before the one he read (the model names the passage\'s head)', /لم يُفتح/.test(res) && t.s.tracker.ayat[0].s === 26, res.slice(0, 60));
  const r = t.reply('أعِد'); // the model's answer to the refusal
  check('the «أعِد» is played and falls on 26:70 «قال لأبيه وقومه ما» (the session\'s fell on 26:72)', r.played && /سورة الشعراء، الآية 70/.test(t.redo()), t.redo());
  t.read(1, 'افتح');
  check('…«افتح» → «قال لأبيه وقومه ما تعبدون» (26:70), not 26:72 «قال هل يسمعونكم إذ تدعون»', n(t.fath()).includes(n('قال لأبيه وقومه ما تعبدون')) && !/يسمعونكم/.test(n(t.fath())), t.fath());
  now += 30_000; // (past the hold after «أعِد»: this call is judged by the similar-passage rule alone)
  res = await t.tool('open_mushaf', { surah: 37, ayah: 84, announced: true });
  check('announced=true (he said he reads al-Ṣāffāt): opened', res.includes('[37:84]') && t.s.tracker.current()?.s === 37, res.slice(0, 40));
}
{
  // …but a place he asked for in words is opened, though the model leaves `announced` out (as it did at 26 s and 136 s)
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  t.read(3, 'سأقرأ من سورة الصافات');
  const res = await t.tool('open_mushaf', { surah: 37, ayah: 84 });
  check('he asked for al-Ṣāffāt in words, the model calls open_mushaf 37:84 with no `announced`: opened', res.includes('[37:84]') && t.s.tracker.current()?.s === 37, res.slice(0, 60));
}
{
  // a place that does not read like his: the model's unannounced open_mushaf is a move, as before
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 69 });
  t.read(3, 'واتل عليهم نبأ إبراهيم.');
  t.silent();
  t.read(5, 'إذ قال لأبيه وقومه ما تعبدون');
  t.silent();
  const res = await t.tool('open_mushaf', { surah: 18, ayah: 60 });
  check('open_mushaf 18:60 unannounced (no similar passage): opened', res.includes('[18:60]') && t.s.tracker.current()?.s === 18, res.slice(0, 40));
}

// ── a place opened again: the ayat just behind it are in the range, and «افتح» there is the recording's ──
{
  const t = session();
  await t.tool('open_mushaf', { surah: 26, ayah: 70 }); // 136 s: «عد إلى الموضع من سورة الشعراء»
  check('open_mushaf 26:70: his place is 26:70', t.at() === '26:70:0', t.at());
  t.read(1, 'افتح.');
  check('«افتح» right after it → the app\'s fath (the recording) of 26:70, not the teacher\'s own voice', n(t.fath()).includes(text(26, 70)), t.fath());
  t.read(8, 'واتل عليهم نبأ إبراهيم إذ قال لأبيه وقومه ما تعبدون');
  t.silent();
  check('he takes it up from 26:69, the ayah before the opened one: followed (26:69–70 → 26:71)', t.at() === '26:71:0' && t.s.tracker.hits.length >= 10, { at: t.at(), hits: t.s.tracker.hits.length });
  t.read(6, 'قالوا نعبد أصناما فنظل لها عاكفين');
  t.silent();
  t.read(8, 'واتل عليهم نبأ إبراهيم إذ جاء ربه بقلب سليم.');
  const r = t.reply('أعِد');
  check('…then 26:69 again and the slip: «أعِد» played, on 26:70', r.played && /سورة الشعراء، الآية 70/.test(t.redo()), t.redo());
  const p = t.s.place();
  check('…the next session starts at 26:70 (the session kept 26:72)', p?.s === 26 && p.a === 70, p);
}

// ── the similar ayah's own word, written by the first hearing, is not made good by the second ear ──
// (the replays of 12:41: «…وقومه ماذا تعبدون», al-Ṣāffāt 85's wording, said for 26:70 «…وقومه ما تعبدون» at 74 and 86 s; the
// second ear, given «واتل عليهم نبأ إبراهيم» again as its lead, wrote «ما تعبدون», and the «أعِد» was dropped)
{
  const due = ayah(26, 70);
  check('twinWording: «ماذا» after «وقومه» at 26:70 is al-Ṣāffāt 85\'s wording', twinWording(quran, due, 'وقومه', 'ماذا')?.s === 37 && twinWording(quran, due, 'وقومه', 'ماذا')?.a === 85, twinWording(quran, due, 'وقومه', 'ماذا')?.a);
  check('twinWording: a garbled word there («مذا») is no ayah\'s wording', twinWording(quran, due, 'وقومه', 'مذا') === null, null);
  check('twinWording: nor the ayah\'s own word', twinWording(quran, due, 'وقومه', 'ما') === null, null);
  const mk = async (first: string, second: string) => {
    const t = session(true);
    await t.tool('open_mushaf', { surah: 26, ayah: 69 });
    t.ear('واتل عليهم نبا ابراهيم');
    t.read(3, 'واتل عليهم نبأ إبراهيم.');
    await tick();
    t.silent();
    t.ear(`واتل عليهم نبا ابراهيم ${second}`, 2);
    t.read(5, first);
    await tick();
    const r = t.reply('أعِد');
    return { r, ear: t.events.filter((e) => e.startsWith('second ear')).at(-1) ?? '' };
  };
  let x = await mk('إذ قال لأبيه وقومه ماذا تعبدون', 'اذ قال لابيه وقومه ما تعبدون');
  check('«ماذا تعبدون» in the first hearing, «ما تعبدون» in the second: the «أعِد» is played', x.r.played && !x.r.muted && /wording of 37:85/.test(x.ear), x);
  x = await mk('إذ قال لأبيه وقومه مذا تعبدون', 'اذ قال لابيه وقومه ما تعبدون');
  check('a garbled word in the first hearing, the ayah read right in the second: not played, as before', !x.r.played && /second ear: followed/.test(x.r.muted), x);
  x = await mk('إذ قال لأبيه وقومه ما تعبدون', 'اذ قال لابيه وقومه ما تعبدون');
  check('26:70 read right in both: not played', !x.r.played && /^muted/.test(x.r.muted), x);
}

// ── the tracker alone: the head of a stretch read from an ayah's first word behind him, the rest nowhere ──
{
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 26, 69), false, mushaf.diffs);
  t.matched = 6;
  t.feed(`${text(26, 69)} ${text(26, 70)} ${text(26, 71)} `);
  const at0 = t.position();
  t.feed('واتل عليهم نبا ابراهيم اذ جاء ربه بقلب سليم ');
  const p = t.position();
  check('tracker: from 26:72, «واتل عليهم نبأ إبراهيم إذ جاء ربه بقلب سليم» → back at 26:70 after «إذ»', at0?.ayah.a === 72 && p?.ayah.a === 70 && p.word === 1, p && { a: p.ayah.a, w: p.word });
  // a stretch whose head is NOT an ayah's beginning behind him is left where he is (no go-back on a few stray words)
  const u = new PositionTracker();
  u.setRange(rangeFrom(quran, 26, 69), false, mushaf.diffs);
  u.matched = 6;
  u.feed(`${text(26, 69)} ${text(26, 70)} ${text(26, 71)} ${text(26, 72)} ${text(26, 73)} `);
  u.feed('عليهم نبا ابراهيم اذ جاء ربه بقلب سليم ');
  const q = u.position();
  check('tracker: the same words without the ayah\'s first word are not taken back', q?.ayah.a !== 70, q && { a: q.ayah.a, w: q.word });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
