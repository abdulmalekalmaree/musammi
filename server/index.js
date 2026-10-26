const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { GoogleGenAI } = require('@google/genai');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const APP_PASSWORD = process.env.APP_PASSWORD || 'warsh123';
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

if (!GEMINI_API_KEY) {
  console.warn('⚠️ WARNING: GEMINI_API_KEY is not set in environment or .env');
}

app.use(express.json());

// Helper: Simple signed HMAC token for authentication
function createAuthToken() {
  const timestamp = Date.now();
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`auth-${timestamp}`)
    .digest('hex');
  return Buffer.from(JSON.stringify({ t: timestamp, s: signature })).toString('base64');
}

function verifyAuthToken(tokenStr) {
  if (!tokenStr) return false;
  try {
    const raw = Buffer.from(tokenStr, 'base64').toString('utf8');
    const { t, s } = JSON.parse(raw);
    // Token valid for 30 days
    if (Date.now() - t > 30 * 24 * 60 * 60 * 1000) return false;
    const expected = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`auth-${t}`)
      .digest('hex');
    return crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected));
  } catch {
    return false;
  }
}

// Middleware: Authenticate request
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'غير مصرح لك (يرجى تسجيل الدخول)' });
  }
  const token = authHeader.split(' ')[1];
  if (!verifyAuthToken(token)) {
    return res.status(401).json({ ok: false, error: 'جلسة الدخول منتهية أو غير صالحة' });
  }
  next();
}

// Endpoint 1: Login with APP_PASSWORD
app.post('/api/auth/login', (req, res) => {
  const { password } = req.body;
  if (!password || password !== APP_PASSWORD) {
    return res.status(401).json({ ok: false, error: 'كلمة المرور غير صحيحة' });
  }
  const token = createAuthToken();
  res.json({ ok: true, token });
});

// Endpoint 2: Issue Ephemeral Token for Gemini Live API
app.post('/api/live/token', requireAuth, async (req, res) => {
  if (!GEMINI_API_KEY) {
    return res.status(500).json({ ok: false, error: 'GEMINI_API_KEY غير مهيأ على الخادم' });
  }

  try {
    const client = new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      apiVersion: 'v1alpha',
    });

    const authToken = await client.authTokens.create({
      config: {
        uses: 1,
        liveConnectConstraints: {
          model: 'models/gemini-3.8-live',
          config: {
            responseModalities: ['AUDIO'],
          },
        },
      },
    });

    res.json({
      ok: true,
      token: authToken.name,
      model: 'models/gemini-3.8-live',
    });
  } catch (error) {
    console.error('Failed to create ephemeral token:', error);
    res.status(500).json({
      ok: false,
      error: 'فشل استخراج تصريح الاتصال المباشر (Ephemeral Token)',
      details: error.message,
    });
  }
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Hifz-Warsh Server] Running on http://0.0.0.0:${PORT}`);
});
