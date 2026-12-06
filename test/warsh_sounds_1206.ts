// X15 (campaign 2026-12-06): Google's spelling of a right Warsh reading is not held against him; a real slip at the same
// place still gets its «أعِد». (X19, int-1206: only X15's afterMadd rule was taken. Its naql rule, which read two heard
// words by their consonants, also read real slips at the naql pairs right: «قال إن» for «قُلِ اِن» (2:93), «عذابا أليما»
// for «عَذَابٌ اَلِيمٌ» (2:9), «من مال» for «مِنَ اَمْوَٰلِ» (2:187), «وعلم» for «وَاعْلَمَ اَنَّ» (2:259): any alif or inner
// long vowel of either word could differ, not only the hamza the naql moves. Its cases are out; its controls stay, with
// those four slips added, for a narrower naql rule to keep.) The cases are A1's played «أعِد» judged false on the audio by J1 (archive/campaign-2026-12-06/
// J1.md #37-#41, 11-26 23:30), on the session's own words, through the real RecitationSession (judge_1205_J3.ts's
// harness), plus controls: a real slip there, said and written.
//  - naql (not taken, above): «إن منجوك» for «تَحْزَنِ اِنَّا مُنَجُّوكَ» (905 s), «إنا جيري» for «اِنَ اَجْرِيَ»
//    (11-23 07:41, 64 s) stay open (judge_1205_J3 J3-8, judge_1205_J1 J11).
//  - a short word lost inside the long vowel before it (reference.ts afterMadd): «أن» of «وَلَمَّآ أَن», which the second
//    ear wrote (898 s): the first hearing is no witness that he left it out. Without the ear (801 s) the «أعِد» stays: Hud
//    11:76 reads «وَلَمَّا جَآءَتْ رُسُلُنَا لُوطاٗ» without «أن», and he said Hud's wording himself at 810 s (judge_1206_J1 K37).
// Build: client/node_modules/.bin/esbuild test/warsh_sounds_1206.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/ws.mjs
// Run:   node /tmp/hw/ws.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const quran: any[] = load('warsh', 'quran.json');
const surahs: any[] = load('warsh', 'surahs.json');
const diffs = load('warsh', 'diff.json');
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);

let now = 1_000_000;
Date.now = () => now;
let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};

function tracker(open: [number, number], at?: [number, number, number]) {
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, open[0], open[1]), false, diffs);
  t.matched = 6; // his place is known
  if (at) t.startAt(ayah(at[0], at[1]), at[2]);
  return t;
}
/** A session with his place known at (s, a, w). `read(words, pause)`: a stretch as the session lives it: two seconds of
 *  his voice, the quiet that cuts it (the cut falls at its second frame), then `pause` ms more of quiet before his
 *  voice goes on (0: at once, a dip inside continuous speech; null: he stays silent), then the stretch's transcript.
 *  `say`: the teacher's reply. */
function live(open: [number, number], at: [number, number, number], opts: { screen?: 'mushaf' | 'talk'; praying?: boolean } = {}) {
  const events: string[] = [], teacher: string[] = [], sent: string[] = [], word: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs, toHafs: {} }, mode: opts.screen === 'mushaf' ? 'mushaf' : undefined } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, close() {}, send: (x: string) => { const o = JSON.parse(x); if (o.realtimeInput?.text) sent.push(o.realtimeInput.text); } };
  s.ready = true;
  s.everFollowed = true;
  s.reciting = true; // (recitation's short pauses: a stretch is cut at a dip of 200 ms)
  s.lastActiveAt = now;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.askFath = () => {};
  s.play = () => {};
  s.sayWord = (w: string) => (word.push(w), true); // the recorded word, as when it is loaded
  s.tracker = tracker(open, at);
  s.current = { s: at[0], a: at[1] };
  s.praying = !!opts.praying;
  const loud = new Float32Array(1600).map((_, i) => 0.2 * Math.sin(i / 3));
  const frame = (f: Float32Array) => {
    now += 100;
    s.closing = false; // the turn is open again (no reopen timer in a test)
    s.lastActiveAt = now;
    s.onMic(f.slice());
  };
  const voice = (ms: number) => { for (let i = 0; i < ms / 100; i++) frame(loud); };
  const quiet = (ms: number) => { for (let i = 0; i < ms / 100; i++) frame(new Float32Array(1600)); };
  const hear = (text: string) => {
    now += 60;
    s.handle({ serverContent: { inputTranscription: { text: text + ' ' } } });
  };
  const read = (words: string, pause: number | null = null) => {
    const cuts = events.filter((e) => e.startsWith('cut lvl')).length;
    voice(2000);
    quiet(200);
    // (FX3: a stretch after one that was followed nowhere is cut at the talk pause, not at 200 ms (session.ts: `reciting`
    // goes false on words not followed). J3-9's slip into Hud is no longer followed back to 29:15, so the stretches
    // after it are cut later: the quiet goes on until the cut comes)
    for (let i = 0; i < 30 && events.filter((e) => e.startsWith('cut lvl')).length === cuts; i++) quiet(100);
    if (events.filter((e) => e.startsWith('cut lvl')).length !== cuts + 1) throw new Error('no cut after 3.2 s of quiet');
    if (pause !== null) {
      quiet(pause);
      voice(400); // his voice goes on: the next stretch has begun
    }
    hear(words);
  };
  const say = (text: string) => {
    const before = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { outputTranscription: { text } } });
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    return { played: teacher.length > before, said: teacher.slice(before).join(' | '), muted: events.filter((e) => e.startsWith('muted'))[m0] ?? '' };
  };
  const pos = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
  };
  return { s, events, teacher, sent, word, voice, quiet, hear, read, say, pos };
}

const events = (x: { events: string[] }, re: RegExp) => x.events.filter((e) => re.test(e));
const withEar = (x: ReturnType<typeof live>, heard: ({ text: string; stretches: number } | null)[]) => {
  x.s.deps.ear = { feed() {}, warm() {}, close() {}, cut: async () => heard.shift() ?? null };
};
const tick = () => new Promise<void>((r) => setImmediate(r));
const quietEv = (x: { events: string[] }) => x.events.filter((e) => !/^cut|^gen/.test(e));
const played = (x: { events: string[] }) => events(x, /^«أعِد» on/).length;

// ── 1. The tracker alone: slips at naql pairs stay slips ─────────────────────────────────────────────────────────────
/** His words fed in pieces from (s, a, w): how many were heard, how many as the mushaf has them, the jumps, his place. */
const feed = (at: [number, number, number], pieces: string[], strict = false) => {
  const t = tracker([at[0], Math.max(1, at[1] - 3)], at);
  t.strict = strict;
  const m = t.mark();
  for (const p of pieces) t.feed(p + ' ');
  const p = t.position();
  return { seen: t.seen - m.seen, exact: t.exactSince(m), jumps: t.jumps - m.jumps, at: p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '' };
};
const right = (r: ReturnType<typeof feed>) => r.seen === r.exact && r.jumps === 0;
{
  // controls: a letter said that the mushaf has not, or a word changed, at the same pairs
  const d = feed([26, 180, 0], ['وما أسألكم عليه من أجر', 'في نجري', 'إلا على رب العالمين']);
  check('T4 control: the ear\'s «في نجري» (a «ف» never said) is no naql pair', !right(d), d);
  const e = feed([26, 180, 0], ['وما أسألكم عليه من أجر', 'إن أجركم', 'إلا على رب العالمين']);
  check('T5 control: «إن أجركم» for «اِنَ اَجْرِيَ»: a word changed', !right(e), e);
  const f = feed([26, 180, 0], ['وما أسألكم عليه من أجر', 'إنما أجري', 'إلا على رب العالمين']);
  check('T6 control: «إنما أجري»: a word changed', !right(f), f);
  const g = feed([29, 33, 13], ['ولا تحزنوا إن منجوك وأهلك']);
  check('T7 control: «ولا تحزنوا إن منجوك» (a waw more): a word changed', !right(g), g);
  const h = feed([26, 180, 0], ['وما أسألكم عليه من أجر', 'إنا جيري', 'إلا على رب العالمين'], true);
  check('T8 in salat (strict) «إنا جيري» is read as written', !right(h), h);
  // (X19) real slips at naql pairs whose letters differ from the mushaf's only by an alif or an inner long vowel
  const slips: [string, [number, number, number], string][] = [
    ['T9 control: «قال إن كانت» for «قُلِ اِن كَانَتْ» (2:93)', [2, 93, 0], 'قال إن كانت لكم الدار الآخرة'],
    ['T10 control: «عذابا أليما» for «عَذَابٌ اَلِيمٌ» (2:9)', [2, 9, 6], 'ولهم عذابا أليما بما كانوا يكذبون'],
    ['T11 control: «من مال الناس» for «مِنَ اَمْوَٰلِ اِ۬لنَّاسِ» (2:187)', [2, 187, 9], 'لتاكلوا فريقا من مال الناس بالإثم'],
    ['T12 control: «وعلم أن الله» for «وَاعْلَمَ اَنَّ اَ۬للَّهَ» (2:259)', [2, 259, 33], 'سعيا وعلم أن الله عزيز حكيم'],
  ];
  for (const [label, at, words] of slips) {
    const r = feed(at, [words]);
    check(label + ': a word changed', !right(r), r);
  }
}

// ── 1b. X26: the narrow naql rule (reference.ts naqlSpellings) ──────────────────────────────────────────────────────
/** Ayah s:a as the transcript writes it, with the two words `pair` (unvowelled, as in the mushaf) said as `heard`. */
const ayahWith = (s: number, a: number, pair: string, heard: string) => {
  const x = ayah(s, a), ws = normalizeTranscript(x.c || x.t).split(' ');
  const text = ws.join(' ');
  if (!text.includes(pair)) throw new Error(`no «${pair}» in ${s}:${a}: ${text}`);
  return text.replace(pair, heard);
};
{
  const cases: [string, [number, number, number], string[]][] = [
    ['N1 J1 #41: «ولا تحزن إن منجوك» for «وَلَا تَحْزَنِ اِنَّا مُنَجُّوكَ» (the final «ا» of «إنّا» lost) is read right', [29, 33, 13], ['ولا تحزن إن منجوك وأهلك']],
    ['N2 …the same across two pieces («ولا تحزن» | «إن منجوك»)', [29, 33, 13], ['ولا تحزن', 'إن منجوك وأهلك']],
    ['N3 …the two heard as one word («تحزننا»)', [29, 33, 13], ['ولا تحزننا منجوك وأهلك']],
    ['N4 the hamza moved: «من جر» for «مِنَ اَجْرٍ» (26:180) is read right', [26, 180, 0], ['وما أسألكم عليه من جر إن أجري إلا على رب العالمين']],
  ];
  for (const [label, at, pieces] of cases) {
    const r = feed(at, pieces);
    check(label, right(r), r);
  }
  // controls: what X26 left out on purpose, each a real wording elsewhere in the mushaf (scripts/naql_collisions.ts)
  const slips: [string, [number, number], string, string][] = [
    ['N5 control: «إنا جيري» for «اِنَ اَجْرِيَ» (J11, 26:180: a ya inside «أجري» and the vowel letter on «إن»)', [26, 180], 'ان اجري', 'انا جيري'],
    ['N6 control: «ولا تحزني إنا» (28:7\'s wording) for «وَلَا تَحْزَنِ اِنَّا» (29:33)', [29, 33], 'تحزن انا', 'تحزني انا'],
    ['N7 control: «من أهله» for «مِنَ اَهْلِهَا» (12:26; 4:35 has both)', [12, 26], 'من اهلها', 'من اهله'],
    ['N8 control: «إذا أنتم» for «إِذَ اَنتُمْ» (3:79; «إذا أنتم» is 30:19\'s)', [3, 79], 'اذ انتم', 'اذا انتم'],
    ['N9 control: «إنا أوحينا» for «أَنَ اَوْحَيْنَا» (10:2; 4:162\'s wording)', [10, 2], 'ان اوحينا', 'انا اوحينا'],
    ['N10 control: «ومن أهلها» for «مِنَ اَهْلِهَا» (a «و» said)', [12, 26], 'من اهلها', 'ومن اهلها'],
    ['N11 control: «وإذ نجيناكم من» (2:49\'s wording) for «وَإِذَ اَنجَيْنَٰكُم مِّنَ» (7:141): the one pair whose hamza is kept', [7, 141], 'واذ انجيناكم', 'واذ نجيناكم'],
  ];
  for (const [label, [s, a], pair, heard] of slips) {
    const r = feed([s, a, 0], [ayahWith(s, a, pair, heard)]);
    check(label + ': a word changed', !right(r), r);
  }
}

// ── 2. The session: a slip at the naql pair of 29:33 ────────────────────────────────────────────────────────────────
{
  const x = live([29, 25], [29, 33, 10]);
  x.read('وقالوا لا تخف', 0);
  x.read('ولا تحزنوا إنا منجوك وأهلك');
  await tick();
  const r = x.say('أعِد');
  await tick();
  check('S2 control: «ولا تحزنوا إنا منجوك» (a slip at the same pair): the «أعد» is played', r.played, { r, ev: quietEv(x), pos: x.pos() });
}

// ── 3. J1 #40 (898 s): «أن» of «وَلَمَّآ أَن» lost by the live transcript, written by the second ear ────────────────────
// (judge_1205_J3 J3-6 holds the case itself; here its controls)
{
  // Hud 11:76's wording said for 29:33, and both hearings write it so: the «أعِد» stays
  const x = live([29, 25], [29, 33, 0]);
  withEar(x, [{ text: 'من الغابرين. ولما جاءت رسلنا لوطا سيء بهم وضاق بهم', stretches: 1 }]);
  x.read('ولما جاءت رسلنا لوطا سيء بهم وضاق بهم');
  await tick();
  const r = x.say('أعِد');
  await tick();
  check('S3 control: «ولما جاءت رسلنا…» (Hud 11:76\'s wording) in both hearings: the «أعد» is played', r.played, { r, ev: quietEv(x), pos: x.pos() });
}
{
  // a word passed over that is not after a long vowel («لوطا»): the ear writing it does not make it good (ear.ts's rule)
  const x = live([29, 25], [29, 33, 0]);
  withEar(x, [{ text: 'من الغابرين. ولما ان جاءت رسلنا لوطا سيء بهم وضاق بهم', stretches: 1 }]);
  x.read('ولما أن جاءت رسلنا سيء بهم وضاق بهم');
  await tick();
  const r = x.say('أعِد');
  await tick();
  check('S4 control: «…رسلنا سيء بهم» («لوطا» passed over), the ear has it: the «أعد» is played', r.played && events(x, /passed over/).length > 0, { r, ev: quietEv(x), pos: x.pos() });
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
