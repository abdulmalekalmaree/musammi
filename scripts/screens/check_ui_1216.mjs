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

if (want('menu')) {
  console.log("## d-ayah-menu: the ayah menu on the talk screen's numbers");
  const labels = (p) => p.locator('dialog.amenu .amenu-grid button').evaluateAll((bs) => bs.map((b) => b.innerText.trim()));
  const tapNumber = async (p, i = 0) => {
    await p.locator('.captions .ayah-num').nth(i).click();
    await p.waitForSelector('dialog.amenu[open]', { timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(300);
  };
  // Warsh, a session running (12:110-111)
  const w = await open();
  await startSession(w);
  await play(w, WARSH2);
  const nums = await w.locator('.captions .ayah-num').count();
  check(`Warsh: the writing has tappable numbers (${nums})`, nums > 0);
  const lineH = await w.locator('.captions .line').first().evaluate((e) => e.getBoundingClientRect().height);
  const id = Number(await w.locator('.captions .ayah-num').first().getAttribute('data-ayah'));
  await tapNumber(w);
  const wl = await labels(w);
  check('Warsh: the menu opens beside the number with all the page entries', (await w.locator('dialog.amenu[open]').count()) === 1 && ['استمع', 'من هنا', 'أقرأ من هنا', 'الترجمة', 'ترجمة مسموعة', 'المتشابهات', 'علامة', 'نسخ'].every((x) => wl.some((l) => l.startsWith(x))), wl);
  const facts = await w.locator('dialog.amenu .amenu-head p').innerText();
  check('Warsh: the facts line has the page, juz, hizb', /^الصفحة \d+ · الجزء \d+ · الحزب/.test(facts), facts);
  const box = await w.locator('dialog.amenu').boundingBox();
  check('Warsh: the menu fits the 412 px screen', box && box.x >= 0 && box.x + box.width <= 412.5, box);
  await shot(w, 'menu-412-warsh');
  await w.locator('dialog.amenu button', { hasText: 'استمع' }).first().click();
  await w.waitForTimeout(300);
  const played = await w.evaluate(() => window.__played ?? []);
  check('Warsh: «استمع» plays through the session (playAyat), the menu closes', played.length === 1 && (await w.locator('dialog.amenu[open]').count()) === 0, played);
  // «علامة»
  await tapNumber(w);
  await w.locator('dialog.amenu button[aria-label="ضع علامة"]').click();
  await w.waitForTimeout(300);
  const marks = await w.evaluate(() => JSON.parse(localStorage.getItem('hifz_warsh_bookmarks') || '[]').map((b) => b.id));
  check('Warsh: «علامة» sets the page\'s bookmark and says so', marks.includes(id) && (await w.locator('.talk-toast').innerText()).includes('وُضعت العلامة'), { marks, id });
  await w.keyboard.press('Escape');
  await w.waitForTimeout(200);
  // «أقرأ من هنا» with the session: its place, then the page at that ayah's page
  await tapNumber(w);
  await w.locator('dialog.amenu button', { hasText: 'أقرأ من هنا' }).click();
  await w.waitForSelector('.mapp', { timeout: 5000 }).catch(() => {});
  await w.waitForTimeout(1500);
  const opened = await w.evaluate(() => window.__opened ?? []);
  const modes = await w.evaluate(() => window.__modes ?? []);
  const pageNow = Number(await w.evaluate(() => localStorage.getItem('hifz_warsh_page')));
  const ayahPage = await w.evaluate(async (id) => (await (await fetch('/riwayat/warsh/quran.json')).json()).find?.((x) => x.id === id)?.p ?? null, id);
  check('Warsh: «أقرأ من هنا» sets the place (openAt chosen) and the page opens (setMode mushaf, button)', opened.some((a) => a[0] === id && a[2] === 'chosen') && modes.some((m) => m[0] === 'mushaf' && m[1] === 'button') && (await w.locator('.mapp').count()) === 1, { opened, modes });
  check(`Warsh: on that ayah's page (${pageNow})`, ayahPage === null ? pageNow > 0 : pageNow === ayahPage, { pageNow, ayahPage });
  check('Warsh: the page says where he is followed from', (await w.locator('.mtoast').innerText().catch(() => '')).includes('يتابعك شيخك من سورة'));
  await shot(w, 'menu-412-warsh-readfrom-page');
  // back to the talk screen; «المتشابهات» → pick one → the page on it, pointed
  await w.locator('.mtalk').click();
  await w.waitForTimeout(600);
  // (12:110-111 have no similar ayah: he now reads 55:11 «فبأي آلاء ربكما تكذبان», Warsh id 4889, a line of its own)
  await w.evaluate(() => {
    const t = ['فَبِأَيِّ', 'ءَالَآءِ', 'رَبِّكُمَا', 'تُكَذِّبَانِ'];
    const words = [...t.map((x, k) => ({ t: x, ok: true, at: 4889000 + k })), { t: '١١', ok: true, at: 4889999 }];
    window.__fake.ev.onTeacher('أحسنت');
    window.__fake.ev.onYou(t.join(' '), false, undefined, words);
    window.__fake.ev.onYou(t.join(' '), true, t.join(' '), words);
  });
  await w.waitForTimeout(500);
  await tapNumber(w, (await w.locator('.captions .ayah-num').count()) - 1);
  check('Warsh: the new line\'s number opens 55:11', (await w.locator('dialog.amenu .amenu-head h2').innerText()).includes('الآية 11'));
  await w.locator('dialog.amenu button', { hasText: 'المتشابهات' }).click();
  await w.waitForSelector('.amenu-similar > button:not(.link)', { timeout: 8000 }).catch(() => {});
  const sims = await w.locator('.amenu-similar > button:not(.link)').count();
  check(`Warsh: «المتشابهات» lists similar ayat (${sims})`, sims > 0);
  await shot(w, 'menu-412-warsh-similar');
  if (sims) {
    const where = await w.locator('.amenu-similar > button:not(.link) .amenu-sim-where').first().innerText();
    await w.locator('.amenu-similar > button:not(.link)').first().click();
    await w.waitForSelector('.mapp', { timeout: 5000 }).catch(() => {});
    await w.waitForTimeout(1200);
    check(`Warsh: a similar ayah (${where}) opens the page with it pointed`, (await w.locator('.mapp').count()) === 1 && (await w.locator('.w.sel').count()) > 0);
    await shot(w, 'menu-412-warsh-similar-page');
    // RV16 B1: the pointed ayah is used once; going to the talk screen and back must not replay it (no new openAt)
    const before = await w.evaluate(() => (window.__opened ?? []).length);
    await w.locator('.mtalk').click();
    await w.waitForTimeout(500);
    await w.locator('button.mode-btn[aria-label^="وضع المصحف"]').click();
    await w.waitForSelector('.mapp', { timeout: 5000 }).catch(() => {});
    await w.waitForTimeout(2000);
    const again = await w.evaluate((b) => (window.__opened ?? []).slice(b), before);
    check('Warsh: back to the page later, the similar ayah is not pointed again (no openAt)', again.length === 0, again);
  }
  // salat closes the menu
  await w.locator('.mtalk').click();
  await w.waitForTimeout(500);
  await tapNumber(w);
  await w.evaluate(() => window.__fake.ev.onPrayer(true));
  await w.waitForTimeout(300);
  check('salat closes the menu', (await w.locator('dialog.amenu[open]').count()) === 0);
  await w.context().close();

  // Warsh, no session (ended; the writing stays): «أقرأ من هنا» is where the next session starts, on the page
  const n = await open();
  await startSession(n);
  await play(n, WARSH2);
  await n.getByRole('button', { name: 'إنهاء', exact: true }).click();
  await n.waitForTimeout(400);
  await tapNumber(n);
  const nl = await labels(n);
  check('no session: the menu opens on the writing left', nl.length >= 8, nl);
  await n.locator('dialog.amenu button', { hasText: 'أقرأ من هنا' }).click();
  await n.waitForSelector('.mapp', { timeout: 5000 }).catch(() => {});
  await n.waitForTimeout(1200);
  const status = await n.locator('.mstatus-text').innerText().catch(() => '');
  check('no session: the page opens, the next session starts there («تبدأ من …»)', (await n.locator('.mapp').count()) === 1 && status.startsWith('تبدأ من'), status);
  await shot(n, 'menu-412-warsh-nosession-page');
  await n.context().close();

  // Hafs: the page's own entries hidden, the juz alone
  const h = await open({ store: { hifz_warsh_riwaya: 'hafs' } });
  await startSession(h);
  await play(h, HAFS);
  const hn = await h.locator('.captions .ayah-num').count();
  check(`Hafs: the writing has tappable numbers (${hn})`, hn > 0);
  await tapNumber(h);
  const hl = await labels(h);
  check('Hafs: the menu opens without «أقرأ من هنا», «المتشابهات», «علامة»', hl.length > 0 && !hl.some((l) => /أقرأ من هنا|المتشابهات|علامة/.test(l)) && ['استمع', 'من هنا', 'الترجمة', 'ترجمة مسموعة', 'نسخ'].every((x) => hl.some((l) => l.startsWith(x))), hl);
  const hf = await h.locator('dialog.amenu .amenu-head p').innerText();
  check('Hafs: the facts line is the juz alone (no page)', /^الجزء \d+$/.test(hf), hf);
  await shot(h, 'menu-412-hafs');
  await h.locator('dialog.amenu button', { hasText: 'من هنا' }).first().click();
  await h.waitForTimeout(300);
  const hp = await h.evaluate(() => window.__played ?? []);
  check('Hafs: «من هنا» plays to the surah\'s end through the session', hp.length === 1 && hp[0][2] > hp[0][1], hp);
  check('Hafs: the screen stays the talk screen, riwaya Hafs', (await h.locator('.mapp').count()) === 0 && (await h.evaluate(() => localStorage.getItem('hifz_warsh_riwaya'))) === 'hafs');
  await h.context().close();

  // 360 px: the menu still fits
  const s = await open({ width: 360, height: 800 });
  await startSession(s);
  await play(s, WARSH2);
  await tapNumber(s, (await s.locator('.captions .ayah-num').count()) - 1);
  const sb = await s.locator('dialog.amenu').boundingBox();
  check('360 px: the menu fits the screen', sb && sb.x >= 0 && sb.x + sb.width <= 360.5 && sb.y >= 0 && sb.y + sb.height <= 800.5, sb);
  await shot(s, 'menu-360-warsh');
  await s.context().close();
  void lineH;
}

await browser.close();
check('no console errors', errors.length === 0, errors.slice(0, 5));
process.exit(failed ? 1 : 0);
