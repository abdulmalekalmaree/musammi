// R7 2026-12-15: how long Google holds a resumable session for a client that is gone, and whether a session WITHOUT
// the handle opens meanwhile («BidiGenerateContent session is already connected to an existing client», 24 tries in 9
// sessions of 12-06 → 12-14). The app's own token (mintToken: prompt, tools, resumption locked in), no audio sent.
//  1. A (a child process) opens a session and gets its handle H.
//  2. resume H while A is open and alive          → refused? (and how fast)
//  3. a new session, no handle, while A is open   → opens?
//  4. A frozen (SIGSTOP: a frozen phone page, a dead network: no close, no pong) → resume H every 5 s until accepted
//     or 150 s; then A killed (its TCP closed by the kernel) → resume H every 1 s.
//  5. B opens, gets H2, closes its socket cleanly (the deaf check's own close) → resume H2 every 0.5 s (ONLY5=1: alone).
// Build: client/node_modules/.bin/esbuild scripts/live-harness/held_probe.ts --bundle --platform=node --format=esm \
//          --external:@google/genai --outfile=.build/held_probe.mjs
// Run:   KEY=~/.config/musammi-test-keys/key1 flock -n ~/hw/c21/key1.lock node .build/held_probe.mjs   (repo root)
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { mintToken } from '../../client/src/live/token';

const WS = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=';
const key = readFileSync(process.env.KEY!.replace(/^~/, process.env.HOME!), 'utf8').trim();
const T0 = Date.now();
const t = () => ((Date.now() - T0) / 1000).toFixed(1);
const log = (o: Record<string, unknown>) => console.log(JSON.stringify({ t: +t(), ...o }));

type Try = { ok: boolean; ms: number; code?: number; reason?: string; handle?: string; ws?: WebSocket };
/** One connection, as the app's connect(): token (with the handle or none), socket, setup; ok at setupComplete. */
async function open(handle: string | null, keep = false): Promise<Try> {
  const t0 = Date.now();
  const { token, model } = await mintToken(key, { riwaya: 'warsh', handle });
  return new Promise((resolve) => {
    const ws = new WebSocket(WS + encodeURIComponent(token));
    let done = false, up = false, got: string | undefined;
    const finish = (r: Try) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => (ws.close(), finish({ ok: false, ms: Date.now() - t0, reason: 'timeout 15s' })), 15000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model } }));
    ws.onmessage = async (e) => {
      const text = typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data instanceof Blob ? await e.data.arrayBuffer() : e.data);
      const m = JSON.parse(text);
      if (m.sessionResumptionUpdate?.newHandle) got = m.sessionResumptionUpdate.newHandle;
      if (m.setupComplete !== undefined) up = true;
      if (up && (got || handle)) {
        if (!keep) ws.close(1000);
        // (wait a moment for the handle when none came with the setup)
        finish({ ok: true, ms: Date.now() - t0, handle: got, ws });
      }
    };
    ws.onclose = (e) => finish({ ok: up, ms: Date.now() - t0, code: e.code, reason: e.reason, handle: got });
  });
}

if (process.env.CHILD) {
  // A: open, print the handle, stay
  const r = await open(null, true);
  console.log(JSON.stringify({ child: r.ok, handle: r.handle, ms: r.ms }));
  setInterval(() => {}, 1 << 30);
} else if (process.env.ONLY5) {
  await step5();
  process.exit(0);
} else {
  const child = spawn(process.execPath, [process.argv[1]], { env: { ...process.env, CHILD: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  const H: string = await new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      const line = buf.split('\n').find((l) => l.includes('"child"'));
      if (line) {
        const j = JSON.parse(line);
        j.child && j.handle ? resolve(j.handle) : reject(new Error(line));
      }
    });
    setTimeout(() => reject(new Error('child: no handle in 30 s')), 30000);
  });
  log({ step: 'A open', handle: H.slice(0, 8) });
  await new Promise((r) => setTimeout(r, 2000));
  let r = await open(H);
  log({ step: '2 resume H, A alive', ok: r.ok, ms: r.ms, code: r.code, reason: r.reason });
  r = await open(null);
  log({ step: '3 new session, no handle, A alive', ok: r.ok, ms: r.ms, code: r.code, reason: r.reason });
  child.kill('SIGSTOP');
  const frozeAt = Date.now();
  log({ step: '4 A frozen' });
  let back = false;
  while (Date.now() - frozeAt < 150_000) {
    r = await open(H);
    log({ step: '4 resume H, A frozen', since: Math.round((Date.now() - frozeAt) / 1000), ok: r.ok, ms: r.ms, code: r.code, reason: r.reason?.slice(0, 80) });
    if (r.ok) { back = true; break; }
    await new Promise((x) => setTimeout(x, 5000));
  }
  child.kill('SIGKILL');
  const killedAt = Date.now();
  log({ step: '4 A killed' });
  while (!back && Date.now() - killedAt < 20_000) {
    r = await open(H);
    log({ step: '4 resume H, A killed', since: +((Date.now() - killedAt) / 1000).toFixed(1), ok: r.ok, ms: r.ms, code: r.code, reason: r.reason?.slice(0, 80) });
    if (r.ok) back = true;
    else await new Promise((x) => setTimeout(x, 1000));
  }
  await new Promise((x) => setTimeout(x, 30_000)); // (the setups of a short time are limited: «exceeded your current quota»)
  await step5();
  process.exit(0);
}

/** 5. a clean close (ONLY5=1: this step alone) */
async function step5() {
  let r: Try;
  const b = await open(null, true);
  log({ step: '5 B open', ok: b.ok, handle: b.handle?.slice(0, 8) });
  if (b.ok && b.handle) {
    b.ws!.close(1000);
    const closedAt = Date.now();
    for (let i = 0; i < 30; i++) {
      r = await open(b.handle);
      log({ step: '5 resume H2 after a clean close', since: +((Date.now() - closedAt) / 1000).toFixed(1), ok: r.ok, ms: r.ms, code: r.code, reason: r.reason?.slice(0, 80) });
      if (r.ok || Date.now() - closedAt > 20_000) break;
      await new Promise((x) => setTimeout(x, 500));
    }
  }
}
