// A whole ayah that opens as other ayat do is placed as soon as a word of its own is heard (W18 12-05, W6 §5): 12-05
// 03:30 (Hafs, his own choice) he read 47:1 «الذين كفروا وصدوا عن سبيل الله أضل أعمالهم», written right by Google at
// 11 s; its first six words open 47:32, 47:34, 4:167, 16:88 too, the locator's vote fell short and refused it, the
// screen stayed empty 13 s, and «الذين كفروا وصدوا» was never written (the 14 words kept had lost them). A passage that
// reads the same in two places stays unplaced (reference.ts locateRead).
// Build: client/node_modules/.bin/esbuild test/place_unique.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/place_unique.mjs
// Run:   node /tmp/hw/place_unique.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { MushafLocator, PositionTracker } from '../client/src/live/reference';
import { RecitationSession, type YouWord } from '../client/src/live/session';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const load = (r: string) => {
  const R = `client/public/riwayat/${r}/`;
  let diffs: any = {};
  try { diffs = JSON.parse(readFileSync(R + 'diff.json', 'utf8')); } catch {}
  return { key: r, quran: JSON.parse(readFileSync(R + 'quran.json', 'utf8')), surahs: JSON.parse(readFileSync(R + 'surahs.json', 'utf8')), diffs, toHafs: {} };
};
const M: Record<string, any> = { hafs: load('hafs'), warsh: load('warsh') };
let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};
const words = (t: string) => n(t).split(' ').filter((w) => w.length >= 2);
const place = (r: string, text: string) => {
  const loc = new MushafLocator(M[r].quran);
  const f = loc.locate(words(text)) ?? loc.locateRead(words(text), undefined, M[r].diffs);
  return f ? `${f.ayah.s}:${f.ayah.a}` : '';
};

// ── the locator ──
check('Hafs 47:1 whole: placed', place('hafs', 'الذين كفروا وصدوا عن سبيل الله أضل أعمالهم') === '47:1', place('hafs', 'الذين كفروا وصدوا عن سبيل الله أضل أعمالهم'));
check('Warsh 47:1 whole: placed', place('warsh', 'الذين كفروا وصدوا عن سبيل الله أضل أعمالهم') === '47:1', place('warsh', 'الذين كفروا وصدوا عن سبيل الله أضل أعمالهم'));
check('Warsh 4:165 (Hafs 4:166) «لكن الله يشهد بما أنزل إليك» (S3, S5): placed', place('warsh', 'لكن الله يشهد بما أنزل إليك') === '4:165', place('warsh', 'لكن الله يشهد بما أنزل إليك'));
check('«الذين كفروا وصدوا عن سبيل الله» alone (five places): not placed', place('hafs', 'الذين كفروا وصدوا عن سبيل الله') === '', place('hafs', 'الذين كفروا وصدوا عن سبيل الله'));
check('the istiʿadha alone (16:98 «…فاستعذ بالله من الشيطان الرجيم»): not placed', place('warsh', 'أعوذ بالله من الشيطان الرجيم') === '', place('warsh', 'أعوذ بالله من الشيطان الرجيم'));
check('the istiʿadha, then 47:1: 47:1', place('hafs', 'أعوذ بالله من الشيطان الرجيم الذين كفروا وصدوا عن سبيل الله أضل أعمالهم') === '47:1', place('hafs', 'أعوذ بالله من الشيطان الرجيم الذين كفروا وصدوا عن سبيل الله أضل أعمالهم'));
check('Ar-Rahman\'s refrain: not placed', place('warsh', 'فبأي آلاء ربكما تكذبان') === '', place('warsh', 'فبأي آلاء ربكما تكذبان'));
check('«إن الله على كل شيء قدير»: not placed', place('warsh', 'إن الله على كل شيء قدير') === '', place('warsh', 'إن الله على كل شيء قدير'));
check('«ويقولون متى هذا الوعد إن كنتم صادقين» (six places): not placed', place('warsh', 'ويقولون متى هذا الوعد إن كنتم صادقين') === '', place('warsh', 'ويقولون متى هذا الوعد إن كنتم صادقين'));
check('«قالوا لا ضير إنا إلى ربنا منقلبون» (26:50, with 7:125 «قالوا إنا إلى ربنا منقلبون»): 26:50', place('warsh', 'قالوا لا ضير إنا إلى ربنا منقلبون') === '26:50', place('warsh', 'قالوا لا ضير إنا إلى ربنا منقلبون'));

// ── the session: 12-05 03:30, Hafs, nothing opened, 47:1 heard in pieces ──
{
  const events: string[] = [], you: { text: string; done: boolean; words?: YouWord[] }[] = [];
  const ev: any = new Proxy(
    { onEvent: (e: string) => events.push(e), onYou: (text: string, done: boolean, _m: unknown, words?: YouWord[]) => you.push({ text, done, words }) },
    { get: (t: any, k) => t[k] ?? (() => {}) },
  );
  const s: any = new RecitationSession({ mushaf: M.hafs } as any, ev);
  s.ws = { readyState: 1, send: () => {} };
  s.ready = true;
  for (const f of ['startTurnAudio', 'reopen', 'extendReference', 'prefetchFath', 'play', 'playFath']) s[f] = () => {};
  s.connectedAt = Date.now();
  s.tracker = new PositionTracker();
  const hear = (text: string) => s.handle({ serverContent: { inputTranscription: { text } } });
  for (const piece of ['الذين كفروا ', 'وصدوا عن ', 'سبيل الله ', 'أضل ', 'أعمالهم ']) hear(piece);
  const placed = events.find((e) => e.startsWith('placed'));
  check('47:1 heard in pieces: placed at 47:1 before the next ayah', placed === 'placed 47:1', { placed, events: events.slice(-4) });
  const last = you.at(-1);
  const line = (last?.words ?? []).map((w) => (w.ok ? '' : '✗') + n(w.t)).join(' ');
  check('…and its line is the whole ayah, every word followed, «الذين كفروا وصدوا» first', /^الذين كفروا وصدوا عن سبيل الله اضل اعمالهم/.test(line) && (last?.words ?? []).filter((w) => /[ء-ي]/.test(w.t)).every((w) => w.ok), line);
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
