// The owner's mushaf-mode sessions of 2026-11-17 → 11-21 (archive/campaign-2026-11-21/F-known-issues.md): what went wrong
// in them, each case as the session's own transcript wrote it, against the mushaf of the place (Warsh). The verdict on
// each «أعد» was made on the audio (Whisper with word times and the Muaalem phoneme model beside Gemini's transcripts).
// Also here: what the 11-21 live runs of that audio showed (§7, §8, §17–22), HANDOFF's open bugs (§6, §15), and the
// salat word on the page (§12).
// Build: client/node_modules/.bin/esbuild test/study_1119.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/s1119.mjs
// Run:   node /tmp/hw/s1119.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession, cleanSpoken, numberSaid } from '../client/src/live/session';
import { secondOpinion } from '../client/src/live/ear';
import { PositionTracker, rangeFrom, spokenForm } from '../client/src/live/reference';
import { systemInstruction } from '../client/src/live/prompt';
import { riwayaOf } from '../client/src/live/riwayat';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const diffs = load('warsh', 'diff.json');
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

/** A tracker on the range from `open`, his place at (s, a, word). */
function tracker(open: [number, number], at?: [number, number, number]) {
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, open[0], open[1]), false, diffs);
  t.matched = 6; // his place is known
  if (at) t.startAt(ayah(at[0], at[1]), at[2]);
  return t;
}

/** The session as a reply comes: the tracker opened at `open`, placed at (s, a, w); the stretch before cut and its
 *  words heard, then the stretch itself cut and heard; the teacher says `said`. Each cut is the session's own (onMic):
 *  the marks whole (with the trail, which the tolerance rules count by), the tracker told (cut(): the next word heard
 *  opens a stretch), the cut kept. Until the second review of 11-21 this helper built `stretchMark` without `trail`
 *  and never cut, so the salat guard and the rules for a stretch's first and last word were tested on other semantics
 *  than the session's (review R2, S4). The words come in through the session, as Google's transcript does.
 *  `dip`: the stretch's own cut fell inside continuous speech, his voice back at once (what the session tells the
 *  tracker from the mic, HEAD_DIP_MS: only then is a last word cut short read). Without it: he stopped there. */
function reply(said: string, stretch: string, opts: { open: [number, number]; at?: [number, number, number]; before?: string; praying?: boolean; mode?: 'mushaf'; dip?: boolean }) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs: [], diffs }, mode: opts.mode } as any, ev);
  s.ws = { readyState: 1, send: () => {} };
  s.ready = true;
  s.everFollowed = true;
  s.praying = !!opts.praying;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  const t = tracker(opts.open, opts.at);
  s.tracker = t;
  s.lastCut = t.mark();
  const cut = (dip: boolean) => {
    t.cut();
    t.dip = dip;
    s.stretchMark = { ...t.mark(), reached: t.reached };
    s.stretchFrom = s.lastCut;
    s.lastCut = t.mark();
    s.cuts = [...s.cuts.slice(-9), { m: s.lastCut, at: Date.now(), began: Date.now(), of: t.ayat, said: '' }];
  };
  const hear = (text: string) => s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
  if (opts.before) {
    cut(true);
    hear(opts.before);
  }
  cut(!!opts.dip);
  hear(stretch);
  s.heardWords = Math.max(s.heardWords, 4); // (the «nothing heard» and «repeat» rules are not what these cases test)
  s.handle({ serverContent: { outputTranscription: { text: said } } });
  s.handle({ serverContent: { generationComplete: true } });
  return { played: teacher.length > 0, muted: events.find((e) => e.startsWith('muted')) ?? '', teacher };
}

/** A session on the mushaf page with his place known (words followed), its events, the notes sent to the teacher and
 *  what the page was told. hear(): a transcript chunk as Google sends it; cut(): the app's cut. */
function page(open: [number, number], at: [number, number, number], screen: 'mushaf' | 'talk' = 'mushaf') {
  const mode = screen === 'mushaf' ? 'mushaf' : undefined;
  const events: string[] = [], teacher: string[] = [], sent: string[] = [], places: string[] = [], expected: (string | null)[] = [], misses: (string | null)[] = [];
  const written = new Set<string>(); // the page's writing: «s:a:k» of each printed word written
  const word = (w: { id: number; k: number } | null) => w && `${quran.find((x) => x.id === w.id).s}:${quran.find((x) => x.id === w.id).a}:${w.k}`;
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onEvent' ? (e: string) => events.push(e)
      : k === 'onTeacher' ? (t: string) => teacher.push(t)
      : k === 'onPlace' ? (w: { id: number; k: number }) => places.push(`${quran.find((x) => x.id === w.id).s}:${quran.find((x) => x.id === w.id).a}`)
      : k === 'onExpected' ? (w: { id: number; k: number } | null) => expected.push(word(w))
      : k === 'onMiss' ? (w: { id: number; k: number } | null) => misses.push(word(w))
      : k === 'onWords' ? (ws: { id: number; k: number }[], undo: boolean) => ws.forEach((w) => (undo ? written.delete(word(w)!) : written.add(word(w)!)))
      : () => {},
  });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs: load('warsh', 'surahs.json'), diffs, toHafs: {} }, mode } as any, ev);
  s.ws = { readyState: 1, send: (x: string) => { const o = JSON.parse(x); if (o.realtimeInput?.text) sent.push(o.realtimeInput.text); if (o.toolResponse) sent.push(JSON.stringify(o.toolResponse)); } };
  s.ready = true;
  s.everFollowed = true;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.tracker = tracker(open, at);
  s.current = { s: at[0], a: at[1] };
  s.lastCut = s.tracker.mark();
  const hear = (text: string) => s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
  const cut = (dip = false) => { // (dip: this cut fell inside continuous speech, see reply())
    s.tracker.cut();
    s.tracker.dip = dip;
    s.stretchMark = { ...s.tracker.mark(), reached: s.tracker.reached };
    s.stretchFrom = s.lastCut;
    s.lastCut = s.tracker.mark();
    s.cuts = [...s.cuts.slice(-9), { m: s.lastCut, at: Date.now(), began: Date.now(), of: s.tracker.ayat, said: '' }];
    s.finishYou();
  };
  const say = (text: string) => {
    s.handle({ serverContent: { outputTranscription: { text } } });
    s.handle({ serverContent: { generationComplete: true } });
  };
  const pos = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
  };
  const idOf = (su: number, a: number) => ayah(su, a).id;
  const tool = (name: string, args: Record<string, unknown>) => s.onTools([{ id: 't' + sent.length, name, args }]);
  return { s, events, teacher, sent, places, expected, misses, written, hear, cut, say, pos, idOf, tool };
}

// ── 1. The vocative «يا», one word with the word it calls ─────────────────────────────────────────────────────────
// 11-19 21:08, 969 s and 999 s: 27:10 read right twice after a «أعد»; both times «second ear: … not right (not read:
// «يَٰمُوس۪ىٰ»)» and the «أعد» played. The ear had written «يا موسى لا تخف إني لا يخاف لدي».
{
  check('spokenForm «يَٰمُوس۪ىٰ» = «ياموسي»', spokenForm('يَٰمُوس۪ىٰ') === 'ياموسي', spokenForm('يَٰمُوس۪ىٰ'));
  check('spokenForm «وَيَٰقَوْمِ» = «وياقوم»', spokenForm('وَيَٰقَوْمِ') === 'وياقوم', spokenForm('وَيَٰقَوْمِ'));
  check('spokenForm «هَٰذَا» still «هذا»', spokenForm('هَٰذَا') === 'هذا', spokenForm('هَٰذَا'));
  let t = tracker([27, 7], [27, 10, 7]);
  let m = t.mark();
  t.feed('ولى مدبرا ولم يعقب يا موسى لا تخف إني لا يخاف لدي المرسلون ');
  let r = t.since(m);
  check('27:10 «…يا موسى لا تخف…»: every word followed, each as the mushaf has it', t.matched - m.matched === t.seen - m.seen && t.exact - m.exact === t.seen - m.seen && r.brk < 0 && !r.broke, { seen: t.seen - m.seen, exact: t.exact - m.exact, r });
  check('…and counted as 12 words («يا موسى» one)', t.seen - m.seen === 12, t.seen - m.seen);
  t = tracker([27, 7], [27, 10, 11]);
  m = t.mark();
  t.feed('ولم يعقب يا ');
  t.feed('موسى لا تخف ');
  check('«يا» ending a chunk waits for its word in the next one', t.since(m).brk < 0 && t.position()?.word === 14, { pos: t.position()?.word, r: t.since(m) });
  // the second ear's own reading of 999 s, from his place when that audio began (27:10, «يَٰمُوس۪ىٰ»)
  t = tracker([27, 7], [27, 10, 11]);
  m = t.mark();
  t.feed('يا موسى لا تخف إني لا يخاف لدي ');
  const o = secondOpinion(t.ayat, diffs, m.at, 'يا موسى لا تخف إني لا يخاف لدي', t.heardSince(m));
  check('the second ear on «يا موسى لا تخف إني لا يخاف لدي» (999 s): right', o.right, o);
  let rep = reply('أعِد', 'يا موسى لا تخف إني لا يخاف لدي', { open: [27, 7], at: [27, 10, 11], mode: 'mushaf' });
  check('«أعد» on it: not played', !rep.played && rep.muted.startsWith('muted'), rep);
  // his real slip of 931 s, al-Qasas's wording for 27:10: still corrected
  rep = reply('أعِد', 'يا موسى لا تخف إنك من الآمنين', { open: [27, 7], at: [27, 10, 11], mode: 'mushaf' });
  check('«يا موسى لا تخف إنك من الآمنين» (28:31 said for 27:10): played', rep.played && !rep.muted, rep);
  t = tracker([27, 27], [27, 29, 0]);
  m = t.mark();
  t.feed('قالت يا أيها الملأ إني ألقي إلي كتاب كريم ');
  check('27:29 «قالت يا أيها الملأ…»: all followed as printed', t.exact - m.exact === t.seen - m.seen && t.seen - m.seen === 8, { seen: t.seen - m.seen, exact: t.exact - m.exact });
  // talk is not joined: no word of the range is «ياشيخ»
  t = tracker([27, 7], [27, 10, 11]);
  m = t.mark();
  t.feed('يا شيخ ما الخطأ ');
  check('«يا شيخ» stays two words (no such word in the range)', t.seen - m.seen === 4, t.seen - m.seen);
  // every vocative word of every riwaya, as a transcript writes it («يا» apart), is followed as the mushaf has it
  for (const k of ['warsh', 'qaloon', 'hafs', 'shouba', 'doori', 'soosi', 'bazzi', 'qumbul']) {
    const q: any[] = k === 'warsh' ? quran : load(k, 'quran.json');
    let words = 0;
    const bad: string[] = [];
    for (const x of q) {
      if (!/(^|\s)[وف]?[ً-ْ]*يَ?ٰ/.test(x.t)) continue;
      const tr = new PositionTracker();
      tr.setRange([x]);
      // the transcript: each word as Google writes it (the spoken form, else c), the vocative's «يا» apart
      const printed = x.t.split(/\s+/).filter((w: string) => /[ء-يٱ-ۓ]/.test(w));
      const cs = n(x.c).split(' ').filter((w: string) => /[ء-ي]/.test(w));
      if (printed.length !== cs.length) continue; // (a word that normalizes to two: not what is tested here)
      let voc = 0;
      const said = printed.map((p: string, i: number) => {
        const w = spokenForm(p) ?? cs[i];
        const mm = /^([وف][ً-ْ]*)?يَ?ٰ/.test(p) ? w.match(/^([وف]?يا)(.+)$/) : null;
        if (mm) voc++;
        return mm ? `${mm[1]} ${mm[2]}` : w;
      });
      words += voc;
      const m0 = tr.mark();
      tr.feed(said.join(' ') + ' ');
      if (tr.exact - m0.exact !== tr.seen - m0.seen || tr.progress() !== 1) bad.push(`${x.s}:${x.a}`);
    }
    check(`${k}: the ${words} words with «يا» joined, heard with «يا» apart: their ayat followed exact`, words >= 340 && bad.length === 0, { words, bad: bad.slice(0, 5), n: bad.length });
  }
}

// ── 2. A stretch cut inside a word ────────────────────────────────────────────────────────────────────────────────
// 11-19 21:08, 183 s: «إني أخاف عليكم عذاب يوم عظيم» in one breath (Muaalem: «…ءَخَاافُعَلَيكُمعابَيَومِن…»), cut at a
// dip after «عليكـ»; both hearings wrote «إني أخاف عليك», «أعد» played. 22:13, 14 s: «ويكشف السوء | ويجعل|كم خلفاء».
// Each of these cuts fell inside one breath, his voice back in the next frame (`dip`): since the second review of 11-21
// (M3) the word is read only then; the same words before a real pause are in test/review2_fixes.ts (played).
{
  let rep = reply('أعِد', 'إني أخاف عليك', { open: [26, 128], at: [26, 134, 0], before: 'وجنات وعيون', mode: 'mushaf', dip: true });
  check('«إني أخاف عليك» ending a stretch at «عليكم» (183 s): not played', !rep.played && rep.muted.startsWith('muted (breath)'), rep);
  rep = reply('أعِد', 'إني أخاف عليك عذاب يوم عظيم', { open: [26, 128], at: [26, 134, 0], before: 'وجنات وعيون', mode: 'mushaf' });
  check('«عليك» for «عليكم» inside a stretch (words after it): played', rep.played && !rep.muted, rep);
  rep = reply('أعِد', 'ويجعل', { open: [27, 60], at: [27, 64, 6], before: 'السوء', mode: 'mushaf', dip: true });
  check('«السوء | ويجعل» ending at «ويجعلكم» (22:13, 14 s): not played', !rep.played && rep.muted.startsWith('muted'), rep);
  rep = reply('أعِد', 'وجعل', { open: [27, 60], at: [27, 64, 6], before: 'السوء', mode: 'mushaf' });
  check('«وجعل» for «ويجعلكم» (not its head): played', rep.played && !rep.muted, rep);
  // «أمن يجيب المضـ | ـطر إذا دعاه» (22:11, 45 s): the head ends a stretch, the tail opens the next
  let t = tracker([27, 60], [27, 64, 0]);
  let m = t.mark();
  t.feed('أمن يجيب المض ');
  check('«المض» ending a stretch reaches «المضطر»', t.position()?.word === 3, t.position());
  t.dip = true;
  t.cut();
  t.feed('طر إذا دعاه ويكشف السوء ');
  let r = t.since(m);
  check('…and «طر» opening the next one is its tail, not a word: nothing broke', r.brk < 0 && !r.broke && t.position()?.word === 7, { r, pos: t.position()?.word });
  // two letters of four, the cut at a stop's closure: «…ما خلق لكم رب | كم من أزواجكم» (the 11-21 live runs of his 21:08
  // audio, 386 s: «…لكم رب» from both hearings in all six, the teacher's «أعد» at that cut in three, played)
  const lut = 'أتأتون الذكران من العالمين وتذرون ما خلق لكم رب';
  rep = reply('أعِد', lut, { open: [26, 160], at: [26, 165, 0], mode: 'mushaf', dip: true });
  check('«…ما خلق لكم رب» ending a stretch at «ربكم» (386 s): not played', !rep.played && rep.muted.startsWith('muted'), rep);
  rep = reply('أعِد', lut + ' من أزواجكم', { open: [26, 160], at: [26, 165, 0], mode: 'mushaf' });
  check('«رب» for «ربكم» inside a stretch (words after it): played', rep.played && !rep.muted, rep);
  rep = reply('أعِد', 'ارجع إليهم فلنأتينهم بجنود لا قبل له', { open: [27, 32], at: [27, 38, 0], mode: 'mushaf' });
  check('«له» for «لهم» ending a stretch (what is missing begins with no stop): played', rep.played && !rep.muted, rep);
  for (const next of ['كم من أزواجكم بل أنتم قوم عادون', 'وكن من أزواجكم بل أنتم قوم عادون']) {
    t = tracker([26, 160], [26, 165, 0]);
    m = t.mark();
    t.feed(lut + ' ');
    t.dip = true;
    t.cut();
    t.feed(next + ' ');
    r = t.since(m);
    check(`…then «${next.split(' ')[0]} من أزواجكم…» opening the next stretch: the word's tail, nothing broke`, r.brk < 0 && !r.broke && t.position()?.ayah.a === 167, { r, pos: t.position()?.ayah.a });
  }
  t = tracker([26, 160], [26, 165, 0]);
  m = t.mark();
  t.feed(lut + ' ');
  t.dip = true;
  t.cut();
  t.feed('في أزواجكم بل أنتم قوم عادون ');
  check('…a word said for the next one («في» for «من») is not that tail', t.since(m).brk >= 0, t.since(m));
  t = tracker([26, 160], [26, 165, 0]);
  m = t.mark();
  t.feed(lut + ' ');
  t.dip = true;
  const o2 = secondOpinion(t.ayat, diffs, m.at, lut, t.heardSince(m), { dip: true });
  check('the second ear on «…ما خلق لكم رب»: right', o2.right, o2);
  // a word after it in the same stretch (no cut between): it was not the cut's doing
  t = tracker([27, 32], [27, 33, 0]);
  m = t.mark();
  t.feed('قال ');
  t.feed('نحن أولو قوة ');
  r = t.since(m);
  check('«قال» for «قالوا» with words after it in the same stretch: not read', r.brk >= 0, r);
  // the second ear's reading may end at the same cut
  t = tracker([26, 128], [26, 134, 0]);
  m = t.mark();
  t.feed('وجنات وعيون ');
  t.cut();
  t.feed('إني أخاف عليك ');
  t.dip = true;
  const o = secondOpinion(t.ayat, diffs, m.at, 'وجنات وعيون إني أخاف عليك', t.heardSince(m), { dip: true });
  check('the second ear on «وجنات وعيون إني أخاف عليك»: right', o.right, o);
}

// ── 3. The second ear's window opens inside a word ────────────────────────────────────────────────────────────────
// 11-19 21:08, 410 s: «…مما | يعملون | فنجيناه وأهله» read right (Muaalem: «مِممممَاايَعمَلُۥۥنَفَنَججَينَااهُوَءَهلَهُۥۥ»); the
// first hearing wrote «يعملون», «آتيناه وأهله»; the ear «ما يعملون فنجيناه واهله»: «not read: «يَعْمَلُونَ»», «أعد» played.
{
  const first = (at: [number, number, number], stretches: string[]) => {
    const t = tracker([26, 160], at);
    const m = t.mark();
    for (const x of stretches) {
      t.feed(x + ' ');
      t.cut();
    }
    return { t, m, first: t.heardSince(m) };
  };
  let x = first([26, 169, 4], ['يعملون', 'آتيناه وأهله']);
  let o = secondOpinion(x.t.ayat, diffs, x.m.at, 'ما يعملون فنجيناه واهله', x.first);
  check('«ما يعملون فنجيناه واهله», the «ما» of «مما» before his place (410 s): right', o.right, o);
  // a first word both hearings wrote was said: not left out
  x = first([26, 169, 4], ['ما يعملون', 'آتيناه وأهله']);
  o = secondOpinion(x.t.ayat, diffs, x.m.at, 'ما يعملون فنجيناه واهله', x.first);
  check('…not when the first hearing wrote that word too', !o.right, o);
  // a long first word that fits nowhere is no fragment (969 s: both hearings wrote «واللام» for «وَلّ۪ىٰ»)
  const y = tracker([27, 7], [27, 10, 7]);
  const my = y.mark();
  y.feed('مدبرا ولم يعقب يا موسى لا تخف ');
  o = secondOpinion(y.ayat, diffs, my.at, 'واللام مدبرا ولم يعقب يا موسى لا تخف', y.heardSince(my));
  check('«واللام مدبرا ولم يعقب…» (a whole word that fits nowhere): not vouched for', !o.right, o);
  // a real word left out after the fragment is still seen
  x = first([26, 169, 4], ['يعملون', 'وأهله أجمعين']);
  o = secondOpinion(x.t.ayat, diffs, x.m.at, 'ما يعملون واهله اجمعين', x.first);
  check('«ما يعملون وأهله أجمعين» («فنجيناه» left out): not right', !o.right, o);
}

// ── 4. The opening letters ────────────────────────────────────────────────────────────────────────────────────────
// 11-19 21:08, 733 s: al-Naml's «طس» said right, written «طسم ، تلك آيات القرآن وكتاب مبين.» and by the second ear
// «ط س م تلك آيات القرآن وكتاب مبين»: «أعد» played.
// Since the second review of 11-21 (M3) this false «أعد» is played again: «طسم» said in al-Naml is the known slip of
// 27:1 and both hearings write it as they wrote his «طس», so the rule that took it as read also took the slip as read
// (reference.ts OPENINGS_VOUCH, false until the owner decides; test/review2_fixes.ts M3b). The words after it are
// followed at their place; the «أعد» is about «طس».
{
  let rep = reply('أعِد', 'طسم ، تلك آيات القرآن وكتاب مبين.', { open: [27, 1], at: [27, 1, 0], mode: 'mushaf' });
  check('27:1 heard as «طسم ، تلك آيات القرآن وكتاب مبين»: the teacher\'s «أعد» is played again (733 s comes back)', rep.played && !rep.muted, rep);
  const t = tracker([27, 1], [27, 1, 0]);
  const m = t.mark();
  t.feed('ط س م تلك آيات القرآن وكتاب مبين ');
  check('…the five words after «ط س م» are followed at 27:1, and «طس» is the word not read', t.position()?.ayah.a === 2 && t.position()?.word === 0 && t.since(m).brk === m.at, { pos: t.position()?.ayah.a, r: t.since(m) });
  const o = secondOpinion(t.ayat, diffs, m.at, 'ط س م تلك آيات القرآن وكتاب مبين', t.heardSince(m));
  check('the second ear on «ط س م تلك آيات القرآن وكتاب مبين» at 27:1: not right (it wrote the same letters)', !o.right, o);
  rep = reply('أعِد', 'طس تلك آيات الكتاب المبين', { open: [27, 1], at: [27, 1, 0], mode: 'mushaf' });
  check('«طس تلك آيات الكتاب المبين» (al-Shuʿarāʾ\'s wording, his 743 s): played', rep.played && !rep.muted, rep);
  rep = reply('أعِد', 'طه تلك آيات القرآن وكتاب مبين', { open: [27, 1], at: [27, 1, 0], mode: 'mushaf' });
  check('«طه» for «طس» (other letters): played', rep.played && !rep.muted, rep);
  rep = reply('أعِد', 'ألم تر أنهم في كل واد يهيمون', { open: [26, 220], at: [26, 224, 0], mode: 'mushaf' });
  check('«ألم تر…» far from any opening letters: followed as itself', !rep.played, rep);
}

// ── 5. A page he looks at is not a new start ──────────────────────────────────────────────────────────────────────
// 11-19 21:08: «page 372 (26:112)» at 191 s, right after the «أعد» at 26:135 (the last ayat of page 372), and «page 377
// (27:1)» at 1108 s with his place at 27:13: each opened the page from its first ayah, his place forgotten, and the
// words he read next at his place were in doubt («فلما جاءتهم آياتنا مبصرة…», 27:13). 21:53, 93 s and 96 s: pages 381
// and 382 while he put «بل أنتم قوم تجهلون» (27:57, the last ayah of 381) right: «(تلاوة لم أتابعها)».
{
  let p = page([27, 1], [27, 13, 0]);
  p.s.openAt(p.idOf(27, 1), 377);
  check('page 377 turned to with his place at 27:13 (on it): kept', p.pos() === '27:13:0' && p.events.some((e) => /^page 377 .*kept/.test(e)), { pos: p.pos(), ev: p.events });
  p.hear('فلما جاءتهم آياتنا مبصرة قالوا هذا سحر مبين');
  check('…and 27:13 read next is followed there', p.pos() === '27:14:0', p.pos());
  p = page([27, 49], [27, 57, 8]);
  p.s.openAt(p.idOf(27, 58), 382);
  check('the next page (382) turned to while he ends 27:57 on 381: kept', p.pos() === '27:57:8', p.pos());
  p.hear('بل أنتم قوم تجهلون');
  check('…«بل أنتم قوم تجهلون» followed at 27:57', p.pos() === '27:58:0', p.pos());
  // he turns the page before the end of this one and reads on from the new page: a move, no «ayat left out»
  p = page([26, 112], [26, 120, 3]);
  p.s.tracker.feed('إن في ذلك لآية ');
  p.s.openAt(p.idOf(26, 137), 373);
  p.hear('إن هذا إلا خلق الأولين وما نحن بمعذبين فكذبوه فأهلكناهم');
  check('reading on from the page turned to (373): followed as a move', p.pos().startsWith('26:139') && p.events.some((e) => /^moved 26:\d+→26:137 \(he turned to page 373\)/.test(e)) && !p.sent.some((x) => /ترك ما بينهما/.test(x)), { pos: p.pos(), ev: p.events, sent: p.sent.map((x) => x.slice(0, 60)) });
  // a page further off is opened as before, with the ayat just behind its first in the range
  p = page([26, 112], [26, 135, 3]);
  p.s.openAt(p.idOf(26, 184), 375);
  check('a page two pages on (375): opened from its first ayah', p.pos() === '26:184:0' && p.events.some((e) => e === 'page 375 (26:184)'), { pos: p.pos(), ev: p.events });
  p.hear('ولا تعثوا في الأرض مفسدين');
  check('…with the ayah behind it in the range (26:183 followed)', p.pos() === '26:184:0' && p.s.tracker.matched >= 4, { pos: p.pos(), matched: p.s.tracker.matched });
  // nothing of his followed yet (a resume's guess): a turn is a new start, as before
  p = page([27, 1], [27, 13, 0]);
  p.s.tracker.matched = 0;
  p.s.openAt(p.idOf(27, 1), 377);
  check('no word followed yet: the page turned to is opened', p.pos() === '27:1:0', p.pos());
}

// ── 6. A farsh word the ayah has twice ────────────────────────────────────────────────────────────────────────────
// 2:8 (Warsh's count) «يُخَٰدِعُونَ اَ۬للَّهَ … وَمَا يُخَٰدِعُونَ إِلَّآ أَنفُسَهُمْ»: Hafs reads the second «يَخْدَعُونَ», and its form was tied
// to the first (agent U, 11-21). diff.json now says which word it is where the ayah has it more than once.
{
  check('diff.json 2:8: the Hafs form is on the ayah\'s sixth word', JSON.stringify(diffs['2:8']) === JSON.stringify([['يُخَٰدِعُونَ', 'يَخۡدَعُونَ', 5]]), diffs['2:8']);
  let rep = reply('أعِد', 'يخادعون الله والذين آمنوا وما يخدعون إلا أنفسهم وما يشعرون', { open: [2, 7], at: [2, 8, 0] });
  check('«وما يخدعون» (Hafs) at Warsh\'s second «يخادعون»: played', rep.played && !rep.muted, rep);
  rep = reply('أعِد', 'يخادعون الله والذين آمنوا وما يخادعون إلا أنفسهم وما يشعرون', { open: [2, 7], at: [2, 8, 0] });
  check('…read Warsh\'s way: not played', !rep.played && rep.muted.startsWith('muted'), rep);
  // every place in every riwaya names the word it says
  for (const k of ['warsh', 'qaloon', 'shouba', 'doori', 'soosi', 'bazzi', 'qumbul']) {
    const q: any[] = k === 'warsh' ? quran : load(k, 'quran.json');
    const d: Record<string, [string, string, number?][]> = load(k, 'diff.json');
    const by = new Map(q.map((x) => [`${x.s}:${x.a}`, x]));
    let placed = 0;
    const bad: string[] = [];
    for (const [key, pairs] of Object.entries(d))
      for (const [r, , at] of pairs) {
        if (at === undefined) continue;
        placed++;
        const printed = by.get(key).t.split(/\s+/).filter((w: string) => /[\u0621-\u064A\u0671-\u06D3]/.test(w));
        if (n(printed[at] ?? '') !== n(r.split(' ')[0])) bad.push(`${key} ${r}@${at}`);
      }
    check(`${k}: the ${placed} places in diff.json are the words they name`, placed > 15 && bad.length === 0, bad.slice(0, 4)); // (Warsh 24 → 19: «اللاتي» is no farsh, riwayat_repairs.py)
  }
}

// ── 7. The dagger alif on a ya inside a word, and the short interrogatives ────────────────────────────────────────
// The 11-21 live runs of his 21:47 audio (27:32–48, all read right but one ayah): «أعد» at 45 s on «مرسلة إليه بهدية
// فناظرة بما» (27:36 «بِمَ يَرْجِعُ») and at 61 s on «قال أتمدونن بمال فما آتاني» (27:37 «ءَات۪يٰنِۦَ»).
{
  const forms: [string, string][] = [['أَدْر۪يٰكَ', 'ادراك'], ['ءَات۪يٰنِۦَ', 'اتاني'], ['هَد۪يٰنَا', 'هدانا'], ['مَوْل۪يٰكُمْۖ', 'مولاكم'], ['اَ۬لتَّوْر۪يٰةِ', 'التوراه'], ['أَدۡرَىٰكَ', 'ادراك'],
    ['مُوس۪ىٰ', 'موسي'], ['يُحْيِۦ', 'يحيي'], ['اَ۬لدَّاعِۦٓ', 'الداعي'], ['أَتُمِدُّونَنِۦ', 'اتمدونني'], ['بِمَ', 'بما'], ['لِمَ', 'لما'], ['عَمَّۖ', 'عما'], ['فِيمَ', 'فيما'], ['مِمَّ', 'مما']];
  for (const [p, want] of forms) check(`spokenForm «${p}» = «${want}»`, spokenForm(p) === want, spokenForm(p));
  check('«لَمْ», «القِيَٰمَةِ», «بِهِۦ», «كُلِّهِۖۦ» keep their forms', spokenForm('لَمْ') === undefined && spokenForm('اَ۬لْقِيَٰمَةِ') === 'القيمه' && spokenForm('بِهِۦ') === undefined && spokenForm('كُلِّهِۖۦ') === undefined,
    [spokenForm('لَمْ'), spokenForm('اَ۬لْقِيَٰمَةِ'), spokenForm('بِهِۦ'), spokenForm('كُلِّهِۖۦ')]);
  let t = tracker([27, 32], [27, 36, 0]);
  let m = t.mark();
  t.feed('وإني مرسلة إليهم بهدية فناظرة بما يرجع المرسلون فلما جاء سليمان قال أتمدونن بمال فما آتاني الله خير مما آتاكم بل أنتم بهديتكم تفرحون ');
  check('27:36–37 as Google writes them («بما», «آتاني», «آتاكم»): every word as the mushaf has it', t.exact - m.exact === t.seen - m.seen && t.seen - m.seen === 24 && t.since(m).brk < 0, { seen: t.seen - m.seen, exact: t.exact - m.exact, r: t.since(m) });
  // the second ear's reading of 45 s and of 61 s (cut inside «آتاني»), each from his place when its audio began
  t = tracker([27, 32], [27, 36, 1]);
  m = t.mark();
  t.feed('مرسلة إليه ');
  t.cut();
  t.feed('بهدية فناظرة بما ');
  let o = secondOpinion(t.ayat, diffs, m.at, 'مرسلة اليهم بهدية فناظرة بما يرجع', t.heardSince(m));
  check('the second ear on «مرسلة إليهم بهدية فناظرة بما يرجع» (45 s): right', o.right, o);
  t = tracker([27, 32], [27, 37, 3]);
  m = t.mark();
  t.feed('قال أتمدونن بمال فما آتاني ');
  o = secondOpinion(t.ayat, diffs, m.at, 'قال اتمدونن بمال فما اتان', t.heardSince(m));
  check('the second ear on «قال أتمدونن بمال فما آتان» (61 s, cut inside «آتاني»): right', o.right, o);
  // a word of that kind really changed is still seen
  t = tracker([27, 32], [27, 37, 3]);
  m = t.mark();
  t.feed('قال أتمدونن بمال فما آتاهم الله خير ');
  check('«آتاهم» for «آتاني»: not as the mushaf has it', t.exact - m.exact < t.seen - m.seen, { seen: t.seen - m.seen, exact: t.exact - m.exact });
}

// ── 8. A «أعد» taken back, said again on a word more ──────────────────────────────────────────────────────────────
// The 11-21 live run of his 21:47 audio: «أعد» at 61.1 s on «قال أتمدونن بمال فما آتاني» (read right), again at 62.5 s
// on «الله خير», at 66.4 s on «ما», at 67.6 s on «بلال» («بل أنتم»). With the first taken back, the fourth played.
{
  const p = page([27, 32], [27, 37, 3]);
  p.cut();
  p.hear('قال أتمدونن بمال فما آتاني');
  p.say('أعِد');
  check('«أعد» on «قال أتمدونن بمال فما آتاني»: taken back', p.teacher.length === 0 && p.events.some((e) => e.startsWith('muted (breath)')), p.events);
  p.cut();
  p.hear('الله خير');
  p.say('أعِد');
  check('…said again on two more words, the mushaf\'s own («الله خير», 62.5 s): the same «أعد», not played', p.teacher.length === 0 && p.events.filter((e) => e.startsWith('muted')).at(-1)?.startsWith('muted (repeat)'), p.events);
  // «بلال» (67.6 s, written for «بل أنتم») reads as «بمال» behind him: followed at a place, as a word changed. Until the
  // second review of 11-21 (M2) that was «a word that fits» and the «أعد» on it the same one again; a real slip has
  // that shape too («كتب عليهم» for «كتب على الذين», test/review2_fixes.ts), so it is the teacher's to say: this false
  // «أعد» of the live run is played again
  const b = page([27, 32], [27, 37, 3]);
  b.cut();
  b.hear('قال أتمدونن بمال فما آتاني');
  b.say('أعِد');
  b.cut();
  b.hear('بلال');
  b.say('أعِد');
  check('…said again on «بلال» (a word changed, followed behind him): no longer the same «أعد»: played', b.teacher.length === 1 && b.events.some((e) => e.startsWith('muted (breath)')), { teacher: b.teacher, ev: b.events });
  // three words or more since: a new judgement
  p.cut();
  p.hear('إنا دمرناهم وقومهم أجمعين');
  p.say('أعِد');
  check('…on four new words that read nowhere near: played', p.teacher.length === 1, { teacher: p.teacher, ev: p.events.slice(-3) });
  // …but a word that fits nowhere, heard right after a «أعد» taken back, may be what it was about: R2's live runs of
  // 11-10 12:41 (ff1, 12.0 s and 14.4 s): 26:69 read right, «أعد» (the slip's words not written yet), then «بقلب سليم»
  const q = page([26, 69], [26, 69, 0]);
  q.cut();
  q.hear('واتل عليهم نبأ إبراهيم');
  q.say('أعِد');
  q.cut();
  q.hear('بقلب سليم');
  q.say('أعِد');
  check('26:69 right, «أعد» taken back, then «بقلب سليم» (37:84 for 26:70): the second «أعد» played', q.teacher.length === 1 && q.events.some((e) => e.startsWith('muted (followed)')), { teacher: q.teacher, ev: q.events });
}

// ── 9. A slip back into an ayah that opens like the one due ───────────────────────────────────────────────────────
// 11-19 21:47, 185 s: 27:43 «فلما جاءت قيل أهكذا عرشك» was due; he said «فلما جاء سليمان قال أهكذا عرشك», the opening of
// 27:37 (Whisper and Muaalem; Google wrote «فلما جاء سليمان قال أتهالون»). The «أعد» was right, but the tracker had
// followed him back to 27:37 as a return: the «أعد» named «أتمدونن بمال» as the place to go back to, and 27:43 read
// right at 205–217 s was «skip 27:37→27:43», a note to the teacher, and a second «أعد» (221 s).
{
  const p = page([27, 32], [27, 43, 0]);
  p.cut();
  p.hear('فلما جاء سليمان قال أتهالون');
  check('«فلما جاء سليمان قال…» at 27:43: followed back at 27:37, as before', p.pos() === '27:37:4', p.pos());
  p.say('أعِد');
  check('the «أعد» on it is played', p.teacher.length === 1, { teacher: p.teacher, ev: p.events });
  check('…and his place stays 27:43, its first word', p.pos() === '27:43:0' && p.events.some((e) => e === 'went back on a slip: his place stays 27:43'), { pos: p.pos(), ev: p.events });
  check('…which is what the «أعد» is about (event, page mark, page place)',
    p.events.some((e) => e.startsWith('«أعِد» on «فلما جاء سليمان قال أتهالون»: back to «') && n(e.split('back to «')[1]).startsWith('فلما جاءت قيل') && e.includes('الآية 43')) && p.misses.at(-1) === '27:43:0' && p.places.at(-1) === '27:43',
    { ev: p.events.filter((e) => e.startsWith('«أعِد»')), misses: p.misses, places: p.places.slice(-2) });
  p.cut();
  p.hear('فلما جاءت قيل أهكذا عرشك قالت كأنه هو وأوتينا العلم من قبلها وكنا مسلمين');
  check('27:43 read right next: followed there, no skip', p.pos() === '27:44:0' && !p.events.some((e) => e.startsWith('skip')) && !p.sent.some((x) => x.includes('انتقل')), { pos: p.pos(), ev: p.events.slice(-3), sent: p.sent.map((x) => x.slice(0, 80)) });
  p.say('أعِد');
  check('…and a «أعد» on it is not played', p.teacher.length === 1 && !!p.events.at(-1)?.startsWith('muted'), { teacher: p.teacher, ev: p.events.slice(-2) });
  // a return that does not begin with the word due stays a return: the «أعد» is about what he read there
  const q = page([27, 32], [27, 43, 0]);
  q.cut();
  q.hear('وإني مرسلة إليهم بهدية فناظرة بما يرجع الكافرون');
  check('«وإني مرسلة إليهم بهدية…» at 27:43: followed back at 27:36', q.pos().startsWith('27:36:') || q.pos() === '27:37:0', q.pos());
  q.say('أعِد');
  check('…a «أعد» on it leaves him there (no slip undone)', q.teacher.length === 1 && (q.pos().startsWith('27:36:') || q.pos() === '27:37:0') && !q.events.some((e) => e.startsWith('went back on a slip')), { teacher: q.teacher, pos: q.pos(), ev: q.events });
}

// ── 10. A slip into a similar ayah further on: the page, the mark, the way back ───────────────────────────────────
// 11-19 22:10: «وأمطرنا عليهم مطرا | فانظر كيف كان عاقبة المجرمين» (7:84's ending said for 27:60 «فساء مطر المنذرين»):
// followed at 27:71 «…فانظروا كيف كان عاقبة المجرمين», a skip; the page went with it to 383; the «أعد» was right and named
// «فساء مطر المنذرين», but the page stayed on 383 and the mark was put on 27:71. He read «وأمطرنا عليهم مطرا» again:
// «(تلاوة لم أتابعها)» (three words, out of the word loop's reach); he turned the page back by hand.
{
  const p = page([27, 56], [27, 59, 0]);
  p.cut();
  p.hear('فأنجيناه وأهله إلا امرأته قدرناها من الغابرين وأمطرنا عليهم مطرا');
  p.cut();
  p.hear('فانظر كيف كان عاقبة المجرمين');
  check('«فانظر كيف كان عاقبة المجرمين» after 27:60\'s first words: followed at 27:71, a skip', p.pos() === '27:72:0' && p.events.some((e) => e.startsWith('skip 27:60→27:71')), { pos: p.pos(), ev: p.events });
  check('…the page stays with the word he is due at (27:60, page 382)', p.places.at(-1) === '27:60' && !p.places.includes('27:71') && !p.places.includes('27:72'), p.places);
  p.say('أعِد');
  check('the «أعد» is played; the mark, the word expected and the page are «فساء» (27:60, its fourth word)',
    p.teacher.length === 1 && p.misses.at(-1) === '27:60:3' && p.expected.at(-1) === '27:60:3' && p.places.at(-1) === '27:60', { teacher: p.teacher, misses: p.misses, expected: p.expected, places: p.places.slice(-2) });
  check('…what he read right before it stays written, what was written at 27:71 is taken back',
    ['27:60:0', '27:60:1', '27:60:2', '27:59:5'].every((k) => p.written.has(k)) && ![...p.written].some((k) => k.startsWith('27:71:')), [...p.written].filter((k) => !k.startsWith('27:59')));
  p.cut();
  p.hear('وأمطرنا عليهم مطرا');
  check('«وأمطرنا عليهم مطرا» read again: followed at 27:60 (three words, 150 words behind the tracker)', p.pos() === '27:60:3' && p.expected.at(-1) === '27:60:3', { pos: p.pos(), expected: p.expected });
  p.say('أعِد');
  check('…a «أعد» on those three words is not played', p.teacher.length === 1 && !!p.events.at(-1)?.startsWith('muted'), { teacher: p.teacher, ev: p.events.slice(-2) });
  p.cut();
  p.hear('فساء مطر المنذرين');
  check('«فساء مطر المنذرين»: the ayah is done, nothing is expected any more, the page is with him', p.pos() === '27:61:0' && p.expected.at(-1) === null && p.places.at(-1) === '27:61' && p.written.has('27:60:5'), { pos: p.pos(), expected: p.expected, places: p.places.slice(-2) });
  // the same piece is not pulled back when it is also what is due at his place (a refrain: he may be reading on)
  const t = tracker([26, 100], [26, 108, 0]);
  t.feed('فاتقوا الله وأطيعون وما أسألكم عليه من أجر ');
  t.slipAt(t.at() - 8); // a «أعد» sent him back to 26:108
  const at = t.position();
  t.feed('فاتقوا الله ');
  check('26:110 «فاتقوا الله» after a «أعد» that sent him back to 26:108 «فاتقوا الله»: followed where he is', t.position()?.ayah.a === 110 && t.position()?.word === 2, { before: at && `${at.ayah.a}:${at.word}`, after: `${t.position()?.ayah.a}:${t.position()?.word}` });
}

// ── 11. On the page: a place asked for is shown at once; another surah asked for in two words is asked about ─────
// 11-19 21:07 (and 21:08:59, 24 s; asked four times in all): «خذني إلى سورة الشعراء عند قصة نوح» → open_mushaf 26:105
// announced, «تفضّل، أنا معك», and the page stayed on 434. 21:37: a friend's «So you want a book now?» was written
// «سورة يونس», the teacher opened Yunus (announced), his place at 27:27 was gone and the next session began in Yunus.
{
  const p = page([34, 49], [34, 49, 0]);
  p.cut();
  p.hear('خذني إلى سورة الشعراء عند قصة نوح');
  await p.tool('open_mushaf', { surah: 26, ayah: 105, announced: true });
  check('«خذني إلى سورة الشعراء عند قصة نوح» → open_mushaf 26:105 announced: opened, and the page shows it at once', p.pos() === '26:105:0' && p.places.at(-1) === '26:105', { pos: p.pos(), places: p.places });
  const q = page([27, 27], [27, 27, 0]);
  q.cut();
  q.hear('سورة يونس');
  await q.tool('open_mushaf', { surah: 10, ayah: 1, announced: true, numbering: 'riwaya' });
  check('«سورة يونس» (two words) → open_mushaf 10:1 announced: not opened, the teacher is told to ask',
    q.pos() === '27:27:0' && !q.places.includes('10:1') && /لم يُفتح بعد.*أتريد الانتقال إلى سورة يُونس؟/.test(q.sent.at(-1) ?? '') && q.events.some((e) => e.startsWith('open 10:1 asked in 2 words')), { pos: q.pos(), places: q.places, sent: q.sent.at(-1)?.slice(0, 300), ev: q.events });
  q.say('أتريد الانتقال إلى سورة يونس؟');
  check('…its question is played', q.teacher.length === 1 && q.teacher[0].includes('أتريد'), { teacher: q.teacher, ev: q.events.slice(-2) });
  q.cut();
  q.hear('نعم');
  await q.tool('open_mushaf', { surah: 10, ayah: 1, announced: true, numbering: 'riwaya' });
  check('…«نعم», open_mushaf again: opened, the page shows Yunus', q.pos() === '10:1:0' && q.places.at(-1) === '10:1', { pos: q.pos(), places: q.places });
  // three words or more, a typed request, the same surah, the conversation screen: opened at once as before
  const r = page([27, 27], [27, 27, 0]);
  r.cut();
  r.hear('افتح سورة يونس');
  await r.tool('open_mushaf', { surah: 10, ayah: 1, announced: true });
  check('«افتح سورة يونس» (three words): opened at once', r.pos() === '10:1:0' && r.places.at(-1) === '10:1', { pos: r.pos(), sent: r.sent.at(-1)?.slice(0, 80) });
  const y = page([27, 27], [27, 27, 0]);
  y.s.say('سورة يونس');
  await y.tool('open_mushaf', { surah: 10, ayah: 1, announced: true });
  check('«سورة يونس» typed on the screen: opened at once', y.pos() === '10:1:0', { pos: y.pos(), ev: y.events });
  const z = page([27, 27], [27, 27, 0]);
  z.cut();
  z.hear('الآية الخمسون');
  await z.tool('open_mushaf', { surah: 27, ayah: 50, announced: true });
  check('«الآية الخمسون» of the surah he is in: opened at once', z.pos() === '27:50:0' && z.places.at(-1) === '27:50', { pos: z.pos() });
  const c = page([27, 27], [27, 27, 0], 'talk');
  c.cut();
  c.hear('سورة يونس');
  await c.tool('open_mushaf', { surah: 10, ayah: 1, announced: true });
  check('the conversation screen: «سورة يونس» opens at once, as before (and tells the page nothing)', c.pos() === '10:1:0' && !c.places.includes('10:1'), { pos: c.pos(), places: c.places, ev: c.events, sent: c.sent.map((x) => x.slice(0, 200)) });
}

// ── 12. Salat on the mushaf page: «سبحان الله», as on the conversation screen (owner 11-21, M1 question 3) ────────
{
  const salat = (screen: 'mushaf' | 'talk', said: string, stretch: string) => {
    const p = page([27, 32], [27, 37, 0], screen);
    const word: string[] = [];
    p.s.praying = true;
    p.s.sayWord = (w: string) => (word.push(w), true); // the recorded word, as when it is loaded
    p.cut();
    p.hear(stretch);
    p.say(said);
    return { word: word.join(), teacher: p.teacher.join(' | '), muted: p.events.filter((e) => e.startsWith('muted')).join(' | ') };
  };
  const wrong = 'فلما جاء سليمان قال أتمدونن بمال فما آتاني الله شر مما آتاكم';
  let r = salat('mushaf', 'أعِد', wrong);
  check('the page, in salat, the teacher says «أعِد» (a context opened before the change): «سبحان الله» is played and written', r.word === 'subhan' && r.teacher === 'سبحان الله', r);
  r = salat('mushaf', 'سبحان الله', wrong);
  check('…it says «سبحان الله»: played', r.word === 'subhan' && r.teacher === 'سبحان الله', r);
  r = salat('mushaf', 'الله خير مما آتاكم', wrong);
  check('…it says the mushaf\'s words (a fath): not played, on the page there is none', r.word === '' && r.teacher === '' && r.muted.startsWith('muted (not a fath)'), r);
  r = salat('mushaf', 'أعِد', 'فلما جاء سليمان قال أتمدونن بمال فما آتاني الله');
  check('…«أعِد» on a stretch read right up to a breath: not played, as before', r.word === '' && r.muted.startsWith('muted (breath)'), r);
  r = salat('talk', 'سبحان الله', wrong);
  check('the conversation screen, in salat: «سبحان الله» as before', r.word === 'subhan' && r.teacher === 'سبحان الله', r);
  r = salat('talk', 'أعِد', wrong);
  check('…and a «أعِد» said there is played as «سبحان الله» (owner 2026-12-16: the same word on both screens)', r.word === 'subhan' && r.teacher === 'سبحان الله', r);
  const out = page([27, 32], [27, 37, 0]);
  const said: string[] = [];
  out.s.sayWord = (w: string) => (said.push(w), true);
  out.cut();
  out.hear(wrong);
  out.say('أعِد');
  check('the page, out of salat: «أعِد»', said.join() === 'aad' && out.teacher.join() === 'أعِد', { said, teacher: out.teacher });
  // the prompts: the page's salat section names «سبحان الله» alone, the conversation's is word for word what it was
  const sec = (mode?: 'mushaf') => systemInstruction(riwayaOf('warsh'), mode).split('## في الصلاة')[1].split('\n## ')[0];
  const [pageSalat, talkSalat] = [sec('mushaf'), sec()];
  check('the page\'s prompt in salat: «سبحان الله» on a mistake, no fath, no «أعِد»',
    pageSalat.includes('عند الخطأ: «سبحان الله» همساً') && pageSalat.includes('لا تقل في الصلاة شيئاً غير «سبحان الله».') && pageSalat.includes('لا فتح في الصلاة أبداً') && !pageSalat.includes('غير «أعِد»') && !pageSalat.includes('عند الاستطعام'),
    pageSalat.slice(0, 700));
  check('the conversation\'s prompt in salat: unchanged («سبحان الله», the fath at istitʿam)', talkSalat.includes('عند الخطأ: «سبحان الله» همساً') && talkSalat.includes('الفتح عند الاستطعام') && talkSalat.includes('لا تقل في الصلاة شيئاً غير «سبحان الله»، وكلمات فتح لم يجد التطبيق تسجيله.'), talkSalat.slice(0, 300));
  const about = systemInstruction(riwayaOf('warsh'), 'mushaf').split('## عن التطبيق')[1];
  check('«عن التطبيق» on the page says so', /الصلاة: «الله أكبر» يبدأ وضع الصلاة \(تُظلم الشاشة، ولا تقول إلا «سبحان الله» على الخطأ[^)]*ولا فتح\)/.test(about), about.match(/- الصلاة:[^\n]*/)?.[0]);
  const note = page([27, 32], [27, 37, 0], 'talk');
  note.s.setMode('mushaf', 'button');
  check('the note when the screen switches to the page mid-session says so', note.sent.some((x) => x.includes('في الصلاة لا تقل غير «سبحان الله» على الخطأ')) && !note.sent.some((x) => x.includes('غير «أعِد»')), note.sent.map((x) => x.slice(0, 60)));
}

// ── 13. «شغّل ما قرأت» with nothing read ─────────────────────────────────────────────────────────────────────────
// 11-19 21:07:24: «شغّل» at 2 s of a session on page 440 → play_recitation {last_read: true} → Fatir from its first ayah.
{
  const p = page([35, 46], [35, 46, 0]);
  p.s.outCtx = {}; // (a session that could play)
  p.cut();
  p.hear('شغّل');
  await p.tool('play_recitation', { last_read: true });
  const answer = p.sent.at(-1) ?? '';
  check('play_recitation last_read with nothing read: not played, the teacher is told why', answer.includes('لم يقرأ القارئ شيئاً بعد') && p.events.includes('play_recitation last_read: nothing read yet, not played') && !p.events.some((e) => e.startsWith('mushaf ')), { answer: answer.slice(0, 200), ev: p.events });
}

// ── 14. On the page the teacher's own voice gives no fath, whatever the last stretch looked like ───────────────────
// 11-19 21:47: «ولنخرجنهم منها أذلة وهم صاغرون» (79 s) and «أذلة وهم صاغرون» (81 s) were muted as unasked faths; at 83 s,
// after «بها ولا نخرج | منها» (a stretch of one word after one followed badly), «وهم صاغرون» played, and «صاغرون» again
// at 86 s on his voice alone.
{
  const fath = (screen: 'mushaf' | 'talk', last: string, said: string, voiceOnly = false) => {
    const p = page([27, 32], [27, 38, 0], screen);
    p.cut();
    p.hear('ارجع إليهم فلنأتينهم بجنود لا قبل لهم بها');
    p.cut();
    p.hear('بها ولا نخرج');
    p.cut();
    if (last) p.hear(last);
    if (voiceOnly) {
      p.cut();
      p.s.heardWords = 0;
      p.s.voiceSinceGen = 4000; // his voice, no word of it written yet
    }
    p.say(said);
    return { teacher: p.teacher.join(' | '), muted: p.events.filter((e) => e.startsWith('muted')).join(' | ') };
  };
  let r = fath('mushaf', 'منها', 'وهم صاغرون');
  check('the page: «وهم صاغرون» after «بها ولا نخرج | منها»: not played (an unasked fath)', r.teacher === '' && r.muted === 'muted (unasked fath): وهم صاغرون', r);
  r = fath('mushaf', 'منها', 'صاغرون', true);
  check('…«صاغرون» on his voice alone: not played', r.teacher === '' && r.muted === 'muted (unasked fath): صاغرون', r);
  r = fath('mushaf', 'منها', 'أذلة وهم صاغرون');
  check('…three words of it: not played', r.teacher === '' && r.muted.startsWith('muted (unasked fath)'), r);
  r = fath('mushaf', 'كيف أنطق الكلمة الأخيرة يا شيخ', 'صاغرون');
  check('…he asked in words («كيف أنطق الكلمة الأخيرة يا شيخ»): the answer is played', r.teacher === 'صاغرون' && r.muted === '', r);
  r = fath('mushaf', 'منها', 'أحسنت');
  check('…words that are not the mushaf\'s there are not held by this', r.teacher === 'أحسنت', r);
  r = fath('talk', 'منها', 'وهم صاغرون');
  check('the conversation screen: as before (this rule is the page\'s)', r.teacher === 'وهم صاغرون', r);
}

// ── 15. The small ya and nun that are said, and a stretch's first word cut at its first letter ────────────────────
// HANDOFF «Bugs»: «نحيي» for «لنحيي» at a resume (25:49 «لِّنُحْـِۧيَ بِهِۦ بَلْدَةٗ مَّيْتاٗ»): the breath guard could not hold. The
// mushaf's word was «لنحي» to the tracker (the small high ya left out), so even «لنحيي» written whole was a word changed.
{
  check('spokenForm: the small high ya and nun are letters', spokenForm('لِّنُحْـِۧيَ') === 'لنحيي' && spokenForm('اَ۬لنَّبِيٓـِٕۧنَ') === 'النبيئين' && spokenForm('نُۨجِے') === 'ننجي', [spokenForm('لِّنُحْـِۧيَ'), spokenForm('اَ۬لنَّبِيٓـِٕۧنَ'), spokenForm('نُۨجِے')]);
  const at2549 = (said: string, cutFirst = true) => {
    const t = tracker([25, 47], [25, 49, 0]);
    if (cutFirst) t.cut();
    const m = t.mark();
    t.feed(said + ' ');
    return { exact: t.exactSince(m), seen: t.seen - m.seen, followed: t.followed(m), right: t.readRight(m), short: t.shortRight(m), brk: t.since(m).brk };
  };
  let r = at2549('لنحيي به بلدة ميتا');
  check('25:49 «لنحيي به بلدة ميتا» as every transcript writes it: each word the mushaf\'s own', r.exact === 4 && r.right && r.brk < 0, r);
  r = at2549('نحيي به بلدة ميتا');
  check('…«نحيي» opening the stretch (its first letter lost at the cut): read, the breath guard holds', r.exact === 4 && r.right && r.followed && r.brk < 0, r);
  r = at2549('نحيي به');
  check('…two words of it: «short» holds', r.exact === 2 && r.short && r.brk < 0, r);
  r = at2549('ميتا نحيي به بلدة', true);
  check('…not inside a stretch (only the word that opens one)', r.exact < r.seen, r);
  const conj = tracker([26, 9], [26, 10, 0]);
  conj.cut();
  const m = conj.mark();
  conj.feed('إذ نادى ربك موسى ');
  check('a conjunction left out at a stretch\'s start («إذ نادى» for «وإذ نادى», 26:10) is no cut: not the mushaf\'s word', conj.exactSince(m) === 3 && !conj.readRight(m) && !conj.followed(m), { exact: conj.exactSince(m), followed: conj.followed(m) });
  // every word printed with a small ya or nun, in every riwaya: the tracker's word is the mushaf's with that letter in
  for (const k of ['warsh', 'qaloon', 'hafs', 'shouba', 'doori', 'soosi', 'bazzi', 'qumbul']) {
    const q: any[] = k === 'warsh' ? quran : load(k, 'quran.json');
    const having = q.filter((x) => /[\u06E7\u06E8]/.test(x.t));
    const t: any = new PositionTracker();
    t.setRange(having, false, {});
    const small = t.words.filter((w: any) => w.t && /[\u06E7\u06E8]/.test(w.t));
    const cOf = new Map<string, string>();
    for (const x of having) {
      const printed = x.t.split(/\s+/).filter((p: string) => /[\u0621-\u064A\u0671-\u06D3]/.test(p));
      const cs = n(x.c).split(' ').filter((w: string) => /[\u0621-\u064A]/.test(w));
      if (printed.length === cs.length) printed.forEach((p: string, i: number) => cOf.set(p, cs[i]));
    }
    // (the word is `c`'s with one letter more for each small letter, in order)
    const sub = (a: string, b: string) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length; };
    const bad = small.filter((w: any) => { const c = cOf.get(w.t); const marks = (w.t.match(/[\u06E7\u06E8]/g) ?? []).length; return !c || w.w.length !== c.length + marks || !sub(c, w.w); });
    check(`${k}: the ${small.length} words printed with a small ya or nun hold it as a letter`, small.length >= 20 && bad.length === 0, bad.slice(0, 5).map((w: any) => `${w.t} → ${w.w} (c ${cOf.get(w.t)})`));
  }
  // …and the madd after a hamza carried to the word before (Warsh): `c` has two alifs, the transcript one
  const t23 = tracker([23, 65], [23, 65, 0]);
  const m23 = t23.mark();
  t23.feed('حتى إذا أخذنا مترفيهم بالعذاب إذا هم يجأرون لا تجأروا اليوم إنكم منا لا تنصرون قد كانت آياتي تتلى عليكم فكنتم على أعقابكم تنكصون ');
  check('23:65–67 as a transcript writes them («يجأرون», «حتى», «آياتي» after «كانتَ»): every word the mushaf\'s own (HANDOFF: 6 of 8)', t23.exactSince(m23) === 24 && t23.seen - m23.seen === 24, { exact: t23.exactSince(m23), seen: t23.seen - m23.seen });
  const hafs: any[] = load('hafs', 'quran.json');
  const th: any = new PositionTracker();
  th.setRange(rangeFrom(hafs, 2, 124), false, {});
  th.matched = 6;
  const mh = th.mark();
  th.feed('وإذ ابتلى إبراهيم ربه بكلمات فأتمهن ');
  check('Hafs 2:124 «وإذ ابتلى إبراهيم ربه بكلمات فأتمهن»: every word the mushaf\'s own («إِبۡرَٰهِـۧمَ»)', th.exactSince(mh) === 6 && th.since(mh).brk < 0, { exact: th.exactSince(mh), r: th.since(mh) });
}

// ── 16. On the page: praise over a recitation that goes on ─────────────────────────────────────────────────────────
// 11-19 21:08: «أحسنت، بارك الله فيك» at 607 s (after 26:209), 660 s (after 26:219) and 705 s (the surah's last words).
{
  const praise = (opts: { screen?: 'mushaf' | 'talk'; at?: [number, number, number]; read: string; before?: (p: ReturnType<typeof page>) => void; said?: string }) => {
    const p = page([26, 200], opts.at ?? [26, 208, 0], opts.screen ?? 'mushaf');
    opts.before?.(p);
    p.cut();
    p.hear(opts.read);
    p.say(opts.said ?? 'أحسنت، بارك الله فيك.');
    return { teacher: p.teacher.join(' | '), muted: p.events.filter((e) => e.startsWith('muted')).at(-1) ?? '' };
  };
  let r = praise({ read: 'وما أهلكنا من قرية إلا لها منذرون ذكرى وما كنا ظالمين' });
  check('the page, 26:208–209 read right, «أحسنت، بارك الله فيك.»: not played', r.teacher === '' && r.muted.startsWith('muted (unasked praise)'), r);
  r = praise({ read: 'وما أهلكنا من قرية إلا لها منذرون ذكرى وما كنا ظالمين', said: 'ما شاء الله' });
  check('…«ما شاء الله»: not played', r.teacher === '' && r.muted.startsWith('muted (unasked praise)'), r);
  r = praise({
    read: 'وما أهلكنا من قرية إلا لها منذرون',
    before: (p) => {
      p.cut();
      p.hear('وما أهلكنا من قرية إلا لهم منذرون');
      p.say('أعِد');
    },
  });
  check('…after a «أعد» and the ayah read again right: «أحسنت» is played', r.teacher.endsWith('أحسنت، بارك الله فيك.'), r);
  r = praise({ read: 'وما أهلكنا من قرية وما أهلكنا من قرية إلا لها منذرون' });
  check('…after he went back over his words by himself (a stumble put right): played', r.teacher === 'أحسنت، بارك الله فيك.', r);
  r = praise({ at: [26, 226, 13], read: 'وسيعلم الذين ظلموا أي منقلب' });
  check('…at the surah\'s last words: played', r.teacher === 'أحسنت، بارك الله فيك.', r);
  r = praise({ read: 'هل قرأت جيدا يا شيخ' });
  check('…after his own question: played', r.teacher === 'أحسنت، بارك الله فيك.', r);
  const q = page([26, 200], [26, 208, 0]);
  q.cut();
  q.hear('وما أهلكنا من قرية إلا لها منذرون ذكرى وما كنا ظالمين');
  for (const text of ['أحسنت،', ' بارك الله', ' فيك.']) q.s.handle({ serverContent: { outputTranscription: { text } } });
  q.s.handle({ serverContent: { generationComplete: true } });
  check('…as it comes, in pieces («أحسنت،», « بارك الله», « فيك.»): not played', q.teacher.length === 0 && !!q.events.at(-1)?.startsWith('muted (unasked praise)'), { teacher: q.teacher, ev: q.events.slice(-2) });
  r = praise({ screen: 'talk', read: 'وما أهلكنا من قرية إلا لها منذرون ذكرى وما كنا ظالمين' });
  check('the conversation screen: as before', r.teacher === 'أحسنت، بارك الله فيك.', r);
}

// ── 17. «كم عدد آيات سورة الملك؟»: the riwaya's count, from the app ───────────────────────────────────────────────
// Agent T's probes (11-21): the teacher answered 30, the Kufi count of Hafs's mushaf, in 2 of 3; Warsh's mushaf has 31.
{
  const count = (asked: string, screen: 'mushaf' | 'talk' = 'talk', first = 'عدد آياتها ثلاثون آية.') => {
    const p = page([27, 32], [27, 37, 0], screen);
    p.cut();
    p.hear(asked);
    p.say(first);
    const note = p.sent.find((x) => x.includes('سأل عن عدد آيات')) ?? '';
    p.say('إحدى وثلاثون آية.');
    return { teacher: p.teacher.join(' | '), muted: p.events.filter((e) => e.startsWith('muted')).join(' | '), note: note.slice(0, 160), asks: p.events.filter((e) => e.startsWith('asks')).join() };
  };
  let r = count('كم عدد آيات سورة الملك');
  check('«كم عدد آيات سورة الملك»: the answer from memory is held, the app gives Warsh\'s count (31), the answer to that is played',
    r.muted.startsWith('muted (no data: ayah_count)') && /سورة المُلك: هي 31 آية في مصحف ورش/.test(r.note) && r.teacher === 'إحدى وثلاثون آية.', r);
  // an answer that states the mushaf's count is played as it is: no note, nothing said twice
  r = count('كم عدد آيات سورة الملك', 'talk', 'عدد آيات سورة الملك إحدى وثلاثون آية.');
  check('…«إحدى وثلاثون آية» from the teacher itself: played as it is, no note', r.teacher.startsWith('عدد آيات سورة الملك إحدى وثلاثون آية.') && r.note === '' && !r.muted.includes('no data'), r);
  r = count('كم عدد آيات سورة البقرة', 'talk', 'مئتان وخمس وثمانون آية.');
  check('…«مئتان وخمس وثمانون» for al-Baqara (285 in Warsh): played', r.note === '' && r.teacher.startsWith('مئتان وخمس وثمانون آية.'), r);
  r = count('كم عدد آيات سورة البقرة', 'talk', 'مئتان وست وثمانون آية.');
  check('…«مئتان وست وثمانون» (Hafs\'s 286): held back, the note gives 285', r.muted.startsWith('muted (no data: ayah_count)') && r.note.includes('هي 285 آية'), r);
  check('numberSaid: figures and words', numberSaid('٣١ آية') === 31 && numberSaid('عددها 95') === 95 && numberSaid('خمس وتسعون آية') === 95 && numberSaid('إحدى عشرة آية') === 11 && numberSaid('مائة وإحدى عشرة') === 111 && Number.isNaN(numberSaid('لا أعرف')),
    [numberSaid('٣١ آية'), numberSaid('خمس وتسعون آية'), numberSaid('إحدى عشرة آية'), numberSaid('مائة وإحدى عشرة'), numberSaid('لا أعرف')]);
  r = count('كم آية في هذه السورة', 'mushaf');
  check('«كم آية في هذه السورة» at 27:37: an-Naml\'s count in Warsh (95)', n(r.note).includes('سوره النمل') && r.note.includes('هي 95 آية') && r.muted.startsWith('muted (no data: ayah_count)'), r);
  r = count('ما عدد آيات يس');
  check('«ما عدد آيات يس»: 82', n(r.note).includes('سوره يس') && r.note.includes('هي 82 آية'), r);
  // the teacher opens the surah to look (the 11-21 live run on the page): no move, the count is the tool's answer
  const p = page([27, 32], [27, 37, 0]);
  p.cut();
  p.hear('كم عدد آيات سورة الملك');
  await p.tool('open_mushaf', { surah: 67, ayah: 1 });
  p.say('عدد آيات سورة الملك إحدى وثلاثون آية.');
  check('…open_mushaf 67:1 on that question: not opened (his place stays 27:37), the count in the tool\'s answer, the reply played with no note',
    p.pos() === '27:37:0' && (p.sent.find((x) => x.includes('functionResponses')) ?? '').includes('هي 31 آية') && p.teacher.join() === 'عدد آيات سورة الملك إحدى وثلاثون آية.' && !p.sent.some((x) => x.includes('سأل عن عدد آيات سورة المُلك: هي')),
    { pos: p.pos(), teacher: p.teacher, ev: p.events });
  r = count('كم آية قرأت من سورة البقرة');
  check('«كم آية قرأتُ من سورة البقرة» is about his own reading: left to the teacher', r.note === '' && r.asks === '', r);
  r = count('كم عدد آيات الجزء الثلاثين');
  check('a count it does not hold (a juz\'): left to the teacher, never the surah he is in', r.note === '' && r.asks === '', r);
  r = count('كم مرة قرأت هذه الآية');
  check('«كم مرة قرأت هذه الآية» is no such question', r.note === '' && r.asks === '' && r.teacher.startsWith('عدد آياتها'), r);
  r = count('كم عدد آيات سورة الفلانية');
  check('a surah it cannot name: left to the teacher', r.note === '' && r.asks === '', r);
}

// ── 18. The teacher opens again the ayah he is in ─────────────────────────────────────────────────────────────────
// The 11-21 live run (after1) of his 11-19 21:08 audio, 9.7–16.3 s: «طسم» (he said «طس»: followed as 27:1's first word),
// open_mushaf 27:1 with nothing announced, «تلك آيات القرآن وكتاب مبين» read right, «أعد» played: «طس» not read.
{
  // (with «طس» written as the mushaf has it: the rule itself)
  const w = page([27, 1], [27, 1, 0]);
  w.cut();
  w.hear('طس');
  await w.tool('open_mushaf', { surah: 27, ayah: 1 });
  check('«طس», then open_mushaf 27:1 unannounced: his place stays after «طس»', w.pos() === '27:1:1' && w.events.some((e) => e.startsWith('open 27:1: he is in it')) && (w.sent.at(-1) ?? '').includes('REFERENCE TEXT'), { pos: w.pos(), ev: w.events });
  w.cut();
  w.hear('تلك آيات القرآن وكتاب مبين');
  w.say('أعِد');
  check('…«تلك آيات القرآن وكتاب مبين» read right: a «أعد» on it is not played', w.pos() === '27:2:0' && w.teacher.length === 0 && !!w.events.at(-1)?.startsWith('muted'), { pos: w.pos(), teacher: w.teacher, ev: w.events.slice(-2) });
  // The live run's own words, «طسم» written for his «طس»: since the second review of 11-21 (M3, OPENINGS_VOUCH) that is no
  // longer taken for «طس». It is not followed, his place is 27:1's first word before and after the re-opening, and the
  // «أعد» on the stretch is the teacher's: this false «أعد» is played again, as in §4
  const p = page([27, 1], [27, 1, 0]);
  p.cut();
  p.hear('طسم');
  await p.tool('open_mushaf', { surah: 27, ayah: 1 });
  check('«طسم» for 27:1\'s «طس», then open_mushaf 27:1 unannounced: his place is the ayah\'s first word', p.pos() === '27:1:0', { pos: p.pos(), ev: p.events });
  p.cut();
  p.hear('تلك آيات القرآن وكتاب مبين');
  p.say('أعِد');
  check('…«تلك آيات القرآن وكتاب مبين» read right after that «طسم»: the «أعد» is the teacher\'s (played), and it is about «طس»', p.teacher.length === 1 && p.events.some((e) => e.startsWith('«أعِد» on') && e.includes('الآية 1')), { teacher: p.teacher, ev: p.events.slice(-2) });
  const q = page([27, 1], [27, 1, 0]);
  q.cut();
  q.hear('طس تلك آيات');
  await q.tool('open_mushaf', { surah: 27, ayah: 1, announced: true });
  check('announced («من أول السورة»): opened anew, from its first word', q.pos() === '27:1:0', q.pos());
  const r = page([27, 1], [27, 1, 0]);
  r.cut();
  r.hear('طس تلك آيات');
  await r.tool('open_mushaf', { surah: 27, ayah: 7 });
  check('another ayah: opened as before', r.pos() === '27:7:0', r.pos());
}

// ── 19. A command the transcription made up ───────────────────────────────────────────────────────────────────────
// The 11-21 live runs of his 11-19 audio: twelve bare commands in the first transcript that the second ear never had.
// b1 and a2, f2, 19.7 s: «قالوا لئن لم تنته يا لوط لتكونن من | اقرأها لي.» → play_recitation 26:167 over his recitation (the
// ear: «قالوا لئن لم تنته يا لوط لتكونن من المخرجين»); b2 f13: «شغّل» after a guest's English («Also the the jeans…»); b1 f8:
// «افتح الآن» for «Vous êtes d'accord que j'éteigne la lumière ?» → the screen switched.
{
  const asked = async (said: string, ear: string | null | undefined, tool: string, args: Record<string, unknown>, opts: { screen?: 'mushaf' | 'talk'; typed?: boolean; again?: boolean } = {}) => {
    const p = page([26, 160], [26, 167, 0], opts.screen ?? 'mushaf');
    p.s.deps.ear = { feed() {}, warm() {}, rest() {}, close() {}, cut: async () => null };
    p.s.outCtx = {};
    p.cut();
    if (opts.typed) p.s.say(said);
    else p.hear(said);
    if (ear !== undefined) p.s.cuts.at(-1).ear = { heard: ear === null ? null : { text: ear, stretches: 1 } };
    await p.tool(tool, args);
    if (opts.again) {
      p.cut();
      p.hear(said);
      p.s.cuts.at(-1).ear = { heard: { text: ear, stretches: 1 } };
      await p.tool(tool, args);
    }
    const answers = p.sent.filter((x) => x.includes('functionResponses'));
    return { notRun: answers.filter((x) => x.includes('لم يُنفَّذ')).length, calls: answers.length, ev: p.events.filter((e) => e.startsWith('tool ')).map((e) => e.slice(0, 90)) };
  };
  const play = { surah: 26, from_ayah: 167, to_ayah: 167 };
  let r = await asked('قالوا لئن لم تنته يا لوط لتكونن من اقرأها لي.', 'قالوا لئن لم تنته يا لوط لتكونن من المخرجين', 'play_recitation', play);
  check('«…لتكونن من | اقرأها لي» with the ear reading the ayah: play_recitation not run', r.notRun === 1 && r.ev.length === 1, r);
  r = await asked('شغّل', 'Also the the jeans. Jeans? Yes.', 'play_recitation', { last_read: true });
  check('«شغّل» with the ear hearing a guest\'s English: not run', r.notRun === 1, r);
  r = await asked('مسلمين. افتح الآن.', "Vous êtes d'accord que j'éteigne la lumière ?", 'set_option', { name: 'screen', value: 'talk' });
  check('«افتح الآن» with the ear hearing French: the screen is not switched', r.notRun === 1, r);
  r = await asked('الآية التالية', 'قال سننظر أصدقت أم كنت من الكاذبين', 'play_recitation', play);
  check('«الآية التالية» with the ear reading recitation: not run', r.notRun === 1, r);
  r = await asked('اقرأها لي', 'اقرأها لي', 'play_recitation', play);
  check('the ear heard the request too: run', r.notRun === 0, r);
  r = await asked('اقرأها لي', 'إقرأها', 'play_recitation', play);
  check('…in its own spelling: run', r.notRun === 0, r);
  r = await asked('اقرأ', 'سارة', 'play_recitation', play);
  check('the ear has one word (it may be the same sound): run', r.notRun === 0, r);
  r = await asked('اقرأ', null, 'play_recitation', play);
  check('no second reading of that stretch: run, as before', r.notRun === 0, r);
  r = await asked('اقرأ لي ثلاث آيات من سورة الشعراء', 'يقرأ ثلاث ايات من سورة الشعراء', 'play_recitation', play);
  check('a request of several words is not a bare command: run', r.notRun === 0, r);
  r = await asked('اقرأ لي الآية', 'قالوا لئن لم تنته يا لوط', 'play_recitation', play);
  check('«اقرأ لي الآية» (three words): run', r.notRun === 0, r);
  r = await asked('اقرأها لي', 'قالوا لئن لم تنته يا لوط لتكونن من المخرجين', 'play_recitation', play, { typed: true });
  check('tapped or typed on the screen: run', r.notRun === 0, r);
  r = await asked('اقرأها لي', 'قالوا لئن لم تنته يا لوط لتكونن من المخرجين', 'play_recitation', play, { again: true });
  check('asked again within half a minute: the second call is run', r.notRun === 1 && r.calls === 2, r);
  r = await asked('قالوا لئن لم تنته يا لوط لتكونن من اقرأها لي.', 'قالوا لئن لم تنته يا لوط لتكونن من المخرجين', 'play_recitation', play, { screen: 'talk' });
  check('the conversation screen: as before', r.notRun === 0, r);
}

// ── 21. The teacher chaining recordings by itself ─────────────────────────────────────────────────────────────────
// The 11-21 live run (a2) of his 11-08 23:04 audio: «اقرأ» → play_recitation 26:6–8, then 19 calls in 8 s (ayah 7, 8, 9,
// 11, 12 … 25), each cutting the recording before it. While a recording plays nothing he says reaches the teacher.
{
  const p = page([26, 1], [26, 6, 0]);
  p.s.outCtx = {};
  p.s.mushafAudio = { pause() {} }; // a recording is playing
  await p.tool('play_recitation', { surah: 26, from_ayah: 7, to_ayah: 7 });
  const answer = p.sent.at(-1) ?? '';
  check('play_recitation while a recording plays: not run, the teacher told to wait', answer.includes('التلاوة ما زالت تُتلى') && p.events.includes('tool play_recitation while a recording plays: not run') && !p.events.some((e) => e.startsWith('mushaf ')), { answer: answer.slice(0, 160), ev: p.events });
  p.s.mushafAudio = null;
  await p.tool('play_recitation', { surah: 26, from_ayah: 7, to_ayah: 7 });
  check('…once it has ended: run', !(p.sent.at(-1) ?? '').includes('ما زالت تُتلى'), (p.sent.at(-1) ?? '').slice(0, 120));
}

// ── 22. Talk in another language is no request to open a place ────────────────────────────────────────────────────
// The 11-21 live runs of his 11-19 audio with a friend in the room: open_mushaf 27:1 on «So I will go with Prophet
// Solomon for a while.» (b2 f12, 25 s; he then read on from 27:27) and 27:22 with announced=true on «…and they are
// address to» (a3 f13, 153 s; the session ended with his place at 27:22). Both transcriptions wrote English.
{
  const open = async (said: string, ear: string | null | undefined, args: Record<string, unknown>, opts: { screen?: 'mushaf' | 'talk'; typed?: boolean; again?: boolean; atOnce?: boolean; before?: string } = {}) => {
    const p = page([27, 1], [27, 27, 0], opts.screen ?? 'mushaf');
    p.s.deps.ear = { feed() {}, warm() {}, rest() {}, close() {}, cut: async () => null };
    p.s.outCtx = {};
    if (opts.before) {
      p.hear(opts.before);
      p.cut();
    }
    p.hear(said);
    p.cut();
    if (ear !== undefined) p.s.cuts.at(-1).ear = { heard: ear === null ? null : { text: ear, stretches: 1 } };
    if (opts.typed) p.s.say('خذني إلى أول سورة النمل');
    await p.tool('open_mushaf', args);
    if (opts.again) {
      p.hear(said);
      p.cut();
      p.s.cuts.at(-1).ear = { heard: { text: ear, stretches: 1 } };
      await p.tool('open_mushaf', args);
    }
    if (opts.atOnce) await p.tool('open_mushaf', args);
    const answers = p.sent.filter((x) => x.includes('functionResponses'));
    return { pos: p.pos(), notOpened: answers.filter((x) => x.includes('لم يُفتح')).length, calls: answers.length, ev: p.events.filter((e) => e.startsWith('open ')).map((e) => e.slice(0, 120)) };
  };
  const solomon = 'So I will go with Prophet Solomon for a while.';
  let r = await open(solomon, 'So I will go with with Prophet Solomon for a while.', { surah: 27, ayah: 1 });
  check('«So I will go with Prophet Solomon for a while.» → open_mushaf 27:1: not opened, his place stays 27:27', r.pos === '27:27:0' && r.notOpened === 1 && r.ev.length === 1, r);
  r = await open('among them some people who are not, and they are address to', 'address to', { surah: 27, ayah: 22, announced: true });
  check('«…and they are address to» → open_mushaf 27:22 announced: not opened', r.pos === '27:27:0' && r.notOpened === 1, r);
  r = await open('Go to verse 22', 'Go to verse 22.', { surah: 27, ayah: 22, announced: true });
  check('a request in English that names the place («Go to verse 22»): opened', r.pos === '27:22:0' && r.notOpened === 0, r);
  r = await open('Ouvre la sourate depuis le début', 'Ouvre la sourate depuis le début.', { surah: 27, ayah: 1, announced: true });
  check('…in French («la sourate»): opened', r.pos === '27:1:0', r);
  r = await open('Open An-Naml again please', 'Open An-Naml again, please.', { surah: 27, ayah: 1, announced: true });
  check('…that names the surah («An-Naml»): opened', r.pos === '27:1:0', r);
  r = await open('posible bilişim troisième', 'وإني مرسلة إليهم بهدية فناظرة', { surah: 27, ayah: 36 });
  check('his recitation written in Latin letters, the second ear reading Arabic: opened as before', r.pos === '27:36:0', r);
  r = await open(solomon, null, { surah: 27, ayah: 1 });
  check('no second reading of that stretch: opened as before', r.pos === '27:1:0', r);
  r = await open(solomon, undefined, { surah: 27, ayah: 1 });
  check('…nor any yet asked for: opened as before', r.pos === '27:1:0', r);
  r = await open(solomon, solomon, { surah: 27, ayah: 1 }, { before: 'خذني إلى أول سورة النمل' });
  check('an Arabic request in the seconds before it: opened', r.pos === '27:1:0', r);
  r = await open(solomon, solomon, { surah: 27, ayah: 1 }, { again: true });
  check('asked again within half a minute: the second call opens', r.pos === '27:1:0' && r.notOpened === 1 && r.calls === 2, r);
  r = await open(solomon, solomon, { surah: 27, ayah: 1 }, { atOnce: true });
  check('the same call again at once, nothing heard since (a5 f13, 0.8 s later): still not opened', r.pos === '27:27:0' && r.notOpened === 2 && r.calls === 2, r);
  r = await open(solomon, solomon, { surah: 27, ayah: 1, announced: true }, { typed: true });
  check('a request typed or tapped after it: opened', r.pos === '27:1:0', r);
  r = await open(solomon, solomon, { surah: 27, ayah: 1 }, { screen: 'talk' });
  check('the conversation screen: as before', r.pos === '27:1:0' && r.notOpened === 0, r);
  // the teacher's «أتريد الانتقال إلى سورة يونس؟» (§11) answered in another language: his answer, not talk
  const p = page([27, 1], [27, 27, 0]);
  p.s.deps.ear = { feed() {}, warm() {}, rest() {}, close() {}, cut: async () => null };
  p.cut();
  p.hear('سورة يونس');
  await p.tool('open_mushaf', { surah: 10, ayah: 1, announced: true });
  const asked = p.pos();
  p.say('أتريد الانتقال إلى سورة يونس؟');
  p.cut();
  p.hear('Oui.');
  p.s.cuts.at(-1).ear = { heard: { text: 'Oui.', stretches: 1 } };
  await p.tool('open_mushaf', { surah: 10, ayah: 1, announced: true });
  check('«سورة يونس» asked about first, then «Oui.»: opened', asked === '27:27:0' && p.pos() === '10:1:0', { asked, pos: p.pos(), ev: p.events.filter((e) => e.startsWith('open ') || e.includes('repeated')) });
}

// ── 20. The teacher naming its silence ─────────────────────────────────────────────────────────────────────────────
// The 11-21 live run (a2) of his 11-08 23:02 audio: «(صمت)» played at 6.4, 39.2 and 45.6 s.
{
  const kept = ['(صمت)', '(صمت).', '«صمت»', '[السكوت]', 'صمت تام.', '(صَمْت)'].filter((x) => cleanSpoken(x) !== '');
  check('«(صمت)», «[السكوت]», «صمت تام.»: nothing to say', kept.length === 0, kept);
  check('…a sentence that holds the word is said', cleanSpoken('الصمت هنا أفضل، تابع') !== '' && cleanSpoken('أعِد') === 'أعِد', [cleanSpoken('الصمت هنا أفضل، تابع'), cleanSpoken('أعِد')]);
}

console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
