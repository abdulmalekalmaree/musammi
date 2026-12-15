// The owner's UI leans of 2026-12-16 (archive/campaign-2026-12-16/decisions12.txt, plan P1-ui-leans.md), checked on the
// code's text where the behaviour is drawn by React (the screens themselves: scripts/screens, W-UI16.md).
// 1. a-writing: «الحوار» left the talk screen's bar for the settings' «كتابة الحوار» (the header's gear); «القرآن وحده»
//    stays the default, under the same saved key.
import { readFileSync } from 'node:fs';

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

process.exit(failed ? 1 : 0);
