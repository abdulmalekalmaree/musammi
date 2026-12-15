// «افتح» written from a stretch too thin to hold it is asked of the second ear before the fath plays (session.ts
// thinFath, fathIfHeard). Live, 12-05 (W2): his very quiet «جاءهم نصرنا» (12-05 02:42), cut as a stretch of its own, was
// written «افتح سورة» by Google in 2 of 12 runs and the recording played over the rest of his recitation; the second ear
// had no word for that stretch. A clear «افتح» is obeyed at once, as ever: no wait is added to it.
// Through the session's real mic path (onMic, the segmenter) and handle(), with an ear that answers what the test says.
// Build: client/node_modules/.bin/esbuild test/fath_thin.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/fath_thin.mjs
// Run:   node /tmp/hw/fath_thin.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import type { Heard } from '../client/src/live/ear';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
import { NOISE } from '../client/src/live/pauses';

const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
g.fetch = async () => ({ ok: false, status: 404 });
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf = { key: 'warsh', quran: j('quran.json') as any[], surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
const text = (s: number, a: number) => n(mushaf.quran.find((x) => x.s === s && x.a === a).c);
const tick = () => new Promise<void>((r) => setImmediate(r));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

let now = 1_000_000;
/** A session resumed at 12:110 that has read its first words at his level (RMS 0.14). `say(sec, level, heard, text)`:
 *  a stretch of `sec` seconds at `level` of his level, cut, what the second ear heard of it (undefined: its words are
 *  still on their way, `ear.land()` brings them), and what the first transcript wrote. */
async function session(withEar = true) {
  Date.now = () => now;
  const events: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
  const waiting: ((h: Heard | null) => void)[] = [];
  let next: Heard | null | undefined;
  const ear = {
    feed() {},
    cut: () => new Promise<Heard | null>((done) => (next === undefined ? waiting.push(done) : done(next))),
    warm() {},
    close() {},
    land: (h: Heard | null) => waiting.shift()?.(h),
  };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: 12, a: 110, w: 0, ago: 1 }, ear: withEar ? ear : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.playFath = () => {}; // (the clip itself is fath_run.ts's; here: was the fath asked for or not)
  s.outCtx = { currentTime: 100 };
  s.resume();
  s.noteOnReopen = '';
  s.closing = false;
  const frame = (amp: number) => {
    now += 100;
    s.closing = false; // the turn is open again (no reopen timer in a test)
    s.onMic(new Float32Array(1600).map((_, i) => amp * Math.sin(i / 3)));
  };
  const say = async (sec: number, level: number, heard: Heard | null | undefined, written: string, voiced?: number) => {
    next = heard;
    for (let i = 0; i < Math.round(sec * 10); i++) frame(0.2 * level);
    for (let i = 0; i < 4; i++) frame(0); // (the cut on the third; the next stretch's voice is back 460 ms after this one's)
    now += 60;
    if (voiced !== undefined) s.cutVoiced = voiced; // (a stretch closed with less voice than the segmenter asks for: an owed cut, a phrase's tail)
    s.handle({ serverContent: { inputTranscription: { text: written } } });
  };
  const rest = (sec: number) => {
    for (let i = 0; i < sec * 10; i++) frame(0);
  };
  // (P7) the frames alone, no cut or transcript after them; `next`: what the second ear will hear of the next cut
  const frames = (sec: number, level: number) => {
    for (let i = 0; i < Math.round(sec * 10); i++) frame(0.2 * level);
  };
  const earNext = (h: Heard | null | undefined) => (next = h);
  // his next words at `level` of his level, written before their cut (as Google often does), cut, the answer ended
  const recite = (level = 1) => {
    next = null;
    frames(1.5, level);
    s.handle({ serverContent: { inputTranscription: { text: 'جاءهم نصرنا فننجي من نشاء' } } });
    for (let i = 0; i < 4; i++) frame(0);
    s.handle({ serverContent: { generationComplete: true } });
  };
  const asked = () => events.filter((e) => e.startsWith('fath? (طلب القارئ الفتح)')).length;
  const doubt = () => events.filter((e) => e.startsWith('fath asked on')).at(-1) ?? '';
  // his first words, at his level: he is followed, and his level is known
  await say(4, 1, null, 'حتى إذا استيئس الرسل وظنوا أنهم قد كذبوا');
  s.handle({ serverContent: { generationComplete: true } });
  await tick();
  return { s, events, say, rest, asked, doubt, ear, frames, earNext, recite };
}
const heard = (t: string): Heard => ({ text: t, stretches: 1 });

// 1. A clear «افتح» (0.8 s at his level): the fath is asked for inside the same handle(), whatever the second ear has.
{
  const t = await session();
  check('his level is known after his first words', t.s.seg.ownLevel > 0.1 && t.s.tracker.at() > 0, [t.s.seg.ownLevel, t.s.tracker.at()]);
  await t.say(0.8, 1, undefined, 'افتح');
  check('clear «افتح», the ear silent: the fath at once, nothing awaited', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt(), t.events.slice(-3)]);
}
{
  const t = await session();
  await t.say(0.5, 0.8, null, 'افتح علي');
  check('«افتح عليّ» at 0.8 of his level, half a second: at once', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt()]);
}

// 2. The case: a second of very quiet voice (a fifth of his level) written «افتح سورة», the second ear with no word.
{
  const t = await session();
  await t.say(1.4, 0.2, null, 'افتح سورة');
  await sleep(120);
  check('quiet stretch written «افتح سورة», the ear heard nothing: no fath', t.asked() === 0 && /voice at 0\.\d+ of his level, \d+ ms after his words\): the second ear heard nothing, no request: not played/.test(t.doubt()), [t.asked(), t.doubt()]);
}
{
  const t = await session();
  await t.say(1.4, 0.2, heard('جاءهم نصرنا فننجي'), 'افتح سورة');
  await sleep(120);
  check('…the ear heard his recitation: no fath', t.asked() === 0 && t.doubt().includes('«جاءهم نصرنا فننجي»') && t.doubt().endsWith('not played'), [t.asked(), t.doubt()]);
}

// 2b. The same quiet stretch after he stopped (11-10 12:41 at 198 s: «أعِد», 4.7 s of silence, then a low «افتح» at 0.62-0.70
//     of his level, the second ear with nothing for it): a request is said after a stop, the fath at once.
//     With NOISE.on (pauses.ts, since 12-15) a sound under NOISE.k (0.4) of his level after 1.5 s of quiet is not his
//     voice (a far voice, a TV): so the case is played at that request's own measured level (0.62) …
{
  const t = await session();
  t.rest(2);
  await t.say(1.4, 0.62, null, 'افتح');
  check('quiet «افتح» (0.62 of his level) after a 2 s pause, the ear heard nothing: the fath at once', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt()]);
}
{
  const t = await session();
  t.rest(2);
  NOISE.on = false; // … and at 0.3 of it with the switch off (as shipped since the 12-15 deploy): at once
  await t.say(1.4, 0.3, null, 'افتح');
  check('NOISE off: quiet «افتح» (0.3) after a 2 s pause, the ear heard nothing: the fath at once', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt()]);
}
{
  const t = await session();
  t.rest(2);
  NOISE.on = true; // (the rule as tested with the switch on; shipped off since the 12-15 deploy, L1)
  await t.say(1.4, 0.3, null, 'افتح');
  NOISE.on = false;
  // NOISE on: under 0.4 of his level after a pause is no voice of his; none of his ten measured real «افتح» is that low
  // (0.62 to 1.84, archive/campaign-2026-12-05/W2/fath_req.py)
  check('NOISE on: «افتح» at 0.3 of his level after a 2 s pause is no voice of his: no fath, nothing asked', t.asked() === 0 && !t.doubt(), [t.asked(), t.doubt()]);
}

// 2c. …and when that pause fell inside the stretch (the turn was closed while «أعِد» played: recitation, 5 s of silence
//     and the low «افتح» came as one stretch; the ear wrote the recitation only): the last sound is what is measured.
{
  const t = await session();
  t.s.closing = true; // (frames held: no cut is made until the turn is open again)
  const f = (amp: number, k: number) => {
    for (let i = 0; i < k; i++) {
      now += 100;
      t.s.onMic(new Float32Array(1600).map((_, j) => amp * Math.sin(j / 3)));
    }
  };
  f(0.2, 12);
  f(0, 50);
  await t.say(1.4, 0.3, { text: 'نصرنا فننجي من نشاء', stretches: 1 }, 'افتح');
  check('recitation, 5 s of silence, a quiet «افتح», all one stretch: the fath at once', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt(), t.s.cutTail]);
}

// 2d. A whispered «افتح افتح» after a pause, one frame of it over the voice line (11-09 23:02 at 340 s; the second ear wrote
//     the recitation before it only): a real request, the fath at once.
{
  const t = await session();
  t.s.closing = true;
  const f = (amp: number, k: number) => {
    for (let i = 0; i < k; i++) {
      now += 100;
      t.s.onMic(new Float32Array(1600).map((_, j) => amp * Math.sin(j / 3)));
    }
  };
  f(0.2, 12);
  f(0, 12);
  f(0.01, 5);
  await t.say(0.1, 0.12, { text: 'نصرنا فننجي من نشاء', stretches: 1 }, 'افتح افتح');
  check('a whispered «افتح افتح» after a pause, one frame voiced: the fath at once', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt(), t.s.cutTail, t.s.cutVoiced]);
}

// 3. A stretch closed on two frames of voice (an owed cut, a phrase's tail) written «افتح»: the same question.
{
  const t = await session();
  await t.say(0.5, 1, null, 'افتح', 200);
  await sleep(120);
  check('200 ms of voice written «افتح», the ear heard nothing: no fath', t.asked() === 0 && t.doubt().includes('200 ms of voice'), [t.asked(), t.doubt()]);
}

// 4. A quiet «افتح» that he did say: the second ear wrote it too, and the fath plays once its words are in.
{
  const t = await session();
  await t.say(0.6, 0.3, undefined, 'افتح');
  await sleep(120);
  check('quiet «افتح», the ear\'s words on their way: waiting', t.asked() === 0 && !t.doubt(), [t.asked(), t.doubt()]);
  t.ear.land(heard('افتح'));
  await sleep(120);
  check('…the ear wrote «افتح» too: the fath', t.asked() === 1 && t.doubt().includes('the second ear heard it too'), [t.asked(), t.doubt()]);
}
{
  const t = await session();
  await t.say(0.6, 0.3, undefined, 'افتح');
  await sleep(700);
  check('quiet «افتح», the ear never answers: half a second, then no fath', t.asked() === 0 && t.doubt().endsWith('not played'), [t.asked(), t.doubt()]);
}

// 5. No second ear: nothing to ask, as before.
{
  const t = await session(false);
  await t.say(1.4, 0.2, null, 'افتح سورة');
  check('no second ear: the fath as before', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt()]);
}
// 5b. A second ear that is off (its connections failed: a phone's network blip, 12-15 21:24 «second ear off: Failed to
//     fetch», off for a minute): no ear to ask, as in 5 (it answered every cut null, «heard nothing»: no fath; T1 #5).
{
  const t = await session();
  t.s.deps.ear.off = () => true;
  await t.say(1.4, 0.2, null, 'افتح');
  check('the second ear off: a quiet «افتح» gets the fath at once, as with no ear', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt()]);
  t.s.deps.ear.off = () => false;
  await t.rest(2);
  await t.say(1.4, 0.2, null, 'افتح سورة');
  await sleep(120);
  check('…the ear back on and hearing nothing: no fath, as before', t.asked() === 1 && t.doubt().endsWith('not played'), [t.asked(), t.doubt()]);
}

// 6. The stretch's pieces ask once.
{
  const t = await session();
  await t.say(1.4, 0.2, null, 'افتح');
  t.s.handle({ serverContent: { inputTranscription: { text: ' سورة' } } });
  await sleep(120);
  check('two pieces of one thin stretch: asked of the ear once', t.events.filter((e) => e.startsWith('fath asked on')).length === 1 && t.asked() === 0, t.events.filter((e) => e.startsWith('fath')));
}

// 7. (P7, 2026-12-15) «افتح» written BEFORE its own stretch is cut. Replay r2-b3/s1241 on int-1215: his words at his
//    level cut at 33.1 s, the answer to them over, then a far voice at 0.41 of his level, 200 ms after his words, written
//    «افتح» at 34.55 s while still open (cut at 34.8 s; the second ear heard «ما تشغليش»). The stretch cut 1.45 s before
//    was measured (his level: not thin) and the fath played at once. Its own stretch is measured now: thin, so its cut
//    and the second ear decide.
{
  const t = await session();
  t.recite();
  t.earNext(heard('ما تشغليش'));
  t.frames(0.9, 0.4); // the far voice, its stretch not cut yet
  t.s.handle({ serverContent: { inputTranscription: { text: 'افتح' } } });
  check('«افتح» written before its thin stretch is cut: nothing played at once', t.asked() === 0, [t.asked(), t.events.slice(-3)]);
  t.rest(0.5); // (its cut, 300 ms of quiet)
  await sleep(200);
  check('…its cut came, the ear heard «ما تشغليش»: no fath', t.asked() === 0 && t.doubt().includes('its stretch not cut yet') && t.doubt().includes('«ما تشغليش»') && t.doubt().endsWith('not played'), [t.asked(), t.doubt()]);
}
{
  const t = await session();
  t.recite();
  t.earNext(heard('افتح'));
  t.frames(0.9, 0.4);
  t.s.handle({ serverContent: { inputTranscription: { text: 'افتح' } } });
  t.rest(0.5);
  await sleep(200);
  check('…the same, the ear wrote «افتح» too: the fath', t.asked() === 1 && t.doubt().includes('the second ear heard it too'), [t.asked(), t.doubt()]);
}
{
  const t = await session();
  t.recite();
  t.frames(3, 0.4); // the far voice goes on: no cut comes
  t.s.handle({ serverContent: { inputTranscription: { text: 'افتح' } } });
  await sleep(600);
  check('…its stretch not cut within the wait: no fath', t.asked() === 0 && /not cut in \d+ ms/.test(t.doubt()), [t.asked(), t.doubt()]);
}
// 7b. The other way: a clear «افتح» of his after a pause, written before its cut, the stretch cut before it thin: at once.
{
  const t = await session();
  t.recite(0.2);
  t.rest(0.8);
  t.frames(0.8, 1);
  t.s.handle({ serverContent: { inputTranscription: { text: 'افتح' } } });
  check('clear «افتح» written before its cut, the stretch before it thin: the fath at once', t.asked() === 1 && !t.doubt(), [t.asked(), t.doubt(), t.events.slice(-3)]);
}
// 7c. A thin stretch cut, his voice back loud before its words come, the turn not reopened yet (nothing of the new voice
//     sent): the words are that cut's (12-05 02:42), its thin measure stands.
{
  const t = await session();
  t.earNext(null);
  for (let i = 0; i < 14; i++) t.frames(0.1, 0.2);
  t.rest(0.4);
  t.frames(0.6, 1); // his recitation goes on, held: the turn is still closed for the cut's answer
  t.s.closing = true;
  t.s.handle({ serverContent: { inputTranscription: { text: 'افتح سورة' } } });
  await sleep(120);
  check('thin stretch cut, its «افتح سورة» late while he recites on: still that cut\'s, no fath', t.asked() === 0 && t.doubt().endsWith('not played') && !t.doubt().includes('not cut yet'), [t.asked(), t.doubt()]);
}

if (fails) {
  console.log(`${fails} FAILED`);
  process.exit(1);
}
console.log('all passed');
process.exit(0);
