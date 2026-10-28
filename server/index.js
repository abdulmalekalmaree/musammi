const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { GoogleGenAI } = require('@google/genai');
require('dotenv').config({ override: true });

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
// No login: the app is opened once through its private link (…/?k=ACCESS_KEY); the browser keeps
// the key and sends it with every token request, so strangers who find the address cannot spend
// the Gemini quota.
const ACCESS_KEY = process.env.ACCESS_KEY;

if (!GEMINI_API_KEY) {
  console.warn('⚠️ WARNING: GEMINI_API_KEY is not set in environment or .env');
}
if (!ACCESS_KEY) {
  console.warn('⚠️ WARNING: ACCESS_KEY is not set: anyone with the address can use the app');
}

app.use(express.json());

function requireKey(req, res, next) {
  const given = String(req.headers['x-access-key'] || '');
  const ok =
    !ACCESS_KEY ||
    (given.length === ACCESS_KEY.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(ACCESS_KEY)));
  if (!ok) return res.status(401).json({ ok: false, error: 'افتح التطبيق من رابطك الخاص مرة واحدة' });
  next();
}

// Endpoint 2: Issue an ephemeral token for one Gemini Live connection (the API key never leaves the server)
const LIVE_MODEL = 'models/' + (process.env.LIVE_MODEL || 'gemini-3.8-live');
// Same module the browser bundles (Node ≥ 23 runs .ts by stripping types).
const liveConfig = import('../client/src/live/prompt.ts').then((m) => m.liveConfig);

const QUOTA_MSG = 'انتهت الحصة المجانية من Gemini لهذا اليوم. تتجدّد غداً إن شاء الله.';

app.post('/api/live/token', requireKey, async (req, res) => {
  if (!GEMINI_API_KEY) {
    return res.status(500).json({ ok: false, error: 'GEMINI_API_KEY غير مضبوط على الخادم' });
  }
  const handle = typeof req.body?.handle === 'string' ? req.body.handle : undefined;
  const riwaya = typeof req.body?.riwaya === 'string' ? req.body.riwaya : null;
  try {
    const client = new GoogleGenAI({ apiKey: GEMINI_API_KEY, apiVersion: 'v1alpha' });
    const now = Date.now();
    const authToken = await client.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
        // The token locks the whole setup, so a reconnect gets its resumption handle baked in here too.
        liveConnectConstraints: {
          model: LIVE_MODEL,
          config: { ...(await liveConfig)(riwaya), sessionResumption: handle ? { handle } : {} },
        },
      },
    });
    res.json({ ok: true, token: authToken.name, model: LIVE_MODEL });
  } catch (error) {
    console.error('Failed to create ephemeral token:', error.message);
    const depleted = /credits are depleted|prepayment/i.test(error.message || '') || error.status === 402;
    const quota = !depleted && (error.status === 429 || /quota|RESOURCE_EXHAUSTED|rate limit/i.test(error.message || ''));
    res.status(depleted ? 402 : quota ? 429 : 500).json({
      ok: false,
      error: depleted ? 'رصيد مفتاح Gemini نفد. اشحنه من Google AI Studio.' : quota ? QUOTA_MSG : 'تعذّر إصدار تصريح الاتصال المباشر',
    });
  }
});

// Every finished session is also kept on the laptop (sessions/), so it can be reviewed without a screen recording.
const SESSIONS_DIR = path.join(__dirname, '..', 'sessions');
app.post('/api/sessions', requireKey, express.json({ limit: '2mb' }), (req, res) => {
  const at = Number(req.body?.at) || Date.now();
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  const name = new Date(at).toISOString().replace(/[:.]/g, '-') + '.json';
  fs.writeFile(path.join(SESSIONS_DIR, name), JSON.stringify(req.body, null, 1), (err) => res.json({ ok: !err }));
});

// Tafsir from the local Shamela library: Shamela's own ayah index (service/tafseer.db, Hafs ids) points
// to the page of each tafsir that explains the ayah; the page text comes from its CLI.
const { execFile } = require('child_process');
const SHAMELA_DB = path.join(process.env.HOME || '', '.local/share/shamela/database/service/tafseer.db');
const SHAMELA_CLI = path.join(process.env.HOME || '', '.local/bin/shamela_search');
const TAFSIR_BOOKS = {
  ibn_juzay: 30186, // التسهيل لعلوم التنزيل (مالكي، موجز)
  ibn_kathir: 1503,
  tabari: 7798,
  zad_almasir: 23619,
  wasit: 115098, // التفسير الوسيط - مجمع البحوث
  irab: 22916, // الجدول في إعراب القرآن
};
// A warm Shamela engine (scripts/shamela_daemon.py, a child of this server): the CLI starts a JVM per call
// (1.5-4 s), the daemon answers in milliseconds. Falls back to the CLI while it starts or if it died.
const DAEMON_PORT = 3901;
let daemon = null;
function startDaemon() {
  daemon = require('child_process').spawn(path.join(__dirname, '..', 'scripts', 'shamela_daemon.py'), [String(DAEMON_PORT)], { stdio: 'ignore' });
  daemon.on('exit', () => setTimeout(startDaemon, 5000));
}
startDaemon();
process.on('exit', () => daemon?.kill());

/** cmd = ['search', q, '--book-id', id, '--limit', n] or ['page', book, pageId]; resolves to the CLI's JSON. */
async function shamela(cmd) {
  const url =
    cmd[0] === 'search'
      ? `http://127.0.0.1:${DAEMON_PORT}/search?` + new URLSearchParams({ q: cmd[1], book: cmd[3], limit: cmd[5] })
      : `http://127.0.0.1:${DAEMON_PORT}/page?` + new URLSearchParams({ book: cmd[1], page: cmd[2] });
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (r.ok) return await r.json();
  } catch {
    /* daemon not up: use the CLI */
  }
  return new Promise((resolve, reject) =>
    execFile(SHAMELA_CLI, [...cmd, '--json'], { timeout: 20000, maxBuffer: 8 << 20 }, (err, stdout) => {
      if (err) return reject(err);
      try {
        resolve(JSON.parse(stdout.slice(stdout.indexOf('{'))));
      } catch (e) {
        reject(e);
      }
    }),
  );
}

let tafseerDb = null;
function tafsirPage(hafsId, bookId) {
  if (!tafseerDb) {
    const { DatabaseSync } = require('node:sqlite');
    tafseerDb = new DatabaseSync(SHAMELA_DB, { readOnly: true });
  }
  return tafseerDb.prepare('SELECT page_id FROM service WHERE key_id = ? AND book_id = ? ORDER BY page_id LIMIT 1').get(hafsId, bookId)?.page_id;
}

// ?hafs=<Hafs global ayah id> (the client maps its riwaya's numbering with riwayat/<key>/to_hafs.json)
app.get('/api/tafsir', requireKey, (req, res) => {
  const book = TAFSIR_BOOKS[req.query.book] ? String(req.query.book) : 'ibn_juzay';
  const hafsId = Number(req.query.hafs);
  if (!hafsId) return res.status(404).json({ ok: false, error: 'لا توجد هذه الآية' });
  let pageId;
  try {
    pageId = tafsirPage(hafsId, TAFSIR_BOOKS[book]);
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'مكتبة الشاملة غير متاحة: ' + e.message });
  }
  if (!pageId) return res.status(404).json({ ok: false, error: 'لا يوجد كلام لهذا التفسير على هذه الآية' });
  shamela(['page', String(TAFSIR_BOOKS[book]), String(pageId)]).then((p) => {
    try {
      let body = String(p.body || '');
      // keep this ayah's section when the page is marked by ayah anchors
      const at = body.indexOf(`aya-${hafsId}"`);
      if (at >= 0) {
        const next = body.indexOf('<span id="aya-', at + 10);
        const section = body.slice(body.lastIndexOf('<', at), next > 0 ? next : undefined);
        if (section.length > 200) body = section;
      }
      body = body.replace(/<[^>]+>/g, '').replace(/\r/g, '\n').replace(/\(¬\d+\)/g, '').trim().slice(0, 3500);
      res.json({ ok: true, book: p.book_name, author: p.author, part: p.part, page: p.page, text: body });
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت قراءة الشاملة' });
    }
  }, () => res.status(500).json({ ok: false, error: 'تعذّرت قراءة الشاملة' }));
});

// The installed app must carry the key: the page points its manifest here with the key it holds, so the
// home-screen app starts at /?k=KEY even when Chrome keeps its storage apart from the browser tab.
app.get('/manifest.json', (req, res) => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'client', 'dist', 'manifest.json'), 'utf8'));
  const k = String(req.query.k || '');
  if (ACCESS_KEY && k === ACCESS_KEY) m.start_url = '/?k=' + encodeURIComponent(k);
  res.type('application/manifest+json').send(JSON.stringify(m));
});

// Word / topic search in a few reference books of the local Shamela library (one CLI call, ~1.5 s).
const LIBRARY_BOOKS = {
  badour: 57, // البدور الزاهرة في القراءات العشر المتواترة - عبد الفتاح القاضي
  nashr: 22642, // النشر في القراءات العشر - ابن الجزري
  itqan: 11728, // الإتقان في علوم القرآن - السيوطي
};
const strip = (t) => t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
app.get('/api/library', requireKey, (req, res) => {
  const book = LIBRARY_BOOKS[req.query.book];
  const q = String(req.query.q || '').slice(0, 80).trim();
  if (!book || !q) return res.status(400).json({ ok: false, error: 'كتاب أو بحث غير صالح' });
  shamela(['search', q, '--book-id', String(book), '--limit', '3']).then((d) => {
    try {
      const terms = strip(q).split(/\s+/).filter((w) => w.length > 1);
      const results = (d.results || []).slice(0, 3).map((r) => {
        // searched and cut on the text without tashkeel, so the offsets match
        const plain = strip(String(r.body || '').replace(/<[^>]+>/g, '').replace(/\r/g, '\n').replace(/\(¬\d+\)/g, ''));
        const at = terms.map((t) => plain.indexOf(t)).find((i) => i >= 0) ?? 0;
        const from = Math.max(0, at - 300);
        return { book: r.book_name, part: r.part, page: r.page, text: plain.slice(from, from + 1400) };
      });
      res.json({ ok: true, results });
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر البحث في الشاملة' });
    }
  }, () => res.status(500).json({ ok: false, error: 'تعذّر البحث في الشاملة' }));
});

// Serve frontend static files
const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDistPath));

// Fallback for SPA routing
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'Endpoint not found' });
  }
  res.sendFile(path.join(clientDistPath, 'index.html'));
});

const http = require('http');
const https = require('https');

// HTTP server
http.createServer(app).listen(PORT, '0.0.0.0', () => {
  console.log(`[Hifz-Warsh Server] HTTP running on http://0.0.0.0:${PORT}`);
});

// HTTPS server for Mobile Chrome (Microphone & Camera permission requirements)
const certPath = path.join(__dirname, '..', 'certs', 'cert.pem');
const keyPath = path.join(__dirname, '..', 'certs', 'key.pem');
if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
  try {
    const httpsOptions = {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath),
    };
    const HTTPS_PORT = process.env.HTTPS_PORT || 3443;
    https.createServer(httpsOptions, app).listen(HTTPS_PORT, '0.0.0.0', () => {
      console.log(`[Hifz-Warsh Server] HTTPS running on https://0.0.0.0:${HTTPS_PORT}`);
    });
  } catch (err) {
    console.warn('Failed to start HTTPS server:', err.message);
  }
}
