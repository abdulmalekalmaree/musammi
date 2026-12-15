// The owner's UI leans of 2026-12-16 (archive/campaign-2026-12-16/decisions12.txt, plan P1-ui-leans.md), checked on the
// code's text where the behaviour is drawn by React (the screens themselves: scripts/screens, W-UI16.md).
// 1. a-writing: «الحوار» left the talk screen's bar for the settings' «كتابة الحوار» (the header's gear); «القرآن وحده»
//    stays the default, under the same saved key.
// 3. d-ayah-menu: a tap on an ayah's number in the talk screen's writing opens the page's ayah menu, every riwaya;
//    outside Warsh without «أقرأ من هنا», «المتشابهات», «علامة» and the page number; in Warsh those two go to the page.
// (2. e-autostart is in test/auto_start.ts §7.)
import { readFileSync } from 'node:fs';
import { wordSpan } from '../client/src/flow';
import { ayahFacts, ayahCopy, factsLine } from '../client/src/mushaf/facts';
import { gridCols } from '../client/src/mushaf/AyahMenu';

let failed = 0;
const check = (what: string, ok: boolean, got?: unknown) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${what}${ok || got === undefined ? '' : ` (got ${JSON.stringify(got)})`}`);
  failed += +!ok;
};
const app = readFileSync('client/src/App.tsx', 'utf8');
const sheet = readFileSync('client/src/mushaf/SettingsSheet.tsx', 'utf8');
const page = readFileSync('client/src/mushaf/MushafScreen.tsx', 'utf8');

{
  console.log('## 1. a-writing: «كتابة الحوار» in the settings');
  const bar = app.slice(app.indexOf('<footer className="bottom">'), app.indexOf('</footer>')).replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  check('the talk bar no longer has the «الحوار / القرآن وحده» button', bar.length > 0 && !bar.includes("'الحوار'") && !bar.includes('القرآن وحده') && !/setQuranOnly/.test(bar));
  check('the bar keeps أ− / إخفاء الكتابة / أ+ / إنهاء', ['تصغير الخط', 'إخفاء الكتابة', 'تكبير الخط', 'إنهاء'].every((x) => bar.includes(x)));
  check("the default is still «القرآن وحده» (the key's 'off' alone writes the conversation)", app.includes("useState(() => store.get(QURAN_ONLY_KEY) !== 'off')"));
  check('the switch saves under the same key: on → off', /store\.set\(QURAN_ONLY_KEY, on \? 'off' : 'on'\);\s*setQuranOnly\(!on\)/.test(app));
  const header = app.slice(app.indexOf('<header className="top">'), app.indexOf('</header>'));
  check('a gear in the talk header opens the settings', /onClick=\{\(\) => setShowSettings\(true\)\} aria-label="الإعدادات"/.test(header) && header.includes('<Settings'));
  check('the talk screen renders the shared SettingsSheet with its own heading first', /<SettingsSheet\s+talk\s+talkWriting=\{!quranOnly\}\s+onTalkWriting=\{chooseTalkWriting\}/.test(app));
  check('the sheet has the «كتابة الحوار» switch under «شاشة الكلام»', sheet.includes('<h3>شاشة الكلام</h3>') && /label="كتابة الحوار \(كلامك وكلام الشيخ\)"[\s\S]{0,300}on=\{p\.talkWriting\}\s+onToggle=\{p\.onTalkWriting\}/.test(sheet));
  check('the page passes the same switch (the dim words of the hidden page follow it)', /talkWriting=\{controls\.talkWriting\}\s+onTalkWriting=\{controls\.onTalkWriting\}/.test(page) && /talkWriting: !quranOnly,\s+onTalkWriting: chooseTalkWriting/.test(app));
  check('the page settings from the talk screen go the voice path (setPagePref → pageSet)', /onRepeat=\{\(n\) => setPagePref\('repeat'/.test(app) && /name === 'repeat'\) return setPagePref\(name, value\)/.test(app));
  check('salat closes the settings sheet (it is drawn over the veil)', /if \(on\) \{\s*closeTranslation\(\);[^\n]*\n\s*setShowSettings\(false\)/.test(app));
}

{
  console.log('\n## 3. d-ayah-menu: the ayah menu on the talk screen\'s numbers');
  // the writing: a number word is a button carrying its ayah id; other words are as before
  const num = wordSpan({ t: '١١٠', ok: true, at: 1708999 }, 'k') as any;
  const btn = [num.props.children].flat().find((c: any) => c?.type === 'button');
  check('a number word renders a button with data-ayah = its ayah id', !!btn && btn.props['data-ayah'] === 1708 && btn.props.className === 'ayah-num' && btn.props.children === '١١٠', btn?.props);
  const word = wordSpan({ t: 'حتى', ok: true, at: 1708000 }, 'w') as any;
  check('a word is the same span as before (no button)', word.type === 'span' && word.props.className === 'bright' && JSON.stringify(word.props.children) === JSON.stringify(['حتى', ' ']), word.props);
  const dim = wordSpan({ t: 'إذا', ok: false, at: 1708001 }, 'd') as any;
  check('a doubtful word stays dim', dim.props.className === 'dim');
  const noPlace = wordSpan({ t: '١١٠', ok: true }, 'n') as any;
  check('a number with no place (none known yet) is plain text', noPlace.type === 'span' && ![noPlace.props.children].flat().some((c: any) => c?.type === 'button'));

  // the facts line: outside Warsh no page, and no hizb (no athman)
  const x = { id: 4610, s: 47, a: 2, j: 26, p: 508, t: 'وَالَّذِينَ آمَنُوا ٢' } as any;
  const surahs = [{ no: 47, name_ar: 'محمد', ayah_count: 38 }] as any;
  const hafs = ayahFacts(x, surahs, [], null);
  check('outside Warsh the facts line is «الجزء N» alone', factsLine(hafs) === 'الجزء 26' && hafs.page === undefined, factsLine(hafs));
  check('in Warsh (no page given) the data\'s page is kept', ayahFacts(x, surahs, [], undefined).page === 508 && factsLine(ayahFacts(x, surahs, [])).startsWith('الصفحة 508'));
  check('the copy names the riwaya of the screen', ayahCopy(x, surahs, 'حفص عن عاصم من طريق الشاطبية').endsWith('(رواية حفص عن عاصم من طريق الشاطبية)') && ayahCopy(x, surahs).endsWith('(رواية ورش عن نافع)'));
  check('7 actions (outside Warsh, with share): 4 + 3', gridCols(7) === 4);
  check('6 actions (outside Warsh, no share): 3 + 3', gridCols(6) === 3);

  // App: one delegated listener; the page's entries only in Warsh; the menu closes in salat; the orb stops idle playback
  check('one onClick on the writing, none per word', /<div className="captions" ref=\{captions\} aria-live="polite" onClick=\{onWritingTap\}>/.test(app) && !/ayah-num[^\n]*onClick/.test(readFileSync('client/src/flow.tsx', 'utf8')));
  check('a number whose text is not the ayah\'s in the riwaya now (written before a switch): no menu', /if \(x && String\(x\.a\) === shown\) setAyahMenu/.test(app));
  check('«أقرأ من هنا», «علامة», «المتشابهات» only in Warsh', /onReadFrom=\{warsh \? \(\) => readFromTalk\(x, d\) : undefined\}/.test(app) && /onBookmark=\{warsh \? \(\) => bookmarkTalk\(x\) : undefined\}/.test(app) && /loadSimilar=\{warsh \? /.test(app));
  check('the page number and the athman only in Warsh', app.includes('facts={ayahFacts(x, d.surahs, warsh ? d.athman : [], warsh ? x.p : null)}'));
  check('«أقرأ من هنا» refused (exam, recording): said, no screen switch', /if \(!session\.current\.openAt\(x\.id, x\.p, 'chosen'\)\) return tellTalk\(REFUSED_PLACE\);/.test(app));
  check('«أقرأ من هنا» / a similar ayah: to the page at that page, the session\'s place does not move it back', /function toPage\(p: number\) \{\s*setPage\(p\);\s*landing\.current = p;\s*switchScreen\(true, 'button'\);/.test(app) && /if \(landing\.current !== null\) \{\s*setPage\(landing\.current\);/.test(app));
  check('a similar ayah is pointed on the page, as picked there (MushafScreen pointAt → goAyah)', /pointAt=\{pointAt\}/.test(app) && /goAyah\(p\.pointAt\.id\)/.test(page));
  check('«استمع» in the riwaya on the screen, its own reciters (the saved one is Warsh\'s)', app.includes("listenFrom(x, onward, onward ? 1 : repeat, d.key)") && app.includes("key === 'warsh' ? loadOptions().reciter : undefined"));
  check('salat closes the menu; no menu opens in salat', /setAyahMenu\(null\); \/\/ nor the talk screen's ayah menu/.test(app) && /if \(!b \|\| \(praying && active\)\) return;/.test(app));
  check('the talk orb stops a recording played with no session too', /onClick=\{mushaf \? stopPlaying : active \? stop : \(\) => start\(\)\}/.test(app));
  const menu = readFileSync('client/src/mushaf/AyahMenu.tsx', 'utf8');
  check('AyahMenu draws «أقرأ من هنا», «المتشابهات», «علامة» only when given', /p\.onReadFrom && <button key="read"/.test(menu) && /p\.loadSimilar && <button key="similar"/.test(menu) && /p\.onBookmark && <button key="mark"/.test(menu));
}

process.exit(failed ? 1 : 0);
