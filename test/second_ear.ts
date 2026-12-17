// The second ear (client/src/live/ear.ts; user 2026-11-10: a second opinion on the audio before «أعِد»), three ways:
// - secondOpinion(): what a second transcript may vouch for, and what it may not (a word the first one heard passed
//   over, a reading that stops short of the first one's);
// - the session, through its real mic path and handle(), with an ear that answers what the test says: a «أعِد» on a
//   stretch the ear read right is not played, and it is played at once when the ear read it wrong, cannot tell, or is
//   not there; when the ear's words are still on their way the «أعِد» waits for them, half a second at most;
// - LiveEar's protocol against a socket that records what is sent: one activity per stretch, the stretch before sent
//   again ahead of the next one, nothing sent while a final is awaited, a stretch with a frame missing never vouched for.
// The cases are his 11-09 night sessions (archive/campaign-2026-11-10/N1-night-sessions.md).
// Build: client/node_modules/.bin/esbuild test/second_ear.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/ear.mjs
// Run:   node /tmp/hw/ear.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { LiveEar, secondOpinion, type Heard } from '../client/src/live/ear';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';

const g = globalThis as any;
const sockets: FakeWS[] = [];
class FakeWS {
  static OPEN = 1;
  readyState = 0;
  sent: any[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  binaryType = '';
  bufferedAmount = 0;
  slow = false; // nothing it is given leaves: bufferedAmount only grows
  constructor(public url: string) {
    sockets.push(this);
  }
  send(x: string) {
    this.sent.push(JSON.parse(x));
    if (this.slow) this.bufferedAmount += x.length;
  }
  close() {
    this.readyState = 3;
  }
  up() {
    this.readyState = 1;
    this.onopen?.();
    this.say({ setupComplete: {} });
  }
  say(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}
g.WebSocket = FakeWS;
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json') as any[], surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
const quran = mushaf.quran;
g.fetch = async () => ({ ok: false, status: 404 });
const text = (s: number, a: number) => n(quran.find((x) => x.s === s && x.a === a).c);
const tick = () => new Promise<void>((r) => setImmediate(r));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

// ── 1. secondOpinion ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const ayat = rangeFrom(quran, 26, 30);
  let ayat0 = ayat; // the range the last scene was set in
  /** The tracker's word index of the k-th word of ayah (s, a), and the first hearing a transcript `first` leaves. */
  const scene = (at: [number, number, number], first: string) => {
    const t = new PositionTracker();
    t.setRange(at[1] < 30 ? (ayat0 = rangeFrom(quran, 26, 1)) : (ayat0 = ayat), false, mushaf.diffs);
    t.matched = 6;
    t.startAt(quran.find((x) => x.s === at[0] && x.a === at[1]), at[2]);
    const m = t.mark();
    t.feed(first + ' ');
    return { at: m.at, first: t.heardSince(m) };
  };
  // 26:55 «وَإِنَّهُمْ لَنَا لَغَآئِظُونَ» written «وإنهم لنا لغائبون» by the live transcript (23:10, 101 s): a false «أعد»
  let s = scene([26, 55, 0], 'وإنهم لنا لغائبون');
  let o = secondOpinion(ayat, mushaf.diffs, s.at, 'وإنهم لنا لغائظون', s.first);
  check('«لغائبون» in the first transcript, «لغائظون» in the second: it reads right', o.right && o.why === 'followed', o);
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'وإنهم لنا لغائبون', s.first);
  check('…the same wrong word in the second: it does not', !o.right, o);
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'وإنهم', s.first);
  check('…one word alone: too short to vouch', !o.right && o.why === 'too short', o);
  // 26:36 «قَالُوٓاْ أَرْجِهِۦ وَأَخَاهُ وَابْعَثْ فِے اِ۬لْمَدَآئِنِ حَٰشِرِينَ», said without «وأخاه» (22:52, 442 s): a real mistake.
  // The live transcription wrote the same audio «قالوا أرجه وأخاه» (the stretch alone) and the whole ayah (with what follows)
  s = scene([26, 36, 0], 'قالوا أرجه وابعث');
  check('«قالوا أرجه وابعث»: the first hearing has «وأخاه» passed over between two words it followed', s.first.passed >= 0 && s.first.words === 3, s.first);
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'قالوا أرجه وأخاه', s.first);
  check('…a second transcript «قالوا أرجه وأخاه» stops before the «وابعث» the first one has: no', !o.right && /stops before|passed over/.test(o.why), o);
  s = scene([26, 36, 0], 'قالوا أرجه وابعث في المدائن حاشرين');
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'قالوا أرجه وأخاه وابعث في المدائن حاشرين', s.first);
  check('…and one that writes the whole ayah does not make the word good: no', !o.right && /passed over/.test(o.why), o);
  // …but a word lost at a cut (two stretches) is the transcription's own loss: the second reading may vouch for it
  {
    const t = new PositionTracker();
    t.setRange(ayat, false, mushaf.diffs);
    t.matched = 6;
    t.startAt(quran.find((x) => x.s === 26 && x.a === 36), 0);
    const m = t.mark();
    t.feed('قالوا أرجه ');
    const cut = t.mark();
    t.feed('وابعث في المدائن حاشرين ');
    const first = t.heardSince(m, [cut.trail]);
    o = secondOpinion(ayat, mushaf.diffs, m.at, 'قالوا أرجه وأخاه وابعث في المدائن حاشرين', first);
    check('a word missing at the cut between two stretches is not «passed over»: the second reading vouches', first.passed < 0 && o.right, { first, o });
  }
  // 26:63 «أن اضرب بعصاك الحجر» (23:14, 30 s: a real slip), then put right in the same breath
  s = scene([26, 63, 4], 'ان اضرب بعصاك الحجر');
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'أن اضرب بعصاك الحجر', s.first);
  check('«الحجر» for «البحر» in both transcripts: no', !o.right, o);
  s = scene([26, 63, 4], 'انضرب بعصاك الحجر انضرب بعصاك البحر فانفلك');
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'أن اضرب بعصاك الحجر أن اضرب بعصاك البحر فانفلق', s.first);
  check('…«الحجر», then «أن اضرب بعصاك البحر فانفلق»: put right by himself («corrected»)', o.right && o.why === 'corrected', o);
  // 26:42 due, al-Aʿraf's words said (23:02, 82 s): a real mistake
  s = scene([26, 42, 0], 'قالوا يا موسى إما أن تلقي وإما أن نكون نحن الملقين');
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'قالوا يا موسى إما أن تلقي وإما أن نكون نحن الملقين', s.first);
  check('words of another surah where 26:42 is due: no', !o.right, o);
  // 26:1 «طسٓمٓ» written «طس» by the live transcript, «ط س م» (letters apart) by the second ear (22:49 replayed, 35 s): the
  // letters are one word, read right
  s = scene([26, 1, 0], 'طس تلك آيات الكتاب المبين');
  o = secondOpinion(ayat0, mushaf.diffs, s.at, 'ط س م تلك آيات الكتاب المبين', s.first);
  check('«ط س م» in the second transcript: the opening letters are one word, «طسم», read right', o.right && o.words === 5, o);
  // 26:15 «…إنا رسول رب العالمين», then back to its start «فاتيا فرعون فقولا» (22:52 replayed, 166 s): the second reading got as
  // far as the first one and went back over words it had read right
  s = scene([26, 15, 6], 'العالمين فاتيا فرعون فقولا');
  o = secondOpinion(ayat0, mushaf.diffs, s.at, 'العالمين فاتيا فرعون فقولا', s.first);
  check('a reading that got as far as the first one, then went back to the ayah\'s start and read on right: it reads right', o.right, o);
  o = secondOpinion(ayat0, mushaf.diffs, s.at, 'فاتيا فرعون فقولا', s.first);
  check('…but one that never got there does not', !o.right && /stops before|short of/.test(o.why), o);
  // a second transcript that heard less than the first
  s = scene([26, 61, 0], 'فلما تراءى الجمعان قال أبو موسى إنا لمدركون');
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'فلما تراءى الجمعان', s.first);
  check('a second transcript shorter than the first one: no', !o.right && /short of/.test(o.why), o);
  o = secondOpinion(ayat, mushaf.diffs, s.at, 'فلما تراءى الجمعان قال أصحاب موسى إنا لمدركون', s.first);
  check('«أبو موسى» in the first, «أصحاب موسى» in the second (23:10, 193 s): it reads right', o.right, o);
}

// heardOn: the words a reading ending so holds from `at`, right after the word before it
{
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 26, 15), false, mushaf.diffs); // (Warsh's 26:15 is «فَاتِيَا فِرْعَوْنَ…»)
  t.matched = 6;
  t.startAt(quran.find((x) => x.s === 26 && x.a === 15), 0);
  t.feed('فاتيا فرعون فقولا إنا رسول ');
  const at = t.at(); // «رَبِّ»
  const w = (x: string) => n(x).split(' ');
  check('heardOn: «…رسول رب» holds the one word at his place', t.heardOn(at, w('فقولا إنا رسول رب')) === 1, t.heardOn(at, w('فقولا إنا رسول رب')));
  check('heardOn: «…رسول رب العالمين» holds two', t.heardOn(at, w('إنا رسول رب العالمين')) === 2, t.heardOn(at, w('إنا رسول رب العالمين')));
  check('heardOn: «…إنا رسول» holds none (it ends where his place is)', t.heardOn(at, w('فقولا إنا رسول')) === 0, t.heardOn(at, w('فقولا إنا رسول')));
  check('heardOn: «رب» after another word than the one before his place holds none', t.heardOn(at, w('فقولا إنا رب')) === 0, t.heardOn(at, w('فقولا إنا رب')));
}

// ── 2. the session ────────────────────────────────────────────────────────────────────────────────────────────────
let now = 1_000_000;
const realNow = Date.now;
/** A session resumed at (s, a): `read(sec, heard, …pieces)` is a stretch said and cut, what the ear heard of it
 *  (undefined: its words are still on their way; `ear.land()` brings them), and its first transcript in pieces. */
function session(at: [number, number, number?], withEar = true) {
  Date.now = () => now;
  const events: string[] = [], sent: any[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}),
  });
  const waiting: ((h: Heard | null) => void)[] = [];
  let next: Heard | null | undefined;
  const fed: (string | null)[] = [];
  const ear = {
    feed: (d: string | null) => void fed.push(d),
    cut: () => new Promise<Heard | null>((done) => (next === undefined ? waiting.push(done) : done(next))),
    warm() {},
    close() {},
    land: (h: Heard | null) => waiting.shift()?.(h),
  };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 }, ear: withEar ? ear : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send: (x: string) => sent.push(JSON.parse(x)), close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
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
  const read = async (sec: number, heard: Heard | null | undefined, ...pieces: string[]) => {
    next = heard;
    for (let i = 0; i < sec * 10; i++) frame(loud);
    for (let i = 0; i < 6; i++) frame(new Float32Array(1600));
    for (const p of pieces) {
      now += 60;
      s.handle({ serverContent: { inputTranscription: { text: p } } });
    }
    await tick();
  };
  const silent = () => s.handle({ serverContent: { generationComplete: true } });
  /** The model says `said`; `end`: its generation ends too. */
  const reply = (said: string, end = true) => {
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    if (end) s.handle({ serverContent: { generationComplete: true } });
  };
  const muted = () => events.filter((e) => e.startsWith('muted')).at(-1) ?? '';
  return { s, events, read, silent, reply, teacher, muted, ear, fed, sent };
}
const two = (text: string): Heard => ({ text, stretches: 2 });

{
  // 23:10 at 193 s: «فلما تراءى الجمعان قال أصحاب موسى إنا لمدركون» read right, written «…قال | أبو موسى إنا لمدركون»; «أعد»
  const t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, two('فأتبعوهم مشرقين فلما تراءى الجمعان قال أصحاب موسى إنا لمدركون'), 'فلما تراءى الجمعان قال', 'أبو موسى إنا لمدركون');
  t.reply('أعِد');
  check('«أبو موسى» written for «أصحاب موسى», the second ear read the ayah right: «أعد» is not played', !t.teacher.length && t.muted().startsWith('muted (second ear: followed)'), { teacher: t.teacher, muted: t.muted() });
  check('…and what it heard is kept with the session', t.events.some((e) => e.startsWith('second ear: «') && e.includes('أصحاب موسى')), t.events.filter((e) => e.startsWith('second ear')));
  check('…the ear was given every frame the teacher got', t.fed.length > 90 && t.fed.every((d) => typeof d === 'string'), t.fed.length);
}
{
  // the same, and the second ear wrote the same wrong word: the «أعد» is the teacher's to say
  const t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, two('فأتبعوهم مشرقين فلما تراءى الجمعان قال أبو موسى إنا لمدركون'), 'فلما تراءى الجمعان قال', 'أبو موسى إنا لمدركون');
  t.reply('أعِد');
  check('…the second ear wrote «أبو موسى» too: played', t.teacher.length === 1 && !t.muted(), { teacher: t.teacher, muted: t.muted() });
}
{
  // no ear at all (deps.ear unset), and an ear that cannot tell (null): played at once, as before
  let t = session([26, 60], false);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, null, 'فلما تراءى الجمعان قال', 'أبو موسى إنا لمدركون');
  t.reply('أعِد', false);
  check('no second ear: «أعد» is played as soon as it is said', t.teacher.length === 0 && t.s.voiced === true, { voiced: t.s.voiced });
  t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, null, 'فلما تراءى الجمعان قال', 'أبو موسى إنا لمدركون');
  t.reply('أعِد', false);
  check('an ear that cannot tell (null): played as soon as it is said', t.s.voiced === true && !t.s.earWait, { voiced: t.s.voiced });
}
{
  // the «أعد» may be about the stretch before the last one, and the ear heard only the last (stretches: 1): no opinion
  const t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(4, null, 'فلما تراءى الجمعان قال');
  t.silent();
  await t.read(4, { text: 'أصحاب موسى إنا لمدركون', stretches: 1 }, 'أبو موسى إنا لمدركون');
  t.reply('أعِد');
  check('the ear heard only the last of the two stretches the «أعد» may be about: played', t.teacher.length === 1, { teacher: t.teacher, muted: t.muted() });
}
{
  // 22:52 at 442 s: «قالوا أرجه وابعث في المدائن حاشرين», «وأخاه» left out (a real mistake); the second ear writes the whole ayah
  const t = session([26, 35]);
  await t.read(6, null, text(26, 35));
  t.silent();
  await t.read(6, two('يريد أن يخرجكم من أرضكم بسحره فماذا تأمرون قالوا أرجه وأخاه وابعث في المدائن حاشرين'), 'قالوا أرجه وابعث', 'في المدائن حاشرين');
  t.reply('أعِد');
  check('«وأخاه» left out, written in by the second ear: «أعد» is played', t.teacher.length === 1 && !t.muted(), { teacher: t.teacher, muted: t.muted(), ear: t.events.filter((e) => e.startsWith('second ear')) });
}
{
  // 23:14 at 30 s: «أن اضرب بعصاك الحجر» (a real slip), heard so by both
  const t = session([26, 63]);
  await t.read(5, null, 'فأوحينا إلى موسى');
  t.silent();
  await t.read(4, two('فأوحينا إلى موسى أن اضرب بعصاك الحجر'), 'أن اضرب بعصاك الحجر');
  t.reply('أعِد');
  check('«الحجر» for «البحر», heard so by the second ear too: played', t.teacher.length === 1 && !t.muted(), { teacher: t.teacher, muted: t.muted() });
}
{
  // 22:52 replayed, 166 s: «…فقولا إنا رسول | العالمين | …», «رب» lost by the live transcript at the cut, so his place
  // stays at «رب» and «العالمين» reads as «رب» passed over; the ear's window begins at that cut, and its reading of the
  // stretch before ended «…رسول رب»: the word is heard, the stretches read right
  const t = session([26, 15]);
  await t.read(4, { text: 'فاتيا فرعون فقولا إنا رسول رب', stretches: 1 }, 'فاتيا فرعون فقولا إنا رسول');
  t.silent();
  await t.read(2, two('فقولا إنا رسول رب العالمين'), 'العالمين');
  t.silent();
  await t.read(4, two('العالمين أن أرسل معنا بني إسرائيل'), 'أن أرسل معنا بني إسرائيل');
  t.reply('أعِد');
  check('a word the live transcript lost at the window\'s first cut, heard by the ear just before: «أعد» not played', !t.teacher.length && t.muted().startsWith('muted (second ear: followed, +1 at the cut)'), { teacher: t.teacher, muted: t.muted(), ear: t.events.filter((e) => e.startsWith('second ear')) });
}
{
  // …and when the ear did not hear it either, it is left out for both: played
  const t = session([26, 15]);
  await t.read(4, { text: 'فاتيا فرعون فقولا إنا رسول', stretches: 1 }, 'فاتيا فرعون فقولا إنا رسول');
  t.silent();
  await t.read(2, two('فقولا إنا رسول العالمين'), 'العالمين');
  t.silent();
  await t.read(4, two('العالمين أن أرسل معنا بني إسرائيل'), 'أن أرسل معنا بني إسرائيل');
  t.reply('أعِد');
  check('…the ear\'s reading before it lacks «رب» too: played', t.teacher.length === 1 && !t.muted(), { teacher: t.teacher, muted: t.muted(), ear: t.events.filter((e) => e.startsWith('second ear')) });
}
{
  // the ear's words are still on their way when the «أعد» comes: it waits for them, the generation's end with it
  const t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, undefined, 'فلما تراءى الجمعان قال', 'أبو موسى إنا لمدركون');
  const gens = () => t.events.filter((e) => e.startsWith('gen ')).length;
  const g0 = gens();
  t.reply('أعِد');
  check('the second ear has not answered yet: the «أعد» waits (not played, not muted, the generation not ended)', !t.teacher.length && !t.muted() && !!t.s.earWait && gens() === g0, { wait: !!t.s.earWait, gens: gens() - g0 });
  t.ear.land(two('فأتبعوهم مشرقين فلما تراءى الجمعان قال أصحاب موسى إنا لمدركون'));
  await tick();
  check('…its words come and read right: not played, and the generation ends then', !t.teacher.length && t.muted().startsWith('muted (second ear: followed)') && !t.s.earWait && gens() === g0 + 1, { muted: t.muted(), gens: gens() - g0 });
  check('…and how long the «أعد» waited is kept with the session', t.events.some((e) => /^second ear: «أعِد» waited \d+ ms, dropped$/.test(e)), t.events.filter((e) => e.includes('waited')));
}
{
  const t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, undefined, 'فلما تراءى الجمعان قال', 'أبو موسى إنا لمدركون');
  t.reply('أعِد');
  t.ear.land(two('فأتبعوهم مشرقين فلما تراءى الجمعان قال أبو موسى إنا لمدركون'));
  await tick();
  check('…its words come and do not read right: played then', t.teacher.length === 1 && !t.muted() && !t.s.earWait, { teacher: t.teacher, muted: t.muted() });
}
{
  // P4 (2026-12-15): whether a «أعِد» waits is asked of earWaiting(), not of the whole opinion (its costliest step):
  // the same answer as earOpinion() === 'wait', before the ear's words, after them, with no ear
  const t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, undefined, 'فلما تراءى الجمعان قال', 'أبو موسى إنا لمدركون');
  const before = [t.s.earWaiting(), t.s.earOpinion()];
  t.ear.land(two('فأتبعوهم مشرقين فلما تراءى الجمعان قال أبو موسى إنا لمدركون'));
  await tick();
  const after = [t.s.earWaiting(), t.s.earOpinion()];
  check('earWaiting(): true while the ear\'s words are on their way, as earOpinion() says \'wait\'', before[0] === true && before[1] === 'wait', before);
  check('…false once they came, when earOpinion() gives its reading', after[0] === false && typeof after[1] === 'object' && after[1] !== null, after);
  const u = session([26, 60], false);
  await u.read(3, null, text(26, 60));
  check('…false with no second ear (earOpinion() null)', u.s.earWaiting() === false && u.s.earOpinion() === null);
}
{
  const t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, undefined, 'فلما تراءى الجمعان قال', 'أبو موسى إنا لمدركون');
  t.reply('أعِد');
  const t0 = realNow();
  while (t.s.earWait && realNow() - t0 < 2000) await sleep(20);
  const waited = realNow() - t0;
  check('…no word from the ear: the «أعد» plays after half a second, no later', t.teacher.length === 1 && waited >= 400 && waited < 900 && t.events.includes('second ear: no words in time'), { waited, teacher: t.teacher });
  // (the session's clock here is the test's own, which only frames move: the half second itself is measured above)
  check('…the wait is kept with the session, played', t.events.some((e) => /^second ear: «أعِد» waited \d+ ms, played$/.test(e)), t.events.filter((e) => e.includes('waited')));
  t.ear.land(two('فأتبعوهم مشرقين فلما تراءى الجمعان قال أصحاب موسى إنا لمدركون'));
  await tick();
  check('…and words that come after that change nothing', t.teacher.length === 1 && !t.muted(), { teacher: t.teacher, muted: t.muted() });
}
{
  // a stretch the first transcript vouches for needs no second reading: the ear is not consulted
  const t = session([26, 60]);
  await t.read(3, null, text(26, 60));
  t.silent();
  await t.read(6, two('كلام آخر تماما'), 'فلما تراءى الجمعان قال', 'أصحاب موسى إنا لمدركون');
  t.reply('أعِد');
  check('a stretch the first transcript followed whole: muted by its own guard, the ear not asked', !t.teacher.length && /^muted \((followed|breath)\)/.test(t.muted()) && !t.events.some((e) => e.startsWith('second ear')), { muted: t.muted() });
}
{
  // the teacher's link is behind (audio waiting in its socket): the ear's copy is not sent, and it is told so
  const t = session([26, 60]);
  t.s.ws.bufferedAmount = 60_000;
  await t.read(2, null, text(26, 60));
  check('the teacher\'s socket has a second of audio waiting: the ear is given no frame', t.fed.length > 20 && t.fed.every((d) => d === null), t.fed.length);
}
Date.now = realNow;

// ── 3. LiveEar ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const notes: string[] = [];
  const ear = new LiveEar(async () => ({ token: 'tok', model: 'models/x' }), (w) => notes.push(w));
  ear.feed('early', true); // not warm yet: not taken
  ear.warm();
  await tick();
  const ws = sockets.at(-1)!;
  const kinds = () => ws.sent.map((m) => (m.setup ? 'setup' : m.realtimeInput.activityStart ? 'start' : m.realtimeInput.activityEnd ? 'end' : m.realtimeInput.audio.data));
  ear.feed('a0', false);
  ear.feed('a1', true);
  const pa = ear.cut(); // (cut while it connects: too old to wait for once it is up)
  ear.feed('b0', false);
  ws.up();
  check('the token goes in the address, the setup names the model', ws.url.endsWith('access_token=tok') && ws.sent[0].setup?.model === 'models/x', ws.sent[0]);
  check('a stretch cut while it connected is answered null, the one under way goes out', (await pa) === null && kinds().join(' ') === 'setup start b0', kinds());
  ear.feed('b1', true);
  ear.feed('b2', true);
  const pb = ear.cut();
  check('a stretch: activityStart, its frames, activityEnd', kinds().join(' ') === 'setup start b0 b1 b2 end', kinds());
  ear.feed('c0', false);
  check('nothing is sent while the final is awaited', kinds().at(-1) === 'end', kinds());
  ws.say({ serverContent: { inputTranscription: { text: 'كلمات ' } } });
  ws.say({ serverContent: { generationComplete: true } });
  check('…the stretch under way when it began to listen is never vouched for (its beginning was not heard)', (await pb) === null, await pb);
  check('…and the next stretch\'s frames follow at once (no stretch sent again: the last was not whole)', kinds().join(' ') === 'setup start b0 b1 b2 end start c0', kinds());
  ear.feed('c1', true);
  ear.feed('c2', true);
  ear.feed('c3', false);
  const pc = ear.cut();
  ws.say({ serverContent: { inputTranscription: { text: ' فلما تراءى ' } } });
  ws.say({ serverContent: { inputTranscription: { text: 'الجمعان' }, generationComplete: true } });
  check('a whole stretch: its words, in one piece or several', JSON.stringify(await pc) === JSON.stringify({ text: 'فلما تراءى الجمعان', stretches: 1 }), await pc);
  const n0 = ws.sent.length;
  ear.feed('d0', false);
  ear.feed('d1', true);
  const pd = ear.cut();
  check('the next stretch begins with the one before it, from his first sound (one quiet frame before it kept here)', kinds().slice(n0).join(' ') === 'start c0 c1 c2 c3 d0 d1 end', kinds().slice(n0));
  ws.say({ serverContent: { inputTranscription: { text: 'فلما تراءى الجمعان قال أصحاب موسى' }, generationComplete: true } });
  check('…and its words cover both', JSON.stringify(await pd) === JSON.stringify({ text: 'فلما تراءى الجمعان قال أصحاب موسى', stretches: 2 }), await pd);
  // a frame the ear was not given
  ear.feed('e0', true);
  ear.feed(null);
  ear.feed('e2', true);
  const pe = ear.cut();
  ws.say({ serverContent: { inputTranscription: { text: 'شيء' }, generationComplete: true } });
  check('a stretch with a frame it was not given: null', (await pe) === null, await pe);
  const n1 = ws.sent.length;
  ear.feed('f0', true);
  const pf = ear.cut();
  check('…and that stretch is not sent again before the next', kinds().slice(n1).join(' ') === 'start f0 end', kinds().slice(n1));
  const t0 = Date.now();
  const hf = await pf;
  check('no final at all: null after a second and a half', hf === null && Date.now() - t0 >= 1300 && Date.now() - t0 < 2500, { hf, ms: Date.now() - t0 });
  // the connection ends (Google's 10 minutes): another one, and what waited is answered null
  ear.feed('g0', true);
  const pg = ear.cut();
  const before = sockets.length;
  ws.onclose?.({ code: 1000, reason: 'time' });
  check('the connection closes: the stretch waiting is answered null', (await pg) === null, null);
  await sleep(450);
  check('…and another connection is opened while he recites', sockets.length === before + 1, sockets.length - before);
  ear.close();
  ear.feed('h0', true);
  check('closed: nothing more is taken', (await ear.cut()) === null, null);
}
{
  // the stretch before, sent again at once when the next one opens (~4 KB a frame), is no sign of a slow link by itself
  // (it was: 45 % of the stretches of a live run went unvouched, 11-10); a socket already behind is
  const ear = new LiveEar(async () => ({ token: 'tok', model: 'models/x' }));
  const big = (k: string) => k + 'A'.repeat(4300);
  ear.feed(big('z'), true); // (a frame of the stretch under way before it listens)
  ear.warm();
  await tick();
  const ws = sockets.at(-1)!;
  ws.up();
  const final = (text: string) => ws.say({ serverContent: { inputTranscription: { text }, generationComplete: true } });
  for (let i = 0; i < 3; i++) ear.feed(big('a' + i), true);
  let p = ear.cut();
  final('أول');
  await p; // (the stretch under way when it began to listen: never vouched for)
  for (let i = 0; i < 30; i++) ear.feed(big('b' + i), true);
  p = ear.cut();
  final('فلما تراءى الجمعان');
  const hb = await p;
  ws.slow = true;
  for (let i = 0; i < 5; i++) ear.feed(big('c' + i), true);
  const behind = ws.bufferedAmount;
  p = ear.cut();
  final('فلما تراءى الجمعان قال أصحاب موسى');
  const hc = await p;
  check('3 s of the stretch before sent again at once (~130 KB queued): the next stretch is still whole, both heard', hb?.stretches === 1 && hc?.stretches === 2 && behind > 120_000, { hb, hc, behind });
  // the socket is behind before the next stretch opens: the one before is not sent again, and a frame is not sent either
  for (let i = 0; i < 3; i++) ear.feed(big('d' + i), true);
  p = ear.cut();
  final('قال كلا');
  const hd = await p;
  check('…a socket already more than ~2 s behind: the stretch is not sent again, a frame is held back, no opinion', hd === null, { hd, buffered: ws.bufferedAmount });
  ear.close();
}
{
  // warmed before the stretch's first frame (the session's start, 12-05): that stretch is whole, and heard
  const ear = new LiveEar(async () => ({ token: 'tok', model: 'models/x' }));
  ear.warm();
  await tick();
  const ws = sockets.at(-1)!;
  ws.up();
  for (let i = 0; i < 3; i++) ear.feed('f' + i, true);
  const p = ear.cut();
  ws.say({ serverContent: { inputTranscription: { text: 'لكن الله يشهد' }, generationComplete: true } });
  const h = await p;
  check('warmed before his first frame: the first stretch is heard (it was «not whole»: null)', h?.text === 'لكن الله يشهد', h);
  ear.close();
}
{
  // connections that never come up: three, then none for a while
  const notes: string[] = [];
  const before = sockets.length;
  const ear = new LiveEar(async () => { throw new Error('quota'); }, (w) => notes.push(w));
  ear.warm();
  await sleep(1500);
  check('the token refused three times: «second ear off», no fourth try', notes.length === 1 && notes[0].startsWith('second ear off') && sockets.length === before, notes);
  ear.warm();
  await sleep(50);
  check('…and warm() does not try again at once', notes.length === 1, notes);
  ear.close();
}
{
  // 12-15 21:24: the phone's network gone for ~5 s; the ear's three tries came within a second, «second ear off: Failed
  // to fetch» at 9 s, the teacher's own connection back at 13 s: the ear was to stay off for RETRY_MS (60 s)
  const notes: string[] = [];
  let down = true;
  const ear = new LiveEar(async () => {
    if (down) throw new TypeError('Failed to fetch');
    return { token: 'tok', model: 'models/x' };
  }, (w) => notes.push(w));
  ear.warm();
  await sleep(1500);
  const before = sockets.length;
  check('12-15 21:24: the network down, three tries in a second: «second ear off: Failed to fetch»', notes.length === 1 && /^second ear off: .*Failed to fetch/.test(notes[0]), notes);
  down = false;
  ear.warm();
  await tick();
  check('…warm() within the minute: still no try (as before)', sockets.length === before, { sockets: sockets.length - before });
  ear.revive();
  await tick();
  check('…revive() (the teacher\'s connection is back): it connects again at once', sockets.length === before + 1, { sockets: sockets.length - before });
  const ws = sockets.at(-1)!;
  ws.up();
  for (let i = 0; i < 3; i++) ear.feed('f' + i, true);
  const p = ear.cut();
  ws.say({ serverContent: { inputTranscription: { text: 'لكن الله يشهد' }, generationComplete: true } });
  check('…and hears the next stretch', (await p)?.text === 'لكن الله يشهد');
  ear.revive();
  await tick();
  check('…revive() on an ear that is on: nothing new', sockets.length === before + 1, { sockets: sockets.length - before });
  ear.close();
  // an ear let go (rest) is not woken by revive
  const e2 = new LiveEar(async () => ({ token: 'tok', model: 'models/x' }));
  const b2 = sockets.length;
  e2.rest();
  e2.revive();
  await tick();
  check('an ear let go (rest): revive() opens nothing', sockets.length === b2, { sockets: sockets.length - b2 });
  e2.close();
}
console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
