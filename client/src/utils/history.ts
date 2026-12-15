// The reciter's past sessions on this device, as the teacher is told of them: where he stopped (in the ayah's own words
// and its number) and what he read, for past_sessions («أين وقفت آخر مرة؟») and for session_review («ماذا قرأتُ اليوم؟»).
//
// V1 #10 (owner, recording 12-07 01:08 05:48-07:29): «لا ينبغي أن يقول له: كنت في الآية الخامسة والعشرين… يقول له: وقفت
// عند قوله تعالى كذا وكذا… ولو ذكرها فهو أحسن». V1 #12 (recording 12-08 10:20, 67:50): after a 64-minute session he
// started a new one and asked «ماذا قرأت في هذه الحصة؟»: session_review knew only the new session («لم تقرأ شيئاً بعد»).
import type { Ayah } from '../live/reference';
import { normalizeTranscript } from './arabic';

export interface PastWord {
  t: string;
  ok: boolean;
  at?: number; // ayah id × 1000 + printed word (999: the ayah's number)
}
export interface PastLine {
  who: 'you' | 'teacher';
  text: string;
  m?: string;
  words?: PastWord[];
}
export interface PastSession {
  at: number;
  end?: number;
  riwaya?: string;
  where?: { s: number; a: number }[];
  lines: PastLine[];
  read?: [number, number][]; // the ayat read, in runs of ayah ids (all the session's lines: the kept copy is cut short)
  redos?: number; // the «أعِد» played, all the session's (redoCount)
}
export interface HistoryOpts {
  key: string; // the riwaya now: ayah ids are a riwaya's own
  quran: Ayah[];
  name: (s: number) => string;
  riwayaShort?: (key: string) => string;
}

export interface SavedPlace {
  riwaya?: string;
  s: number;
  a: number;
  w: number; // the word to go on from (resumeAt): the words before it in that ayah are read
}
const MIN_RUN_WORDS = 3; // a run of fewer placed words is a stray match (a lone «الله»), not reading
// pause marks (ۖ ۗ ۚ ۛ ۜ) and the ayah number glyph are not words to say
const PAUSES = /[ۖ-ۜ]/g;

/** The ayat his lines read, in runs of ayah ids, in the order read; a run goes on while each word stays within a few
 *  ayat of the last (a repeat of a word or two goes back a little), and a run of fewer than three placed words is dropped. */
export function readRuns(lines: PastLine[]): [number, number][] {
  const runs: { from: number; to: number; n: number }[] = [];
  let cur: { from: number; to: number; n: number } | null = null;
  for (const l of lines) {
    if (l.who !== 'you') continue;
    for (const w of l.words ?? []) {
      // (only the words followed: a word shown in doubt at a page opened on a misheard phrase is no reading, S3 point 4)
      if (w.at == null || w.at % 1000 === 999 || !w.ok) continue;
      const id = Math.floor(w.at / 1000);
      if (cur && id >= cur.from - 1 && id <= cur.to + 2) {
        cur.from = Math.min(cur.from, id);
        cur.to = Math.max(cur.to, id);
        cur.n++;
      } else runs.push((cur = { from: id, to: id, n: 1 }));
    }
  }
  const kept = runs.filter((r) => r.n >= MIN_RUN_WORDS);
  // (two runs the stray ones split: one goes on from the other)
  const out: [number, number][] = [];
  for (const r of kept) {
    const last = out[out.length - 1];
    if (last && r.from >= last[0] && r.from <= last[1] + 1) last[1] = Math.max(last[1], r.to);
    else out.push([r.from, r.to]);
  }
  return out.slice(-40);
}

/** The last word he read in a run worth the name: its ayah id and printed word. */
export function lastStop(lines: PastLine[]): { id: number; w: number } | undefined {
  const runs = readRuns(lines);
  if (!runs.length) return undefined;
  const [from, to] = runs[runs.length - 1];
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].who !== 'you') continue;
    const ws = lines[i].words ?? [];
    for (let j = ws.length - 1; j >= 0; j--) {
      const at = ws[j].at;
      if (at == null || at % 1000 === 999 || !ws[j].ok) continue;
      const id = Math.floor(at / 1000);
      if (id >= from && id <= to) return { id, w: at % 1000 };
    }
  }
  return undefined;
}

const byId = (quran: Ayah[], id: number) => (quran[id - 1]?.id === id ? quran[id - 1] : quran.find((x) => x.id === id));
const printed = (x: Ayah) => x.t.replace(PAUSES, '').split(/\s+/).filter((w) => /[ء-يٱ-ۓ]/.test(w));

/** «سورة الأحزاب من الآية 50 إلى 73، ثم سورة سبإ من الآية 1 إلى 54…»: each run told surah by surah; two pieces of one
 *  surah a few ayat apart (a word or two lost between them) are told as one. */
export function runsText(runs: [number, number][], o: HistoryOpts): string {
  const segs: { s: number; from: number; to: number }[] = [];
  for (const [from, to] of runs) {
    for (let id = from; id <= to; id++) {
      const x = byId(o.quran, id);
      if (!x) continue;
      const last = segs[segs.length - 1];
      if (last && last.s === x.s && x.a >= last.from && x.a <= last.to + 4) last.to = Math.max(last.to, x.a);
      else segs.push({ s: x.s, from: x.a, to: x.a });
    }
  }
  return segs.map((g) => `سورة ${o.name(g.s)} ${g.from === g.to ? `الآية ${g.from}` : `من الآية ${g.from} إلى ${g.to}`}`).join('، ثم ');
}

/** Where he stopped, in the mushaf's own words (voweled, as printed) and the ayah's number, and what comes next. */
export function stopText(stop: { id: number; w: number }, o: HistoryOpts): string {
  const x = byId(o.quran, stop.id);
  if (!x) return '';
  const ws = printed(x);
  const w = Math.min(stop.w, ws.length - 1);
  const said = ws.slice(Math.max(0, w - 6), w + 1).join(' ');
  let next = '';
  if (w + 1 < ws.length) next = `، وبعده في الآية نفسها: «${ws.slice(w + 1, w + 5).join(' ')}»`;
  else {
    const y = byId(o.quran, stop.id + 1);
    if (y && y.s === x.s) next = `، وأول الآية ${y.a} بعدها: «${printed(y).slice(0, 4).join(' ')}»`;
    else if (y) next = `، وهي آخر السورة`;
  }
  return `وقف عند قوله تعالى: «${said}» (سورة ${o.name(x.s)}، الآية ${x.a}${w + 1 < ws.length ? '، في وسطها' : '، آخرها'})${next}`;
}

/** The app's own record of where the last session that read anything stopped (PLACE_KEY, session.stopPlace): its last
 *  word read, as lastStop gives one. */
export function savedStop(saved: SavedPlace | null | undefined, o: HistoryOpts): { id: number; w: number } | undefined {
  if (!saved || (saved.riwaya ?? 'warsh') !== o.key) return undefined;
  const x = o.quran.find((y) => y.s === saved.s && y.a === saved.a);
  if (!x) return undefined;
  if (saved.w > 0) return { id: x.id, w: saved.w - 1 };
  const prev = byId(o.quran, x.id - 1);
  return prev ? { id: prev.id, w: printed(prev).length - 1 } : { id: x.id, w: 0 };
}

const sameRiwaya = (p: PastSession, key: string) => (p.riwaya ?? 'warsh') === key;
const runsOf = (p: PastSession) => p.read ?? readRuns(p.lines);
/** The «أعِد» played in these lines. */
export const redoCount = (lines: PastLine[]) => lines.filter((l) => l.who === 'teacher' && normalizeTranscript(l.text) === 'اعد').length;
const clock = (t: number) => new Date(t).toLocaleTimeString('ar-MA-u-nu-latn', { hour: '2-digit', minute: '2-digit', hour12: false });

/** Past sessions as plain text for the past_sessions tool (newest first): where he stopped in the ayah's words, what he
 *  read, and the teacher's remarks with what preceded them. */
export function pastSessionsText(items: PastSession[], o: HistoryOpts, saved?: SavedPlace | null): string {
  // the app's record of where he stopped comes first: «أين وقفتُ آخر مرة؟» is answered from it (S3 point 4: the places
  // a session OPENED, phantom pages included, were taken for where he stopped)
  const stop = savedStop(saved, o);
  const head = stop ? `آخر موضع وقف عنده (سجلّ التطبيق، آخر جلسة قرأ فيها): ${stopText(stop, o)}.\n\n` : '';
  return head + items
    .slice(0, 8)
    .map((p) => {
      const date = new Date(p.at).toLocaleString('ar-MA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
      const opened = (p.where ?? []).map((w) => `سورة ${o.name(w.s)} من الآية ${w.a}`).join('، ');
      const remarks: string[] = [];
      p.lines.forEach((l, i) => {
        if (l.who !== 'teacher') return;
        const before = p.lines[i - 1]?.who === 'you' ? `بعد «${p.lines[i - 1].text.slice(-80)}»: ` : '';
        remarks.push(`- ${before}${l.text.slice(0, 160)}`);
      });
      const riwaya = p.riwaya && o.riwayaShort ? ` (رواية ${o.riwayaShort(p.riwaya)})` : '';
      const facts: string[] = [];
      let read = '';
      if (sameRiwaya(p, o.key)) {
        const last = lastStop(p.lines);
        if (last) facts.push(`- آخر ما قرأ فيها: ${stopText(last, o)}.`);
        read = runsText(runsOf(p), o);
        if (read) facts.push(`- ما قرأ: ${read}.`);
      }
      // (the places opened are told only for a session that read nothing, and named as such)
      if (!read && opened) facts.push(`- لم يُتابَع فيها شيء من تلاوته؛ مواضع فُتحت فقط (ليست موضع وقوفه): ${opened}.`);
      return `## ${date}${riwaya}\n${[...facts, ...(remarks.slice(-25).length ? remarks.slice(-25) : ['- لا ملاحظات'])].join('\n')}`;
    })
    .join('\n\n');
}

/** His earlier sessions today on this device (oldest first), for session_review: when, how long, what he read, how many
 *  «أعِد». Empty when there is none. */
export function todayText(items: PastSession[], o: HistoryOpts, now: number): string {
  const day = new Date(now).toDateString();
  const today = items.filter((p) => p.at < now && new Date(p.at).toDateString() === day).sort((a, b) => a.at - b.at);
  return today
    .map((p) => {
      const min = p.end ? Math.max(1, Math.round((p.end - p.at) / 60000)) : 0;
      const when = `جلسة الساعة ${clock(p.at)}${min ? ` (${min} دقيقة)` : ''}`;
      if (!sameRiwaya(p, o.key)) return `${when}: برواية ${o.riwayaShort?.(p.riwaya ?? '') ?? p.riwaya}`;
      const read = runsText(runsOf(p), o) || 'لم تُقرأ فيها آية';
      const n = p.redos ?? redoCount(p.lines);
      return `${when}: ${read}؛ «أعِد» ${n ? `${n} مرة` : 'لا شيء'}`;
    })
    .join('\n');
}
