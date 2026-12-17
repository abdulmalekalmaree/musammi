// V1 #16 (owner, recording 12-08 11:49: «مكان أن يقول «أَسْمَعُك»، قال «أُسْمِعُك»… أريد أن يكون ضبط الكلام بالعربية متقنا»):
// the teacher's set phrases are voweled in the prompt; V1 #1, #10, #12: the opening is answered by silence, «أين وقفتُ آخر
// مرة؟» by the words and the number, «ماذا قرأتُ اليوم؟» by session_review. Wording only: proven by ear in live runs.
import { systemInstruction, liveConfig } from '../client/src/live/prompt';
import { riwayaOf } from '../client/src/live/riwayat';

let failed = 0;
const check = (what: string, ok: boolean) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${what}`);
  failed += +!ok;
};
for (const m of [undefined, 'mushaf'] as const) {
  const p = systemInstruction(riwayaOf('warsh'), m), n = m ?? 'talk';
  check(`${n}: «بِسْمِ اللهِ، أَسْمَعُكَ» voweled, no bare «أسمعك» as a phrase to say`, p.includes('«بِسْمِ اللهِ، أَسْمَعُكَ»') && !p.includes('«بسم الله، أسمعك»'));
  check(`${n}: «تَفَضَّلْ، أَنَا مَعَكَ», «أَحْسَنْتَ، بَارَكَ اللهُ فِيكَ», «اِسْمَعْ مَا قُلْتَ»`, p.includes('«تَفَضَّلْ، أَنَا مَعَكَ»') && p.includes('«أَحْسَنْتَ، بَارَكَ اللهُ فِيكَ»') && p.includes('«اِسْمَعْ مَا قُلْتَ»'));
  check(`${n}: the talqin's «أُسْمِعُكَ الآيَةَ» keeps its own verb (I make you hear)`, p.includes('«أُسْمِعُكَ الآيَةَ بِصَوْتِ القَارِئِ'));
  check(`${n}: no echo and no invitation after his isti'adha or basmala`, p.includes('الاستعاذة والبسملة ليستا خطأ، ولا تردّ عليهما بشيء'));
  check(`${n}: «أين وقفتُ آخر مرة؟» → the words, then the surah and number`, p.includes('«أين وقفتُ آخر مرة؟» → استدعِ past_sessions، وأجبني بالكلمات التي وقفتُ عندها'));
  check(`${n}: «ماذا قرأتُ اليوم؟» → session_review`, p.includes('«ماذا قرأتُ اليوم؟» / «ماذا قرأتُ في هذه الحصة؟» → استدعِ session_review'));
  const tools = JSON.stringify(liveConfig('warsh', m));
  check(`${n}: session_review declares today's earlier sessions; past_sessions answers with the words and the number`, tools.includes('his earlier sessions today on this device') && tools.includes('the words where he stopped, as the record writes them'));
}
// «عن التطبيق» in step (standing rule)
const about = systemInstruction(riwayaOf('warsh')).split('## عن التطبيق')[1] ?? '';
check('«عن التطبيق»: today\'s earlier sessions in the review, and the last place in the ayah\'s words', about.includes('ومعها جلساتي السابقة اليوم على هذا الجهاز') && about.includes('بكلمات الآية التي وقفتُ عندها ورقمها'));
// RV 12-15 #9: no contradiction left after FC (the fath on the mushaf page when he asks, from the recording)
{
  const { readFileSync } = await import('node:fs');
  for (const m of [undefined, 'mushaf'] as const) {
    const tools = JSON.stringify(liveConfig('warsh', m));
    check(`RV#9 ${m ?? 'talk'}: set_option screen no longer says «there is never a fath» on the page`, !tools.includes('there is never a fath') && tools.includes('a fath there only when he asks'));
  }
  const skill = readFileSync('skills/warsh-hifz-listener.md', 'utf8');
  check('RV#9 skill: the page gives the fatḥ when asked, from the recording; none unasked; none on the page in prayer', !skill.includes('never a fatḥ, not even') && skill.includes('the fatḥ only when I ask') && skill.includes('no fatḥ on the page there'));
}
process.exit(failed ? 1 : 0);
