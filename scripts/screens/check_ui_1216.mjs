// Headless checks at phone size of the owner's UI leans of 2026-12-16 (test/ui_leans_1216.ts holds the code checks),
// on the real client built with the fake session (client/vite.screens.config.ts):
//   cd client && npx vite build -c vite.screens.config.ts --outDir /tmp/ui16-dist && npx vite preview -c vite.screens.config.ts --outDir /tmp/ui16-dist --port 4216 &
//   PW=/home/k/playwright-env/node_modules node scripts/screens/check_ui_1216.mjs OUTDIR SESSIONS_DIR [writing|autostart|menu ...]
// Prints OK/FAIL per check, saves a screenshot per step in OUTDIR, and fails on any console error.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(path.join(process.env.PW || '/home/k/playwright-env/node_modules', 'x.js'));
const { chromium } = require('playwright-core');
const [out, sessDir, ...only] = process.argv.slice(2);
const BASE = process.env.BASE || 'http://localhost:4216';
const CHROME = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`;
fs.mkdirSync(out, { recursive: true });
const sess = (f) => JSON.parse(fs.readFileSync(path.join(sessDir, f), 'utf8'));
const WARSH = sess('2026-12-05T03-21-21-673Z.json'); // warsh, a «أعِد», teacher lines
const WARSH2 = sess('2026-12-05T02-43-27-709Z.json'); // warsh, 12:110-111
const HAFS = sess('2026-12-05T03-30-37-823Z.json'); // hafs, 47:1-3

let failed = 0;
const check = (what, ok, got) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${what}${ok || got === undefined ? '' : ` (got ${JSON.stringify(got)})`}`);
  failed += +!ok;
};

const browser = await chromium.launch({ executablePath: CHROME });
const errors = [];

/** A phone-size page with localStorage set before the app loads. */
async function open({ width = 412, height = 915, store = {}, url = '/', standalone = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'ar' });
  const st = { hifz_warsh_access_key: 'screens-test', hifz_warsh_riwaya: 'warsh', hifz_warsh_history_synced: '1', ...store };
  await ctx.addInitScript(({ st, standalone }) => {
    if (!sessionStorage.getItem('__seeded')) {
      for (const [k, v] of Object.entries(st)) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
      sessionStorage.setItem('__seeded', '1');
    }
    if (standalone) {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : real(q));
    }
  }, { st, standalone });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(`${url}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
  await page.goto(BASE + url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  return page;
}

async function startSession(page) {
  await page.locator('.orb').first().click();
  await page.waitForFunction(() => window.__fake);
  await page.waitForTimeout(300);
}

async function play(page, s) {
  await page.evaluate((lines) => {
    const ev = window.__fake.ev;
    for (const l of lines) {
      if (l.who === 'teacher') ev.onTeacher(l.text, l.m);
      else {
        ev.onYou(l.text, false, undefined, l.words);
        ev.onYou(l.text, true, l.m, l.words);
      }
    }
  }, s.lines);
  await page.waitForTimeout(400);
}
const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`) });
const want = (x) => !only.length || only.includes(x);

if (want('writing')) {
  console.log('## a-writing: «كتابة الحوار» in the settings (gear on the talk header)');
  for (const width of [412, 360]) {
    const p = await open({ width });
    await startSession(p);
    await play(p, WARSH);
    const bar = await p.locator('footer.bottom button').allInnerTexts();
    check(`${width}px: the bar has 4 buttons, no «الحوار»`, bar.length === 4 && !bar.some((t) => /الحوار|القرآن وحده/.test(t)), bar);
    const endW = await p.locator('footer.bottom .end').evaluate((e) => e.getBoundingClientRect().width);
    const fits = await p.locator('footer.bottom').evaluate((f) => f.scrollWidth <= f.clientWidth + 1);
    check(`${width}px: the bar fits, «إنهاء» ${Math.round(endW)} px wide`, fits && endW >= 60, { endW, fits });
    await p.locator('footer.bottom button').nth(1).click(); // إخفاء الكتابة
    await p.waitForTimeout(150);
    const endW2 = await p.locator('footer.bottom .end').evaluate((e) => e.getBoundingClientRect().width);
    check(`${width}px: «إنهاء» keeps its width after a tap on the bar`, Math.abs(endW2 - endW) < 0.5, { endW, endW2 });
    await p.locator('footer.bottom button').nth(1).click();
    await shot(p, `writing-${width}-bar`);
    if (width !== 412) {
      await p.context().close();
      continue;
    }
    check('the writing is «القرآن وحده» by default', (await p.locator('.captions .flow').count()) > 0 && (await p.locator('.captions .line.teacher').count()) === 0);
    await p.getByRole('button', { name: 'الإعدادات' }).click();
    await p.waitForTimeout(400);
    const sw = p.getByRole('switch', { name: /كتابة الحوار/ });
    check('the gear opens the settings with «كتابة الحوار» first, off', (await sw.count()) === 1 && (await sw.getAttribute('aria-checked')) === 'false');
    const heads = await p.locator('dialog.settings h3').allInnerTexts();
    check('its heading «شاشة الكلام» comes first', heads[0] === 'شاشة الكلام', heads);
    await shot(p, 'writing-412-settings');
    await sw.click();
    await p.waitForTimeout(300);
    check('switched on: saved as the old key (off = conversation)', (await sw.getAttribute('aria-checked')) === 'true' && (await p.evaluate(() => localStorage.getItem('hifz_warsh_quran_only'))) === 'off');
    await p.getByRole('button', { name: 'إغلاق' }).first().click().catch(() => p.keyboard.press('Escape'));
    await p.waitForTimeout(300);
    check('the conversation lines show (teacher lines written)', (await p.locator('.captions .line.teacher').count()) > 0 && (await p.locator('.captions .flow').count()) === 0);
    await shot(p, 'writing-412-talk-on');
    await p.reload({ waitUntil: 'networkidle' });
    await p.waitForTimeout(400);
    await p.getByRole('button', { name: 'الإعدادات' }).click();
    await p.waitForTimeout(300);
    check('kept after a reload', (await p.getByRole('switch', { name: /كتابة الحوار/ }).getAttribute('aria-checked')) === 'true');
    await p.getByRole('switch', { name: /كتابة الحوار/ }).click();
    check('switched off again: «القرآن وحده»', (await p.evaluate(() => localStorage.getItem('hifz_warsh_quran_only'))) === 'on');
    await p.context().close();
    // the page's own sheet («المزيد» → «الإعدادات») has the same switch
    const m = await open({ url: '/mushaf?p=248' });
    await m.getByRole('button', { name: 'المزيد' }).click();
    await m.getByRole('button', { name: 'الإعدادات' }).click();
    await m.waitForTimeout(300);
    const heads2 = await m.locator('dialog.settings h3').allInnerTexts();
    check('the page settings have the switch too, after «الصفحة»', (await m.getByRole('switch', { name: /كتابة الحوار/ }).count()) === 1 && heads2[0] === 'الصفحة' && heads2[1] === 'شاشة الكلام', heads2);
    await shot(m, 'writing-412-page-settings');
    await m.context().close();
  }
}

if (want('autostart')) {
  console.log('## e-autostart: the first open of a new build waits for one tap');
  const started = (p) => p.evaluate(() => !!window.__fake);
  const build = async (p) => p.evaluate(() => document.querySelector('script[type=module][src*="/assets/index-"]')?.src.match(/index-[\w-]+\.js/)?.[0] ?? '');
  // cold launch onto a new build (the stored build is another one)
  const p = await open({ url: '/?start', store: { hifz_warsh_started_build: 'index-OLD.js' } });
  await p.waitForTimeout(1500);
  const B = await build(p);
  check(`the page runs a real build (${B})`, /^index-/.test(B));
  check('new build (cold launch, ?start): nothing started', !(await started(p)));
  check('…the ready screen says why', (await p.locator('.note').innerText().catch(() => '')).includes('وصل تحديث للتطبيق: اضغط الدائرة لتبدأ'));
  await shot(p, 'autostart-412-held');
  await startSession(p);
  check('his tap starts it; the stored build is now this one', (await started(p)) && (await p.evaluate(() => localStorage.getItem('hifz_warsh_started_build'))) === B);
  check('…and the note is gone', (await p.locator('.note').count()) === 0);
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(1200);
  check('reopened on the same build: starts by itself, no tap', await started(p));
  await shot(p, 'autostart-412-same-build');
  await p.context().close();
  // update.ts's self-reload onto a new build (its mark in sessionStorage; load=reload+update), as the installed app
  const q = await open({ url: '/', standalone: true, store: { hifz_warsh_started_build: 'index-OLD.js' } });
  await q.evaluate(() => sessionStorage.setItem('hifz_warsh_update_reload', String(Date.now())));
  await q.reload({ waitUntil: 'networkidle' });
  await q.waitForTimeout(1500);
  check('installed app, self-reload onto a new build: nothing started, the note shown', !(await started(q)) && (await q.locator('.note').innerText().catch(() => '')).includes('وصل تحديث'));
  await q.context().close();
  // installed app, same build: as today
  const r = await open({ url: '/', standalone: true, store: { hifz_warsh_started_build: B } });
  await r.waitForTimeout(1200);
  check('installed app, same build: starts by itself', await started(r));
  await r.context().close();
  // a browser tab (not installed, no ?start) never started by itself, and still does not
  const t = await open({ url: '/', store: { hifz_warsh_started_build: B } });
  await t.waitForTimeout(800);
  check('a plain tab: no start without a tap (as before)', !(await started(t)) && (await t.locator('.note').count()) === 0);
  await t.context().close();
  // the mushaf app, new build
  const m = await open({ url: '/mushaf?p=248&start', store: { hifz_warsh_started_build: 'index-OLD.js' } });
  await m.waitForTimeout(1500);
  check('the mushaf app, new build: held too, the note on the page', !(await started(m)) && (await m.locator('.mnote').innerText().catch(() => '')).includes('وصل تحديث'));
  await shot(m, 'autostart-412-mushaf-held');
  await m.context().close();
}

await browser.close();
check('no console errors', errors.length === 0, errors.slice(0, 5));
process.exit(failed ? 1 : 0);
