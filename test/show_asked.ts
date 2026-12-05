// show_ayah runs only when he asks to see an ayah (requests.ts askedToSee). 12-05 03:21: he recited 4:166 and the
// model put its card on the screen 13 s in, unasked.
// Build: client/node_modules/.bin/esbuild test/show_asked.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/show_asked.mjs
// Run:   node /tmp/hw/show_asked.mjs   (exit 1 on a failure)
import { askedToSee } from '../client/src/live/requests';

const cases: [string, boolean][] = [
  ['أرني الآية', true],
  ['أين هي؟', true],
  ['وريني الآية عافاك', true],
  ['فين هي هاد الآية؟', true],
  ['أظهر الكتابة', true],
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
];
let fails = 0;
for (const [said, want] of cases) {
  const got = askedToSee(said);
  if (got !== want) fails++;
  console.log(`${got === want ? 'PASS' : 'FAIL'}  «${said}» → ${got}`);
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
