// The merge review of 2026-11-21 (archive/campaign-2026-11-21/R-review.md), its fixes (agent X): one section per
// finding, each failing on the merged tree (c096e6e) and passing with its fix.
// Build: client/node_modules/.bin/esbuild test/review_fixes.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/rf.mjs
// Run:   node /tmp/hw/rf.mjs   (from the repo root; exit 1 on a failure)
import { existsSync, readFileSync } from 'node:fs';
import React from '../client/node_modules/react';
import { renderToStaticMarkup } from '../client/node_modules/react-dom/server';
import { RecitationSession, type MushafData } from '../client/src/live/session.ts';
import { buildPlaylist, setTranslationAudio, sourceFor, type TrManifest } from '../client/src/live/translationAudio.ts';
import { registerRiwaya } from '../client/src/translations/hafs.ts';
import { setFetcher } from '../client/src/translations/catalog.ts';
import { closeTranslation, openTranslation } from '../client/src/translations/store.ts';
import { TranslationRoot } from '../client/src/translations/TranslationSheet.tsx';
import { AyahMenu } from '../client/src/mushaf/AyahMenu.tsx';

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
setFetcher(async (p) => new Uint8Array(readFileSync('client/public/' + p.replace(/^\//, ''))));
const idOf = (s: number, a: number) => mushaf.quran.find((x) => x.s === s && x.a === a)!.id;
const ayatOf = (s: number, from = 1, to = 999) => mushaf.quran.filter((x) => x.s === s && x.a >= from && x.a <= to);

const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, querySelector: () => null };
g.requestAnimationFrame = (f: () => void) => setTimeout(f, 50);
let fetched: string[] = [];
g.fetch = async (url: string) => {
  fetched.push(url);
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')) } : { ok: false, status: 404, json: async () => ({}) };
};

// a fake media element: a fragment plays to its end and pauses there; a whole file ends (pause, then ended);
// `fail` (a url part): play() rejects and `error` fires, as a missing file does
const els: FakeAudio[] = [];
class FakeAudio {
  static fail = '';
  src = '';
  crossOrigin: string | null = null;
  preload = '';
  currentTime = 0;
  ended = false;
  paused = true;
  l: Record<string, (() => void)[]> = {};
  timer: any;
  srcs: string[] = [];
  constructor() {
    els.push(this);
  }
  addEventListener(e: string, f: () => void) {
    (this.l[e] ??= []).push(f);
  }
  removeAttribute() {
    this.src = '';
  }
  fire(e: string) {
    for (const f of this.l[e] ?? []) f();
  }
  play() {
    this.srcs.push(this.src);
    this.ended = false;
    clearInterval(this.timer);
    clearTimeout(this.timer);
    if (FakeAudio.fail && this.src.includes(FakeAudio.fail)) {
      setTimeout(() => this.fire('error'), 5);
      return Promise.reject(new Error('404'));
    }
    this.paused = false;
    setTimeout(() => this.fire('playing'), 1);
    const m = this.src.match(/#t=([\d.]+),([\d.]+)/);
    if (m) {
      const [a, b] = [Number(m[1]), Number(m[2])];
      this.currentTime = a;
      this.timer = setInterval(() => {
        this.currentTime = Math.min(b, this.currentTime + 2);
        this.fire('timeupdate');
        if (this.currentTime >= b) {
          clearInterval(this.timer);
          this.paused = true;
          this.fire('pause');
        }
      }, 20);
    } else {
      this.currentTime = 0;
      this.timer = setTimeout(() => {
        this.currentTime = 60;
        this.ended = true;
        this.paused = true;
        this.fire('pause');
        this.fire('ended');
      }, 60);
    }
    return Promise.resolve();
  }
  pause() {
    clearInterval(this.timer);
    clearTimeout(this.timer);
    const was = this.paused;
    this.paused = true;
    if (!was) this.fire('pause');
  }
}
g.Audio = FakeAudio;
const ctx = {
  currentTime: 0,
  destination: {},
  createBuffer: (_c: number, n: number, r: number) => ({ duration: n / r, getChannelData: () => new Float32Array(n) }),
  createBufferSource: () => ({ connect: (x: any) => x, start() {}, stop() {} }),
  createGain: () => ({ gain: { value: 1, setTargetAtTime() {}, cancelScheduledValues() {} }, connect: (x: any) => x }),
  createMediaElementSource: () => ({ connect: (x: any) => x }),
};

// a session with a stubbed socket (as test/translation_audio.ts)
const events: string[] = [];
const labels: (string | null)[] = [];
function newSession() {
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
      get: (_, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onMushafAudio' ? (l: string | null) => labels.push(l) : () => {}),
    }),
  );
  S.sent = [] as any[];
  S.ws = { readyState: 1, send: (x: string) => S.sent.push(JSON.parse(x)), bufferedAmount: 0 };
  S.ready = true;
  S.outCtx = ctx;
  return S;
}
let callN = 0;
async function call(S: any, name: string, args: Record<string, unknown>) {
  S.sent.length = 0;
  S.handle({ toolCall: { functionCalls: [{ id: String(++callN), name, args }] } });
  for (let i = 0; i < 300 && !S.sent.some((m: any) => m.toolResponse); i++) await sleep(5);
  return S.sent.find((m: any) => m.toolResponse)?.toolResponse.functionResponses[0].response ?? {};
}
const html = (el: React.ReactElement) => renderToStaticMarkup(el);

// ── M1. salat: nothing of the translations plays, shows or stays open ──
{
  const S = newSession();
  const clips = (await buildPlaylist({ mushaf, ayat: ayatOf(67, 1, 2), src: sourceFor(man, 'en')!, withArabic: false })).clips;
  S.praying = true;
  const before = els.length;
  const r = S.playClips(clips);
  check('M1 salat: the ayah menu\'s path (playClips) plays nothing', r === false && !S.mushafAudio && els.length === before);
  S.praying = false;
  S.playClips(clips);
  check('M1 …and plays outside salat, as before', !!S.mushafAudio);
  S.stopMushaf();
  clearTimeout(S.idleTimer);

  const menu = (praying: boolean) =>
    html(
      React.createElement(AyahMenu, {
        ayah: mushaf.quran[idOf(67, 1) - 1] as any,
        facts: { surah: 'الملك', s: 67, a: 1, page: 562, juz: 29 },
        anchor: { left: 0, top: 0, bottom: 10, width: 10, height: 10, right: 10 } as any,
        bookmarked: false,
        repeat: 1,
        active: true,
        onClose() {},
        onListen() {},
        onRepeat() {},
        onReadFrom() {},
        onBookmark() {},
        copyText: '',
        loadSimilar: async () => [],
        surahName: () => '',
        onGo() {},
        onTranslate() {},
        onTranslationAudio() {},
        praying,
      }),
    );
  check('M1 the ayah menu offers «الترجمة» and «ترجمة مسموعة» outside salat', /الترجمة</.test(menu(false)) && /ترجمة مسموعة/.test(menu(false)));
  check('M1 …and neither in salat', !/الترجمة</.test(menu(true)) && !/ترجمة مسموعة/.test(menu(true)));

  openTranslation(idOf(67, 1), { riwaya: 'warsh' });
  const open = html(React.createElement(TranslationRoot, { riwaya: 'warsh' }));
  const inSalat = html(React.createElement(TranslationRoot, { riwaya: 'warsh', praying: true } as any));
  check('M1 the translation sheet open: drawn outside salat, nothing drawn in salat (not over the veil, not under it)', /tr-sheet/.test(open) && inSalat === '', inSalat.slice(0, 80));
  closeTranslation();
}

// ── M2. the recorded translation with no session: seen, stopped by the orb, stopped by whatever stops the page ──
{
  const { IdleAudio } = await import('../client/src/mushaf/idleAudio.ts');
  const said: (string | null)[] = [];
  const shownIds: number[] = [];
  const fakePlayer = { playing: false, plays: 0, stops: 0, async play() { this.plays++; this.playing = true; return ''; }, stop() { this.stops++; this.playing = false; } };
  const idle = new IdleAudio({ onLabel: (l) => said.push(l), onShow: (id) => shownIds.push(id), onWord() {} }, () => fakePlayer as any);
  const ask = { riwaya: 'warsh' as const, ayahId: idOf(67, 1), toAyahId: idOf(67, 5), lang: 'fr', mushaf };
  let n0 = els.length;
  const why = await idle.translation(ask);
  const el = els[n0];
  check('M2 idle: «ترجمة مسموعة» plays and the screen says so (the label the orb and the status line read)', why === '' && !!el && idle.playing && said.some((l) => !!l && l.includes('الفرنسية')) && shownIds[0] === idOf(67, 1), { why, said });
  await sleep(150);
  const played = el.srcs.length;
  idle.stop(); // the orb: App's stopPlaying with no session
  await sleep(500);
  check('M2 …the orb stops it: the label cleared, nothing more played', !idle.playing && said[said.length - 1] === null && el.srcs.length === played && el.src === '', { played, now: el.srcs.length });
  said.length = 0;
  n0 = els.length;
  await idle.translation(ask);
  const el2 = els[n0];
  await idle.listen(mushaf as any, 67, 5, 5, 1);
  await sleep(500);
  check('M2 «استمع» while a translation plays: the translation stops (never both at once)', el2.src === '' && fakePlayer.plays === 1 && el2.srcs.length === 1, el2.srcs);
  await idle.translation(ask);
  check('M2 a translation while «استمع» plays: the recitation stops', fakePlayer.stops >= 1 && !fakePlayer.playing);
  idle.stop();
  // a stop while the playlist is still being built (a session starts, the screen switches): nothing plays after it
  n0 = els.length;
  const p = idle.translation(ask);
  idle.stop();
  await p;
  await sleep(300);
  const late = els.slice(n0);
  check('M2 a stop while it is being prepared: nothing plays afterwards', !idle.playing && late.every((e) => e.src === '' && e.paused), late.map((e) => e.srcs));
  // App: every path that stopped the page's recitation stops the page's player, which owns both now
  const app = readFileSync('client/src/App.tsx', 'utf8');
  const body = (name: string) => app.slice(app.indexOf(name), app.indexOf('\n  }\n', app.indexOf(name)));
  check('M2 App: the orb, start(), the switch to the conversation and the unmount stop the page\'s player (not the recitation alone)',
    !/player\.current/.test(app) && !/trAudio/.test(app) &&
    /const stopPlaying = \(\) => \(session\.current \? session\.current\.stopMushaf\(true\) : idle\.current\?\.stop\(\)\)/.test(app) &&
    /idle\.current\?\.stop\(\)/.test(body('async function start(')) && /idle\.current\?\.stop\(\)/.test(body('function switchScreen(')) &&
    /session\.current\?\.stop\(\);\s*idle\.current\?\.stop\(\);/.test(app));
}

// ── M3. the «reading a translation» window: the one generation answering the read, no longer ──
{
  const { readingTranslation, foreignReply } = await import('../client/src/translations/tool.ts');
  const { cleanSpoken } = await import('../client/src/live/session.ts');
  const S = newSession();
  S.ws.close = () => {};
  const ENGLISH = 'The user stopped at "ويقيمون". I will remain silent and wait.';
  const read = async () => {
    const r = await call(S, 'translation', { surah: 67, ayah: 1, language: 'fr', action: 'read' });
    clearTimeout(S.idleTimer);
    return !!r.text && readingTranslation();
  };
  check('M3 a read opens the window (the reading itself is played: not «no word», not muted)', (await read()) && cleanSpoken('Béni soit Celui') !== '' && foreignReply('Béni soit Celui', true, '') === '');
  // the answering generation: the reading, then its end
  S.handle({ serverContent: { outputTranscription: { text: 'Béni soit Celui dans la main de qui est la royauté' } } });
  check('M3 …the reading as it comes is not muted', !S.muted, S.mutedWhy);
  S.handle({ serverContent: { generationComplete: true } });
  clearTimeout(S.idleTimer);
  check('M3 …its generation over, the window is closed: the English plan while he recites is «narration» again', !readingTranslation() && foreignReply(ENGLISH, true, '') === 'narration' && cleanSpoken('Béni soit Celui') === '');
  // through the session's own guard: he recites, the model narrates in English → muted
  S.recitingNow = () => true;
  S.teacher = ENGLISH;
  check('M3 …and the session mutes it (whyMute)', S.whyMute('the user stopped at', 'the', '') === 'narration');
  S.teacher = '';
  // cut: he speaks over the reading (barge-in) — the reading never reached its generation's end
  await read();
  S.handle({ serverContent: { outputTranscription: { text: 'Béni soit Celui' } } });
  S.bargeIn();
  check('M3 he cuts the reading (his voice over it): closed at once', !readingTranslation());
  S.handle({ serverContent: { generationComplete: true } });
  clearTimeout(S.idleTimer);
  // his next stretch (the turn reopened) before the reading began
  await read();
  S.closing = true;
  S.toolPending = false;
  S.fathClip = null;
  S.reopen();
  clearTimeout(S.idleTimer);
  check('M3 his next stretch (activityStart): closed', !readingTranslation());
  // a refusal after a read: «وبالأمازيغية؟» refused, the reply invented in Latin letters is not let through
  await read();
  const ref = await call(S, 'translation', { surah: 67, ayah: 1, language: 'الأمازيغية', action: 'read' });
  clearTimeout(S.idleTimer);
  check('M3 the next translation call (here refused) ends the window before it', /غير متوفرة/.test(String(ref.result)) && !readingTranslation() && foreignReply('Ameggaz win…', false, 'وبالأمازيغية؟ ترجمها') === 'translation from memory');
  // salat
  await read();
  S.setPraying(true);
  check('M3 salat: closed', !readingTranslation());
  S.setPraying(false);
  // a reconnect / a handover (connect)
  await read();
  S.connect().catch(() => {});
  check('M3 a reconnect or a handover: closed', !readingTranslation());
  await sleep(20);
  // the session stopped: nothing carried into the next one
  const S2 = newSession();
  S2.ws.close = () => {};
  S2.outCtx = { ...ctx, close() {} };
  const r2 = await call(S2, 'translation', { surah: 67, ayah: 1, language: 'en', action: 'read' });
  clearTimeout(S2.idleTimer);
  S2.stop();
  check('M3 stop(): closed, nothing reaches the next session', !!r2.text && !readingTranslation());
  try { S.stop(); } catch {}
}

// ── S1. one precedence between translation and play_translation, in both modes ──
{
  const { liveConfig, systemInstruction } = await import('../client/src/live/prompt.ts');
  const { riwayaOf } = await import('../client/src/live/riwayat.ts');
  const { TRANSLATION_AUDIO_LANGS, translationTool: playTr } = await import('../client/src/live/translationAudio.ts');
  for (const mode of [undefined, 'mushaf'] as const) {
    const sys = systemInstruction(riwayaOf('warsh'), mode);
    const decl = (liveConfig('warsh', mode).tools[0].functionDeclarations as any[]);
    const tr = decl.find((f) => f.name === 'translation');
    const pt = decl.find((f) => f.name === 'play_translation');
    const rule = sys.slice(sys.indexOf('## ترجمة المعاني'));
    check(`S1 ${mode ?? 'talk'}: the prompt orders the two tools: see → translation show; hear, recorded → play_translation; hear, none recorded or «اقرأها أنت» → translation read`,
      /1\. أن أراها[^\n]*translation بـaction=show/.test(rule) && /2\. أن أسمعها[^\n]*بلغةٍ لها تسجيل بشري[^\n]*فرنسية[^\n]*play_translation/.test(rule) && /3\. أن أسمعها بلغة ليس لها تسجيل[^\n]*اقرأها أنت[^\n]*translation بـaction=read/.test(rule));
    check(`S1 ${mode ?? 'talk'}: translation's declaration no longer claims «أسمعني» / «اقرأ» for read; play_translation names the recorded languages and leaves «ترجم» and «اقرأها أنت» to translation`,
      !/أسمعني/.test(JSON.stringify(tr)) && !/«اقرأ»/.test(JSON.stringify(tr)) && /NO recorded reading/.test(tr.description) &&
      TRANSLATION_AUDIO_LANGS.every((x) => pt.description.includes(x.lang)) && /اقرأها أنت/.test(pt.description) && !/translate it in English/.test(pt.description));
  }
  const host = { mushaf: mushaf as any, praying: false, current: { s: 67, a: 1 }, play() {} };
  const r = await playTr(host, { surah: 67, ayah: 1, language: 'الإندونيسية' });
  check('S1 a language with no recording: play_translation sends the teacher on to translation read (not «offer to read»)', /استدعِ الآن أداة translation بـ action=read/.test(String(r.error)), r.error);
}

// ── S2. «عن التطبيق» true for each screen; the commands sheet has the translations ──
{
  const { systemInstruction } = await import('../client/src/live/prompt.ts');
  const { riwayaOf } = await import('../client/src/live/riwayat.ts');
  const { commandsFor } = await import('../client/src/mushaf/commandList.ts');
  const talk = systemInstruction(riwayaOf('warsh'), undefined);
  const page = systemInstruction(riwayaOf('warsh'), 'mushaf');
  check('S2 the page\'s «عن التطبيق»: the translation from the ayah menu, no button under a shown ayah, no line under the recitation',
    /«الترجمة» في قائمة الآية/.test(page) && !/زرّ «الترجمة» تحت الآية المعروضة/.test(page) && !/رابط «الترجمة» تحت الآية المعروضة/.test(page) && !/ترجمة كل آية أُتمّها تحت ما أقرؤه/.test(page));
  check('S2 the conversation\'s: the link under a shown ayah, the start hints\' link, the line under the recitation', /رابط «الترجمة» تحت الآية المعروضة/.test(talk) && /ترجمة المعاني بلغات أخرى/.test(talk) && /ترجمة كل آية أُتمّها تحت ما أقرؤه/.test(talk));
  const touch = page.slice(page.indexOf('الضغط على علامة آخر الآية يفتح قائمتها'));
  check('S2 the page\'s menu as the prompt lists it has «الترجمة» and «ترجمة مسموعة»', /و«الترجمة» \(مكتوبةً/.test(touch) && /«ترجمة مسموعة»/.test(touch));
  for (const mode of [undefined, 'mushaf'] as const) {
    const g = commandsFor(mode).find((x) => x.id === ('translate' as any));
    const says = g?.items.map((c) => c.say) ?? [];
    check(`S2 the commands sheet (${mode ?? 'talk'}): a translation group, shown («ترجم لي») and heard («أسمعني ترجمة»)`, says.includes('ترجم لي الآية بالفرنسية') && says.includes('أسمعني ترجمة الآية بالفرنسية'), says);
  }
  const sheet = readFileSync('client/src/translations/TranslationSheet.tsx', 'utf8');
  const app = readFileSync('client/src/App.tsx', 'utf8');
  check('S2 the sheet over the page does not offer the line under the recitation (it is drawn on the conversation only)', /\{!choose && !noLine && \(\s*<label className="tr-line-toggle">/.test(sheet) && /<TranslationRoot riwaya="warsh"[^>]*noLine/.test(app));
  const docs = readFileSync('docs/mushaf-mode.md', 'utf8');
  check('S2 docs/mushaf-mode.md: no «wired at merge», the menu\'s two entries', !/wired at merge/.test(docs) && /«ترجمة مسموعة»/.test(docs));
}

// ── S3. «مع التلاوة» with a reciter that has no ayah timings ──
{
  const src = sourceFor(man, 'en')!;
  const pl = await buildPlaylist({ mushaf, ayat: ayatOf(2, 1, 5), src, withArabic: true, reciter: 'عبد الباسط عبد الصمد' });
  const ar = pl.clips.filter((c) => c.kind === 'ar');
  const tr = pl.clips.filter((c) => c.kind === 'tr');
  check('S3 Abdul Basit (no timings) with the Arabic: no whole-surah file before the first translation', !ar.some((c) => c.end === Infinity), ar.map((c) => `${c.url.split('/').slice(-2).join('/')}#${c.start},${c.end}`));
  check('S3 …each ayah\'s Arabic from a reciter with timings, before its translation, and the teacher is told whose',
    ar.length >= 4 && ar.every((c) => c.reciter === 'العيون الكوشي' && c.end < Infinity) && pl.clips[0].kind === 'ar' && tr.length === 6 && pl.notes.some((n) => n.includes('عبد الباسط') && n.includes('العيون الكوشي')), { kinds: pl.clips.map((c) => c.kind).join(' '), notes: pl.notes });
}

// ── S4. the idle player: a whole file's natural end is an end, not a stop ──
{
  const { PagePlayer } = await import('../client/src/mushaf/player.ts');
  const said: (string | null)[] = [];
  const pp = new PagePlayer({ onLabel: (l) => said.push(l), onShow() {}, onWord() {} });
  const n0 = els.length;
  const why = await pp.play(mushaf as any, 67, 1, 1, 3, 'عبد الباسط عبد الصمد');
  const el = els[n0];
  const t0 = Date.now();
  while (pp.playing && Date.now() - t0 < 8000) await sleep(50);
  check('S4 Abdul Basit (a whole file), «استمع» ×3 with no session: it plays three times', why === '' && el?.srcs.length === 3 && said.some((l) => !!l && l.includes('(3/3)')), { why, plays: el?.srcs.length, said });
}

// ── S5. the arrow keys with the translation sheet over the page: the sheet's, not the page's ──
{
  // (MushafScreen.tsx is read, not imported: its CSS pulls the mushaf's fonts into the bundle)
  const src = readFileSync('client/src/mushaf/MushafScreen.tsx', 'utf8');
  const ms = { KEYS_HELD_BY: src.match(/export const KEYS_HELD_BY = '([^']+)'/)?.[1] ?? (src.match(/document\.querySelector\('([^']+)'\)\) return;/)?.[1] ?? '') };
  const used = /document\.querySelector\(KEYS_HELD_BY\)\) return;/.test(src);
  openTranslation(idOf(36, 1), { riwaya: 'warsh' });
  const sheet = html(React.createElement(TranslationRoot, { riwaya: 'warsh' }));
  closeTranslation();
  const rootClass = sheet.match(/^<div class="([^"]+)"/)?.[1] ?? '';
  const held = String(ms.KEYS_HELD_BY ?? '').split(',').map((x: string) => x.trim());
  check('S5 the page\'s arrow keys stand still while the translation sheet is open (its root class is in the page\'s list)', used && rootClass.split(' ').some((c) => held.includes('.' + c)), { rootClass, held });
}

// ── S6. «ترجمة مسموعة»: no silent failure, the mushaf in hand ──
{
  const ia: any = await import('../client/src/mushaf/idleAudio.ts');
  const ok = typeof ia.menuTranslationAudio === 'function';
  check('S6 the menu\'s «ترجمة مسموعة» has one entry that says why it does not play', ok);
  if (ok) {
    const opened: number[] = [];
    const idle = new ia.IdleAudio({ onLabel() {}, onShow() {}, onWord() {} });
    const base = { ayahId: idOf(67, 1), riwaya: 'warsh' as const, mushaf, idle, openSheet: (x: number) => opened.push(x) };
    fetched = [];
    const w1 = await ia.menuTranslationAudio({ ...base, chosenKey: 'french_hameedullah', device: ['ar-MA'] });
    check('S6 the chosen translation\'s language plays, with the mushaf passed in: quran.json (2.6 MB) is not fetched', w1 === '' && idle.playing && !fetched.some((u) => u.includes('quran.json')), { w1, fetched });
    idle.stop();
    const w2 = await ia.menuTranslationAudio({ ...base, chosenKey: 'indonesian_affairs', device: ['fr-FR'] });
    check('S6 a chosen language with no recording (Indonesian): a short reason (a toast: two lines at most), no sheet opened in its place', /لا تسجيل/.test(w2) && w2.length < 90 && !opened.length && !idle.playing, w2);
    const w3 = await ia.menuTranslationAudio({ ...base, chosenKey: null, device: ['ar-MA', 'ar'] });
    check('S6 nothing chosen, an Arabic phone: the picker opens and he is told to choose', /اختر لغة/.test(w3) && opened[0] === idOf(67, 1), w3);
    const w4 = await ia.menuTranslationAudio({ ...base, chosenKey: null, device: ['de-DE', 'en'] });
    check('S6 nothing chosen: the phone\'s first language with a recording (German)', w4 === '' && idle.playing && els[els.length - 1].srcs[0]?.includes('archive.org'), els[els.length - 1].srcs);
    idle.stop();
    // offline: the manifest does not load
    setTranslationAudio(null);
    const f0 = g.fetch;
    g.fetch = async () => { throw new TypeError('Failed to fetch'); };
    let w5 = '';
    let threw = false;
    try { w5 = await ia.menuTranslationAudio({ ...base, chosenKey: 'english_saheeh', device: [] }); } catch { threw = true; }
    g.fetch = f0;
    setTranslationAudio(man);
    check('S6 offline: no rejection, a reason for the screen', !threw && /تعذّر تحميل/.test(w5), w5);
    // in a session: its playback (playClips), its refusal said
    const S = newSession();
    const w6 = await ia.menuTranslationAudio({ ...base, chosenKey: 'english_saheeh', device: [], session: S });
    const inSession = !!S.mushafAudio;
    S.stopMushaf();
    S.praying = true;
    const w7 = await ia.menuTranslationAudio({ ...base, chosenKey: 'english_saheeh', device: [], session: S });
    S.praying = false;
    clearTimeout(S.idleTimer);
    check('S6 in a session it plays through the session; refused there, it says so', w6 === '' && inSession && w7 !== '' && !S.mushafAudio, { w6, w7 });
  }
  // a playlist whose every clip fails, with no session: the page is told
  const errs: string[] = [];
  const idle2 = new ia.IdleAudio({ onLabel() {}, onShow() {}, onWord() {}, onError: (t: string) => errs.push(t) });
  FakeAudio.fail = 'cdn.islamic.network';
  await idle2.translation({ riwaya: 'warsh', ayahId: idOf(67, 1), toAyahId: idOf(67, 3), lang: 'fr', mushaf });
  await sleep(1500);
  FakeAudio.fail = '';
  check('S6 (N3) every clip failed: the page says so (onError), nothing plays', errs.length === 1 && !idle2.playing, errs);
}

// ── S7. the idle playlist: a missing clip is passed over once, the one after it plays ──
{
  const { playClipsAlone } = await import('../client/src/live/translationAudio.ts');
  const clips = (await buildPlaylist({ mushaf, ayat: ayatOf(67, 1, 3), src: sourceFor(man, 'fr')!, withArabic: false })).clips;
  const seen: string[] = [];
  let el: FakeAudio | null = null;
  FakeAudio.fail = clips[1].url;
  const h = playClipsAlone(clips, (c) => seen.push(c ? c.url.split('/').pop()! : 'end'), () => (el = new FakeAudio()) as any);
  let third = -1;
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    if (el && (el as FakeAudio).src.includes(clips[2].url.split('/').pop()!)) third = Math.max(third, (el as FakeAudio).currentTime);
    if (seen.includes('end')) break;
    await sleep(5);
  }
  const why = await h.done;
  FakeAudio.fail = '';
  check('S7 the clip after a missing one plays to its end (not cut by a second next())', seen.join(' ') === '5242.mp3 5243.mp3 5244.mp3 end' && third === 60 && why === 'end', { seen, third, why });
}

// ── S8. a `show` result sends a later «اقرأها» back to a tool, never to memory ──
{
  const { translationTool } = await import('../client/src/translations/tool.ts');
  const r = await translationTool({ surah: 67, ayah: 2, language: 'ur', action: 'show' }, { riwaya: 'warsh', toHafs: mushaf.toHafs, diffs: mushaf.diffs, surahs: mushaf.surahs as any, current: null, praying: false, said: 'أرني ترجمتها بالأردية', show() {} });
  check('S8 «أرني ترجمتها بالأردية» → shown; the result says how a later «اقرأها لي» is answered: a tool, nothing from memory', /action=read/.test(String(r.result)) && /play_translation/.test(String(r.result)) && /لا تقرأ شيئاً منها لم تُرجعه الأداة/.test(String(r.result)) && !r.text, String(r.result));
}

// ── S9. play_translation holds to one ayah unless his words name an end ──
{
  const { translationTool: playTr } = await import('../client/src/live/translationAudio.ts');
  const played: any[][] = [];
  const host = (said: string) => ({ mushaf: mushaf as any, praying: false, current: { s: 67, a: 1 }, said, play: (c: any[]) => played.push(c) });
  const r1 = await playTr(host('أسمعني ترجمة الآية الأولى من الملك بالإنجليزية'), { surah: 67, ayah: 1, to_ayah: 5, language: 'en' });
  check('S9 «أسمعني ترجمة الآية…» with a to_ayah the model added: the one ayah, and the teacher is told', played[0]?.length === 1 && /وحدها/.test(String(r1.result)), { n: played[0]?.length, r: r1.result });
  await playTr(host('أسمعني ترجمة الآيات من 1 إلى 5 من الملك بالإنجليزية'), { surah: 67, ayah: 1, to_ayah: 5, language: 'en' });
  await playTr(host('اقرأ لي معاني سورة الملك بالإنجليزية'), { surah: 67, ayah: 1, to_ayah: 31, language: 'en' });
  check('S9 …an end named («من 1 إلى 5»), or the whole surah: as asked', played[1]?.length === 5 && played[2]?.length === 30, played.map((p) => p.length));
  // through the session: his words of the request reach the tool (this.you, or the last request a moment ago)
  const S = newSession();
  S.lastAsked = 'أسمعني ترجمة الآية بالإنجليزية';
  S.lastAskedAt = Date.now();
  S.you = '';
  await call(S, 'play_translation', { surah: 67, ayah: 1, to_ayah: 4, language: 'en' });
  const el = els[els.length - 1];
  await sleep(50);
  S.stopMushaf();
  clearTimeout(S.idleTimer);
  check('S9 in a session, his request just before (lastAsked) counts as his words: one ayah', el.srcs.length === 1 && !events.some((e) => / 67:1–4/.test(e)), el.srcs);
}

// ── N1. a translation during a lesson step: neither its start nor its end is «he heard the step» ──
{
  const S = newSession();
  S.lesson = { s: 67, size: 1, end: 30, from: 1, to: 1, times: 1, waiting: false, hitsFrom: 0, redoAt: 0, redoPos: 0, heard: '' };
  events.length = 0;
  const clips = (await buildPlaylist({ mushaf, ayat: ayatOf(67, 2, 2), src: sourceFor(man, 'en')!, withArabic: false })).clips;
  S.playClips(clips);
  const t0 = Date.now();
  while (S.mushafAudio && Date.now() - t0 < 3000) await sleep(20);
  await sleep(50);
  clearTimeout(S.lesson?.timer);
  clearTimeout(S.idleTimer);
  check('N1 a translation played to its end in a lesson does not hand him the step to repeat', !S.mushafAudio && !events.some((e) => e.startsWith('lesson: his turn')) && S.lesson?.waiting === false, events.filter((e) => e.startsWith('lesson')));
  const app = readFileSync('client/src/App.tsx', 'utf8');
  const body = app.slice(app.indexOf('onTranslationAudio: async'), app.indexOf('onTranslationAudio: async') + 400);
  check('N1 App: the menu\'s translation in a session stops nothing «by him» first (no stopMushaf(true))', !/stopPlaying\(\)/.test(body), body.slice(0, 120));
}

// ── N3. in a session, a translation whose every clip fails: the teacher is told to say so ──
{
  const S = newSession();
  events.length = 0;
  FakeAudio.fail = 'cdn.islamic.network';
  await call(S, 'play_translation', { surah: 67, ayah: 1, language: 'fr' });
  const sentBefore = S.sent.findIndex((m: any) => m.toolResponse);
  const t0 = Date.now();
  while (S.mushafAudio && Date.now() - t0 < 3000) await sleep(20);
  await sleep(1700);
  FakeAudio.fail = '';
  clearTimeout(S.idleTimer);
  const note = S.sent.slice(sentBefore).find((m: any) => /تعذّر تشغيل تسجيل الترجمة/.test(m.realtimeInput?.text ?? ''));
  check('N3 every clip failed in a session: the teacher gets a note to say so (and the event is logged)', !!note && events.includes('translation: no clip could be played'), S.sent.slice(sentBefore));
  // one that played: no such note
  events.length = 0;
  await call(S, 'play_translation', { surah: 67, ayah: 1, language: 'en' });
  const t1 = Date.now();
  while (S.mushafAudio && Date.now() - t1 < 3000) await sleep(20);
  clearTimeout(S.idleTimer);
  check('N3 …not when it played', !events.includes('translation: no clip could be played'));
}

// ── N4. language names: Turkmen is not Turkish; a Filipino phone finds its recording ──
{
  const { languageOf, menuLanguage } = await import('../client/src/live/translationAudio.ts');
  check('N4 «التركمانية» / Turkmen → none (not Turkish); «التركية» / Türkçe → Turkish', languageOf('التركمانية') === null && languageOf('Turkmen') === null && languageOf('التركية') === 'tr' && languageOf('Türkçe') === 'tr', [languageOf('التركمانية'), languageOf('Turkmen')]);
  check('N4 a Filipino phone (fil-PH): the Tagalog recording', languageOf('fil') === 'tl' && menuLanguage(man, null, ['fil-PH']) === 'tl', menuLanguage(man, null, ['fil-PH']));
}

// ── N5. the line under the recitation follows his recitation only, and starts afresh ──
{
  const st: any = await import('../client/src/translations/store.ts');
  st.resetRecited();
  st.followForTranslation({ id: 200, k: 0 }, 'warsh');
  st.followForTranslation({ id: 201, k: 0 }, 'warsh', true); // a recording reaches the next ayah
  st.followForTranslation({ id: 202, k: 0 }, 'warsh', true);
  const afterRecording = st.trState().recited;
  st.followForTranslation({ id: 203, k: 0 }, 'warsh');
  st.followForTranslation({ id: 203, k: 4 }, 'warsh');
  check('N5 a recording\'s words finish none of «his» ayat on the line', afterRecording === null && st.trState().recited === null, JSON.stringify(st.trState().recited));
  st.followForTranslation({ id: 204, k: 0 }, 'warsh');
  check('N5 …his own recitation does, as before', st.trState().recited?.id === 203);
  const app = readFileSync('client/src/App.tsx', 'utf8');
  const sw = app.slice(app.indexOf('async function switchRiwaya('), app.indexOf('async function switchRiwaya(') + 400);
  check('N5 App: resetRecited at each riwaya switch (and so each start), a shown ayah and a recording are not his',
    /resetRecited\(\)/.test(sw) && /follow\(\{ id: ayahId, k: 0 \}, true\)/.test(app) && /function follow\(at: WordAt, notHis = playingNow\.current\)/.test(app) && /playingNow\.current = !!label;/.test(app));
}

// ── the ayah menu's grid ends clean (main session, m1-menu.png: 9 actions in 4 columns, a row of one) ──
{
  const am: any = await import('../client/src/mushaf/AyahMenu.tsx');
  const gc = am.gridCols ?? (() => 4);
  check('grid: 10 actions → 5 + 5, 9 → 3 × 3, 8 → 4 + 4, 7 → 4 + 3 centred', gc(10) === 5 && gc(9) === 3 && gc(8) === 4 && gc(7) === 4 && gc(6) === 3, [10, 9, 8, 7, 6].map(gc));
  const render = (praying: boolean) =>
    html(React.createElement(AyahMenu, {
      ayah: mushaf.quran[idOf(66, 10) - 1] as any, facts: { surah: 'التحريم', s: 66, a: 10, page: 561, juz: 28 }, anchor: { left: 0, top: 0, bottom: 10, width: 10, height: 10, right: 10 } as any,
      bookmarked: false, repeat: 1, active: false, onClose() {}, onListen() {}, onRepeat() {}, onReadFrom() {}, onBookmark() {}, copyText: '', loadSimilar: async () => [], surahName: () => '', onGo() {},
      onTranslate() {}, onTranslationAudio() {}, praying,
    }));
  const m9 = render(false), m7 = render(true);
  const count = (h: string) => (h.match(/<div class="amenu-grid"[^>]*>([\s\S]*?)<\/div>/)?.[1].match(/<button/g) ?? []).length;
  check('grid: the menu with 9 actions lays them 3 × 3; in salat (7) 4 + 3', count(m9) === 9 && /amenu-grid" style="--cols:3"/.test(m9) && count(m7) === 7 && /--cols:4/.test(m7), [count(m9), m9.match(/--cols:\d/)?.[0], count(m7)]);
  const css = readFileSync('client/src/mushaf/controls.css', 'utf8');
  check('grid: each cell ≥ 44 px (58 px high; 5 columns get a wider menu), a short last row centred', /\.amenu-grid > button \{[^}]*min-width: 44px/.test(css) && /justify-content: center/.test(css.slice(css.indexOf('.amenu-grid {'))) && /dialog\.amenu\.wide/.test(css) && /min-height: 58px/.test(css));
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
