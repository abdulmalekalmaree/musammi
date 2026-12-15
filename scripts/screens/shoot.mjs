// Every screen state of the real client at phone size, driven through fakeSession.ts (no Gemini, no mic).
// On hifz-vm:  npx vite build -c client/vite.screens.config.ts && npx vite preview -c client/vite.screens.config.ts --port 4199 &
//              node scripts/screens/shoot.mjs OUTDIR SESSIONS_DIR [only-regex]
// SESSIONS_DIR: saved sessions (sessions/*.json) whose lines are played as the session's onYou/onTeacher.
// Needs playwright-core (any dir on NODE_PATH) and google-chrome.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const [out, sessDir, only] = process.argv.slice(2);
const BASE = process.env.BASE || 'http://localhost:4199';
fs.mkdirSync(out, { recursive: true });
const sess = (f) => JSON.parse(fs.readFileSync(path.join(sessDir, f), 'utf8'));
const WARSH = sess('2026-12-05T03-21-21-673Z.json'); // warsh, a «أعِد», «(تلاوة لم أتابعها)»
const WARSH2 = sess('2026-12-05T02-43-27-709Z.json'); // warsh, 12:110-111 with a gap
const HAFS = sess('2026-12-05T03-30-37-823Z.json'); // hafs, 47:1-3 (the 03:31 screenshot)
// the Quran-only writing on the owner's 12-07/12-08 complaints (V1 #2 #17 #18; loaded only when their states run)
const OWN = (f) => () => sess(f);
const ABASA = OWN('2026-12-07T00-34-44-866Z.json'); // 80:8-32 then 4:165: the new place was written above
const STRAY = OWN('2026-12-07T01-34-21-260Z.json'); // a stray «الله» of 4:167 filled «وظلموا لم يكن»
const TUFAKUN = OWN('2026-12-08T12-11-17-213Z.json'); // «تُصْرَفُونَ» written as read after «أعِد» on «تؤفكون»
// VIEWS=412x915,393x873 picks the sizes; VIEW=412 (or any width): that one phone width alone, 915 px high
const VIEWS = process.env.VIEWS
  ? process.env.VIEWS.split(',').map((v) => ({ name: v.split('x')[0], width: +v.split('x')[0], height: +v.split('x')[1] }))
  : process.env.VIEW
  ? [{ name: process.env.VIEW, width: Number(process.env.VIEW), height: 915 }]
  : [
      { name: '393', width: 393, height: 873 },
      { name: '360', width: 360, height: 800 },
    ];
const SIZES = [0.8, 0.9, 1, 1.15, 1.3, 1.5];

const history = [WARSH, WARSH2, HAFS].map((s) => ({ at: s.at, end: s.end, riwaya: s.riwaya, where: s.where, lines: s.lines }));

/** The page's localStorage before the app loads. */
function storage({ key = true, riwaya = 'warsh', quranOnly = true, size = 1, hist = true, tr = false, extra = {} } = {}) {
  return {
    ...extra,
    ...(key && { hifz_warsh_access_key: 'screens-test' }),
    hifz_warsh_riwaya: riwaya,
    hifz_warsh_quran_only: quranOnly ? 'on' : 'off',
    hifz_warsh_text_size: String(size),
    hifz_warsh_history_synced: '1',
    ...(hist && { hifz_warsh_history: JSON.stringify(history) }),
    ...(tr && { hifz_tr_lang: 'english_saheeh', hifz_tr_line: '1' }),
  };
}

/** Plays a saved session's lines into the running app. */
async function play(page, s, { upto, liveLast = false } = {}) {
  const lines = s.lines.slice(0, upto ?? s.lines.length);
  await page.evaluate(
    ({ lines, liveLast }) => {
      const ev = window.__fake.ev;
      lines.forEach((l, i) => {
        const last = i === lines.length - 1;
        if (l.who === 'teacher') ev.onTeacher(l.text, l.m);
        else {
          ev.onYou(l.text, false, undefined, l.words);
          if (!(last && liveLast)) ev.onYou(l.text, true, l.m, l.words);
        }
      });
    },
    { lines, liveLast },
  );
  await page.waitForTimeout(400);
}

async function startSession(page) {
  await page.locator('.orb').first().click();
  await page.waitForFunction(() => window.__fake);
  await page.waitForTimeout(300);
}

const ev = (page, fn, arg) => page.evaluate(({ fn, arg }) => new Function('ev', 'arg', fn)(window.__fake.ev, arg), { fn, arg });

// name → { store, path, run(page) }
const STATES = {
  'start-nokey': { store: { key: false, hist: false } },
  'start-key': {},
  connecting: {
    run: async (p) => {
      await startSession(p);
      await ev(p, "ev.onState('connecting')");
    },
  },
  'listening-empty': { run: startSession },
  'quran-only-warsh': { run: async (p) => (await startSession(p), await play(p, WARSH2)) },
  'quran-only-warsh-redo': { run: async (p) => (await startSession(p), await play(p, WARSH)) },
  'quran-only-hafs': { store: { riwaya: 'hafs' }, run: async (p) => (await startSession(p), await play(p, HAFS)) },
  'quran-only-live': { run: async (p) => (await startSession(p), await play(p, WARSH2, { liveLast: true })) },
  'flow-1207-0034-move': { run: async (p) => (await startSession(p), await play(p, ABASA())) },
  'flow-1207-0134-stray': { run: async (p) => (await startSession(p), await play(p, STRAY())) },
  'flow-1208-1211-redo': { run: async (p) => (await startSession(p), await play(p, TUFAKUN())) },
  'talk-warsh': { store: { quranOnly: false }, run: async (p) => (await startSession(p), await play(p, WARSH)) },
  'talk-hafs': { store: { quranOnly: false, riwaya: 'hafs' }, run: async (p) => (await startSession(p), await play(p, HAFS)) },
  'talk-long': {
    store: { quranOnly: false },
    run: async (p) => {
      await startSession(p);
      for (let i = 0; i < 4; i++) await play(p, WARSH);
      await ev(p, "ev.onTeacher('هذه الآية من سورة النساء، وقد قرأتها برواية ورش عن نافع من طريق الأزرق، فأحسنت في المد والإمالة، ولكن انتبه إلى الوقف على رأس الآية قبل أن تصل ما بعدها، فإن الوصل هنا يغيّر المعنى.')");
      await p.waitForTimeout(400);
    },
  },
  hidden: {
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await p.getByRole('button', { name: 'إخفاء الكتابة' }).click();
      await p.waitForTimeout(300);
    },
  },
  card: {
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await ev(p, "ev.onCard({ title: 'سورة يوسف · الآية 110', text: 'حَتَّىٰٓ إِذَا اَ۪سْتَيْـَٔسَ اَ۬لرُّسُلُ وَظَنُّوٓاْ أَنَّهُمْ قَدْ كُذِّبُواْ جَآءَهُمْ نَصْرُنَا فَنُجِّيَ مَن نَّشَآءُۖ وَلَا يُرَدُّ بَأْسُنَا عَنِ اِ۬لْقَوْمِ اِ۬لْمُجْرِمِينَ', id: 1706 })");
      await p.waitForTimeout(300);
    },
  },
  'card-empty': {
    run: async (p) => {
      await startSession(p);
      await ev(p, "ev.onCard({ title: 'سورة البقرة · الآية 255', text: 'اُ۬للَّهُ لَآ إِلَٰهَ إِلَّا هُوَ اَ۬لْحَيُّ اُ۬لْقَيُّومُۖ لَا تَأْخُذُهُۥ سِنَةٞ وَلَا نَوْمٞۖ لَّهُۥ مَا فِے اِ۬لسَّمَٰوَٰتِ وَمَا فِے اِ۬لْأَرْضِۖ مَن ذَا اَ۬لذِے يَشْفَعُ عِندَهُۥٓ إِلَّا بِإِذْنِهِۦۖ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْۖ وَلَا يُحِيطُونَ بِشَےْءٖ مِّنْ عِلْمِهِۦٓ إِلَّا بِمَا شَآءَۖ وَسِعَ كُرْسِيُّهُ اُ۬لسَّمَٰوَٰتِ وَالْأَرْضَۖ وَلَا يَـُٔودُهُۥ حِفْظُهُمَاۖ وَهُوَ اَ۬لْعَلِيُّ اُ۬لْعَظِيمُ', id: 262 })");
      await p.waitForTimeout(300);
    },
  },
  'salat-veil': {
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await ev(p, 'ev.onPrayer(true)');
      await p.waitForTimeout(300);
    },
  },
  'salat-lifted': {
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await ev(p, "ev.onPrayer(true); ev.onPosition('سورة يوسف · من الآية 110')");
      await p.waitForTimeout(200);
      await p.locator('.veil').click();
      await p.waitForTimeout(300);
    },
  },
  'salat-veil-lost': {
    run: async (p) => {
      await startSession(p);
      await ev(p, "ev.onPrayer(true); ev.onState('lost')");
      await p.waitForTimeout(300);
    },
  },
  reconnecting: {
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await ev(p, "ev.onState('reconnecting')");
      await p.waitForTimeout(300);
    },
  },
  lost: {
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await ev(p, "ev.onState('lost')");
      await p.waitForTimeout(300);
    },
  },
  'status-long': {
    run: async (p) => {
      await startSession(p);
      await ev(p, "ev.onPosition('سورة الشعراء · من الآية 35'); ev.onLink('unheard')");
      await play(p, WARSH2);
    },
  },
  'teacher-speaking': {
    store: { quranOnly: false },
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await ev(p, "ev.onSpeaking(true); ev.onPosition('سورة يوسف · من الآية 110')");
      await p.waitForTimeout(200);
    },
  },
  ended: {
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await p.getByRole('button', { name: 'إنهاء', exact: true }).click();
      await p.waitForTimeout(300);
    },
  },
  history: {
    run: async (p) => {
      await p.getByRole('button', { name: /الجلسات السابقة/ }).click();
      await p.waitForTimeout(200);
      await p.locator('details summary').first().click();
      await p.waitForTimeout(300);
    },
  },
  'key-nokey': { store: { key: false, hist: false }, run: async (p) => (await p.locator('.key-start').first().click(), await p.waitForTimeout(300)) },
  riwayat: { run: async (p) => (await p.locator('.riwaya').click(), await p.waitForTimeout(800)) },
  say: { run: async (p) => (await p.getByRole('button', { name: 'ماذا أستطيع أن أقول؟' }).click(), await p.waitForTimeout(300)) },
  'translation-sheet': { run: async (p) => (await p.getByRole('button', { name: 'ترجمة المعاني بلغات أخرى' }).click(), await p.waitForTimeout(1500)) },
  'translation-sheet-lang': { store: { tr: true }, run: async (p) => (await p.getByRole('button', { name: 'ترجمة المعاني بلغات أخرى' }).click(), await p.waitForTimeout(2500)) },
  'translation-line': {
    store: { tr: true },
    run: async (p) => {
      await startSession(p);
      await play(p, WARSH2);
      await ev(p, 'for (let k = 0; k < 30; k++) ev.onPlace({ id: 1706, k }); ev.onPlace({ id: 1707, k: 0 })');
      await p.waitForTimeout(2500);
    },
  },
  // the mushaf mode
  'mushaf-start': { path: '/mushaf?p=248', run: async (p) => p.waitForTimeout(1500) },
  'mushaf-listening': {
    path: '/mushaf?p=248',
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.locator('.morb').click();
      await p.waitForFunction(() => window.__fake);
      await ev(p, "ev.onPosition('سورة يوسف · من الآية 110')");
      await mushafWords(p, WARSH2);
    },
  },
  'mushaf-hidden': {
    path: '/mushaf?p=248',
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.locator('.morb').click();
      await p.waitForFunction(() => window.__fake);
      await p.locator('.mbar .mtool').first().click();
      await mushafWords(p, WARSH2);
    },
  },
  'mushaf-teacher': {
    path: '/mushaf?p=248',
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.locator('.morb').click();
      await p.waitForFunction(() => window.__fake);
      await mushafWords(p, WARSH2);
      await ev(p, "ev.onTeacher('أعِد'); ev.onMiss({ id: 1707, k: 2 })");
      await p.waitForTimeout(300);
    },
  },
  'mushaf-card': {
    path: '/mushaf?p=248',
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.locator('.morb').click();
      await p.waitForFunction(() => window.__fake);
      await ev(p, "ev.onCard({ title: 'سورة يوسف · الآية 110', text: 'حَتَّىٰٓ إِذَا اَ۪سْتَيْـَٔسَ اَ۬لرُّسُلُ وَظَنُّوٓاْ أَنَّهُمْ قَدْ كُذِّبُواْ', id: 1706 })");
      await p.waitForTimeout(300);
    },
  },
  'mushaf-lost': {
    path: '/mushaf?p=248',
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.locator('.morb').click();
      await p.waitForFunction(() => window.__fake);
      await ev(p, "ev.onState('lost')");
      await p.waitForTimeout(300);
    },
  },
  'mushaf-veil': {
    path: '/mushaf?p=248',
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.locator('.morb').click();
      await p.waitForFunction(() => window.__fake);
      await ev(p, 'ev.onPrayer(true)');
      await p.waitForTimeout(300);
    },
  },
  'mushaf-paper': {
    path: '/mushaf?p=248',
    store: { extra: { hifz_warsh_page_tone: 'paper' } },
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.locator('.morb').click();
      await p.waitForFunction(() => window.__fake);
      await mushafWords(p, WARSH2);
      await ev(p, "ev.onState('lost')");
      await p.waitForTimeout(300);
    },
  },
  'mushaf-more': { path: '/mushaf?p=248', run: async (p) => (await p.waitForTimeout(1200), await p.locator('.mbar .mtool').last().click(), await p.waitForTimeout(400)) },
  'mushaf-index': { path: '/mushaf?p=248', run: async (p) => (await p.waitForTimeout(1200), await p.getByRole('button', { name: 'الفهرس' }).click(), await p.waitForTimeout(400)) },
  // the button back to the conversation in the page's header (V1 #5): the talk screen after the tap
  'mushaf-to-talk': {
    path: '/mushaf?p=248',
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.getByRole('button', { name: /^شاشة الكلام/ }).click();
      await p.waitForSelector('.top .brand', { timeout: 3000 });
    },
  },
  // the larger page follows the writing (V1 #8): hidden, zoomed, 12:110-111 written at the page's foot; the newest
  // word must be inside its page's frame (else the state is reported failed)
  // the larger page follows the writing (V1 #8): hidden, zoomed (412 px: a line wider than the screen), 12:110 written
  // to «أنّهم», at the left end of its line, past the screen's edge; that newest word must be inside its page's frame
  // once the writing has moved it there (else the state is reported failed)
  'mushaf-zoom-follow': {
    path: '/mushaf?p=248',
    store: { extra: { hifz_warsh_page_zoom: '1' } },
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.locator('.morb').click();
      await p.waitForFunction(() => window.__fake);
      await p.locator('.mbar .mtool').first().click();
      await ev(p, 'ev.onWords([0, 1, 2, 3, 4, 5].map((k) => ({ id: 1708, k })), false)');
      await p.waitForTimeout(800);
      const seen = await p.evaluate(() => {
        const w = [...document.querySelectorAll('.w.fresh')].at(-1);
        const f = w?.closest('.mpage');
        if (!w || !f) return 'no fresh word';
        const a = w.getBoundingClientRect(), b = f.getBoundingClientRect();
        return a.top >= b.top && a.bottom <= b.bottom && a.left >= b.left && a.right <= b.right ? '' : `newest word at x ${Math.round(a.left)}-${Math.round(a.right)} y ${Math.round(a.top)}-${Math.round(a.bottom)}, frame x ${Math.round(b.left)}-${Math.round(b.right)} y ${Math.round(b.top)}-${Math.round(b.bottom)}`;
      });
      if (seen) throw new Error('zoom follow: ' + seen);
    },
  },
  // the guide and the support page (V1 #9): a way back and a name that leads home, neither selectable; «رجوع» from a
  // page reached from the mushaf page returns to it
  'guide-top': { path: '/guide.html' },
  'support-top': { path: '/support.html' },
  'guide-back': {
    path: '/mushaf?p=248',
    run: async (p) => {
      await p.waitForTimeout(1000);
      await p.goto(BASE + '/guide.html', { referer: BASE + '/mushaf?p=248', waitUntil: 'networkidle' });
      const sel = await p.evaluate(() => ['.back', '.brand'].map((q) => getComputedStyle(document.querySelector(q)).userSelect).join());
      if (sel !== 'none,none') throw new Error('guide: back/brand selectable: ' + sel);
      await p.locator('.back').click();
      await p.waitForSelector('.mtop', { timeout: 4000 });
      const app = await p.evaluate(() => ['.mtop', '.mbar button'].map((q) => getComputedStyle(document.querySelector(q)).userSelect).join());
      if (app !== 'none,none') throw new Error('app chrome selectable: ' + app);
    },
  },
  'mushaf-say': { path: '/mushaf?p=248', run: async (p) => (await p.waitForTimeout(1200), await p.getByRole('button', { name: 'ماذا أستطيع أن أقول؟' }).click(), await p.waitForTimeout(400)) },
};
for (const size of SIZES) {
  STATES[`size-${size}-quran`] = { store: { size }, run: async (p) => (await startSession(p), await play(p, WARSH2), await play(p, HAFS)) };
  STATES[`size-${size}-talk`] = { store: { size, quranOnly: false }, run: async (p) => (await startSession(p), await play(p, WARSH)) };
}

async function mushafWords(p, s) {
  await p.evaluate((lines) => {
    const ev = window.__fake.ev;
    for (const l of lines) {
      const ws = (l.words ?? []).filter((w) => w.at && w.at % 1000 !== 999).map((w) => ({ id: Math.floor(w.at / 1000), k: (w.at % 1000) }));
      if (ws.length) ev.onWords(ws, false);
      if (l.who === 'teacher') ev.onTeacher(l.text);
    }
  }, s.lines);
  await p.waitForTimeout(500);
}

/** What the page shows wrong, measured: elements past the screen's sides, text overflowing its box, fonts not loaded. */
async function audit(page) {
  return page.evaluate(() => {
    const W = innerWidth;
    const H = innerHeight;
    const issues = [];
    const name = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + (e.textContent ? ` «${e.textContent.trim().slice(0, 30)}»` : '');
    const visible = (e) => {
      const cs = getComputedStyle(e);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05;
    };
    if (document.documentElement.scrollWidth > W + 1) issues.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${W}`);
    for (const e of document.querySelectorAll('body *')) {
      if (!visible(e)) continue;
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // inside a sideways-scrolling box (the mushaf pages) an element off screen is fine
      let scroller = false;
      for (let a = e.parentElement; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (/(auto|scroll|hidden)/.test(cs.overflowX) && a !== document.body && a !== document.documentElement) scroller = true;
      }
      if (!scroller && (r.right > W + 1 || r.left < -1)) issues.push(`off screen x [${Math.round(r.left)},${Math.round(r.right)}]: ${name(e)}`);
      if (e.matches('button, .small, .end, .mtool') && !e.matches('.num') && e.scrollWidth > e.clientWidth + 1) issues.push(`text wider than its button ${e.scrollWidth}>${e.clientWidth}: ${name(e)}`);
      if (e.matches('button') && r.height > 0 && e.textContent.trim() && getComputedStyle(e).whiteSpace !== 'nowrap') {
        const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3;
        const inner = r.height - parseFloat(getComputedStyle(e).paddingTop) - parseFloat(getComputedStyle(e).paddingBottom);
        if (inner > lh * 1.6 && e.closest('.bottom, .mbar, .top, .mtop')) issues.push(`button text wraps (${Math.round(inner)}px for line ${Math.round(lh)}): ${name(e)}`);
      }
    }
    // text over text: two runs of text (not one inside the other) whose boxes overlap, neither on a backed overlay
    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const e = n.parentElement;
      if (!n.textContent.trim() || !e || !visible(e) || e.closest('[aria-hidden="true"], .veil')) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      if (e.closest('details:not([open]) > :not(summary)')) continue;
      for (const r0 of rg.getClientRects()) {
        // what a scrolling or clipping box around it lets show
        let r = { left: r0.left, right: r0.right, top: r0.top, bottom: r0.bottom, height: r0.height };
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
          const c = a.getBoundingClientRect();
          r = { left: Math.max(r.left, c.left), right: Math.min(r.right, c.right), top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom) };
          r.height = r.bottom - r.top;
        }
        if (r.right - r.left > 2 && r.height > 2 && r.bottom > 0 && r.top < H) texts.push({ e, r, t: n.textContent.trim().slice(0, 20) });
      }
    }
    const backed = (e) => {
      for (let a = e; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (/(absolute|fixed)/.test(cs.position) && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') return true;
        if (a.matches('dialog[open], .sheet, .card')) return true;
      }
      return false;
    };
    const seen = new Set();
    for (let i = 0; i < texts.length; i++)
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i], b = texts[j];
        if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w < 4 || h < Math.min(a.r.height, b.r.height) * 0.4) continue;
        if (backed(a.e) !== backed(b.e)) continue; // an overlay with a background over the page: meant
        const k = `${a.t}|${b.t}`;
        if (seen.has(k)) continue;
        seen.add(k);
        issues.push(`text over text: «${a.t}» / «${b.t}» at y ${Math.round(Math.max(a.r.top, b.r.top))}`);
      }
    const fonts = [...document.fonts].filter((f) => /Mushaf|Amiri/.test(f.family)).map((f) => `${f.family}:${f.status}`);
    const quranEls = [...document.querySelectorAll('.mtext, .quran, .captions .line.you, .ml')].slice(0, 3).map((e) => getComputedStyle(e).fontFamily);
    // the bottom bar against the writing: anything of the main stage under the bar
    const bar = document.querySelector('.bottom, .mbar');
    if (bar) {
      const b = bar.getBoundingClientRect();
      if (b.bottom > H + 1) issues.push(`bar below the screen: bottom ${Math.round(b.bottom)} > ${H}`);
      const kids = [...bar.children].map((c) => {
        const r = c.getBoundingClientRect();
        return `${(c.textContent || c.getAttribute('aria-label') || '').trim().slice(0, 14)}:${Math.round(r.left)}-${Math.round(r.right)}x${Math.round(r.height)}`;
      });
      issues.push(`(bar ${Math.round(b.top)}-${Math.round(b.bottom)}: ${kids.join(' | ')})`);
    }
    return { issues, fonts, quranEls };
  });
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
const report = {};
for (const v of VIEWS) {
  for (const [name, st] of Object.entries(STATES)) {
    if (only && !new RegExp(only).test(name)) continue;
    const ctx = await browser.newContext({
      viewport: { width: v.width, height: v.height },
      deviceScaleFactor: 2.75,
      isMobile: true,
      hasTouch: true,
      locale: 'ar',
      serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
      permissions: ['microphone'],
    });
    await ctx.addInitScript((kv) => {
      if (sessionStorage.getItem('seeded')) return;
      localStorage.clear();
      for (const [k, val] of Object.entries(kv)) localStorage.setItem(k, val);
      sessionStorage.setItem('seeded', '1');
    }, storage(st.store));
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)));
    try {
      await page.goto(BASE + (st.path ?? '/'), { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      if (st.run) await st.run(page);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const a = await audit(page);
      report[`${v.name}/${name}`] = { ...a, errs };
    } catch (e) {
      report[`${v.name}/${name}`] = { failed: String(e.message).slice(0, 300), errs };
    }
    await page.screenshot({ path: path.join(out, `${v.name}-${name}.png`) });
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(out, 'audit.json'), JSON.stringify(report, null, 1));
for (const [k, r] of Object.entries(report)) {
  const real = (r.issues ?? []).filter((x) => !x.startsWith('('));
  if (r.failed || real.length || r.errs.length) console.log(k, r.failed ?? '', JSON.stringify(real), r.errs.join(' ; '));
}
