// The stop-word listener on real audio (SMALL16 12-16): what its transcription writes for «اسكت»/«حسبك» in a clip, through
// the app's own StopListener (stopword.ts) and mintListenToken, or a variant token config (CFG=lang|vocab|both).
// Run on hifz-vm (key1 only, under its lock): bundle with client/node_modules/.bin/esbuild (--platform=node --format=esm), then
//   KEY=~/.config/musammi-test-keys/key1 WAV=clip.wav FROM=7.4 TO=20 flock ~/hw/c21/key1.lock node probe.mjs
import { readFileSync } from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { StopListener, frameLevel } from '../../client/src/live/stopword';
import { mintListenToken } from '../../client/src/live/token';
const key = readFileSync(process.env.KEY!.replace(/^~/, process.env.HOME!), 'utf8').trim();
const CFG = process.env.CFG || 'app';
const finals: string[] = [];
const Real = (globalThis as any).WebSocket;
(globalThis as any).WebSocket = class extends Real {
  constructor(u: string) {
    super(u);
    this.addEventListener('message', (e: any) => {
      const msg = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data));
      const f = msg.serverContent?.inputTranscription?.text;
      if (f !== undefined) finals.push(f);
    });
  }
};
async function variant() {
  const client = new GoogleGenAI({ apiKey: key, apiVersion: 'v1alpha' });
  const now = Date.now();
  const iat: any = { customVocabulary: CFG === 'lang' ? undefined : ['حسبك', 'اسكت'] };
  if (CFG === 'lang' || CFG === 'both') iat.languageCodes = ['ar-EG'];
  if (CFG === 'lang') iat.customVocabulary = ['حسبك'];
  const t = await client.authTokens.create({ config: { uses: 1, expireTime: new Date(now + 30 * 60 * 1000).toISOString(), newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
    liveConnectConstraints: { model: 'models/gemini-3.5-transcribe-live', config: { responseModalities: ['TEXT'], inputAudioTranscription: iat, realtimeInputConfig: { automaticActivityDetection: { disabled: true } } } as object } } });
  return { token: t.name as string, model: 'models/gemini-3.5-transcribe-live' };
}
const wav = readFileSync(process.env.WAV!);
const pcm = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length));
const from = Number(process.env.FROM ?? 7.4), to = Number(process.env.TO ?? 20);
let heard = '', notes: string[] = [];
const t0 = Date.now();
const L = new StopListener(CFG === 'app' ? () => mintListenToken(key) : variant, (s) => (heard ||= `${((Date.now() - t0) / 1000).toFixed(1)}s «${s}»`), (w) => notes.push(w));
await new Promise((r) => setTimeout(r, 0));
for (let i = Math.floor(from * 16000); i + 1600 <= to * 16000; i += 1600) {
  const f = pcm.slice(i, i + 1600);
  L.feed(Buffer.from(f.buffer).toString('base64'), frameLevel(f));
  await new Promise((r) => setTimeout(r, 100));
}
await new Promise((r) => setTimeout(r, 1500));
L.close();
console.log(JSON.stringify({ cfg: CFG, heard: heard || null, finals: finals.filter((x) => x.trim()), notes }));
process.exit(0);
