// What a spoken request asks for (requests.ts): counts of ayat, of times, the steps of a lesson, «حفّظني», «التالية»,
// as Google's transcript writes them (Fusha and Moroccan Darija, number words and figures). Phrasings from the user's
// sessions (11-03 16:04/16:06, 11-04 15:20, 11-06 23:38, 11-08 23:04) and the campaign's requests test (2026-11-09).
// Build: client/node_modules/.bin/esbuild test/requests_parse.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/req_parse.mjs
// Run:   node /tmp/hw/req_parse.mjs   (exit 1 on a failure)
import { asked, type Asked } from '../client/src/live/requests';

let fails = 0;
const cases: [string, Asked][] = [
  ['احفظني ثلاث ايات ثلاث آيات من سورة الملك.', { ayat: 3, chunk: 3, talqin: true }],
  ['حفّظني ثلاثَ آياتٍ ثلاثَ آياتٍ من سورةِ المُلك', { ayat: 3, chunk: 3, talqin: true }],
  ['حفظني سورة الملك ثلاثة دالآيات ثلاثة دالآيات.', { ayat: 3, chunk: 3, talqin: true }],
  ['حفظني سورة الملك، تلاتة د الآيات تلاتة د الآيات', { ayat: 3, chunk: 3, talqin: true }],
  ['حسنا، أريد أن أحفظ سورة النور، وأريد أن تشغل لي ثلاثة آيات في كل مرة، فشغل لي الآن المقطع الأول، بارك الله فيك.', { ayat: 3, chunk: 3, talqin: true }],
  ['حفّظني سورةَ النَّبأ آيةً آية', { ayat: 1, chunk: 1, talqin: true }],
  ['أريدكم أن تحفظاني سورة الغاشية.', { talqin: true }],
  ['من فضلك، اعطني انت الاية وانا اتبعك.', { talqin: true }],
  ['أقرئني ثلاث آيات من أول سورة الملك خمس مرات', { ayat: 3, times: 5 }],
  ['قرا ليا ثلاثة دالآيات من الأول ديال سورة الملك خمسة د المرات.', { ayat: 3, times: 5 }],
  ['قرا ليا تلاتة د الآيات من اللول ديال سورة الملك خمسة د المرات', { ayat: 3, times: 5 }],
  ['شغل خمس آيات من أول سورة النبأ ثلاث مرات', { ayat: 5, times: 3 }],
  ['أسمعني الآية العاشرة من سورة الملك مرتين', { times: 2 }],
  ['عاود ليا الآية الأولى جوج مرات', { times: 2 }],
  ['اقرأ لي ثلاثة آيات من سورة الشعراء.', { ayat: 3 }],
  ['اتل ثلاث آيات من سورة الشعراء', { ayat: 3 }],
  ['اقرأ ثلاث آيات من هذه السورة.', { ayat: 3 }],
  ['شغل 3 آيات من سورة الفتح', { ayat: 3 }],
  ['شغل ٣ آيات من سورة الفتح ١٠ مرات', { ayat: 3, times: 10 }],
  ['شغل الآيات الثلاث الأولى من سورة الفتح', { ayat: 3 }],
  ['شغل آيتين من سورة الملك', { ayat: 2 }],
  ['شغل خمس عشرة آية من سورة البقرة', { ayat: 15 }],
  ['شغل الثلاث آيات التي بعدها.', { ayat: 3, next: true }],
  ['اقرأ لي سورة الملك من الآية الخامسة عشرة إلى الآية العشرين', {}],
  ['شغل ليا سورة النبأ من الآية عشرين حتى ل 25.', {}],
  ['السلام عليكم، شغل الآيات من الأولى إلى الثالثة من سورة الفتح.', {}],
  ['شغل الاية 57.', {}],
  ['التالية.', { next: true }],
  ['اللي من بعدها.', { next: true }],
  ['زيد ثلاثة خرين.', { next: true }],
  ['اقرأ لي من أول الصفحة.', { page: true }],
  ['قرا ليا الصفحة من الأول ديالها.', { page: true }],
  ['يكفي، جزاك الله خيراً.', { stop: true }],
  ['صافي باركة، الله يجازيك بخير', { stop: true }],
  ['الله يحفظك أ الشيخ', {}],
  ['حفظك الله، شغل سورة الملك', {}],
];
for (const [said, want] of cases) {
  const got = asked(said);
  const ok = JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(want).sort());
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  «${said}» → ${JSON.stringify(got)}${ok ? '' : '  want ' + JSON.stringify(want)}`);
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
