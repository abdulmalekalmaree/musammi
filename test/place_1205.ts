// FX3 2026-12-05: the tracker's placement faults the judges found in the sessions of 11-22 → 11-26 (archive/
// campaign-2026-12-05/J1.md, J3.md cause E, FX3.md), on the tracker alone. The same sessions through the real session:
// test/judge_1205_J3.ts (J3-3, J3-9) and test/judge_1205_J1.ts (J7).
// Build: client/node_modules/.bin/esbuild test/place_1205.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/place.mjs
// Run:   node /tmp/hw/place.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
const R = 'client/public/riwayat/warsh/';
const quran: any[] = JSON.parse(readFileSync(R + 'quran.json', 'utf8'));
const diffs = JSON.parse(readFileSync(R + 'diff.json', 'utf8'));
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);
const words = (s: number, a: number) => n(ayah(s, a).c).split(' ').filter((w) => /[ء-ي]/.test(w));

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
/** His place is known at (s, a, w) in a range opened at `open`. */
function at(open: [number, number], s: number, a: number, w = 0) {
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, open[0], open[1]), false, diffs);
  t.matched = 6;
  t.startAt(ayah(s, a), w);
  return t;
}
/** Stretches, each cut before the next. */
const say = (t: PositionTracker, ...stretches: string[]) => {
  for (const x of stretches) {
    t.cut();
    t.feed(x + ' ');
  }
};
const pos = (t: PositionTracker) => {
  const p = t.position();
  return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : '';
};
const skip = (t: PositionTracker) => t.skipped && `${t.skipped.from.s}:${t.skipped.from.a}→${t.skipped.to.s}:${t.skipped.to.a}`;

// ── 1. 11-26 23:55, 324 s (J3 #25): 29:47's ending said again, 29:49 ends nearly alike («…إلا الظالمون») ─────────────
{
  const t = at([29, 40], 29, 47);
  say(t, 'وكذلك أنزلنا إليك الكتاب فالذين آتيناهم الكتاب يؤمنون به ومن هؤلاء من يؤمن به وما يجحد بآياتنا إلا الكافرون');
  const m = t.mark();
  say(t, 'وما يجحد بآياتنا إلا الكافرون');
  check('29:47\'s ending said again: his place stays at 29:48, no skip', pos(t) === '29:48:0' && !t.skipped, { pos: pos(t), skip: skip(t) });
  check('…and it is read there word for word (followed, no jump)', t.jumps === m.jumps && t.followed(m), { jumps: t.jumps - m.jumps, since: t.since(m) });
  // the same words in pieces, the last word still on its way
  const u = at([29, 40], 29, 47);
  say(u, 'وكذلك أنزلنا إليك الكتاب فالذين آتيناهم الكتاب يؤمنون به ومن هؤلاء من يؤمن به وما يجحد بآياتنا إلا الكافرون');
  u.cut();
  u.feed('وما يجحد بآياتنا إلا الكافرو');
  check('…the last word not yet complete: no skip to 29:49 either', pos(u) === '29:47:' + (words(29, 47).length - 1) && !u.skipped, { pos: pos(u), skip: skip(u) });
}

// ── 2. 11-22 23:33, 51 s (J1 #7): back at 26:154 after the «أعد», its head goes to the twin 26:186 «وما أنت…» ────────
{
  const t = at([26, 150], 26, 154);
  say(t, 'فأت بآية إن كنت', 'ما أنت إلا بشر مثلنا');
  check('«فأت بآية إن كنت | ما أنت إلا بشر مثلنا» at 26:154: not followed to 26:186', pos(t) === '26:154:5' && !t.skipped, { pos: pos(t), skip: skip(t) });
}

// ── 3. 11-26 23:30, 1079 s (J3 #17, #18): Hud's «بقية الله خير لكم إن كنتم مؤمنين» after 29:36 ───────────────────────
{
  const t = at([29, 1], 29, 36);
  say(t, 'وإلى مدين أخاهم', 'شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر ولا تعثوا في الأرض');
  const here = pos(t);
  say(t, 'بقية الله خير لكم إن كنتم مؤمنين');
  check('Hud\'s phrase after «…ولا تعثوا في الأرض»: not followed back to 29:15, nor anywhere', pos(t) === here && !t.skipped, { here, pos: pos(t), skip: skip(t) });
  say(t, 'ولا', 'عليكم بحق', 'اليوم');
  check('«ولا | عليكم بحق | اليوم» (the transcript\'s words for the slip\'s tail): his place does not move', pos(t) === here && !t.skipped, { here, pos: pos(t), skip: skip(t) });
  const m = t.mark();
  say(t, 'ولا تعثوا في الأرض');
  check('«ولا تعثوا في الأرض» said again: followed there, no skip', pos(t) === here && !t.skipped && t.followed(m), { here, pos: pos(t), skip: skip(t), since: t.since(m) });
}

// ── 3b. 11-27 20:57, 440 s (J4 #17, P2): 29:65's «وإذا ركبوا في الفلك دعوا الله…» for 31:31's «وإذا غشيهم موج كالظلل…» ─────
{
  const t = at([31, 12], 31, 30);
  const m = t.mark();
  say(t, 'ألم تر أن الفلك تجري في البحر بنعمة الله ليريكم من آياته إن في ذلك لآيات لكل صبار شكور');
  check('31:30 read right, «بنعمة» written for the rasm\'s «بنعمت»: every word the mushaf\'s own', t.ownSince(m) && pos(t) === '31:31:0', { pos: pos(t), since: t.since(m) });
  say(t, 'وإذا ركبوا في الفلك دعوا الله مخلصين له الدين');
  const r = t.since(m), w = t.wordAt(r.brk)?.text;
  check('…then 29:65\'s wording: «في» is not taken back to 31:30\'s «في ذلك»; the first word not read is 31:31\'s second', t.ayahAt(r.brk)?.a === 31 && r.brk === t.at() - 8, { pos: pos(t), r, w });
}

// ── 3c. 11-23 01:22, 6 s (J1 #9): the page opened at 26:160, he began at 26:176, a twin opening ───────────────────────
{
  const open = () => {
    const t = new PositionTracker();
    t.setRange(rangeFrom(quran, 26, 160), false, diffs);
    return t;
  };
  const t = open();
  t.cut();
  t.feed('كذبت أصحاب ليلة المرسلين. ');
  check('«كذبت أصحاب ليلة المرسلين» with the range opened at 26:160: he began at 26:176', pos(t) === '26:177:0', { pos: pos(t) });
  const u = open();
  u.cut();
  u.feed('كذبت أصحاب ليلة ');
  u.feed('المرسلين. ');
  say(u, 'إذ قال لهم شعيب ألا تتقون');
  check('…in two pieces, then 26:177: followed on there', pos(u) === '26:177:' + words(26, 177).length || pos(u) === '26:178:0', { pos: pos(u) });
  const v = open();
  v.cut();
  v.feed('كذبت قوم لوط المرسلين ');
  check('26:160 itself read: his place is there', pos(v) === '26:161:0', { pos: pos(v) });
  const w = open();
  w.cut();
  w.feed('كذبت قوم نوح المرسلين ');
  check('«كذبت قوم نوح المرسلين» (26:105, not in the range) at 26:160: stays at the opened place', pos(w) === '26:161:0', { pos: pos(w) });
}

// ── 4. What must stay ────────────────────────────────────────────────────────────────────────────────────────────────
{
  // a jump ahead to a twin ending is still a skip when he has not just said those words
  const t = at([29, 40], 29, 46);
  say(t, words(29, 46).slice(0, 6).join(' '));
  say(t, 'وما يجحد بآياتنا إلا الظالمون');
  check('29:46 begun, then 29:49\'s ending: still followed ahead as a skip', !!t.skipped && t.skipped.to.a >= 47, { pos: pos(t), skip: skip(t) });
  // a return far behind from an ayah's first word is still followed
  const u = at([29, 1], 29, 36);
  say(u, words(29, 36).join(' '));
  say(u, words(29, 15).slice(0, 6).join(' '));
  check('29:36 read, then 29:15 from its first word: followed back there', pos(u) === '29:15:6', { pos: pos(u) });
  // …and a return far behind inside an ayah, its first and last words read there
  const v = at([29, 1], 29, 36);
  say(v, words(29, 36).join(' '));
  say(v, words(29, 15).slice(3, 10).join(' '));
  check('29:36 read, then seven words from inside 29:15: followed back there', pos(v) === '29:15:10', { pos: pos(v), said: words(29, 15).slice(3, 10).join(' ') });
  // one word said again just behind him, the next reading on: followed
  const w = at([29, 1], 29, 36);
  say(w, 'وإلى مدين أخاهم شعيبا فقال يا قوم اعبدوا الله وارجوا اليوم الآخر', 'اعبدوا الله وارجوا');
  check('«اعبدوا الله وارجوا» said again after «…اليوم الآخر»: followed back', pos(w) === '29:36:' + (words(29, 36).indexOf('وارجوا') + 1), { pos: pos(w) });
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
