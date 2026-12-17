// The mushaf page's controls (campaign 2026-11-21, agent U): the ayah's menu, «ماذا أستطيع أن أقول؟», the settings
// sheet, the index's go-to and bookmarks. The pure parts (client/src/mushaf/facts.ts, prefs.ts, commandList.ts) on the
// Warsh data, and the session's side of them (RecitationSession.say / option / playAyat / openAt 'chosen') driven
// like test/screen_switch.ts: nothing of the network but the local word timings, read from disk.
// Build: client/node_modules/.bin/esbuild test/mushaf_ui.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/mushaf_ui.mjs
// Run:   node /tmp/hw/mushaf_ui.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { systemInstruction } from '../client/src/live/prompt';
import { riwayaOf } from '../client/src/live/riwayat';
import { ayahCopy, ayahFacts, ayahText, ayahTitle, factsLine, hizbStart, juzStart, pageLine, parseAyahRef, similarTo, thumnOf } from '../client/src/mushaf/facts';
import { MAX_BOOKMARKS, nextRepeat, parseBookmarks, repeatOf, toggleBookmark, toneOf, zoomedFont, ZOOM } from '../client/src/mushaf/prefs';
import { COMMAND_GROUPS, commandsFor } from '../client/src/mushaf/commandList';

(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const athman: [number, number, number][] = JSON.parse(readFileSync('client/public/riwayat/warsh/athman.json', 'utf8'));
const groups: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/mutashabihat.json', 'utf8'));
const at = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);
const nm = (s: number): string => surahs.find((x) => x.no === s).name_ar; // as the data writes it («الكَهف», with its marks)
let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};

// ── the ayah's facts line (athman.json) ──
{
  check('the mushaf has 480 eighths', athman.length === 480, athman.length);
  const f = ayahFacts(at(1, 1), surahs, athman);
  check('1:1 is hizb 1, rub 1, thumn 1, juz 1, page 1', f.hizb === 1 && f.rub === 1 && f.thumn === 1 && f.juz === 1 && f.page === 1, f);
  const g = ayahFacts(at(2, 16), surahs, athman);
  check('2:16 opens the second eighth of hizb 1 (still its first quarter)', g.hizb === 1 && g.thumn === 2 && g.rub === 1, g);
  // an eighth that begins inside an ayah ([2, 84, 15]): the ayah belongs to the eighth before, the next ayah to it
  const inside = athman.findIndex((e) => e[2] > 1);
  const [S, A] = athman[inside];
  check('an eighth that begins inside an ayah leaves the ayah with the one before', thumnOf(athman, S, A) === inside - 1 && thumnOf(athman, S, A + 1) === inside, { S, A, inside });
  const last = ayahFacts(quran[quran.length - 1], surahs, athman);
  check('the last ayah is in hizb 60, its last eighth', last.hizb === 60 && last.thumn === 8 && last.rub === 4, last);
  check('the line names page, juz, hizb, rub and thumn', factsLine(g) === `الصفحة ${g.page} · الجزء 1 · الحزب 1 · الربع 1 · الثمن 2`, factsLine(g));
  check('…and its title the surah and the ayah', ayahTitle(g) === `سورة ${nm(2)} · الآية 16`, ayahTitle(g));
  check('with no athman the line keeps to what the data has', factsLine(ayahFacts(at(2, 16), surahs, [])) === `الصفحة ${g.page} · الجزء 1`, factsLine(ayahFacts(at(2, 16), surahs, [])));
  check('a page shown elsewhere than the data says (an ayah that crosses) is the page named', ayahFacts(at(2, 16), surahs, athman, 99).page === 99);
  // the hizb the athman give agrees with the juz the mushaf's data gives (a juz is two ahzab), but for ayat at a seam
  const off = quran.filter((x) => Math.ceil((ayahFacts(x, surahs, athman).hizb ?? 0) / 2) !== x.j).length;
  check('hizb and juz agree across the mushaf (a few ayat at the seams aside)', off < 60, { off });
  const head = pageLine(at(18, 53), surahs, athman);
  check('a page’s header: its surah, its juz and hizb', head.surah === `سورة ${nm(18)}` && head.part === 'الجزء 15 · الحزب 30', head);
  check('…and nothing for a page with no ayah', pageLine(undefined, surahs, athman).surah === '');
}

// ── copy, share ──
{
  const x = at(2, 255) ?? at(2, 254);
  const text = ayahText(x), copy = ayahCopy(x, surahs);
  check('the copied text has no number at its end', !/[٠-٩0-9]/.test(text) && text.length > 20, text.slice(-20));
  check('…and carries its reference and its riwaya', copy.startsWith('﴿') && copy.includes(`[سورة ${nm(2)}: ${x.a}]`) && copy.endsWith('(رواية ورش عن نافع)'), copy.slice(-48));
  check('every ayah of the mushaf copies without its number', quran.every((y) => !/[٠-٩]\s*$/.test(ayahText(y)) && ayahText(y).length > 0));
}

// ── going to a place ──
{
  const kahf = surahs.find((s) => s.no === 18), baqara = surahs.find((s) => s.no === 2);
  const eq = (r: any, s: number, a: number) => !!r && r.s === s && r.a === a;
  check('«الكهف 10»', eq(parseAyahRef('الكهف 10', surahs), 18, 10));
  check('«سورة الكهف ١٠» (Arabic digits)', eq(parseAyahRef('سورة الكهف ١٠', surahs), 18, 10));
  check('«18:10»', eq(parseAyahRef('18:10', surahs), 18, 10));
  check('«٢:٢٥٥»', eq(parseAyahRef('٢:٢٥٥', surahs), 2, 255));
  check('a surah named alone is its first ayah', eq(parseAyahRef('البقرة', surahs), 2, 1));
  check('an ayah past the surah’s end is its last', eq(parseAyahRef('الكهف 999', surahs), 18, kahf.ayah_count) && eq(parseAyahRef('2:999', surahs), 2, baqara.ayah_count));
  check('a number alone is an ayah of the surah shown', eq(parseAyahRef('7', surahs, 36), 36, 7) && parseAyahRef('7', surahs) === null);
  check('what is no place is refused', parseAyahRef('هذا ليس موضعاً', surahs) === null && parseAyahRef('', surahs) === null && parseAyahRef('200:1', surahs) === null);
  const h60 = hizbStart(athman, 60), h1 = hizbStart(athman, 1);
  check('hizb 1 begins at 1:1, hizb 60 in juz 30', !!h1 && h1.s === 1 && h1.a === 1 && h1.k === 0 && !!h60 && at(h60.s, h60.a).j === 30 && hizbStart(athman, 61) === null, { h1, h60 });
  check('juz 30 begins at al-Nabaʾ, juz 1 at al-Fatiha', juzStart(quran, 30)?.s === 78 && juzStart(quran, 30)?.a === 1 && juzStart(quran, 1)?.id === 1 && juzStart(quran, 31) === undefined);
}

// ── the ayat that read like it ──
{
  const sim = similarTo(at(2, 4), quran, groups);
  check('2:4 «أولئك على هدى من ربهم» has Luqman 4 for a twin (mutashabihat.json)', sim.some((x) => x.ayah.s === 31 && x.ayah.a === 4 && !!x.cue), sim.map((x) => `${x.ayah.s}:${x.ayah.a}`));
  check('…and is not its own twin', !sim.some((x) => x.ayah.id === at(2, 4).id));
  const many = similarTo(at(26, 8) ?? at(26, 7), quran, groups, 5);
  check('the list is short, and in the mushaf’s order', many.length <= 5 && many.every((x, i) => i === 0 || many[i - 1].ayah.id < x.ayah.id), many.map((x) => `${x.ayah.s}:${x.ayah.a}`));
  // an ayah in no group: the one the session itself would name (similar.ts), or none: never a guess
  const loner = quran.find((x) => !groups.some((g) => g.occurrences.some((o: any) => o.sura === x.s && o.aya === x.a)));
  const one = similarTo(loner, quran, groups);
  check('an ayah in no group has at most the one twin its words tell', one.length <= 1 && one.every((x) => x.ayah.id !== loner.id), { loner: `${loner.s}:${loner.a}`, one: one.map((x) => `${x.ayah.s}:${x.ayah.a}`) });
}

// ── bookmarks, the page's keeping ──
{
  check('nothing stored, or rubbish: no bookmarks', parseBookmarks(null).length === 0 && parseBookmarks('{').length === 0 && parseBookmarks('"x"').length === 0 && parseBookmarks('{"id":3}').length === 0);
  const parsed = parseBookmarks(JSON.stringify([{ id: 5, at: 10 }, { id: 5, at: 99 }, { id: 0 }, { id: 'x' }, { id: 7.5 }, { id: 9, at: 50 }, null]));
  check('an ayah is marked once; what is no ayah is dropped; the newest first', parsed.map((b) => b.id).join() === '9,5', parsed);
  let list = toggleBookmark([], 12, 1000);
  check('a mark is set', list.length === 1 && list[0].id === 12 && list[0].at === 1000, list);
  list = toggleBookmark(list, 40, 2000);
  check('the newest mark is first', list.map((b) => b.id).join() === '40,12', list);
  list = toggleBookmark(list, 12, 3000);
  check('the same ayah again takes its mark off', list.map((b) => b.id).join() === '40', list);
  check('what was stored comes back as it was', JSON.stringify(parseBookmarks(JSON.stringify(list))) === JSON.stringify(list));
  let full: ReturnType<typeof toggleBookmark> = [];
  for (let i = 1; i <= MAX_BOOKMARKS + 20; i++) full = toggleBookmark(full, i, i);
  check(`no more than ${MAX_BOOKMARKS} marks are kept, the oldest dropped`, full.length === MAX_BOOKMARKS && full[0].id === MAX_BOOKMARKS + 20 && !full.some((b) => b.id === 1), full.length);
  check('the tone: night unless a known one is stored', toneOf(null) === 'night' && toneOf('paper') === 'paper' && toneOf('black') === 'black' && toneOf('pink') === 'night');
  check('«استمع» repeats 1, 2, 3, 5 or 10 times, and round again', repeatOf(null) === 1 && repeatOf('5') === 5 && repeatOf('4') === 1 && [1, 2, 3, 5, 10].map(nextRepeat).join() === '2,3,5,10,1');
  // the larger page: past its width where the width holds it (a phone held upright), to its width where the height does
  check('a page held by its width grows by a third (and is moved sideways)', zoomedFont(18, 18) === 18 * ZOOM && zoomedFont(18, 19) === 18 * ZOOM, zoomedFont(18, 18));
  check('a page held by its height grows to the width (and scrolls down only)', zoomedFont(18, 32) === 32 && zoomedFont(10, 44) === 44, zoomedFont(18, 32));
}

// ── «ماذا أستطيع أن أقول؟»: nothing the prompt does not carry ──
{
  const prompts = { talk: systemInstruction(riwayaOf('warsh'), undefined), mushaf: systemInstruction(riwayaOf('warsh'), 'mushaf') };
  for (const screen of ['talk', 'mushaf'] as const) {
    const shown = commandsFor(screen === 'mushaf' ? 'mushaf' : undefined);
    const missing = shown.flatMap((g) => g.items.filter((c) => !prompts[screen].includes(c.from ?? c.say)).map((c) => `${g.id}: ${c.from ?? c.say}`));
    check(`every example of the ${screen} screen stands in its prompt`, missing.length === 0, missing);
    check(`…and it lists the nine groups`, shown.map((g) => g.id).join() === 'recite,listen,translate,memorise,exam,salat,review,library,page', shown.map((g) => g.id));
    check(`…each with examples, none twice`, shown.every((g) => g.items.length >= 2) && new Set(shown.flatMap((g) => g.items.map((c) => c.say))).size === shown.flatMap((g) => g.items).length);
  }
  const page = commandsFor('mushaf').flatMap((g) => g.items.map((c) => c.say));
  const talk = commandsFor(undefined).flatMap((g) => g.items.map((c) => c.say));
  check('the page offers «افتح» and the tafsir (owner 2026-12-07), no other riwaya', page.includes('افتح') && page.includes('ما معنى هذه الآية؟') && !page.includes('سأقرأ لقالون') && !page.includes('افتح المصحف') && page.includes('ارجع إلى الكلام'), page.length);
  check('the conversation offers them, and the way to the page', talk.includes('افتح') && talk.includes('ما معنى هذه الآية؟') && talk.includes('سأقرأ لقالون') && talk.includes('افتح المصحف') && !talk.includes('ارجع إلى الكلام'), talk.length);
  check('the salat’s words are said, never typed', COMMAND_GROUPS.find((g) => g.id === 'salat')!.items.every((c) => c.voice) && COMMAND_GROUPS.filter((g) => g.id !== 'salat').every((g) => g.items.every((c) => !c.voice)));
  check('the page’s prompt tells of the menu, the sheet and the settings', ['علامة آخر الآية', 'ماذا أستطيع أن أقول؟', 'تكبير الصفحة', 'لون الصفحة', 'وصلك مكتوباً'].every((w) => prompts.mushaf.includes(w)));
  // V1 #5 (owner 2026-12-07 00:40, 01:33): a visible way back to the conversation from the page
  check('the page’s «عن التطبيق» names the button back to the conversation', prompts.mushaf.includes('بزرّ الكلام أعلى الشاشة'));
  check('…and the page has it in its header', /<header className="mtop">[\s\S]*?onClick=\{p\.onTalk\}[\s\S]*?<\/header>/.test(readFileSync('client/src/mushaf/MushafScreen.tsx', 'utf8')));
  // V1 #6 (owner 2026-12-07 00:40, 12:05: «هنا ينبغي الإشارة إلى المميزات الأخرى… لأن الآن هناك ترجمة»): the «المزيد»
  // help line names every option of the ayah's menu, as AyahMenu.tsx labels them
  {
    const menu = readFileSync('client/src/mushaf/AyahMenu.tsx', 'utf8');
    const labels = [...menu.matchAll(/<span(?: aria-live="polite")?>\s*([^<{]+?)\s*(?:<bdi>|<\/span>|\{)/g)].map((x) => x[1].trim()).filter((x) => x && x !== 'نُسخت');
    const help = readFileSync('client/src/mushaf/MushafScreen.tsx', 'utf8').match(/<p className="mmore-help">([\s\S]*?)<\/p>/)?.[1] ?? '';
    const absent = labels.filter((l) => !help.includes(`«${l}»`));
    check('the «المزيد» help names every option of the ayah menu', labels.length >= 9 && absent.length === 0, { labels, absent });
    check('…and no «لا فتح هنا» (V1 #3)', !help.includes('لا فتح'), '');
  }
  check('…and the conversation’s of the sheet and the guide', prompts.talk.includes('ماذا أستطيع أن أقول؟') && prompts.talk.includes('دليل البدء'));
}

// ── the session's side ──
function session(mode: 'mushaf' | undefined = 'mushaf') {
  const events: string[] = [], sent: any[] = [], options: any[] = [], lines: string[] = [], positions: string[] = [];
  const ev: any = new Proxy(
    { onEvent: (e: string) => events.push(e), onYou: (t: string) => lines.push(t), onPosition: (p: string) => positions.push(p) },
    { get: (t: any, k) => t[k] ?? (() => {}) },
  );
  const m = { key: 'warsh', quran, surahs, diffs: {}, toHafs: {} };
  const deps: any = { mushaf: m, mode, setOption: (name: string, value: string, save: boolean) => options.push({ name, value, save }) };
  const s: any = new RecitationSession(deps, ev);
  s.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)) };
  s.ready = true;
  s.startTurnAudio = () => {};
  s.reopen = () => {};
  s.extendReference = () => {};
  s.prefetchFath = () => {};
  s.play = () => {};
  s.connectedAt = Date.now();
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, 25, 17), false, {});
  s.tracker = t;
  const texts = () => sent.map((x) => x.realtimeInput?.text).filter(Boolean) as string[];
  return { s, deps, events, sent, options, lines, positions, texts };
}

{
  // a tapped example goes to the teacher as his words: the open stretch closed, then the text, a turn of its own
  const { s, sent, events, lines } = session();
  const ok = s.say('  حفّظني سورة الملك ');
  clearTimeout(s.hardTimer);
  const kinds = sent.map((x) => (x.realtimeInput?.activityEnd ? 'end' : x.realtimeInput?.text ? 'text' : '?'));
  check('say(): the stretch is closed, then the words are sent', ok === true && kinds.join() === 'end,text' && sent[1].realtimeInput.text === 'حفّظني سورة الملك', kinds);
  check('…the turn is closed until the reply', s.closing === true && s.answered === false);
  check('…its reply is one that was asked for (not muted as a remark on nothing)', Date.now() - s.noteAt < 1000);
  check('…play_recitation will read the count and the range from these words', s.lastAsked === 'حفّظني سورة الملك' && Date.now() - s.lastAskedAt < 1000);
  check('…it is written as his line, and kept in the events', lines.includes('حفّظني سورة الملك') && events.some((e) => e.startsWith('typed: «حفّظني')), events);
  sent.length = 0;
  s.say('راجع الجلسة');
  clearTimeout(s.hardTimer);
  check('a second one, the turn already closed: the words alone', sent.length === 1 && sent[0].realtimeInput?.text === 'راجع الجلسة', sent.length);
}
{
  const { s, sent } = session();
  s.praying = true;
  check('in salat nothing is typed for him', s.say('اختبرني') === false && sent.length === 0);
  s.praying = false;
  s.ready = false;
  check('nor while the connection is down', s.say('اختبرني') === false && sent.length === 0);
  s.ready = true;
  check('nor an empty line', s.say('   ') === false && sent.length === 0);
  // «حسبك» while a recording plays: the app stops it and the teacher gets nothing (live, 2026-11-21: sent on after the
  // playback was cut, the model called play_recitation for the next ayah)
  let paused = 0;
  s.mushafAudio = { pause: () => paused++, removeAttribute() {} };
  check('«حسبك» typed over a recording stops it, and nothing goes to the teacher', s.say('حسبك') === true && paused === 1 && s.mushafAudio === null && sent.length === 0, { paused, sent: sent.length });
  s.say('حسبك');
  clearTimeout(s.hardTimer);
  check('with nothing playing it is his word to the teacher, as any other', sent.some((m) => m.realtimeInput?.text === 'حسبك'), sent.length);
}
{
  // a setting from the sheet goes the voice's way (setOption) and the teacher is told, silently
  const { s, options, texts, events } = session();
  let r = await s.option('reciter', 'محمود خليل الحصري', true);
  check('option(): the reciter is set as set_option sets it', /القارئ الافتراضي الآن: محمود خليل الحصري/.test(r.result ?? '') && s.prefReciter === 'محمود خليل الحصري', r);
  check('…the app is told to save it', options.at(-1)?.name === 'reciter' && options.at(-1)?.value === 'محمود خليل الحصري' && options.at(-1)?.save === true, options.at(-1));
  check('…the teacher is told, and asked for no word', texts().some((t) => /غيّر القارئ إعداداً من الشاشة/.test(t) && /الحصري/.test(t) && /لا تقل شيئاً/.test(t)), texts().length);
  check('…the event', events.includes('option reciter=محمود خليل الحصري (saved)'), events);
  r = await s.option('voice', 'low', true);
  check('the teacher’s volume', s.voiceScale === 0.6 && /منخفض/.test(r.result ?? ''), r);
  r = await s.option('ayat_per_play', '3', true);
  check('the ayat per playback', /3 آيات/.test(r.result ?? '') && /3/.test(s.standing), r);
  const before = texts().length;
  r = await s.option('reciter', 'قارئ لا وجود له', true);
  check('a reciter the riwaya has no recording of is refused, and nothing is said of it', !!r.error && texts().length === before && s.prefReciter === 'محمود خليل الحصري', r);
}
{
  // «أقرأ من هنا»
  const { s, texts, events, positions } = session();
  const x = at(18, 10);
  const opened = s.openAt(x.id, 294, 'chosen');
  const note = texts().at(-1) ?? '';
  check('openAt says the place was taken', opened === true);
  check('openAt chosen: the teacher is told he chose the ayah, with its text', note.includes(`اختار القارئ في الصفحة 294 أن يقرأ من سورة ${nm(18)}، الآية 10`) && /لا تقل شيئاً/.test(note) && note.length > 300, note.slice(0, 90));
  check('…the tracker is opened there', s.tracker.ayat[0]?.id === x.id && s.current.s === 18 && s.current.a === 10);
  check('…the position names the ayah, the event the choice', positions.at(-1) === `سورة ${nm(18)} · من الآية 10` && events.includes('page 294 (18:10) chosen'), { positions, events });
  s.openAt(at(19, 1).id, 305);
  const n = texts().length;
  s.exam = { ayat: [], near: new Set(), told: new Set() };
  check('in an exam the place is not his to choose: refused, and the teacher told nothing', s.openAt(x.id, 294, 'chosen') === false && texts().length === n);
  s.exam = null;
  check('a page turned to still says the page',positions.at(-1) === `سورة ${nm(19)} · الصفحة 305` && /فتح القارئ المصحف على الصفحة 305/.test(texts().at(-1) ?? ''), positions.at(-1));
}
{
  // «استمع» / «من هنا» with a session: the span play_recitation would play, the teacher told
  const real = globalThis.fetch;
  (globalThis as any).fetch = async (url: string) => {
    const file = 'client/public' + String(url);
    return existsSync(file) ? { ok: true, json: async () => JSON.parse(readFileSync(file, 'utf8')) } : { ok: false, json: async () => ({}) };
  };
  const { s, texts, events } = session();
  const played: any[] = [];
  s.playMushaf = (...a: any[]) => played.push(a);
  check('playAyat before the audio is up: said, not played', /لم تبدأ/.test(await s.playAyat(67, 3, 3, 1)) && played.length === 0);
  s.outCtx = {};
  let why = await s.playAyat(67, 3, 3, 3);
  check('playAyat: one ayah, three times, in the default reciter', why === '' && played.length === 1 && /laayoun-kouchi\/r1\/067\.mp3$/.test(played[0][0]) && played[0][7] === 3 && played[0][5].length >= 1 && played[0][5][0].s === 67, played[0]?.slice(0, 4));
  check('…from his stop to his stop: a span inside the file', played[0][1] > 0 && played[0][2] > played[0][1] && played[0][2] < Infinity, played[0]?.slice(1, 3));
  check('…the teacher is told to keep silent', texts().some((t) => t.includes(`طلب القارئ من الصفحة سماع الآية 3 من سورة ${nm(67)}`) && /3 مرات/.test(t) && /لا تقل شيئاً/.test(t)), texts().at(-1)?.slice(0, 80));
  check('…«التالية» by voice goes on from it', s.lastPlayed?.s === 67 && s.lastPlayed.from <= 3 && s.lastPlayed.to >= 3, s.lastPlayed);
  check('…the event', events.some((e) => e === 'page menu: play 67:3 ×3'), events.filter((e) => e.startsWith('page menu')));
  why = await s.playAyat(67, 28, 30, 1);
  check('«من هنا»: on to the surah’s end', why === '' && played.length === 2 && played[1][5].at(-1).a === 30 && /الآيات 28–30/.test(texts().at(-1) ?? ''), texts().at(-1)?.slice(0, 80));
  await s.option('reciter', 'الحصري', false);
  await s.playAyat(67, 1, 1, 1);
  check('the reciter chosen in the settings is the one that plays', /mahmoud-husary\/r3\/067\.mp3$/.test(played.at(-1)[0]), played.at(-1)[0]);
  s.praying = true;
  check('in salat nothing plays', /الصلاة/.test(await s.playAyat(67, 3, 3, 1)) && played.length === 3);
  (globalThis as any).fetch = real;
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
