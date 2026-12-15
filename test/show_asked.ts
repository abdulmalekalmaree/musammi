// show_ayah runs only when he asks to see an ayah (requests.ts askedToSee). 12-05 03:21: he recited 4:166 and the
// model put its card on the screen 13 s in, unasked.
// Build: client/node_modules/.bin/esbuild test/show_asked.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/show_asked.mjs
// Run:   node /tmp/hw/show_asked.mjs   (exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { askedToSee } from '../client/src/live/requests';
import { systemInstruction } from '../client/src/live/prompt';
import { riwayaOf } from '../client/src/live/riwayat';

const cases: [string, boolean][] = [
  ['أرني الآية', true],
  ['أين هي؟', true],
  ['وريني الآية عافاك', true],
  ['فين هي هاد الآية؟', true],
  ['أظهر الكتابة', true],
  // 12-08 12:31:18 139-149 s (S2 §2.1): he asked for the rest of the ayah in writing on the talk screen; the session was
  // frozen then (the fath clip's tap, bf866f7), his words never sent. The app lets these through; the prompt maps them.
  ['أظهر الآية', true],
  ['أظهر بقية الآية', true],
  ['أظهر لي بقية الآية', true],
  ['اعرضها لي من فضلك', true],
  ['افتح لي المصحف', true],
  ['لكن الله يشهد بما أنزل إليك.', false],
  ['أنزله بعلمه والملائكة', false],
  ['وأرنا مناسكنا وتب علينا', false],
  ['ثم نقول للذين أشركوا أين شركاؤكم', false],
  ['خذ العفو وأمر بالعرف وأعرض عن الجاهلين', false],
  ['واكتب لنا في هذه الدنيا حسنة', false],
  ['إني أرى ما لا ترون', false],
  ['', false],
  // W5 12-05: «أرني» is the Quran's (2:260, 7:143), and phrasings the first version missed
  ['قال رب أرني كيف تحيي الموتى', false],
  ['رب أرني أنظر إليك', false],
  ['رب أرني', false],
  ['أرني', false],
  ['أرني الصفحة من فضلك', true],
  ['أرنيها', true],
  ['أين أنا؟', true],
  ['أين وصلت؟', true],
  ['فين وصلت', true],
  ['وري ليا الآية', true],
  ['بغيت نشوف الآية', true],
  ['اعرض الآية', true],
  ['اعرض لي الصفحة', true],
  ['اكتب الآية', true],
  ['أريد أن أرى الآية', true],
  ['أريد رؤية الآية', true],
  ['طلع ليا الآية', true],
  ['عطيني الآية', true],
  ['أعطني الآية', true],
  ['ما ووري عنهما من سوآتهما', false],
  ['في أي صورة ما شاء ركبك', false],
  ['أين ما كنتم تعبدون', false],
  ['افتح', false],
  // Codex 12-05 on bdd7675: negations, and two phrasings missed
  ['ما بغيتش نشوف الآية', false],
  ['لا أريد أن أرى الآية', false],
  ['أغلق المصحف', false],
  ['خبي الكتابة عافاك', false],
  ['ما تورينيش الآية', false],
  ['اعرض لي الآية', true],
  ['كتب ليا هاد الآية', true],
  ['اكتب هذه الآية', true],
];
let fails = 0;
for (const [said, want] of cases) {
  const got = askedToSee(said);
  if (got !== want) fails++;
  console.log(`${got === want ? 'PASS' : 'FAIL'}  «${said}» → ${got}`);
}
// No ayah of any riwaya, alone or with the next one, reads as a request (reciting it must not show the card). The
// plain text (c) and the printed text (t, as the transcript may keep its alifs and hamzas) both.
for (const r of ['warsh', 'qaloon', 'hafs', 'shouba', 'bazzi', 'qumbul', 'doori', 'soosi']) {
  const q: { s: number; a: number; t: string; c?: string }[] = JSON.parse(readFileSync(`client/public/riwayat/${r}/quran.json`, 'utf8'));
  for (let i = 0; i < q.length; i++) {
    const next = q[i + 1]?.s === q[i].s ? q[i + 1] : undefined;
    for (const text of [q[i].c ?? '', q[i].t, `${q[i].c ?? ''} ${next?.c ?? ''}`, `${q[i].t} ${next?.t ?? ''}`]) {
      if (askedToSee(text)) { fails++; console.log(`FAIL  ${r} ${q[i].s}:${q[i].a} reads as a request: «${text.slice(0, 120)}»`); break; }
    }
  }
}
// the prompt sends «أظهر (بقية) الآية» to show_ayah of the current ayah, as «أرني الآية» (talk screen; and the mushaf page)
{
  const talk = systemInstruction(riwayaOf('warsh')), page = systemInstruction(riwayaOf('warsh'), 'mushaf');
  const ok = /«أظهر بقية الآية» → استدعِ show_ayah بالآية الحالية/.test(talk) && /«أظهر الآية» → استدعِ show_ayah بها/.test(page);
  console.log(`${ok ? 'PASS' : 'FAIL'}  the prompt maps «أظهر الآية» / «أظهر بقية الآية» to show_ayah`);
  if (!ok) fails++;
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
