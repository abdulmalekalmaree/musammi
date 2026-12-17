// Where the last session stopped is where he READ last (S3 point 4, sessions 12-09 → 12-14): «عند أي آية وقفت آخر
// مرة؟» got 40:26, then 40:16 (12-10 23:02; he had reached 40:35), and «النساء، الآية الأولى» (12-13 13:44): past_sessions
// gave the places sessions OPENED (phantom pages included), and the saved place (PLACE_KEY) was overwritten at every stop
// by the tracker's place, an opened page with nothing read in it too. Now:
//  - session.stopPlace(): where he is if he read since the last open_mushaf, else where he last read in the session,
//    undefined when he read nothing (App keeps the place saved before), null in an exam (as place());
//  - past_sessions starts with that saved place in the ayah's words (utils/history.ts savedStop), and a session's
//    opened places are named only when it read nothing, as «not where he stopped»;
//  - R7's last_read fallback (unreadPlay, deps.saved = lastPlace(Infinity)) reads that same saved place.
// Build: client/node_modules/.bin/esbuild test/stop_place_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/stop.mjs
// Run:   node /tmp/hw/stop.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { PositionTracker, rangeFrom } from '../client/src/live/reference';
import { unreadPlay } from '../client/src/live/requests';
import { pastSessionsText, readRuns, savedStop, stopText } from '../client/src/utils/history';
import { normalizeTranscript as n } from '../client/src/utils/arabic';
(globalThis as any).WebSocket = { OPEN: 1 };
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/surahs.json', 'utf8'));
const ayahCount = (s: number) => surahs.find((x) => x.no === s)?.ayah_count ?? 0;
const o = { key: 'warsh', quran, name: (s: number) => surahs.find((x) => x.no === s)?.name_ar ?? String(s) };
const bare = (x: string) => x.replace(/[ً-ْٰ۟-ۭ]/g, '');
const idOf = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a).id;
const words = (s: number, a: number) => n(quran.find((x) => x.s === s && x.a === a).c).split(' ').filter(Boolean);
let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};

function session(s: number, a: number) {
  const events: string[] = [], sent: any[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : () => {}) });
  const x: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs, diffs: {} }, fromHafs: async () => null } as any, ev);
  x.ws = { readyState: 1, send: (m: string) => sent.push(JSON.parse(m)) };
  x.ready = true;
  for (const k of ['startTurnAudio', 'reopen', 'extendReference', 'prefetchFath', 'play']) x[k] = () => {};
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, s, a), false, {});
  x.tracker = t;
  const hear = (text: string) => {
    x.handle({ serverContent: { inputTranscription: { text } } });
    x.finishYou();
  };
  const open = async (surah: number, ayah: number) => {
    sent.length = 0;
    x.handle({ toolCall: { functionCalls: [{ id: '1', name: 'open_mushaf', args: { surah, ayah, announced: true } }] } });
    for (let i = 0; i < 50 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { x, hear, open, events };
}

// 12-10 23:02: he read 40:30–33, then a page opened on a misheard phrase (2:15), then the session ended
let r = session(40, 30);
for (let a = 30; a <= 33; a++) r.hear(words(40, a).join(' ') + ' ');
const before = r.x.place();
await r.open(2, 15);
const p1 = r.x.stopPlace();
check('read 40:30–33, then a phantom page 2:15: the stop kept is 40 (run 30–33), not 2:15', p1?.s === 40 && p1.a >= 33 && p1.read?.to === 33 && r.x.place()?.s === 2, { stop: p1, place: r.x.place(), before });
// …and if he reads on the newly opened page, that is where he stopped
r = session(40, 30);
for (let a = 30; a <= 31; a++) r.hear(words(40, a).join(' ') + ' ');
await r.open(41, 1);
r.hear(words(41, 1).join(' ') + ' ' + words(41, 2).join(' ') + ' ');
r.hear(words(41, 3).join(' ') + ' ');
const p2 = r.x.stopPlace();
check('…read on at a page opened after it (41:1–3): the stop is there', p2?.s === 41 && p2.a >= 3, p2);
// 12-13 13:44-like: a session that only opened a page and read nothing keeps the place saved before
r = session(4, 1);
await r.open(4, 1);
check('a session that opened 4:1 and read nothing: no stop to save (the one before stays)', r.x.stopPlace() === undefined, r.x.stopPlace());
r.x.exam = { key: 'x' };
check('in an exam: null, as place()', r.x.stopPlace() === null);

// past_sessions: the saved place first, in the ayah's words; opened places only for a session that read nothing
const saved = { riwaya: 'warsh', s: 40, a: 36, w: 0 }; // he finished 40:35
const st = savedStop(saved, o)!;
check('savedStop w 0: the last word of the ayah before (40:35)', st.id === idOf(40, 35) && st.w === quran.find((x) => x.id === idOf(40, 35)).t.split(' ').filter((w: string) => /[ء-يٱ-ۓ]/.test(w)).length - 1, st);
check('savedStop w 3: the third word of that ayah', JSON.stringify(savedStop({ s: 40, a: 35, w: 3 }, o)) === JSON.stringify({ id: idOf(40, 35), w: 2 }));
check('savedStop of another riwaya: none', savedStop({ riwaya: 'hafs', s: 40, a: 35, w: 3 }, o) === undefined);
const phantom = { at: Date.UTC(2026, 11, 13, 13, 44), end: Date.UTC(2026, 11, 13, 13, 45), riwaya: 'warsh', where: [{ s: 4, a: 1 }], lines: [{ who: 'you' as const, text: '…', words: [{ t: 'w', ok: false, at: idOf(4, 1) * 1000 }, { t: 'w', ok: false, at: idOf(4, 1) * 1000 + 1 }, { t: 'w', ok: false, at: idOf(4, 1) * 1000 + 2 }] }] };
const real = { at: Date.UTC(2026, 11, 10, 23, 2), end: Date.UTC(2026, 11, 10, 23, 5), riwaya: 'warsh', where: [{ s: 40, a: 16 }, { s: 2, a: 15 }],
  lines: [30, 31, 32, 33, 34, 35].map((a) => ({ who: 'you' as const, text: '…', words: words(40, a).map((_, k) => ({ t: 'w', ok: true, at: idOf(40, a) * 1000 + k })) })) };
const past = bare(pastSessionsText([phantom, real], o, saved));
check('past_sessions opens with the app\'s saved stop: «…» (غافر، الآية 35)', /^آخر موضع وقف عنده \(سجل التطبيق/.test(past) && /سورة غافر، الآية 35، آخرها/.test(past), past.slice(0, 220));
check('…the phantom session\'s 4:1 is named only as «opened, not where he stopped»', /مواضع فتحت فقط \(ليست موضع وقوفه\): سورة النساء من الآية 1/.test(past) && !/## [^\n]*النساء/.test(past), past.split('\n').filter((l) => l.includes('النساء')));
check('…and the real session\'s opened 40:16 / 2:15 are not given as places at all', !/من الآية 16/.test(past) && !/البقرة/.test(past), '');
check('words shown in doubt (not followed) make no run', readRuns(phantom.lines).length === 0);
check('stopText of the saved stop names 40:35', /الآية 35/.test(bare(stopText(st, o))));

// R7's last_read fallback reads the same saved place (App: saved: lastPlace(Infinity), PLACE_KEY, written from stopPlace)
check('unreadPlay «اقرأ» from the saved stop (40:36 w0): 40:35', JSON.stringify(unreadPlay('اقرأ', null, saved, ayahCount)) === JSON.stringify({ s: 40, from: 35, to: 35, why: 'saved' }), unreadPlay('اقرأ', null, saved, ayahCount));
const app = readFileSync('client/src/App.tsx', 'utf8');
check('App.stop() saves stopPlace() and keeps the place before when it is undefined', /const place = session\.current\?\.stopPlace\(\);/.test(app) && /place !== undefined\) store\.set\(PLACE_KEY/.test(app) && !/function stop\(\)[\s\S]{0,400}session\.current\?\.place\(\)/.test(app));
check('App: past_sessions and last_read (saved) both read lastPlace(Infinity), i.e. PLACE_KEY', /historyOpts\(mushaf\), lastPlace\(Infinity\)\)/.test(app) && /saved: lastPlace\(Infinity\)/.test(app));
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
