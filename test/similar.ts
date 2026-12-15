// «اقرأ لي الآية التي تشبهها في سورة طه»: the ayah of another surah that answers the one he is at, from the mushaf's
// own words (client/src/live/similar.ts), and the request read from his words (requests.ts: similar, «ليس التي بعدها»).
// The three sessions of 2026-11-09 23:09–23:10: the model named Taha 72, 73, 71 (Hafs's count on a Warsh mushaf).
// Build: client/node_modules/.bin/esbuild test/similar.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/similar.mjs
// Run:   node /tmp/hw/similar.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { similarAyah } from '../client/src/live/similar';
import { asked, askedRange } from '../client/src/live/requests';
import { normalizeTranscript as n } from '../client/src/utils/arabic';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
const load = (k: string): any[] => JSON.parse(readFileSync(`client/public/riwayat/${k}/quran.json`, 'utf8'));
const warsh = load('warsh'), hafs = load('hafs');
const by = (q: any[], s: number, starts: string) => q.find((x) => x.s === s && n(x.c || x.t).startsWith(n(starts)));
const tell = (r: ReturnType<typeof similarAyah>) => r && { s: r.ayah.s, a: r.ayah.a, by: r.by, c: String(r.ayah.c).slice(0, 30) };

// the Musa passage of al-Shuʿaraʾ against Taha, in each mushaf's own count (the ayat found by their words, not numbers)
for (const [name, q] of [['warsh', warsh], ['hafs', hafs]] as [string, any[]][]) {
  const pairs: [string, string, string][] = [
    ['قالوا لا ضير', 'قالوا لن نوثرك', 'by its place between the twins of the ayat around it'],
    ['انا نطمع ان يغفر لنا', 'انا ءامنا بربنا ليغفر', 'by its words'],
    // (Warsh counts «لأقطعن…» as an ayah of its own, 26:49; in Hafs it is the end of the ayah before)
    ...(name === 'warsh' ? [['لاقطعن ايديكم وارجلكم', 'قال ءاامنتم له', 'a short ayah inside a long one'] as [string, string, string]] : []),
    ['واوحينا اليا موسيا ان اسر', 'ولقد اوحينا اليا موسيا ان اسر', 'by its words'],
  ];
  for (const [from, to, why] of pairs) {
    const src = by(q, 26, from) ?? by(q, 26, from.replace('اليا', 'الي').replace('موسيا', 'موسي'));
    const want = by(q, 20, to) ?? by(q, 20, to.replace('ءاامنتم', 'ءامنتم').replace('اليا', 'الي').replace('موسيا', 'موسي').replace('نوثرك', 'نؤثرك'));
    const r = src && similarAyah(q, src, 20);
    check(`${name}: 26:${src?.a} «${from}» → Taha ${want?.a} (${why})`, !!src && !!want && r?.ayah.id === want.id, tell(r ?? null));
  }
}
// Warsh's numbers, as the app played them wrong on 11-09: 26:50 answers Taha 71 (the model said 72, then 73)
let r = similarAyah(warsh, warsh.find((x) => x.s === 26 && x.a === 50), 20);
check('warsh 26:50 → 20:71', r?.ayah.s === 20 && r.ayah.a === 71 && r.by === 'place', tell(r));
r = similarAyah(warsh, warsh.find((x) => x.s === 26 && x.a === 51), 20);
check('warsh 26:51 → 20:72', r?.ayah.s === 20 && r.ayah.a === 72 && r.by === 'words', tell(r));
// no surah named: the twin anywhere else, by its words only
r = similarAyah(warsh, by(warsh, 2, 'اولائك عليا هدي من ربهم'));
check('2:4 «أولئك على هدى من ربهم…» → 31:4 (no surah named)', r?.ayah.s === 31 && r.by === 'words', tell(r));
r = similarAyah(warsh, warsh.find((x) => x.s === 26 && x.a === 50));
check('26:50 with no surah named → al-Aʿraf «قالوا إنا إلى ربنا منقلبون» (by its words)', r?.ayah.s === 7 && r.by === 'words', tell(r));
r = similarAyah(warsh, warsh.find((x) => x.s === 112 && x.a === 1), 20);
check('an ayah with no counterpart in the surah named → null', r === null, tell(r));
// A'raf: «فألقى موسى عصاه فإذا هي تلقف ما يأفكون» (26:44) ↔ 7:117 «…أن ألق عصاك فإذا هي تلقف ما يأفكون»
r = similarAyah(warsh, by(warsh, 26, 'فالقيا موسيا عصاه'), 7);
check('26:44 → al-Aʿraf «…فإذا هي تلقف ما يأفكون»', !!r && r.ayah.s === 7 && n(r.ayah.c).includes('تلقف ما يافكون'), tell(r));

// the request in his words
const a1 = asked('اقرأ لي الآية التي تشبهها في سورة طه، وليس التي بعدها.');
check('«…التي تشبهها في سورة طه، وليس التي بعدها»: similar, and no «next»', a1.similar === true && !a1.next, a1);
check('«اقرأ الآيات التي تشبهها في سورة طه»: similar', asked('اقرأ الآيات التي تشبهها في سورة طه').similar === true, {});
check('«نظيرتها في الأعراف»: similar', asked('أسمعني نظيرتها في الأعراف').similar === true, {});
check('«اقرأ التي بعدها»: next, not similar', asked('اقرأ التي بعدها').next === true && !asked('اقرأ التي بعدها').similar, {});
check('«لا، ليست التالية»: no next', !asked('لا، ليست التالية').next, asked('لا، ليست التالية'));
check('«التي قبلها»: prev', asked('اقرأ التي قبلها').prev === true, asked('اقرأ التي قبلها'));
const count = () => 135;
let f = askedRange({ surah: 20, from_ayah: 73 }, asked('اقرأ لي التي قبلها'), { s: 20, from: 72, to: 72 }, count);
check('«التي قبلها» after Taha 72 → 71, whatever number the model passed', f.args.from_ayah === 71 && f.args.to_ayah === 71, f);
f = askedRange({ surah: 20, from_ayah: 73 }, asked('وليس التي بعدها'), { s: 20, from: 72, to: 72 }, count);
check('«وليس التي بعدها» does not play the next one', f.args.from_ayah === 73 && !f.fixed.length, f);
// V1 #24 (12-10 16:18 at 225 s): «اقرأ الآية التالية.» with nothing played, he near 40:35: the model passed 40:46
const c85 = () => 85;
f = askedRange({ surah: 40, from_ayah: 46, to_ayah: 46 }, asked('اقرأ الآية التالية.'), null, c85, 40, { s: 40, a: 36 });
check('«التالية», nothing played: the ayah after his place (40:36), not the model\'s 46', f.args.surah === 40 && f.args.from_ayah === 36 && f.args.to_ayah === 36, f);
f = askedRange({ surah: 26, from_ayah: 71, to_ayah: 71 }, asked('الآية التالية'), null, c85, 26, { s: 26, a: 70 });
check('the model\'s pick a step from it stays (replay s1241f: 71 at the head of 26:70)', f.args.from_ayah === 71 && !f.fixed.length, f);
f = askedRange({ surah: 40 }, asked('اقرأ الآيتين التاليتين'), null, c85, 40, { s: 40, a: 36 });
check('«الآيتين التاليتين»: 36–37 (it played 1–2 before)', f.args.from_ayah === 36 && f.args.to_ayah === 37, f);
f = askedRange({ surah: 40, from_ayah: 46 }, asked('اقرأ ثلاث آيات التالية'), null, c85, 40, { s: 40, a: 36 });
check('«ثلاث آيات التالية»: 36–38', f.args.from_ayah === 36 && f.args.to_ayah === 38, f);
f = askedRange({ surah: 40, from_ayah: 46 }, asked('اقرأ الآية التالية'), { s: 40, from: 45, to: 45 }, c85, 40, { s: 40, a: 36 });
check('after a playback «التالية» still goes on from it (46)', f.args.from_ayah === 46 && f.args.to_ayah === 46, f);
f = askedRange({ surah: 18, from_ayah: 10 }, asked('اقرأ الآية التالية من سورة الكهف'), null, c85, 40, { s: 40, a: 36 });
check('another surah named: the model\'s place', f.args.surah === 18 && f.args.from_ayah === 10, f);
f = askedRange({ surah: 40, from_ayah: 46 }, asked('اقرأ الآية التالية'), null, c85, 40);
check('nothing read, nothing played: the model\'s place', f.args.from_ayah === 46, f);
f = askedRange({ surah: 40 }, asked('التالية'), null, c85, 40, { s: 40, a: 86 });
check('he read the last ayah: nothing after it, left as it was', f.args.from_ayah === undefined, f);
console.log(fails ? `${fails} failing` : 'all ok');
process.exit(fails ? 1 : 0);
