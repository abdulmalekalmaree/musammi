// W8, 2026-12-05: the three holes R4 left for the next pass (archive/campaign-2026-12-05/R4-verify.md), each on its own
// scenario with a control. No session of 11-27 → 12-05 has one of these shapes in its log (the second ear's words are
// kept only at a «أعِد»), so the cases are built on the mushaf's own words, the way int_1205.ts builds R3's.
//  B     rule 4's witness (headHeard) from any ear text of the last 30 s: 31:15 read right, read again with «من» dropped
//  1b    in salat the ear gave an opinion on a window that began before the range was opened
//  breath an answer to a played «أعِد» in two breaths, the slip in the first: muted «corrected» on the last breath alone
// Each FAILS on fix-1127-sessions bdd7675 and passes on W8-1205; each control passes on both.
// Build: client/node_modules/.bin/esbuild test/w8_1205.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/w8.mjs
// Run:   node /tmp/hw/w8.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import type { Heard } from '../client/src/live/ear';
(globalThis as any).WebSocket = { OPEN: 1 };
const R = 'client/public/riwayat/';
const load = (k: string, f: string) => JSON.parse(readFileSync(`${R}${k}/${f}`, 'utf8'));
const mushaf = { key: 'warsh', quran: load('warsh', 'quran.json'), surahs: load('warsh', 'surahs.json'), diffs: load('warsh', 'diff.json'), toHafs: {} };

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
let now = 1_000_000;
Date.now = () => now;

/** int_1205.ts's session, resumed at (s, a, w), with a second ear that answers what each `read` says. */
function session(at: [number, number, number?], praying = false) {
  const events: string[] = [], teacher: string[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onTeacher' ? (t: string) => teacher.push(t) : () => {}) });
  let next: Heard | null = null;
  const ear = { feed() {}, cut: () => Promise.resolve(next), warm() {}, close() {} };
  const s: any = new RecitationSession({ mushaf, resume: { riwaya: 'warsh', s: at[0], a: at[1], w: at[2] ?? 0, ago: 1 }, ear } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, send() {}, close() {} };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.startTurnAudio = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.askFath = () => {};
  s.play = () => {};
  s.sayWord = () => true; // the recorded word, as when it is loaded
  s.outCtx = { currentTime: 100 };
  s.resume();
  s.noteOnReopen = '';
  s.closing = false;
  if (praying) s.praying = true;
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
  const reply = async (said: string) => {
    const m0 = events.filter((e) => e.startsWith('muted')).length, t0 = teacher.length;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text: said } } });
    await tick();
    now += 600; // (a «أعِد» waiting for the second ear is decided within EAR_WAIT_MS)
    await tick();
    s.handle({ serverContent: { generationComplete: true } });
    s.handle({ serverContent: { turnComplete: true } });
    await tick();
    const muted = events.filter((e) => e.startsWith('muted'))[m0] ?? '';
    return { played: !muted && teacher.length > t0, muted, ear: events.filter((e) => e.startsWith('second ear: «')).at(-1) ?? '' };
  };
  const pos = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
  };
  return { s, events, read, silent, reply, pos };
}
const heard = (text: string, stretches = 2): Heard => ({ text, stretches });

/** The plain words of ayat (s, a) … (s, b), as a transcript that wrote every word as the mushaf has it. */
function words(s: number, a: number, b = a): string[] {
  const t = new PositionTracker();
  t.setRange(rangeFrom(mushaf.quran, s, a), false, mushaf.diffs);
  const out: string[] = [];
  for (let k = 0; t.ayahAt(k) && t.ayahAt(k).s === s && t.ayahAt(k).a <= b; k++) out.push(t.plainAt(k));
  return out;
}

// ── B. Rule 4's witness is the ear's reading that ends on the head word, of the stretch before the window or in it ──
// 31:15 (Warsh) «يَٰبُنَيَّ إِنَّهَآ إِن تَكُ مِثْقَالَ حَبَّةٖ مِّنْ خَرْدَلٖ فَتَكُن فِے صَخْرَةٍ…». J4 D (judge_1205_J4.ts) is the
// positive case: read right in one go, the ear's two stretches began one word late («خردل فتكن في»), its reading of the
// stretch before ended «…من خردل»: the «أعِد» is not played. Here he reads it right up to «خردل», goes back, says it
// again with «من» left out; the live transcript fills «من» in (R3 §3), the ear writes what he said.
{
  const w = words(31, 15);
  const k = w.indexOf('خردل') - 1; // «من»
  const head = w.slice(0, k).join(' '); // «يا بني إنها إن تك مثقال حبة»
  for (const [dropped, label] of [[true, '«من» left out on the re-reading: the first reading\'s «من خردل» is no witness, «أعِد» played'], [false, 'control (J4 D\'s shape after a re-reading): «من» said, the ear\'s reading of the stretch ends «…من خردل»: not played']] as [boolean, string][]) {
    const t = session([31, 15, 0]);
    await t.read(5, heard(`${head} من خردل`, 1), `${head} من خردل`);
    t.silent();
    await t.read(4, heard(`من خردل ${head}`), head); // back to the ayah's head
    t.silent();
    const place = t.pos();
    await t.read(1, heard(dropped ? `${head} خردل` : `${head} من خردل`), 'من خردل'); // (the live transcript writes «من» either way)
    t.silent();
    await t.read(2, heard(w.slice(k + 1, k + 4).join(' ')), 'فأتكم');
    const r = await t.reply('أعِد');
    check(`B  31:15 ${label}`, w[k] === 'من' && place === '31:15:' + k && r.played === dropped, { place, ...r });
  }
}

// ── 1b. In salat, no opinion on a window that began before the range was opened ───────────────────────────────────
// 97:1 in salat, the range just opened (one stretch in it), the ear's window two stretches long. The live transcript
// wrote the ayah's last word wrong, the ear wrote it as the mushaf has it. Out of salat rule 1b reads the window from
// the range's first cut (J2 #1); in salat it gave an opinion where 270df0f gave none, and «سبحان الله» was muted.
{
  const w = words(97, 1);
  const wrong = [...w.slice(0, -1), 'القمر'].join(' ');
  const t = session([97, 1, 0], true);
  await t.read(4, heard(w.join(' ')), wrong);
  const r = await t.reply('سبحان الله');
  check('1b in salat, the ear\'s window began before the range: no opinion, «سبحان الله» played', r.played, r);
  const u = session([97, 1, 0], true);
  await u.read(4, heard(w.join(' '), 1), wrong);
  const q = await u.reply('سبحان الله');
  check('1b control: in salat, the ear\'s window inside the range and read right: muted «second ear: followed»', !q.played && /second ear/.test(q.muted), q);
}

// ── breath. His answer to a played «أعِد» in two breaths, the slip in the first ───────────────────────────────────
// 26:155 «قَالَ هَٰذِهِۦ نَاقَةٞ لَّهَا شِرْبٞ وَلَكُمْ شِرْبُ يَوْمٖ مَّعْلُومٖ»: «ولكم شرب» left out, «أعِد» back to «ولكم». He
// answers «قال ناقة» (a breath, «هذه» dropped this time) then «لها شرب ولكم شرب». The last breath ends with the two words
// asked for and is followed whole: «corrected» on it alone muted the new slip (R4 §1, residual). (The last breath has
// three words or more: on two, a second «أعِد» is muted «repeat» before this guard.)
{
  const w = words(26, 155);
  const i = w.indexOf('ولكم');
  const breath2 = w.slice(i - 2, i + 2).join(' '); // «لها شرب ولكم شرب»
  for (const [first, ok, label] of [[[w[0], w[2]].join(' '), false, '«هذه» dropped in the first breath: not «corrected»'], [w.slice(0, 3).join(' '), true, 'control, both breaths right: «corrected», not played']] as [string, boolean, string][]) {
    const t = session([26, 155]);
    await t.read(5, null, `${w.slice(0, i).join(' ')} ${w.slice(i + 2).join(' ')}`); // «ولكم شرب» left out
    const a = await t.reply('أعِد');
    now += 3000;
    await t.read(2, null, first);
    t.silent();
    await t.read(3, null, breath2);
    const ar = t.s.answersRedo();
    const b = await t.reply('أعِد');
    check(`breath 26:155 «أعِد», then «${first} | ${breath2}»: ${label}`, i === 5 && a.played && (ok ? ar === 'corrected' && !b.played : ar === '' && b.played), { a: a.played, ar, b });
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
