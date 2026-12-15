// A translation asked by the ayah's Hafs number in a Warsh session (S3 bug 7b, archive/campaign-2026-12-15/S3.md).
// 12-10 22:49: «je veux que tu me donnes la traduction de Ayat al-Kursi en français» → the model called
// translation {surah 2, ayah 255} (Hafs's number, from memory) and the app, counting in Warsh, showed Warsh 2:255
// «لا إكراه في الدين», then 2:256: «il m'a donné la… la prochaine». Ayat al-Kursi is Warsh 2:253–254, one Hafs ayah.
// Since: `numbering: 'hafs'` on translation and play_translation (as open_mushaf has had), mapped by the app.
// Build: client/node_modules/.bin/esbuild test/translation_hafs_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/trh.mjs
// Run:   node /tmp/hw/trh.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { registerRiwaya, riwayaRangeOfHafs, ayahIdOf } from '../client/src/translations/hafs.ts';
import { translationTool, type ToolContext } from '../client/src/translations/tool.ts';
import { setFetcher } from '../client/src/translations/catalog.ts';
import { setTranslationAudio, translationTool as playTranslation, type Clip, type TrManifest } from '../client/src/live/translationAudio.ts';
import { liveConfig } from '../client/src/live/prompt.ts';
import { TRANSLATION_TOOL } from '../client/src/translations/declaration.ts';

let fails = 0;
const check = (what: string, ok: boolean, detail: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : '  — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))}`);
  if (!ok) fails++;
};
const PUB = 'client/public/';
const json = (p: string) => JSON.parse(readFileSync(PUB + p, 'utf8'));
const g = globalThis as any;
g.fetch = async (url: string) => {
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')), arrayBuffer: async () => readFileSync(p).buffer } : { ok: false, status: 404, json: async () => ({}) };
};
setFetcher(async (p) => new Uint8Array(readFileSync(PUB + p.replace(/^\//, ''))));

const warsh = { key: 'warsh', quran: json('riwayat/warsh/quran.json'), surahs: json('riwayat/warsh/surahs.json'), diffs: json('riwayat/warsh/diff.json'), toHafs: json('riwayat/warsh/to_hafs.json') };
registerRiwaya('warsh', warsh.toHafs, warsh.diffs);
registerRiwaya('hafs', json('riwayat/hafs/to_hafs.json'), json('riwayat/hafs/diff.json'));
const text = (a: number) => warsh.quran.find((x: any) => x.s === 2 && x.a === a).c as string;

// ── the map ──
const k = riwayaRangeOfHafs('warsh', 2, 255);
check('Hafs 2:255 (Ayat al-Kursi) → Warsh 2:253–254', k?.from === 253 && k?.to === 254 && text(253).startsWith('الله لا') && text(255).startsWith('لا اكراه'), k);
check('Hafs 2:256 → Warsh 2:255 («لا إكراه»)', JSON.stringify(riwayaRangeOfHafs('warsh', 2, 256)) === '{"s":2,"from":255,"to":255}');
check('Hafs 2:255–257 → Warsh 2:253–256', JSON.stringify(riwayaRangeOfHafs('warsh', 2, 255, 257)) === '{"s":2,"from":253,"to":256}');
check('Hafs 1:1 (the basmala) is no Warsh ayah; Hafs 2:287 is none', riwayaRangeOfHafs('warsh', 1, 1) === null && riwayaRangeOfHafs('warsh', 2, 287) === null);
check('Hafs in Hafs: itself', JSON.stringify(riwayaRangeOfHafs('hafs', 2, 255)) === '{"s":2,"from":255,"to":255}');

// ── the translation tool (show / read) ──
const shown: number[] = [];
const ctx = (over: Partial<ToolContext> = {}): ToolContext => ({
  riwaya: 'warsh', toHafs: warsh.toHafs, diffs: warsh.diffs, surahs: warsh.surahs, current: null, praying: false, said: '',
  show: (id) => shown.push(id), ...over,
});
// the session's own call: no numbering → the riwaya's count, as before (Warsh 2:255)
let r: any = await translationTool({ language: 'fr', ayah: 255, action: 'show', surah: 2 }, ctx());
check('12-10 22:49 as it was called (no numbering): Warsh 2:255, the riwaya count kept', shown.at(-1) === ayahIdOf('warsh', 2, 255) && String(r.result).includes('الآية 255'), r);
r = await translationTool({ language: 'fr', ayah: 255, action: 'show', surah: 2, numbering: 'hafs' }, ctx());
check('numbering=hafs, show: Ayat al-Kursi (Warsh 2:253) shown, the teacher told 255 is 253–254 here', shown.at(-1) === ayahIdOf('warsh', 2, 253) && /الآية 255 بعدّ حفص هي الآيات 253–254/.test(String(r.result)) && String(r.result).includes('الآيات 253–254'), r);
r = await translationTool({ language: 'fr', ayah: 255, action: 'read', surah: 2, numbering: 'hafs' }, ctx({ said: 'اقرأ ترجمة آية الكرسي بالفرنسية' }));
check('numbering=hafs, read: Hafs 2:255 once, not 2:256 («la prochaine»)', r.ayat_hafs === '2:255' && !!r.text, { hafs: r.ayat_hafs, err: r.error });
r = await translationTool({ language: 'fr', ayah: 255, to_ayah: 257, action: 'read', surah: 2, numbering: 'hafs' }, ctx({ said: 'اقرأ ترجمة آية الكرسي بالفرنسية' }));
check('a range he did not name: the first Hafs ayah alone (both Warsh ayat of it), and said so', r.ayat_hafs === '2:255' && /وحدها/.test(String(r.result)), { hafs: r.ayat_hafs, res: String(r.result).slice(0, 120) });
r = await translationTool({ language: 'fr', ayah: 255, to_ayah: 257, action: 'read', surah: 2, numbering: 'hafs' }, ctx({ said: 'اقرأ ترجمة الآيات من 255 إلى 257 بالفرنسية' }));
check('a range he named in Hafs numbers: Hafs 2:255–257', r.ayat_hafs === '2:255 2:256 2:257', r.ayat_hafs);
r = await translationTool({ language: 'fr', ayah: 287, action: 'show', surah: 2, numbering: 'hafs' }, ctx());
check('no such Hafs ayah: refused in words', !!r.error && String(r.error).includes('بعدّ حفص'), r);
r = await translationTool({ language: 'fr', ayah: 255, action: 'read', surah: 2, numbering: 'hafs' }, ctx({ riwaya: 'hafs', toHafs: json('riwayat/hafs/to_hafs.json'), diffs: {}, surahs: json('riwayat/hafs/surahs.json') }));
check('a Hafs session: numbering=hafs changes nothing (2:255)', r.ayat_hafs === '2:255', r.ayat_hafs ?? r.error);

// ── play_translation ──
setTranslationAudio(JSON.parse(readFileSync(PUB + 'translations/audio.json', 'utf8')) as TrManifest);
const played: Clip[][] = [];
const host = (o: Record<string, unknown> = {}) => ({ mushaf: warsh as any, praying: false, current: null, said: '', play: (c: Clip[]) => played.push(c), ...o });
let p: any = await playTranslation(host(), { surah: 2, ayah: 255, language: 'fr' });
const trs = (c?: Clip[]) => (c ?? []).filter((x) => x.kind === 'tr').map((x) => `${x.hafs!.s}:${x.hafs!.a}`).join(' ');
check('play_translation as called 12-10 22:49 in Warsh (no numbering): Warsh 2:255 → Hafs 2:256, as before', trs(played[0]) === '2:256', trs(played[0]));
p = await playTranslation(host(), { surah: 2, ayah: 255, language: 'fr', numbering: 'hafs' });
check('play_translation numbering=hafs: Ayat al-Kursi, Hafs 2:255 once', trs(played[1]) === '2:255' && /بعدّ حفص هي الآيات 253–254/.test(String(p.result)), [trs(played[1]), String(p.result ?? p.error).slice(0, 140)]);
p = await playTranslation(host({ said: 'أسمعني ترجمة آية الكرسي بالفرنسية' }), { surah: 2, ayah: 255, to_ayah: 256, language: 'fr', numbering: 'hafs' });
check('play_translation numbering=hafs, a range he did not name: Hafs 2:255 alone', trs(played[2]) === '2:255', trs(played[2]));
p = await playTranslation(host(), { surah: 1, ayah: 1, language: 'fr', numbering: 'hafs' });
check('play_translation numbering=hafs 1:1 (the basmala) in Warsh: refused', !!p.error && played.length === 3, p);

// ── the declarations and the prompt ──
const decls = JSON.stringify(liveConfig('warsh'));
check('translation declares numbering (riwaya|hafs)', (TRANSLATION_TOOL.parameters.properties as any).numbering?.enum?.join() === 'riwaya,hafs');
check('play_translation declares numbering in the live config', /"name":"play_translation"[^]*?"numbering"/.test(decls));
check('the prompt: a number known by name or by heart goes with numbering=hafs to the translation tools too', /وtranslation وplay_translation مع numbering=hafs/.test(decls));

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
