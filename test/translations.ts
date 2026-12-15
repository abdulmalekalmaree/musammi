// Translations (client/src/translations/, agent T 2026-11-21): the Hafs mapping on every riwaya (Warsh: 6023 one to
// one, 75 spanning several, 116 sharing one), every catalog file whole (6236 Hafs ayat, no empty text, its version
// and sha256), the loader (an ayah of Warsh → its Hafs text, the farsh flag, a shared Hafs ayah given once), the
// voice's text, the language names a request may use, and the `translation` tool: its refusals (a language with no
// file, salat, no language), the one-ayah rule and the cap of 20, show and read, through the session too; the
// foreign-reply guard; the prompt's exception and «عن التطبيق» on both screens.
// Build: client/node_modules/.bin/esbuild test/translations.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/tr.mjs
// Run:   node /tmp/hw/tr.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { hafsAyat, hafsGroups, hafsRef, hafsId, registerRiwaya, riwayaAyatOf, ayahIdOf, isFarsh, HAFS_TOTAL } from '../client/src/translations/hafs.ts';
import { findTranslation, guessTranslation, loadCatalog, loadNotes, loadTranslation, setFetcher, type Catalog } from '../client/src/translations/catalog.ts';
import { translationOf, translationOfAyat, voiceText } from '../client/src/translations/loader.ts';
import { foreignReply, MAX_AYAT, translationTool, type ToolContext } from '../client/src/translations/tool.ts';
import { trState, followForTranslation, resetRecited, closeTranslation, setTranslationLang } from '../client/src/translations/store.ts';
import { liveConfig, systemInstruction } from '../client/src/live/prompt.ts';
import { riwayaOf } from '../client/src/live/riwayat.ts';
import { RecitationSession, cleanSpoken, type MushafData } from '../client/src/live/session.ts';

const PUB = 'client/public/';
const json = (p: string) => JSON.parse(readFileSync(PUB + p, 'utf8'));
let failed = 0;
const check = (what: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'}  ${what}${detail ? '  — ' + detail : ''}`);
  if (!ok) failed++;
};

// ---- 1. the Hafs mapping, every riwaya ----
const RIWAYAT = ['warsh', 'qaloon', 'hafs', 'shouba', 'doori', 'soosi', 'bazzi', 'qumbul'];
check('every riwaya folder is tested', JSON.stringify(RIWAYAT.slice().sort()) === JSON.stringify(readdirSync(PUB + 'riwayat').filter((d: string) => existsSync(`${PUB}riwayat/${d}/to_hafs.json`)).sort()));
const hafsCounts = (json('riwayat/hafs/surahs.json') as { ayah_count: number }[]).map((x) => x.ayah_count);
check('Hafs counts: 6236', hafsCounts.reduce((a, b) => a + b) === HAFS_TOTAL && hafsId(114, 6) === 6236 && hafsRef(6236).s === 114 && hafsRef(8).s === 2 && hafsRef(8).a === 1);
const quranOf: Record<string, { id: number; s: number; a: number; t: string }[]> = {};
for (const r of RIWAYAT) {
  const quran = json(`riwayat/${r}/quran.json`);
  quranOf[r] = quran;
  registerRiwaya(r, json(`riwayat/${r}/to_hafs.json`), json(`riwayat/${r}/diff.json`));
  const ids = quran.every((x: any) => ayahIdOf(r, x.s, x.a) === x.id);
  const covered = new Map<number, number>();
  let one = 0, span = 0, share = 0;
  const spans = quran.map((x: any) => hafsAyat(r, x.id).map((h) => hafsId(h.s, h.a)));
  for (const hs of spans) for (const h of hs) covered.set(h, (covered.get(h) ?? 0) + 1);
  for (const hs of spans) {
    const shared = hs.some((h) => covered.get(h)! > 1);
    if (shared) share++;
    else if (hs.length > 1) span++;
    else one++;
  }
  // a riwaya that does not count al-Fatiha's basmala as an ayah leaves Hafs 1:1 out, and only it
  const missing = [...Array(HAFS_TOTAL).keys()].map((i) => i + 1).filter((h) => !covered.has(h));
  const basmala = hafsAyat(r, 1)[0];
  const okMissing = basmala.a === 1 ? missing.length === 0 : missing.length === 1 && missing[0] === 1;
  const inOrder = spans.every((hs: number[], i: number) => i === 0 || hs[0] >= spans[i - 1][spans[i - 1].length - 1]);
  const back = quran.every((x: any) => spans[x.id - 1].every((h: number) => riwayaAyatOf(r, h).includes(x.id)));
  check(`${r}: ids, order, coverage, reverse map`, ids && okMissing && inOrder && back, `one ${one}, span ${span}, share ${share}, Hafs not covered ${missing.join(',') || 'none'}`);
  if (r === 'warsh') check('warsh: 6023 one to one, 75 span several, 116 share', one === 6023 && span === 75 && share === 116, `${one}/${span}/${share}`);
  if (r === 'hafs' || r === 'shouba') check(`${r}: identity`, one === 6236 && span === 0 && share === 0);
}
// the known Warsh cases
const W = (s: number, a: number) => ayahIdOf('warsh', s, a);
check('warsh 1:1 → Hafs 1:2 (the basmala is no Warsh ayah)', JSON.stringify(hafsAyat('warsh', W(1, 1))) === '[{"s":1,"a":2}]');
const spanning = quranOf.warsh.find((x) => hafsAyat('warsh', x.id).length > 1 && hafsAyat('warsh', x.id).every((h) => riwayaAyatOf('warsh', hafsId(h.s, h.a)).length === 1))!;
const sharingPair = quranOf.warsh.find((x) => riwayaAyatOf('warsh', hafsId(hafsAyat('warsh', x.id)[0].s, hafsAyat('warsh', x.id)[0].a)).length > 1)!;
const pair = riwayaAyatOf('warsh', hafsId(hafsAyat('warsh', sharingPair.id)[0].s, hafsAyat('warsh', sharingPair.id)[0].a));
const groups = hafsGroups('warsh', pair);
check('a Hafs ayah shared by two Warsh ayat is one group with both', groups.length === 1 && groups[0].ayat.length === 2, `${sharingPair.s}:${sharingPair.a} ↔ ${pair.join(',')} → Hafs ${groups.map((g) => `${g.ref.s}:${g.ref.a}`)}`);
check('11:82 both spans two Hafs ayat and shares one', hafsAyat('warsh', W(11, 82)).length === 2 && hafsAyat('warsh', W(11, 82)).some((h) => riwayaAyatOf('warsh', hafsId(h.s, h.a)).length > 1));
check('farsh: Warsh 1:3 (مَلِكِ) yes, 1:2 no; never in Hafs', isFarsh('warsh', W(1, 3)) && !isFarsh('warsh', W(1, 2)) && !isFarsh('hafs', 4));
check('farsh ayat of Warsh: 413 (420 until «اللاتي» was taken for a farsh word in 7 ayat: scripts/riwayat_repairs.py)', quranOf.warsh.filter((x) => isFarsh('warsh', x.id)).length === 413);

// ---- 2. the catalog and its files ----
setFetcher(async (p) => new Uint8Array(readFileSync(PUB + p.replace(/^\//, ''))));
const cat: Catalog = await loadCatalog();
const keys = cat.translations.map((e) => e.key);
check(`catalog: ${keys.length} translations, one per language`, keys.length >= 27 && new Set(cat.translations.map((e) => e.lang)).size === keys.length);
for (const want of ['fr', 'en', 'es', 'de', 'it', 'pt', 'tr', 'ur', 'id', 'ms', 'fa', 'ru', 'bn', 'hi', 'zh', 'ha', 'sw', 'so', 'am', 'yo', 'ff', 'nl', 'bs', 'sq', 'ja', 'ko'])
  if (!cat.translations.some((e) => e.lang === want)) check(`catalog has ${want}`, false);
check('French is Hamidullah, English Saheeh International', cat.translations.find((e) => e.lang === 'fr')?.key === 'french_hameedullah' && cat.translations.find((e) => e.lang === 'en')?.key === 'english_saheeh');
let total = 0;
for (const e of cat.translations) {
  const gz = readFileSync(`${PUB}translations/${e.key}.json.gz`);
  total += gz.length + (e.notes ? readFileSync(`${PUB}translations/${e.key}.notes.json.gz`).length : 0);
  const f = JSON.parse(gunzipSync(gz).toString('utf8'));
  const empty = f.t.filter((t: string) => !String(t).trim()).length;
  const sha = createHash('sha256').update(f.t.join('\n'), 'utf8').digest('hex');
  const meta = !!(e.native && e.ar && e.lang && (e.dir === 'ltr' || e.dir === 'rtl') && e.translator && e.publisher === 'QuranEnc.com' && e.source.includes(e.key) && e.fetched);
  const version = e.version ? f.version === e.version : f.version.startsWith('QuranEnc ');
  check(`${e.key}: 6236 Hafs ayat, none empty, sha256, version, catalog fields`, f.key === e.key && f.t.length === 6236 && !empty && sha === e.sha256 && version && meta, `${(gz.length / 1000).toFixed(0)} KB gz, v ${e.version ?? '—'}`);
  if (e.notes) {
    const n = JSON.parse(gunzipSync(readFileSync(`${PUB}translations/${e.key}.notes.json.gz`)).toString('utf8'));
    check(`${e.key}: ${e.notes} footnotes, ids in 1–6236`, Object.keys(n).length === e.notes && Object.keys(n).every((k) => +k >= 1 && +k <= 6236));
  }
}
check('the RTL languages are rtl', ['ur', 'fa', 'ps', 'ku'].every((l) => cat.translations.find((e) => e.lang === l)?.dir === 'rtl') && cat.translations.find((e) => e.lang === 'fr')?.dir === 'ltr');
check(`total stored: ${(total / 1e6).toFixed(1)} MB (under 25)`, total < 25e6);

// ---- 3. the loader ----
const fr = await loadTranslation('french_hameedullah');
const t11 = await translationOf('french_hameedullah', 'warsh', W(1, 1));
check('warsh 1:1 in French = Hafs 1:2', t11.text === fr.t[1] && /^Louange à Allah/.test(t11.text) && !t11.farsh && t11.hafs[0].a === 2, t11.text);
const t13 = await translationOf('french_hameedullah', 'warsh', W(1, 3), { notes: true });
check('warsh 1:3 (مَلِكِ): Hafs 1:4, farsh', t13.text === fr.t[3] && t13.farsh, t13.text);
const tsp = await translationOf('english_saheeh', 'warsh', spanning.id);
check(`a spanning Warsh ayah (${spanning.s}:${spanning.a}) gives each Hafs ayah`, tsp.parts.length > 1 && tsp.parts.every((p) => p.text.length > 0));
const pairT = await translationOfAyat('english_saheeh', 'warsh', pair);
check('a shared Hafs ayah is given once over a range', pairT[0].text.length > 0 && pairT[1].text === '' && pairT[1].hafs[0].a === pairT[0].hafs[0].a);
const hafs22 = await translationOf('english_saheeh', 'hafs', 8); // Hafs 2:1
check('Hafs riwaya: id = Hafs id', hafs22.hafs[0].s === 2 && hafs22.hafs[0].a === 1);
const notes = await loadNotes('french_hameedullah');
check('footnotes load (French 1:1 has one)', !!notes['1']);
let bad = '';
try {
  await loadTranslation('wolof_none');
} catch (e) {
  bad = String(e);
}
check('a missing file is refused', !!bad);

// ---- 4. the voice's text ----
check('voice: «[1]» and a leading number out, words kept', voiceText('2. Todas las alabanzas son para Dios, Señor[1] de todo cuanto existe,') === 'Todas las alabanzas son para Dios, Señor de todo cuanto existe,');
check('voice: Bengali marks, Japanese stars, a Pashto range', voiceText('সকল ‘হাম্‌দ’ [১] আল্লাহ্‌র') === 'সকল ‘হাম্‌দ’ আল্লাহ্‌র' && voiceText('全創造物の主*、アッラー*に') === '全創造物の主、アッラーに' && voiceText(' 1-2 ټول صفتونه') === 'ټول صفتونه');
check('voice: «[Seul]» is the text, not a mark', voiceText('C’est Toi [Seul] que nous adorons') === 'C’est Toi [Seul] que nous adorons');

check('no reading under way: a Latin reply is still «no word» (as before)', cleanSpoken('Béni soit celui') === '' && cleanSpoken('بارك الله فيك') !== '');

// ---- 5. names a request uses ----
const name = (x: string) => findTranslation(cat, x)?.lang ?? null;
const names: [string, string | null][] = [
  ['fr', 'fr'], ['French', 'fr'], ['français', 'fr'], ['الفرنسية', 'fr'], ['بالفرنسية', 'fr'], ['الفرنساوية', 'fr'], ['english_saheeh', 'en'], ['الإنجليزية', 'en'], ['بالانجليزية', 'en'],
  ['Urdu', 'ur'], ['ur', 'ur'], ['الأردية', 'ur'], ['بالأردو', 'ur'], ['اردو', 'ur'], ['ru', 'ru'], ['الروسية', 'ru'], ['Russian', 'ru'], ['zh-CN', 'zh'], ['Chinese', 'zh'], ['الصينية', 'zh'],
  ['الهندية', 'hi'], ['الإندونيسية', 'id'], ['tl', 'fil'], ['Deutsch', 'de'], ['الألمانية', 'de'],
  ['wo', null], ['Wolof', null], ['الأمازيغية', null], ['tamazight', null], ['Hebrew', null], ['العبرية', null], ['xx', null], ['', null],
];
const wrong = names.filter(([x, want]) => name(x) !== want).map(([x, want]) => `${x}→${name(x)} (want ${want})`);
check('the device language guess: fr-FR → French, ar then ur → Urdu, ar alone → none', guessTranslation(cat, ['fr-FR'])?.lang === 'fr' && guessTranslation(cat, ['ar-MA', 'ur'])?.lang === 'ur' && guessTranslation(cat, ['ar']) === null);
check(`${names.length} language names`, !wrong.length, wrong.join('; '));

// ---- 6. the tool ----
const surahs = json('riwayat/warsh/surahs.json');
const shown: [number, string][] = [];
const ctx = (over: Partial<ToolContext> = {}): ToolContext => ({
  riwaya: 'warsh', toHafs: json('riwayat/warsh/to_hafs.json'), diffs: json('riwayat/warsh/diff.json'), surahs, current: { s: 67, a: 1 }, praying: false,
  said: 'اقرأ لي ترجمة الآية بالفرنسية', show: (id, key) => shown.push([id, key]), ...over,
});
let r = await translationTool({ surah: 67, ayah: 1, language: 'Wolof', action: 'read' }, ctx());
check('no file for the language: refused, says so, forbids a translation of its own', !!r.error && /غير متوفرة/.test(String(r.error)) && /لا تترجم/.test(String(r.error)) && !r.text && !shown.length, String(r.error).slice(0, 90));
r = await translationTool({ surah: 67, ayah: 1, language: 'الأمازيغية', action: 'show' }, ctx());
check('…Tamazight too (none on QuranEnc)', !!r.error && !shown.length);
r = await translationTool({ surah: 67, ayah: 1, language: 'fr', action: 'read' }, ctx({ praying: true }));
check('in salat: refused', !!r.error && /الصلاة/.test(String(r.error)) && !shown.length);
r = await translationTool({ surah: 67, ayah: 1, action: 'read' }, ctx(), null);
check('no language and none chosen: asks which, translates nothing', !!r.error && /بأي لغة/.test(String(r.error)));
r = await translationTool({ surah: 67, ayah: 1, action: 'read' }, ctx(), 'french_hameedullah');
const fr671 = voiceText(fr.t[hafsId(67, 1) - 1]);
check('no language named: the chosen one', r.text === fr671 && r.language === 'fr');
shown.length = 0;
r = await translationTool({ surah: 67, ayah: 1, to_ayah: 5, language: 'French', action: 'read' }, ctx());
check('read: the stored text, voice-clean, one ayah when no end was named', r.text === fr671 && /وحدها/.test(String(r.result)) && /كما هو/.test(String(r.result)), String(r.text).slice(0, 60));
check('…and it is shown with its source', shown.length === 1 && shown[0][0] === W(67, 1) && shown[0][1] === 'french_hameedullah');
r = await translationTool({ surah: 67, ayah: 1, to_ayah: 5, language: 'fr', action: 'read' }, ctx({ said: 'اقرأ ترجمة الآيات من 1 إلى 5 بالفرنسية' }));
const want5 = [1, 2, 3, 4, 5].flatMap((a) => hafsAyat('warsh', W(67, a))).map((h) => voiceText(fr.t[hafsId(h.s, h.a) - 1])).join(' ');
check('an end named: the range', r.text === want5);
r = await translationTool({ surah: 2, ayah: 1, to_ayah: 40, language: 'en', action: 'read' }, ctx({ said: 'اقرأ ترجمة أربعين آية من البقرة' }));
check(`capped at ${MAX_AYAT} ayat`, /عشرون آية/.test(String(r.result)) && (r.ayat_hafs as string).split(' ').length >= MAX_AYAT, String(r.ayat_hafs).split(' ').slice(-1)[0]);
r = await translationTool({ surah: 1, ayah: 3, language: 'English', action: 'read' }, ctx({ said: '' }));
check('read of a farsh ayah carries the note (not to be said unasked)', !!r.note && r.text === voiceText((await loadTranslation('english_saheeh')).t[3]));
shown.length = 0;
r = await translationTool({ surah: 67, ayah: 2, language: 'ur', action: 'show' }, ctx());
check('show: opens the sheet in Urdu, returns no text to read', shown[0]?.[1] === 'urdu_junagarhi' && shown[0][0] === W(67, 2) && !r.text && /على الشاشة/.test(String(r.result)));
r = await translationTool({ surah: 67, ayah: 2, language: 'Fulani', action: 'read' }, ctx());
check('a language the voice does not speak (Fulani): shown, not read', !r.text && /لا يُحسن/.test(String(r.result)));
r = await translationTool({ surah: 67, ayah: 99, language: 'fr', action: 'show' }, ctx());
check('no such ayah: refused', !!r.error);
r = await translationTool({ language: 'fr', action: 'read' }, ctx({ current: null }));
check('no surah and no place: asks', !!r.error);

// ---- 7. the foreign-reply guard ----
await translationTool({ surah: 67, ayah: 1, language: 'fr', action: 'read' }, ctx());
check('a reading in progress is not muted', foreignReply('Béni soit Celui', true, 'اقرأ ترجمة الآية بالفرنسية') === '');
const later = Date.now() + 10 * 60 * 1000;
check('…after it, English while he recites is narration again', foreignReply('The user stopped at', true, '', later) === 'narration');
check('…a translation he asked for without the tool is muted', foreignReply('Béni soit Celui dans la main', false, 'ترجم لي الآية بالفرنسية', later) === 'translation from memory');
check('…Arabic is never', foreignReply('حسناً، هذه ترجمتها', false, 'ترجم لي الآية بالفرنسية', later) === '');
check('…a Latin reply outside recitation, no translation asked: as before', foreignReply('OK', false, 'ما معنى الآية', later) === '');

// ---- 7b. the reading is played: cleanSpoken kept only replies with Arabic letters (the 11-21 probe: every French,
// English and Russian reading dropped as «no word»), and a voice request does not change his chosen translation
await translationTool({ surah: 67, ayah: 1, language: 'ru', action: 'read' }, ctx({ show: undefined }));
check('a reading in Russian is a reply, not «no word»', cleanSpoken('Благословен Тот, в Чьей Руке власть') !== '');
check('…the shown sheet is in Russian this time, his choice untouched', trState().open?.lang === 'russian_aboadel' && trState().lang === null, JSON.stringify(trState().open));
closeTranslation();
setTranslationLang('english_saheeh');
r = await translationTool({ surah: 67, ayah: 1, action: 'read' }, ctx());
check('no language named: his chosen one (the store)', r.language === 'en');
setTranslationLang(null);

// ---- 8. the store: the line follows finished ayat ----
resetRecited();
followForTranslation({ id: 100, k: 3 }, 'warsh');
followForTranslation({ id: 100, k: 5 }, 'warsh');
check('line: nothing finished within an ayah', trState().recited === null);
followForTranslation({ id: 101, k: 0 }, 'warsh');
check('line: the ayah before is finished when he goes on', trState().recited?.id === 100);
followForTranslation({ id: 300, k: 0 }, 'warsh');
check('line: a jump finishes nothing', trState().recited === null);

// ---- 9. the prompt and the declared tool ----
for (const mode of [undefined, 'mushaf'] as const) {
  const cfg = liveConfig('warsh', mode);
  const decl = (cfg.tools[0].functionDeclarations as any[]).find((f) => f.name === 'translation');
  const sys = systemInstruction(riwayaOf('warsh'), mode);
  check(`${mode ?? 'talk'}: tool declared, exception and rules in the prompt, «عن التطبيق» says it`,
    !!decl && decl.parameters.properties.action.enum.join() === 'show,read' && /إلا حين تقرأ نصّ ترجمةٍ أرجعته أداة translation/.test(sys) && /لا تترجم القرآن من عندك أبداً/.test(sys) && /ترجمة معاني الآيات من موسوعة QuranEnc/.test(sys) && !/لا تستعمل الإنجليزية\.\n/.test(sys));
  check(`${mode ?? 'talk'}: «عن التطبيق» names the right number of languages`, keys.length === 36 && /ستٌّ وثلاثون لغة/.test(sys));
}

// ---- 10. through the session: the tool call and its refusal ----
(globalThis as any).WebSocket = { OPEN: 1 };
const sent: any[] = [];
const mushaf: MushafData = { key: 'warsh', quran: quranOf.warsh as any, surahs, diffs: json('riwayat/warsh/diff.json'), toHafs: json('riwayat/warsh/to_hafs.json') };
const s = new RecitationSession(
  {
    getToken: async () => ({ token: '', model: '' }), getListenToken: async () => ({ token: '', model: '' }), mushaf, switchRiwaya: async () => mushaf, fromHafs: async () => null, pastSessions: () => '',
    tafsir: async () => ({}), library: async () => ({}), nextExamQuestion: async () => ({ n: 1, title: '', cue: '', question: '', expected: '', ayat: [] }),
  },
  new Proxy({} as any, { get: () => () => {} }),
);
const S = s as any;
S.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)) };
S.ready = true;
let n = 0;
async function call(name: string, args: Record<string, unknown>) {
  sent.length = 0;
  S.handle({ toolCall: { functionCalls: [{ id: String(++n), name, args }] } });
  for (let i = 0; i < 200 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
  return sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response;
}
let sr = await call('translation', { surah: 67, ayah: 1, language: 'العبرية', action: 'read' });
check('session: an unavailable language answers «لم يتمّ شيء» and «غير متوفرة»', /لم يتمّ شيء/.test(sr?.result ?? '') && /غير متوفرة/.test(sr?.result ?? ''), String(sr?.result).slice(0, 80));
sr = await call('translation', { surah: 67, ayah: 1, language: 'fr', action: 'read' });
check('session: a French reading returns the stored text', sr?.text === fr671);
S.praying = true;
sr = await call('translation', { surah: 67, ayah: 1, language: 'fr', action: 'read' });
check('session: in salat refused', /لا ترجمة في الصلاة/.test(sr?.result ?? ''));
S.praying = false;
clearTimeout(S.idleTimer);

console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
