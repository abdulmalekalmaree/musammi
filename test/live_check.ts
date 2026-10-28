// Real Gemini Live check with the app's prompt + tools and automatic VAD (same setup as the browser).
// Build: client/node_modules/.bin/esbuild test/live_check.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/check.mjs
// Run:   node /tmp/hw/check.mjs <warsh|hafs> [model]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { systemInstruction, TOOLS } from '../client/src/live/prompt';
import { riwayaOf } from '../client/src/live/riwayat';
const SYSTEM_INSTRUCTION = systemInstruction(riwayaOf('warsh'));
import { PauseSegmenter } from '../client/src/live/pauses';
import { rangeFrom, formatReference, type Ayah, type SurahInfo } from '../client/src/live/reference';

const ROOT = '/home/k/projects/hifz-warsh/';
const key = readFileSync(ROOT + '.env', 'utf8').match(/^GEMINI_API_KEY=(.*)$/m)![1].trim();
const quran: Ayah[] = JSON.parse(readFileSync(ROOT + 'client/public/riwayat/warsh/quran.json', 'utf8'));
const surahs: SurahInfo[] = JSON.parse(readFileSync(ROOT + 'client/public/riwayat/warsh/surahs.json', 'utf8'));
const scenario = process.argv[2] || 'warsh';
const model = process.argv[3] || 'gemini-3.1-flash-live-preview';

const t0 = Date.now();
const log = (tag: string, s = '') => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s ${tag} ${s}`);
const pcm = (f: string) => execFileSync('/home/k/.local/bin/ffmpeg', ['-loglevel', 'error', '-i', f, '-ac', '1', '-ar', '16000', '-f', 's16le', '-']);
const silence = (sec: number) => Buffer.alloc(Math.round(sec * 16000) * 2);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ws = new WebSocket(
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.' + (process.env.API||'v1beta') + '.GenerativeService.BidiGenerateContent?key=' + key,
);
ws.binaryType = 'arraybuffer';
const send = (o: unknown) => ws.readyState === 1 && ws.send(JSON.stringify(o));
let onEndAck = () => {};
let onAck = () => {};
let onModelOutput = () => {};
let inBuf = '', outBuf = '', chunks = 0;
const ready = new Promise<void>((res) => {
  ws.onopen = () =>
    send({
      setup: {
        model: 'models/' + model,
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } },
        },
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        tools: TOOLS,
        realtimeInputConfig: { automaticActivityDetection: { disabled: true }, activityHandling: process.env.HANDLING || 'NO_INTERRUPTION' },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        contextWindowCompression: { slidingWindow: {} },
        sessionResumption: {},
        ...(process.env.PROACTIVE ? { proactivity: { proactiveAudio: true } } : {}),
      },
    });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data as ArrayBuffer));
    if (process.env.RAW) { const j = JSON.stringify(m).replace(/"data":"[^"]+"/g, '"data":…'); if (!j.includes('inputTranscription')) log('[raw]', j.slice(0, 220)); }
    if (m.setupComplete) { log('[open]', model); return res(); }
    if (m.toolCall) {
      for (const c of m.toolCall.functionCalls) {
        log('[TOOL]', c.name + ' ' + JSON.stringify(c.args));
        const result = c.name === 'open_mushaf' ? formatReference(rangeFrom(quran, +c.args.surah, +c.args.ayah), surahs) : 'ok';
        send({ toolResponse: { functionResponses: [{ id: c.id, name: c.name, response: { result } }] } });
      }
    }
    if (m.voiceActivity?.type === 'ACTIVITY_END') onAck();
    const sc = m.serverContent;
    if (!sc) return;
    if (sc.modelTurn) onModelOutput();
    if (sc.generationComplete || sc.turnComplete) onEndAck();
    if (sc.inputTranscription?.text) inBuf += sc.inputTranscription.text;
    if (sc.outputTranscription?.text) outBuf += sc.outputTranscription.text;
    for (const p of sc.modelTurn?.parts ?? []) if (p.inlineData) chunks++;
    if (sc.interrupted) log('[interrupted]');
    if (sc.turnComplete) {
      if (inBuf.trim()) log('[YOU]', inBuf.trim());
      log('[MODEL]', `«${outBuf.trim()}» audio=${chunks}`);
      inBuf = outBuf = ''; chunks = 0;
    }
  };
  ws.onclose = (e) => log('[close]', e.code + ' ' + e.reason);
});

const seg = new PauseSegmenter();
let stretches = 0;
let closing = false;
let held: string[] = [];
function reopen() {
  if (!closing) return;
  closing = false;
  send({ realtimeInput: { activityStart: {} } });
  for (const d of held) send({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: d } } });
  held = [];
}
onEndAck = reopen;
let idle: ReturnType<typeof setTimeout> | undefined;
onAck = () => { if (closing) { clearTimeout(idle); idle = setTimeout(reopen, 1500); } };
onModelOutput = () => clearTimeout(idle);
async function stream(buf: Buffer) {
  for (let i = 0; i < buf.length; i += 3200) {
    const part = buf.subarray(i, i + 3200);
    const data = part.toString('base64');
    if (closing) held.push(data);
    else send({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data } } });
    if (seg.feed(new Int16Array(part.buffer, part.byteOffset, part.length / 2)) && !closing) {
      stretches++;
      if (process.env.RAW) log('[cut]');
      send({ realtimeInput: { activityEnd: {} } });
      closing = true;
      setTimeout(reopen, 5000); // fallback if the ack never comes
    }
    await sleep(100);
  }
}

await ready;
const voice = scenario === 'voice';
if (!voice) {
  send({ realtimeInput: { text: 'من سورة الفاتحة' } });
  await sleep(5000);
}
send({ realtimeInput: { activityStart: {} } });
if (voice) {
  log('[say]', 'من سورة الفاتحة');
  await stream(Buffer.concat([pcm('/tmp/hw/cmd1.wav'), silence(3)]));
}
const who = scenario === 'hafs' ? 'Alafasy_128kbps' : 'warsh_ibrahim_aldosary_128kbps';
const ayat = scenario === 'skip' ? ['001', '002', '003', '004', '006', '007'] : ['001', '002', '003', '004', '005', '006', '007'];
for (const a of ayat) {
  log('[recite]', a);
  await stream(Buffer.concat([pcm(`/tmp/hw/${who}_${a}.mp3`), silence(0.8)]));
}
await stream(silence(2));
log('[stretches]', String(stretches));
log('[say]', 'أين أنا؟');
await stream(Buffer.concat([pcm('/tmp/hw/cmd2.wav'), silence(5)]));
log('[say]', 'انتهيت');
await stream(Buffer.concat([pcm('/tmp/hw/cmd3.wav'), silence(14)]));
log('[done]');
ws.close();
process.exit(0);
