/**
 * Cloudflare Worker Backend for Hifz-Warsh
 * Mints ephemeral tokens for Gemini Live API and protects with APP_PASSWORD
 */

export interface Env {
  GEMINI_API_KEY: string;
  APP_PASSWORD: string;
  JWT_SECRET?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // CORS Headers
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // Endpoint: Login
    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      try {
        const body: { password?: string } = await request.json();
        if (body.password === env.APP_PASSWORD) {
          const timestamp = Date.now();
          const token = btoa(JSON.stringify({ t: timestamp, p: true }));
          return new Response(JSON.stringify({ ok: true, token }), {
            headers: { 'Content-Type': 'application/json', ...corsHeaders },
          });
        }
        return new Response(
          JSON.stringify({ ok: false, error: 'كلمة المرور غير صحيحة' }),
          { status: 401, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
      } catch {
        return new Response(JSON.stringify({ ok: false, error: 'Bad Request' }), {
          status: 400,
          headers: corsHeaders,
        });
      }
    }

    // Endpoint: Live Token
    if (url.pathname === '/api/live/token' && request.method === 'POST') {
      const authHeader = request.headers.get('Authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return new Response(
          JSON.stringify({ ok: false, error: 'غير مصرح لك (يرجى تسجيل الدخول)' }),
          { status: 401, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
      }

      try {
        // Mint ephemeral token via Gemini REST API
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1alpha/authTokens?key=${env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              config: {
                uses: 1,
                liveConnectConstraints: {
                  model: 'models/gemini-3.8-live',
                  config: {
                    responseModalities: ['AUDIO'],
                  },
                },
              },
            }),
          }
        );

        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          return new Response(
            JSON.stringify({
              ok: false,
              error: 'فشل استخراج تصريح الاتصال المباشر',
              details: errText,
            }),
            { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
          );
        }

        const data: { name?: string } = await geminiRes.json();
        return new Response(
          JSON.stringify({
            ok: true,
            token: data.name,
            model: 'models/gemini-3.8-live',
          }),
          { headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
      } catch (err: unknown) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: 'خطأ داخلي في الخادم',
            details: err instanceof Error ? err.message : String(err),
          }),
          { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
      }
    }

    return new Response('Hifz Warsh Backend API', { headers: corsHeaders });
  },
};
