// X18 (2026-12-06): a wrong FIRST word of his first phrase. Session 2026-12-05 23:36 (the owner's phone, Warsh, build
// index-DB6a4giA = 78060ad), 22 s, right after the isti'adha: «فلما استيأس الرسل وظنوا أنهم قد كذبوا…» for 12:110
// «حتى إذا استيأس الرسل…» (12:80's «فلما استيأسوا»; both Whisper models «فلما», p 0.98 / 0.95; X1 §1). No «أعِد».
// Why: the live transcript wrote «فلما», and the app placed him at 12:110 from «الرسل» at the 36 s cut (the locator's
// first word; the ayah's head stays «not read» for the guards, so a «أعِد» then would have played: checked below on
// the old code too). But the teacher had no text when he said it, and the placement note that brought the text said
// «ولا تقل شيئاً الآن» at the very moment it was to answer that stretch: it said nothing (no generation), then at 45 s
// «تفضّل، أسمعك» (muted). 78060ad's heardBeforeOpen did not run (no open_mushaf).
// Now (wrongHead): a word clearly heard before his first phrase, none of the ayah's, where its first words are due, is
// named to the teacher with the text, which is asked for the «أعِد» if it heard it (and to stay silent if not).
// Build/run: as test/first_phrase_1205.ts (scripts/run_tests.sh first_word_slip_1206).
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


const DBG = !!process.env.DBG;
const ISTI = ['أعوذ بالله من ', 'الشيطان الرجيم '];
const SAY_NOTHING = 'ولا تقل شيئاً الآن';
// (the mushaf's marks out: the words due are written as printed)
const bare = (x: string) => x.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
// the isti'adha, then his first phrase in `stretches` (each a stretch: spoken, cut, its transcript), the teacher silent
function recite(stretches: string[][]) {
  const t = session();
  t.say(2.5);
  t.stop();
  t.hear(...ISTI);
  t.silent();
  stretches.forEach((p, i) => {
    if (i) t.silent();
    t.say(i ? 3.5 : 12);
    t.stop();
    t.hear(...p);
  });
  return t;
}
const placeNote = (t: ReturnType<typeof session>) => t.notes().find((n) => n.includes('يقرأ الآن من سورة')) ?? '';
const S1 = ['، فلما استيئس الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. '];
const S1p = ['، فلما استيئس ', 'الرسل وظنوا انهم ', 'قد كذبوا جاءهم ', 'نصرنا فنجي من نشاء. '];
const S2 = ['ولا يرد باسنا ', 'عن القوم المجرمين. '];

// ── 12-05 23:36 as its line was written (one chunk at the cut): «فلما» where «حتى إذا» is due ──
for (const [label, s1, from] of [['23:36, the stretch in one chunk', S1, 3], ['23:36, the stretch in pieces', S1p, 2]] as [string, string[], number][]) {
  const t = recite([s1]);
  const note = placeNote(t);
  if (DBG) console.log(label, t.events.slice(-4), note.slice(0, 400));
  check(`${label}: placed at 12:110, followed from «${from === 3 ? 'الرسل' : 'استيأس'}» (the ayah's head not read)`, t.has('placed 12:110').length === 1 && t.s.tracker.hits[0] === from && t.at() === '12:110:13', [t.at(), t.s.tracker.hits]);
  check(`${label}: «فلما» held as his slip where «حتى إذا» is due`, t.has('his first words «فلما» where «').filter((e) => bare(e).includes('«حتى إذا» is due')).length === 1, t.events.slice(-3));
  check(`${label}: the teacher is told with the text, and not told to say nothing`, bare(note).includes('بدأ الآية 110 ب«فلما» حيث أولها «حتى إذا»') && note.includes('فقل «أعِد» وحدها') && !note.includes(SAY_NOTHING), note.slice(0, 260));
  const r = t.reply('أعِد.');
  check(`${label}: its «أعِد» plays`, r.played, [r, t.events.slice(-2)]);
}
{
  // the «أعِد» one stretch late (after «ولا يرد بأسنا عن القوم المجرمين»): still on the stretch it judges
  const t = recite([S1, S2]);
  const r = t.reply('أعِد.');
  check('23:36: a «أعِد» one stretch late still plays (the stretch before the last is judged)', r.played, [r, t.events.slice(-3)]);
}

// ── controls: nothing held ──
const none = (label: string, t: ReturnType<typeof session>, place = 'placed 12:110') => {
  const note = placeNote(t);
  check(`${label}: placed, nothing held, the note as before («say nothing now»)`, t.has(place).length === 1 && t.has('his first words').length === 0 && note.includes(SAY_NOTHING), [t.at(), t.s.tracker.hits, t.events.slice(-3), note.slice(0, 120)]);
  return t;
};
none('read right from «حتى إذا»', recite([['حتى إذا استيأس الرسل وظنوا أنهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ']]));
none('begun at «الرسل» with nothing before it (he may begin where he likes)', recite([['الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ']]));
none('«قال تعالى» before a start at «استيأس»', recite([['قال تعالى استيئس الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ']]));
none('the basmala before a start at «الرسل»', recite([['بسم الله الرحمن الرحيم الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ']]));
{
  // (talk: the app does not place him from it at all; nothing held either way)
  const t = recite([['نعم الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ']]);
  check('talk («نعم») before a start at «الرسل»: nothing held', t.has('his first words').length === 0 && !placeNote(t).includes('بدأ الآية'), [t.at(), t.events.slice(-3)]);
}
none('a sound of two letters («اه») before «الرسل»', recite([['اه الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ']]));
none('a word that is no word of the mushaf («امممم») before «الرسل»', recite([['امممم الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ']]));
none('«حتى» alone (one of the words due, «إذا» lost) before «استيأس»', recite([['حتى استيئس الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ']]));
none('the greeting and the isti\'adha, then 8:20 from its first word (78060ad)', recite([['السلام عليكم ورحمة الله وبركاته يا أيها الذين آمنوا أطيعوا الله ورسوله ']]), 'placed 8:20');

// ── the teacher's open_mushaf before the app placed him (heardBeforeOpen, 78060ad): the same word held ──
{
  const t = session();
  t.say(2.5);
  t.stop();
  t.hear(...ISTI);
  t.silent();
  t.say(4);
  t.stop();
  t.hear('فلما استيئس الرسل وظنوا ');
  const placed = t.has('placed').length;
  const ref = await t.tool('open_mushaf', { surah: 12, ayah: 110, numbering: 'hafs' });
  if (DBG) console.log('open', placed, t.events.slice(-4), ref.slice(-200));
  if (placed) console.log('SKIP open path: the app placed «فلما استيئس الرسل وظنوا» itself', t.events.slice(-3));
  else {
    check('open_mushaf 12:110 after «فلما استيئس الرسل وظنوا»: his words read there, «فلما» held', t.has('open 12:110:').length === 1 && t.has('his first words «فلما»').length === 1, t.events.slice(-3));
    check('…and the tool\'s answer tells the teacher', ref.includes('بدأ الآية 110 بـ«فلما»'), ref.slice(-200));
  }
}
{
  const t = session();
  t.say(2.5);
  t.stop();
  t.hear(...ISTI);
  t.silent();
  t.say(4);
  t.stop();
  t.hear('نعم حتى إذا استيئس الرسل ');
  const ref = await t.tool('open_mushaf', { surah: 12, ayah: 110, numbering: 'hafs' });
  check('open_mushaf 12:110 after «نعم حتى إذا استيئس الرسل»: nothing held, the answer as before', t.has('his first words').length === 0 && !ref.includes('بدأ الآية'), [t.events.slice(-3), ref.slice(-120)]);
}

// ── X28 (adversarial review of the port onto int2-1206): words said before a first word cut off are no slip ──
// («حتى» lost to the mic or the transcript, his line from «إذا»: whatever he said before it was not said for «حتى إذا»)
const LATE = 'اذا استيئس الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ';
const probe = (label: string, line: string) => {
  const t = recite([[line]]);
  const ev = t.has('his first words');
  if (DBG) console.log(label, t.events.slice(-4), placeNote(t).slice(0, 200));
  return { t, ev, note: placeNote(t) };
};
for (const [label, line] of [
  ['a greeting «صباح الخير», «حتى» cut off', 'صباح الخير ' + LATE],
  ['«سورة يوسف», «حتى» cut off', 'سورة يوسف ' + LATE],
  ['«يقول ربنا», «حتى» cut off', 'يقول ربنا ' + LATE],
  ['«يقول ربنا» before «استيأس»', 'يقول ربنا استيئس الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. '],
  ['the end of 12:109 «تعقلون», «حتى» cut off', 'تعقلون ' + LATE],
  ['«أفلا تعقلون» (12:109\'s end), «حتى» cut off', 'افلا تعقلون ' + LATE],
  ['«الآية» before «استيأس»', 'الايه استيئس الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. '],
  ['«مرحبا شيخنا», «حتى» cut off', 'مرحبا شيخنا ' + LATE],
] as [string, string][]) {
  const { t, ev, note } = probe(label, line);
  check(`X28 ${label}: nothing held, «say nothing now» kept`, ev.length === 0 && (!note || note.includes(SAY_NOTHING)), [t.at(), ev, t.events.slice(-3), note.slice(0, 160)]);
}
{
  // salat: never held (the note to the one praying is as before)
  const t = session();
  t.s.praying = true;
  t.say(2.5); t.stop(); t.hear(...ISTI); t.silent();
  t.say(12); t.stop(); t.hear(...S1);
  check('X28 salat: «فلما» for «حتى إذا» not held, no slip in the note', t.has('his first words').length === 0 && !t.notes().some((n) => n.includes('بدأ الآية')), [t.events.slice(-3)]);
}
{
  // an exam open when the teacher opens the ayah: his words before it are not named (the exam's own judging)
  const t = session();
  t.say(2.5); t.stop(); t.hear(...ISTI); t.silent();
  t.say(4); t.stop();
  t.hear('فلما استيئس الرسل وظنوا ');
  if (!t.has('placed').length) {
    t.s.exam = { ayat: [], near: new Set(), told: new Set() };
    const ref = await t.tool('open_mushaf', { surah: 12, ayah: 110, numbering: 'hafs' });
    check('X28 exam: open_mushaf 12:110 after «فلما استيئس الرسل وظنوا»: nothing held, nothing named', t.has('his first words').length === 0 && !ref.includes('بدأ الآية'), [t.events.slice(-3), ref.slice(-120)]);
  } else console.log('SKIP exam open path: placed by the app');
}

// ── Codex on X28's port (R-codex-X28.md), each point checked here ──
{
  // #1: the surah's name said, then a start inside the ayah («يوسف», then «استيأس…»)
  const { t, ev, note } = probe('«يوسف» before «استيأس»', 'يوسف استيئس الرسل وظنوا انهم قد كذبوا جاءهم نصرنا فنجي من نشاء. ');
  check('X28 Codex #1 «يوسف» (the surah\'s name) before «استيأس»: nothing held', ev.length === 0 && (!note || note.includes(SAY_NOTHING)), [t.at(), ev, t.events.slice(-3)]);
}
{
  // #1: 12:109's last word, then 12:110 opened by the teacher with «حتى إذا» lost
  const t = session();
  t.say(2.5); t.stop(); t.hear(...ISTI); t.silent();
  t.say(4); t.stop();
  t.hear('تعقلون اذا استيئس الرسل وظنوا ');
  if (!t.has('placed').length) {
    const ref = await t.tool('open_mushaf', { surah: 12, ayah: 110, numbering: 'hafs' });
    check('X28 Codex #1 open 12:110 after «تعقلون» (12:109\'s end), «حتى» lost: nothing held', t.has('his first words').length === 0 && !ref.includes('بدأ الآية'), [t.events.slice(-3)]);
  } else console.log('SKIP Codex #1 open path: placed by the app', t.events.slice(-2));
}
{
  // #2: a place followed already (8:20-21 read right), then the teacher opens 12:110 on «فلما استيئس الرسل وظنوا»
  const t = session();
  t.say(2.5); t.stop(); t.hear(...ISTI); t.silent();
  t.say(8); t.stop(); t.hear('يا أيها الذين آمنوا أطيعوا الله ورسوله ولا تولوا عنه وأنتم تسمعون. ');
  t.silent();
  t.say(4); t.stop(); t.hear('فلما استيئس الرسل وظنوا ');
  const matched = t.s.tracker.matched;
  const ref = await t.tool('open_mushaf', { surah: 12, ayah: 110, numbering: 'hafs' });
  if (DBG) console.log('codex2', matched, t.events.slice(-5));
  check(`X28 Codex #2 open 12:110 after a place followed (${matched} words): his words before it not named`, t.has('his first words').length === 0 && !ref.includes('بدأ الآية'), [matched, t.events.slice(-4)]);
}
{
  // #4: the words due named from the first one he did not say («حتى فلما»: «إذا» due, not «حتى»)
  const t = recite([S1]);
  const x = t.s.wrongHead(['حتي', 'فلما'], 0);
  check('X28 Codex #4 «حتى فلما» before «الرسل»: «فلما» named where «إذا استيأس» is due, not «حتى»', !!x && bare(x.due).startsWith('إذا') && x.said === 'فلما', x);
}
process.exit(fails ? 1 : 0);
