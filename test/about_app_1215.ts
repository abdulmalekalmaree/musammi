// «عن التطبيق» (prompt.ts aboutApp) in step with the 11-28 → 12-06 deploys (P6, 2026-12-15): the Quran-only writing is
// the default and writes no mistake (owner 11-28, 12-05); the orb no longer greys on a word not followed (fb075d0); the
// recording plays and the ayah shows only on his request (facea15, bdd7675, W19); his «أعد» alone plays again what he
// just heard (1821e49); «لم أحدّد موضعك بعد» on the talk screen until placed (W15).
import { systemInstruction } from '../client/src/live/prompt';
import { riwayaOf } from '../client/src/live/riwayat';

let failed = 0;
const check = (what: string, ok: boolean) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${what}`);
  failed += +!ok;
};
const about = (m?: 'mushaf') => systemInstruction(riwayaOf('warsh'), m).split('## عن التطبيق')[1] ?? '';
const talk = about(), page = about('mushaf');

check('talk: the default writing is «القرآن وحده», with «كتابة الحوار» in the settings for the conversation (lean 12-16)', talk.includes('الكتابة الافتراضية «القرآن وحده»') && talk.includes('وبـ«كتابة الحوار» في الإعدادات (زرّ الإعدادات أعلى الشاشة)'));
check('page: dim words on the hidden page only with «كتابة الحوار» (settings, lean 12-16)', page.includes('إذا اخترتُ «كتابة الحوار» في الإعدادات'));
for (const [n, a] of [['talk', talk], ['page', page]] as const) {
  check(`${n}: the orb no longer greys on a word not followed`, !a.includes('رمادية إذا لم تُتابع كلمة') && a.includes('لا تغيّر لونها: ليست خطأً'));
  check(`${n}: play_recitation / show_ayah only on his request`, a.includes('إلا إذا طلبتُ ذلك بكلامي'));
  check(`${n}: his «أعد» alone plays again what he heard`, a.includes('إذا قلتُ «أعد» أو «كرّر» وحدها أعاد التطبيق'));
}
check('talk only: «لم أحدّد موضعك بعد»', talk.includes('لم أحدّد موضعك بعد') && !page.includes('لم أحدّد موضعك بعد'));
// the owner's fixed wording is untouched: «أعِد» the only correction word, never «راجع» as one
check('the correction rules still name «أعِد» alone', systemInstruction(riwayaOf('warsh')).includes('«أعِد»') && !/قل «راجع»/.test(systemInstruction(riwayaOf('warsh'))));
process.exit(failed ? 1 : 0);
