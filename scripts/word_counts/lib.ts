// Shared by scripts/word_counts.ts (the list) and test/word_counts_1206.ts (the cases): the Warsh ayat where a
// transcript of the ayah read right has another number of words than the mushaf prints, by kind, and a session to read
// them in (the real RecitationSession: mic path, handle(), tool calls, as test/first_phrase_1205.ts).
import { existsSync, readFileSync } from 'node:fs';
import { RecitationSession } from '../../client/src/live/session';
import { PositionTracker, isNumberWord } from '../../client/src/live/reference';
import { flowItems } from '../../client/src/flowItems';

const g = globalThis as any;
g.WebSocket = { OPEN: 1 };
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.requestAnimationFrame = () => 0;
const R = 'client/public/riwayat/warsh/';
const j = (f: string) => JSON.parse(readFileSync(R + f, 'utf8'));
export type Ayah = { id: number; s: number; a: number; t: string; c: string };
export const quran = j('quran.json') as Ayah[];
export const mushaf = { key: 'warsh', quran, surahs: j('surahs.json'), diffs: j('diff.json'), toHafs: {} };
g.fetch = async (url: string) => {
  const p = 'client/public' + url;
  return existsSync(p) ? { ok: true, json: async () => JSON.parse(readFileSync(p, 'utf8')), arrayBuffer: async () => new ArrayBuffer(8) } : { ok: false, status: 404 };
};
const fromHafs = async (s: number, a: number) => ({ s, a });

let now = 1_000_000;
Date.now = () => now;

// ── the mushaf's words as the tracker has them (w: as `c` writes it; v: as a transcript writes it; t: as printed) ──
type W = { w: string; idx: number; t?: string; v?: string; h?: string; pk: number };
const all = new PositionTracker();
all.setRange(quran as any, false, mushaf.diffs);
export const words = (all as any).words as W[];
export const ayahWords: W[][] = quran.map(() => []);
for (const w of words) ayahWords[w.idx].push(w);
/** A word as a transcript writes it (what the tracker takes as the mushaf's own word). */
export const said = (w: W) => w.v ?? w.w;

// ── the kinds ──
export type Case = {
  idx: number; // the ayah, index in quran
  k: number; // its word (0-based), the first of `span`
  span: number; // how many of the mushaf's words the transcript writes otherwise
  kind: string;
  as: string[]; // the transcript's words for them
};
const VOCATIVE = /^((?:[وف][ً-ْ]*)?ي)َ?ٰٓ?/;
const NAMES: Record<string, string> = { ا: 'الف', ل: 'لام', م: 'ميم', ص: 'صاد', ر: 'را', ك: 'كاف', ه: 'ها', ي: 'يا', ع: 'عين', ط: 'طا', س: 'سين', ح: 'حا', ق: 'قاف', ن: 'نون' };
const OPENINGS = new Set(['الم', 'المص', 'الر', 'المر', 'كهيعص', 'طه', 'طسم', 'طس', 'يس', 'حم', 'عسق', 'ص', 'ق', 'ن']);
// the small words the mushaf writes now joined to the word before them, now apart («فِيمَا» / «فِے مَا», «أَلَّا» / «أَن لَّا»)
// (not «كي»: «وَكِيلًا» is no «و كي لا»)
const FIRSTS = ['في', 'ان', 'كل', 'اين', 'بيس', 'بئس', 'لكي', 'حيث', 'نعم'];
// (the first word as it stands alone → as it is written joined to the particle)
const JOINS: [string, string, string][] = [
  ['من', 'ما', 'مما'], ['عن', 'ما', 'عما'], ['ان', 'ما', 'اما'], ['ان', 'لا', 'الا'], ['ان', 'لن', 'الن'], ['ان', 'لم', 'الم'],
  ['ام', 'من', 'امن'], ['عن', 'من', 'عمن'], ['من', 'من', 'ممن'],
];
// (the two words of a number as a transcript writes them in figures)
const FIGURE: Record<string, string> = {
  'احد عشر': '11', 'اثنا عشر': '12', 'اثني عشر': '12', 'اثنتا عشره': '12', 'اثنتي عشره': '12', 'تسعه عشر': '19',
  'ثلث مائه': '300', 'مائه الف': '100000', 'خمسين الف': '50000',
};
export function cases(): Case[] {
  const out: Case[] = [];
  const vocab = new Set(words.map((w) => w.w));
  const pairs = new Set<string>();
  ayahWords.forEach((ws) => ws.forEach((w, k) => k + 1 < ws.length && pairs.add(`${w.w} ${ws[k + 1].w}`)));
  const strip = (w: string) => w.replace(/^[وف](?=...)/, '');
  const join = (a: string, b: string) => JOINS.find((x) => x[0] === strip(a) && x[1] === b)?.[2].replace(/^/, a.slice(0, a.length - strip(a).length)) ?? a + b;
  ayahWords.forEach((ws, idx) => {
    const x = quran[idx];
    ws.forEach((w, k) => {
      const b = said(w);
      // 1. the vocative «يا» joined to the word it calls: two words in every transcript
      if (w.t && VOCATIVE.test(w.t)) {
        const m = b.match(/^([وف]?يا)(.+)$/);
        if (m) out.push({ idx, k, span: 1, kind: m[2] === 'ايها' ? 'يا أيها' : 'يا + اسم', as: [m[1], m[2]] });
      }
      // «يَبْنَؤُمَّ» (20:92): «يا ابن أم»
      if (/^يبنوم|^يبنؤم/.test(w.w)) out.push({ idx, k, span: 1, kind: 'يبنؤم', as: ['يا', 'ابن', 'ام'] }, { idx, k, span: 1, kind: 'يبنؤم', as: ['يبن', 'ام'] });
      // 2. a surah's opening letters: joined, letter by letter, by the letters' names
      if (x.a === 1 && OPENINGS.has(w.w) && ws.slice(0, k).every((p) => OPENINGS.has(p.w)) && !(w.w === 'الم' && !/\u0653/.test(w.t ?? ''))) {
        const L = [...w.w];
        if (L.length > 1) out.push({ idx, k, span: 1, kind: 'فواتح: حروف مفردة', as: L });
        out.push({ idx, k, span: 1, kind: 'فواتح: أسماء الحروف', as: L.map((c) => NAMES[c]) });
        if (w.w.startsWith('ال')) out.push({ idx, k, span: 1, kind: 'فواتح: أسماء الحروف', as: L.map((c) => NAMES[c]).map((n) => (n === 'الف' ? 'ألف' : n)) });
        if (w.w.startsWith('طس')) out.push({ idx, k, span: 1, kind: 'فواتح: أسماء الحروف', as: ['ط', 'سين', ...L.slice(2).map((c) => NAMES[c])] }, { idx, k, span: 1, kind: 'فواتح: أسماء الحروف', as: ['طاسين', ...L.slice(2).map((c) => NAMES[c])] });
        if (w.w === 'يس') out.push({ idx, k, span: 1, kind: 'فواتح: أسماء الحروف', as: ['ياسين'] });
        if (w.w === 'حم') out.push({ idx, k, span: 1, kind: 'فواتح: أسماء الحروف', as: ['حاميم'] });
        if (w.w === 'طه') out.push({ idx, k, span: 1, kind: 'فواتح: أسماء الحروف', as: ['طاها'] });
      }
      // 3. «هَٰٓأَنتُمْ»: «ها أنتم»
      if (/^هاانتم$|^هانتم$/.test(w.w)) out.push({ idx, k, span: 1, kind: 'ها أنتم', as: ['ها', 'انتم'] });
      if (/^ويكان/.test(w.w)) out.push({ idx, k, span: 1, kind: 'موصول: وي كأن ← ويكأن', as: ['وي', w.w.slice(2)] });
      // 4. موصول: one word in the mushaf here, which the rasm writes as two elsewhere (or modern spelling does)
      {
        const t = (w.t ?? '').replace(/^[\u0648\u0641]\u064E/, '');
        const core = strip(w.w), pre = w.w.slice(0, w.w.length - core.length);
        for (const [a, p, one] of JOINS) {
          if (core !== one) continue;
          // («إِلَّا», «أَمَّا», «أَلَمْ», «أَمِنَ», «ءَامَنَ» are other words: the joined one has a shadda on the letter the two meet at,
          // «أَلَّا» a fatha on its hamza, «إِمَّا» a kasra)
          if (!new RegExp(`^.[\u064B-\u0652\u0653\u06EA\u0670]*${one[1]}[\u064E-\u0650]?\u0651`).test(t)) continue;
          if (one === 'الا' && !/^\u0623\u064E/.test(t)) continue;
          if (one === 'اما' && !/^\u0625\u0650/.test(t)) continue;
          out.push({ idx, k, span: 1, kind: `موصول: ${a} ${p} ← ${one}`, as: [pre + a, p] });
        }
        for (const a of FIRSTS) for (const p of ['ما', 'لا']) if (core === a + p && (a !== 'ان' || /\u0646\u0651?\u064E?\u0651?\u0645\u064E\u0627/.test(t))) out.push({ idx, k, span: 1, kind: `موصول: ${a} ${p} ← ${a + p}`, as: [pre + a, p] });
        if (core === 'يومهم') out.push({ idx, k, span: 1, kind: 'موصول: يوم هم ← يومهم', as: [pre + 'يوم', 'هم'] });
      }
      // 5. مقطوع: two words in the mushaf here, which the rasm writes as one elsewhere: a transcript may write the one
      const n = ws[k + 1];
      if (n) {
        const a = strip(w.w), one = join(w.w, n.w);
        const known = JOINS.some((x) => x[0] === a && x[1] === n.w) || (FIRSTS.includes(a) && ['ما', 'لا'].includes(n.w)) || (a === 'يوم' && n.w === 'هم');
        if (known && vocab.has(one)) out.push({ idx, k, span: 2, kind: `مقطوع: ${a} ${n.w} → ${strip(one)}`, as: [one] });
      }
      // «مَالِ هَٰذَا»: «ما لهذا»
      if (/^ف?مال$/.test(w.w) && n) out.push({ idx, k, span: 2, kind: 'مال هذا', as: [w.w.slice(0, -1), 'ل' + said(n).replace(/^ال/, 'ل')] });
      // 6. a number the transcript writes in figures: one figure for two words («تسعة عشر» → 19)
      if (isNumberWord(w.w) && n && isNumberWord(n.w) && !/^و/.test(n.w) && FIGURE[`${w.w} ${n.w}`]) out.push({ idx, k, span: 2, kind: 'عدد مركّب بالأرقام', as: [FIGURE[`${w.w} ${n.w}`]] });
    });
  });
  return out;
}

// ── a session ──
export function session() {
  const events: string[] = [], sent: any[] = [], teacher: string[] = [];
  const you: { text: string; done: boolean; words?: { t: string; ok: boolean; at?: number }[] }[] = [];
  const ev: any = new Proxy({}, {
    get: (_t, k) =>
      k === 'onEvent' ? (e: string) => events.push(e)
      : k === 'onTeacher' ? (t: string) => teacher.push(t)
      : k === 'onYou' ? (text: string, done: boolean, _m?: string, words?: any[]) => you.push({ text, done, words })
      : () => {},
  });
  const s: any = new RecitationSession({ mushaf, fromHafs } as any, ev);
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
  const reply = (text: string) => {
    const before = teacher.length, m0 = events.filter((e) => e.startsWith('muted')).length;
    s.handle({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    s.handle({ serverContent: { outputTranscription: { text } } });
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
  const at = () => {
    const p = s.tracker.position();
    return p ? `${p.ayah.s}:${p.ayah.a}:${p.word}` : null;
  };
  return { s, events, you, hear, say, stop, reply, silent, tool, at, teacher };
}

export type How = 'whole' | 'words' | 'cut inside' | 'cut before' | 'first';
export type Result = { ok: boolean; why: string[]; events: string[]; heard: string[][] };
/** The ayah of `c` read right after the ayah before it, its special word written as `c.as` (or as the mushaf has it:
 *  `plain`), the transcript arriving as `how` says. What must hold: every word of the ayah followed, in order, nothing
 *  passed over; its line written with every word read; the Quran-only screen writes the ayah whole; and a «أعِد» the
 *  teacher says after it is not played. */
export async function read(c: Case, how: How, plain = false): Promise<Result> {
  const x = quran[c.idx], ws = ayahWords[c.idx];
  const P = how !== 'first' && x.a > 1 ? c.idx - 1 : -1;
  const toks = (k0: number, k1: number) => ws.slice(k0, k1).map(said);
  const special = plain ? toks(c.k, c.k + c.span) : c.as;
  const head = toks(0, c.k), tail = toks(c.k + c.span, ws.length);
  // the stretches (each a breath: voice, a pause, its transcript), each a list of chunks
  let stretches: string[][];
  const one = (xs: string[]) => xs.join(' ') + ' ';
  if (how === 'whole' || how === 'first') stretches = [[one([...head, ...special, ...tail])]];
  else if (how === 'words') stretches = [[...head, ...special, ...tail].map((w) => w + ' ')];
  else if (how === 'cut before') stretches = [head.length ? [one(head)] : [], [one([...special, ...tail])]].filter((s) => s.length);
  else stretches = special.length > 1 ? [[one([...head, special[0]])], [one([...special.slice(1), ...tail])]] : [[one([...head, ...special])], tail.length ? [one(tail)] : []].filter((s) => s.length);
  const t = session();
  if (how !== 'first') await t.tool('open_mushaf', { surah: x.s, ayah: P >= 0 ? quran[P].a : x.a });
  if (P >= 0) {
    const pw = ayahWords[P].map(said);
    t.say(Math.max(2, pw.length * 0.5));
    t.stop();
    t.hear(one(pw));
    t.silent();
  }
  const T = t.s.tracker as any;
  const base = T.hits.length;
  stretches.forEach((chunks, i) => {
    t.say(Math.max(1.5, chunks.join('').split(' ').length * 0.5));
    t.stop();
    t.hear(...chunks);
    if (i < stretches.length - 1) t.silent();
  });
  const why: string[] = [];
  // the ayah's words in the tracker's range
  const id = x.id;
  const ks: number[] = [];
  for (let k = 0; T.ayahAt(k); k++) if (T.ayahAt(k).id === id) ks.push(k);
  const hits = new Set<number>(T.hits.slice(how === 'first' ? 0 : base));
  const missed = ks.filter((k) => !hits.has(k));
  if (!ks.length) why.push('not placed');
  else if (missed.length) why.push(`not followed: ${missed.map((k) => T.wordAt(k).text).join(' ')}`);
  if (T.skipped) why.push('skipped');
  const pos = t.at();
  const next = quran[c.idx + 1];
  if (ks.length && !missed.length && next && next.s === x.s && pos !== `${next.s}:${next.a}:0`) why.push(`place ${pos}`);
  // his lines: every word of the ayah written as read
  const lines = t.you.filter((l) => l.words?.length);
  const last = new Map<number, boolean>();
  // (the lines as App keeps them: a line still open is replaced by its next writing)
  const kept: typeof t.you = [];
  for (const l of t.you) {
    if (kept.length && !kept[kept.length - 1].done) kept.pop();
    kept.push(l);
  }
  for (const l of kept) for (const w of l.words ?? []) if (w.at !== undefined && Math.floor(w.at / 1000) === id && w.at % 1000 !== 999) last.set(w.at, (last.get(w.at) ?? false) || w.ok);
  const unread = ws.map((_, k) => id * 1000 + k).filter((a) => last.get(a) !== true);
  if (ks.length && unread.length) why.push(`line: not read ${unread.map((a) => a % 1000).join(',')}`);
  // the Quran-only screen
  const items = flowItems(kept as any, quran as any) as any[];
  const shown = new Set(items.filter((i) => i.w?.ok).map((i) => i.at));
  const gone = ws.map((_, k) => id * 1000 + k).filter((a) => !shown.has(a));
  if (ks.length && gone.length) why.push(`screen: missing ${gone.map((a) => a % 1000).join(',')}`);
  void lines;
  // a «أعِد» after it
  const r = t.reply('أعِد.');
  if (r.played) why.push(`«أعِد» played`);
  return { ok: !why.length, why, events: t.events.slice(-8), heard: stretches };
}
