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

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
