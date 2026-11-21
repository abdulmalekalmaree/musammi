// «الترجمة المسموعة» (campaign 2026-11-21, agent A): a recorded human reading of a published translation, ayah by ayah,
// hot-linked from the hosts in client/public/translations/audio.json (translationAudio.ts).
// 1. The manifest: its shape, one default per language, the language list «عن التطبيق» gives.
// 2. URLs: the first and the last ayah of every surah, every source (the template rules; the hosts themselves are
//    checked by scripts/build_translation_audio.py --check on hifz-vm).
// 3. Warsh → Hafs: every Hafs ayah of a surah once, in order, a shared one after the last Warsh ayah that shares it;
//    with the Arabic, each ayah's recitation before its translation.
// 4. The tool: the language asked in Arabic or Latin, the refusals (no recording, Arabic, salat, no place).
// 5. Playing: in a session through playMushaf (one element, the page turning, a tap and «حسبك» stop all of it, the mic
//    held all along, no Web Audio for a host without CORS); without a session, the stop handle.
// Build: client/node_modules/.bin/esbuild test/translation_audio.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/tr_audio.mjs
// Run:   node /tmp/hw/tr_audio.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession, type MushafData } from '../client/src/live/session.ts';
import { liveConfig } from '../client/src/live/prompt.ts';
import { hafsAyat, registerRiwaya } from '../client/src/translations/hafs.ts';
import {
  buildPlaylist,
  languageOf,
  playClipsAlone,
  setTranslationAudio,
  sourceFor,
  trackUrl,
  translationTool,
  TRANSLATION_AUDIO_LANGS,
  type Clip,
  type TrManifest,
} from '../client/src/live/translationAudio.ts';

let fails = 0;
const check = (what: string, ok: boolean, detail: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : '  — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))}`);
  if (!ok) fails++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
const mushaf: MushafData = { key: 'warsh', quran: j('quran.json'), surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: j('to_hafs.json'), athman: j('athman.json') };
const man: TrManifest = JSON.parse(readFileSync('client/public/translations/audio.json', 'utf8'));
setTranslationAudio(man);
registerRiwaya('warsh', mushaf.toHafs, mushaf.diffs);
const HAFS: { no: number; ayah_count: number }[] = JSON.parse(readFileSync('client/public/riwayat/hafs/surahs.json', 'utf8'));

const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = (f: () => void) => setTimeout(f, 50);
g.fetch = async (url: string) => {
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')) } : { ok: false, status: 404, json: async () => ({}) };
};

// ── 1. the manifest ──
{
  const ids = man.sources.map((x) => x.id);
  check('manifest: ids unique', new Set(ids).size === ids.length);
  const keys = ['id', 'lang', 'language', 'language_ar', 'reader', 'translation', 'by', 'url', 'cors', 'host', 'licence'];
  const bad = man.sources.filter((x: any) => keys.some((k) => x[k] === undefined || x[k] === '') || !['ayah', 'surah'].includes(x.by) || typeof x.cors !== 'boolean' || !x.url.startsWith('https://'));
  check(`manifest: ${man.sources.length} sources, every field there`, !bad.length && man.sources.length >= 25, bad.map((x) => x.id));
  const tmpl = man.sources.filter((x) => (x.by === 'ayah' ? !(/\{s3\}.*\{a3\}/.test(x.url) || x.url.includes('{g}')) : !x.url.includes('{s3}') || x.url.includes('{a3}')));
  check('manifest: per-ayah URLs name the ayah ({s3}{a3} or {g}), per-surah ones only the surah', !tmpl.length, tmpl.map((x) => x.id));
  const langs = [...new Set(man.sources.map((x) => x.lang))];
  const listed = TRANSLATION_AUDIO_LANGS.map((x) => x.lang);
  check(`«عن التطبيق» lists the manifest's ${langs.length} languages, no other`, langs.length === listed.length && langs.every((l) => listed.includes(l)), { langs, listed });
  const bySurah = TRANSLATION_AUDIO_LANGS.filter((x) => !!x.bySurah !== man.sources.filter((y) => y.lang === x.lang).every((y) => y.by === 'surah'));
  check('«عن التطبيق» marks the languages that play whole surahs only', !bySurah.length, bySurah);
  check('defaults: French reads Hamidullah, English Saheeh International (the texts of agent T)', sourceFor(man, 'fr')!.id === 'fr.leclerc' && sourceFor(man, 'en')!.id === 'en.walk');
  const ar = man.sources.filter((x) => x.language_ar !== TRANSLATION_AUDIO_LANGS.find((y) => y.lang === x.lang)!.ar && !x.language_ar.startsWith(TRANSLATION_AUDIO_LANGS.find((y) => y.lang === x.lang)!.ar));
  check('the Arabic names agree', !ar.length, ar.map((x) => x.id));
}

// ── 2. URLs: first and last ayah of every surah, every source ──
{
  check('Hafs counts: 114 surahs, 6236 ayat', HAFS.length === 114 && HAFS.reduce((n, x) => n + x.ayah_count, 0) === 6236);
  const bad: string[] = [];
  let n = 0;
  let g0 = 0;
  for (const src of man.sources)
    for (const s of HAFS) {
      for (const a of src.by === 'surah' ? [1] : [1, s.ayah_count]) {
        const u = trackUrl(src, s.no, a);
        n++;
        const pre = HAFS.filter((x) => x.no < s.no).reduce((k, x) => k + x.ayah_count, 0);
        const want = src.url
          .replace('{s3}', String(s.no).padStart(3, '0'))
          .replace('{a3}', String(a).padStart(3, '0'))
          .replace('{g}', String(pre + a));
        if (u !== want || /[{}]/.test(u) || !u.endsWith('.mp3')) bad.push(`${src.id} ${s.no}:${a} ${u}`);
        if (src.url.includes('{g}') && s.no === 114 && a === 6) g0 = Number(u.match(/(\d+)\.mp3$/)![1]);
      }
    }
  check(`${n} URLs built, each as its template says`, !bad.length, bad.slice(0, 4));
  check('{g}: 114:6 is ayah 6236, 1:1 ayah 1', g0 === 6236 && trackUrl(sourceFor(man, 'fr')!, 1, 1).endsWith('/1.mp3'));
  check('everyayah: 2:255 → 002255.mp3', trackUrl(sourceFor(man, 'en')!, 2, 255).endsWith('/002255.mp3'));
  check('archive.org German: 114:6 → 114_006.mp3', trackUrl(sourceFor(man, 'de')!, 114, 6).endsWith('/114_006.mp3'));
  let threw = 0;
  for (const [s, a] of [[1, 8], [115, 1], [0, 1], [2, 287]]) try { trackUrl(sourceFor(man, 'en')!, s, a); } catch { threw++; }
  check('no URL for an ayah Hafs does not have', threw === 4);
}

// ── 3. Warsh → Hafs ──
const ayatOf = (s: number, from = 1, to = 999) => mushaf.quran.filter((x) => x.s === s && x.a >= from && x.a <= to);
const en = sourceFor(man, 'en')!;
{
  check('hafsAyat: Warsh 1:1 = Hafs 1:2 (Hafs 1:1 is the basmala), 2:1 = Hafs 2:1–2', JSON.stringify(hafsAyat('warsh', ayatOf(1)[0].id)) === '[{"s":1,"a":2}]' && hafsAyat('warsh', ayatOf(2)[0].id).map((x) => x.a).join() === '1,2');
  const f = await buildPlaylist({ mushaf, ayat: ayatOf(1), src: en, withArabic: false });
  const fh = f.clips.map((c) => `${c.hafs!.a}@${c.ayah.a}`).join(' ');
  check('al-Fatiha: Hafs 2–7 once each; Hafs 7, shared by Warsh 6 and 7, after Warsh 7', fh === '2@1 3@2 4@3 5@4 6@5 7@7', fh);
  const one = await buildPlaylist({ mushaf, ayat: ayatOf(1, 6, 6), src: en, withArabic: false });
  const lab = f.clips.find((c) => c.ayah.a === 3)!.label;
  check('a Warsh ayah with farsh words (1:3 مَلِكِ) says its translation is on Hafs\'s reading, the others do not', lab.includes('على قراءة حفص') && !f.clips.find((c) => c.ayah.a === 2)!.label.includes('حفص') && f.notes.some((x) => x.includes('الآية 3')), [lab, f.notes]);
  check('…and Warsh 1:6 alone still plays Hafs 1:7 (nothing after it in the range)', one.clips.map((c) => c.hafs!.a).join() === '7');
  // every surah, whole: each Hafs ayah once, in order (Hafs 1:1 is no Warsh ayah)
  const bad: string[] = [];
  let shared = 0;
  for (let s = 1; s <= 114; s++) {
    const r = await buildPlaylist({ mushaf, ayat: ayatOf(s), src: en, withArabic: false });
    const got = r.clips.map((c) => c.hafs!.a);
    const want = Array.from({ length: HAFS[s - 1].ayah_count }, (_, i) => i + 1).filter((a) => !(s === 1 && a === 1));
    if (got.join() !== want.join() || r.clips.some((c) => c.hafs!.s !== s)) bad.push(`${s}: ${got.length} of ${want.length}`);
    const ids = ayatOf(s).map((x) => hafsAyat('warsh', x.id).map((h) => h.a).join());
    shared += ids.filter((x, i) => i && x.split(',')[0] === ids[i - 1].split(',').pop()).length;
    // a clip marks a Warsh ayah that covers it
    for (const c of r.clips) if (!hafsAyat('warsh', c.ayah.id).some((h) => h.s === c.hafs!.s && h.a === c.hafs!.a)) bad.push(`${s}: Hafs ${c.hafs!.a} marked on Warsh ${c.ayah.a}`);
  }
  check(`every surah: every Hafs ayah once and in order (${shared} Warsh ayat share one with the ayah before)`, !bad.length && shared > 50, bad.slice(0, 5));
  // with the Arabic
  const w = await buildPlaylist({ mushaf, ayat: ayatOf(1), src: en, withArabic: true });
  const wk = w.clips.map((c) => (c.kind === 'ar' ? `ar${c.ayah.a}` : `tr${c.hafs!.a}`)).join(' ');
  check('al-Fatiha with the Arabic: each ayah, then its translation; Warsh 6 and 7, then Hafs 7', wk === 'ar1 tr2 ar2 tr3 ar3 tr4 ar4 tr5 ar5 tr6 ar6 ar7 tr7', wk);
  check('…the Arabic from the session riwaya\'s recording (mp3quran, CORS), the translation from its host', w.clips.every((c) => (c.kind === 'ar' ? c.cors && c.url.includes('mp3quran.net') && c.end > c.start : c.url.includes('everyayah.com') && c.end === Infinity)));
  const bad2: string[] = [];
  for (const s of [2, 18, 36, 67, 78, 112]) {
    const r = await buildPlaylist({ mushaf, ayat: ayatOf(s), src: en, withArabic: true });
    const tr = r.clips.filter((c) => c.kind === 'tr').map((c) => c.hafs!.a);
    if (tr.join() !== Array.from({ length: HAFS[s - 1].ayah_count }, (_, i) => i + 1).join()) bad2.push(`${s}: translations ${tr.length}`);
    let lastAr = 0;
    for (const c of r.clips) {
      if (c.kind === 'ar') lastAr = c.ayah.a;
      else if (c.ayah.a < lastAr || !lastAr) bad2.push(`${s}: Hafs ${c.hafs!.a} before its Arabic`);
    }
    if (!r.clips.some((c) => c.kind === 'ar')) bad2.push(`${s}: no Arabic`);
  }
  check('with the Arabic, six surahs: all translations once, each after its ayah\'s recitation', !bad2.length, bad2.slice(0, 4));
  const es = await buildPlaylist({ mushaf, ayat: ayatOf(67, 3, 3), src: sourceFor(man, 'es')!, withArabic: true });
  check('a per-surah source (Spanish): the whole surah, translation only, and it says so', es.clips.length === 1 && es.clips[0].url.endsWith('/067.mp3') && es.notes.length === 2, es.notes);
}

// ── 4. the language asked, the tool's refusals ──
{
  const cases: [string, string | null][] = [
    ['بالفرنسية', 'fr'], ['الفرنسية', 'fr'], ['فرنساوية', 'fr'], ['French', 'fr'], ['français', 'fr'], ['fr', 'fr'],
    ['الإنجليزية', 'en'], ['بالانجليزية', 'en'], ['الانكليزية', 'en'], ['English', 'en'], ['en', 'en'],
    ['الألمانية', 'de'], ['Deutsch', 'de'], ['الأردية', 'ur'], ['الأوردية', 'ur'], ['الفارسية', 'fa'], ['التركية', 'tr'],
    ['الروسية', 'ru'], ['الإسبانية', 'es'], ['بالصبنيولية', 'es'], ['الصينية', 'zh'], ['السواحيلية', 'sw'],
    ['اليابانية', null], ['Klingon', null], ['', null],
  ];
  const bad = cases.filter(([a, want]) => languageOf(a) !== want).map(([a, want]) => `${a} → ${languageOf(a)} (want ${want})`);
  check(`the language as he says it: ${cases.length} cases`, !bad.length, bad);
  check('a reader named: «Rachid Maach» → QuranEnc French, «kuliev 2» → the second reader', sourceFor(man, 'الفرنسية', 'Rachid Maach')!.id === 'fr.rashid' && sourceFor(man, 'ru', 'kuliev 2')!.id === 'ru.kuliev2' && sourceFor(man, 'fr', 'nobody')!.id === 'fr.leclerc');

  const played: Clip[][] = [];
  const host = (o: Record<string, unknown> = {}) => ({ mushaf, praying: false, current: { s: 67, a: 3 }, play: (c: Clip[]) => played.push(c), ...o });
  const r1 = await translationTool(host(), { language: 'اليابانية' });
  check('no recording for the language: refused, the teacher is told to say so and offer the text', !!r1.error && r1.error.includes('translation') && r1.error.includes('فرنسية') && !played.length, r1.error);
  const r2 = await translationTool(host(), { language: 'العربية' });
  check('Arabic: that is play_recitation', !!r2.error && r2.error.includes('play_recitation'));
  const r3 = await translationTool(host({ praying: true }), { language: 'fr' });
  check('in salat: nothing plays', !!r3.error && !played.length);
  const r4 = await translationTool(host({ current: null }), { language: 'fr' });
  check('no surah named and no place: he is asked', !!r4.error && r4.error.includes('اسأله'));
  const r5 = await translationTool(host(), { language: 'بالفرنسية' });
  check('his place when none is named: al-Mulk 3, Hamidullah read by Leclerc, one clip', !!r5.result && played.length === 1 && played[0].length === 1 && played[0][0].url.endsWith('/fr.leclerc/5244.mp3') && r5.result.includes('Leclerc'), [r5, played[0]?.map((c) => c.url)]);
  const r6 = await translationTool(host(), { surah: 2, ayah: 1, language: 'en' });
  check('Warsh 2:1 plays Hafs 2:1–2 and the teacher is told the Hafs count', played[1]?.length === 2 && !!r6.result?.includes('بعدّ حفص') && r6.result.includes('1–2'), r6.result);
  const r7 = await translationTool(host(), { surah: 67, to_ayah: 31, language: 'en', with_arabic: true });
  await translationTool(host({ said: 'اقرأ لي معاني سورة الإخلاص بالإنجليزية، الآية ثم ترجمتها' }), { surah: 112, to_ayah: 4, language: 'en' });
  await translationTool(host({ said: 'اقرأ لي معاني سورة الإخلاص بالإنجليزية' }), { surah: 112, to_ayah: 4, language: 'en' });
  check('«الآية ثم ترجمتها» in his words brings the Arabic even when the model leaves with_arabic out (live 11-21); not without them', played[3]?.some((c) => c.kind === 'ar') && !played[4]?.some((c) => c.kind === 'ar'));
  check('«معاني سورة الملك مع التلاوة»: the whole surah, Arabic then translation', played[2]?.filter((c) => c.kind === 'tr').length === 30 && played[2].filter((c) => c.kind === 'ar').length >= 28 && !!r7.result?.includes('ثم ترجمتها'), r7.result);
}

// ── 5. playing ──
// a fake media element: a fragment plays to its end and pauses there; a whole file ends (pause, then ended)
const els: any[] = [];
let wa = 0; // media elements routed through Web Audio
class FakeAudio {
  src = '';
  crossOrigin: string | null = null;
  currentTime = 0;
  ended = false;
  l: Record<string, (() => void)[]> = {};
  timer: any;
  srcs: string[] = [];
  constructor() { els.push(this); }
  addEventListener(e: string, f: () => void) { (this.l[e] ??= []).push(f); }
  removeAttribute() { this.src = ''; }
  fire(e: string) { for (const f of this.l[e] ?? []) f(); }
  play() {
    this.srcs.push(this.src);
    this.ended = false;
    const m = this.src.match(/#t=([\d.]+),([\d.]+)/);
    clearInterval(this.timer);
    if (m) {
      const [a, b] = [Number(m[1]), Number(m[2])];
      this.currentTime = a;
      this.timer = setInterval(() => {
        this.currentTime = Math.min(b, this.currentTime + 2);
        this.fire('timeupdate');
        if (this.currentTime >= b) { clearInterval(this.timer); this.fire('pause'); }
      }, 20);
    } else {
      this.currentTime = 0;
      this.timer = setTimeout(() => { this.ended = true; this.fire('pause'); this.fire('ended'); }, 60);
    }
    return Promise.resolve();
  }
  pause() { clearInterval(this.timer); clearTimeout(this.timer); this.fire('pause'); }
}
g.Audio = FakeAudio;
const ctx = {
  currentTime: 0,
  destination: {},
  createBuffer: (_c: number, n: number, r: number) => ({ duration: n / r, getChannelData: () => new Float32Array(n) }),
  createBufferSource: () => ({ connect: (x: any) => x, start() {}, stop() {} }),
  createGain: () => ({ gain: { value: 1, setTargetAtTime() {}, cancelScheduledValues() {} }, connect: (x: any) => x }),
  createMediaElementSource: () => (wa++, { connect: (x: any) => x }),
};
const shown: number[] = [];
const labels: (string | null)[] = [];
const events: string[] = [];
const S: any = new RecitationSession(
  {
    getToken: async () => ({ token: '', model: '' }),
    getListenToken: async () => Promise.reject(new Error('none')),
    mushaf,
    switchRiwaya: async () => mushaf,
    fromHafs: async () => null,
    pastSessions: () => '',
    tafsir: async () => ({}),
    library: async () => ({}),
    nextExamQuestion: async () => ({ n: 1, title: '', cue: '', question: '', expected: '', ayat: [] }),
  } as any,
  new Proxy({} as any, {
    get: (_, k) =>
      k === 'onEvent' ? (e: string) => events.push(e) : k === 'onShow' ? (id: number) => shown.push(id) : k === 'onMushafAudio' ? (l: string | null) => labels.push(l) : () => {},
  }),
);
const sent: any[] = [];
S.ws = { readyState: 1, send: (x: string) => sent.push(JSON.parse(x)), bufferedAmount: 0 };
S.ready = true;
S.outCtx = ctx;
let n = 0;
async function call(args: Record<string, unknown>) {
  sent.length = 0;
  S.handle({ toolCall: { functionCalls: [{ id: String(++n), name: 'play_translation', args }] } });
  for (let i = 0; i < 200 && !sent.some((m) => m.toolResponse); i++) await sleep(5);
  return sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response ?? {};
}
const idOf = (s: number, a: number) => mushaf.quran.find((x) => x.s === s && x.a === a)!.id;
{
  // English (everyayah, CORS) with the Arabic: al-Fatiha 5–7
  const r = await call({ surah: 1, ayah: 5, to_ayah: 7, language: 'الإنجليزية', with_arabic: true });
  const el = els[els.length - 1];
  check('session: the tool answers and the playlist starts on one element', !!r.result && !!S.mushafAudio && el.srcs.length === 1, r);
  check('…a CORS playlist goes through Web Audio as before', el.crossOrigin === 'anonymous' && wa === 1);
  let heldAll = true;
  const t0 = Date.now();
  while (S.mushafAudio && Date.now() - t0 < 20000) {
    if (S.mushafAudio !== el) heldAll = false;
    await sleep(10);
  }
  const kinds = el.srcs.map((u: string) => (u.includes('mp3quran') ? 'ar' : u.match(/(\d{6})\.mp3/)![1]));
  check('…plays Arabic 5, Hafs 1:6, Arabic 6, Arabic 7, Hafs 1:7, then ends', kinds.join(' ') === 'ar 001006 ar ar 001007', kinds.join(' '));
  check('…the playing state (the mic held, the teacher quiet) never drops between clips', heldAll);
  check('…the page turns to each clip\'s ayah', shown.join() === [5, 5, 6, 7, 7].map((a) => idOf(1, a)).join(), shown);
  check('…the screen names each clip, and clears once at the end', labels.filter((l) => l === null).length === 1 && labels[labels.length - 1] === null && labels.some((l) => !!l && l.includes('الإنجليزية')), labels);
}
{
  // French (islamic.network, no CORS): a plain element, stopped by a tap after the first clip
  shown.length = 0;
  const waBefore = wa;
  await call({ surah: 67, ayah: 1, to_ayah: 5, language: 'fr' });
  const el = els[els.length - 1];
  check('session: a host without CORS plays as a plain element (no crossOrigin, not through Web Audio)', !el.crossOrigin && wa === waBefore && el.srcs[0].includes('cdn.islamic.network'), el.srcs);
  await sleep(450); // into the second clip (each fake file lasts 60 ms, then the 300 ms gap)
  const before = el.srcs.length;
  S.stopMushaf(true); // the tap
  await sleep(600);
  check('…a tap stops the playlist: nothing more is played', !S.mushafAudio && el.srcs.length === before && before >= 2 && before < 5, el.srcs.length);
}
{
  // «حسبك»
  await call({ surah: 67, ayah: 1, to_ayah: 5, language: 'en' });
  const el = els[els.length - 1];
  await sleep(100);
  const before = el.srcs.length;
  S.stoppedByWord();
  await sleep(600);
  check('session: «حسبك» stops it too', !S.mushafAudio && el.srcs.length === before && events.includes('stopped by «حسبك»'));
  // the mic while it plays: not sent to the teacher
  await call({ surah: 67, ayah: 1, to_ayah: 2, language: 'en' });
  sent.length = 0;
  const frame = new Float32Array(1600).fill(0.2);
  for (let i = 0; i < 5; i++) S.onMic(frame);
  const whilePlaying = sent.filter((m) => m.realtimeInput?.audio).length;
  S.stopMushaf(true);
  sent.length = 0;
  for (let i = 0; i < 5; i++) S.onMic(frame);
  const after = sent.filter((m) => m.realtimeInput?.audio).length;
  check('session: while a translation plays the mic does not reach the teacher (the same frames do once it stops)', whilePlaying === 0 && after > 0, { whilePlaying, after });
  S.setPraying(true);
  const r = await call({ surah: 67, ayah: 1, language: 'en' });
  check('session: in salat the tool is refused and nothing plays', !S.mushafAudio && /الصلاة/.test(String(r.result ?? r.error)));
  S.setPraying(false);
}
{
  // without a session: the stop handle
  const made: any[] = [];
  const clips = (await buildPlaylist({ mushaf, ayat: ayatOf(67, 1, 4), src: sourceFor(man, 'fr')!, withArabic: false })).clips;
  const h = playClipsAlone(clips, undefined, () => { const e = new FakeAudio(); made.push(e); return e as any; });
  const all = await h.done;
  check('alone: plays every clip in order on one element, then ends', all === 'end' && made.length === 1 && made[0].srcs.length === 4 && made[0].srcs.every((u: string, i: number) => u === clips[i].url), made[0]?.srcs);
  const h2 = playClipsAlone(clips, undefined, () => { const e = new FakeAudio(); made.push(e); return e as any; });
  await sleep(100);
  h2.stop();
  const why = await h2.done;
  await sleep(500);
  check('alone: stop() ends it at once, nothing after', why === 'stopped' && made[1].srcs.length < 4);
}

// ── the prompt ──
{
  const talk = liveConfig('warsh');
  const page = liveConfig('warsh', 'mushaf');
  const has = (c: any) => c.tools[0].functionDeclarations.some((f: any) => f.name === 'play_translation');
  check('play_translation is a tool on both screens', has(talk) && has(page));
  const text = (c: any) => (typeof c.systemInstruction === 'string' ? c.systemInstruction : JSON.stringify(c.systemInstruction));
  check('«عن التطبيق» names the recorded translation on both screens', [talk, page].every((c) => text(c).includes('الترجمة المسموعة') && text(c).includes('الفرنسية')));
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
