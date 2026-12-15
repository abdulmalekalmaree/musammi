// Session 11-21 23:26 (owner's recording Screenrecorder-2026-11-21-23-26-49-101; V2 §B point 1, FJ 12-15):
//  s716 «fath? (طلب القارئ الفتح) ذلك بأنهم اتبعوا ما أسخط الله…», the right clip started;
//  s717 «tool play_reciter» → «my voice 30.0s (طلب الشيخ)»: playMyVoice → stopMushaf cut the clip after 1 s, and 30 s of
//  his own voice played with the mic held; his «اسكت» (rec ~11:57) went nowhere (only «حسبك» stopped a recording, and
//  only the recorded mushaf: the mic goes nowhere while his own voice plays).
// Now: play_reciter / play_recitation while a fath clip plays are not run (the clip plays on); «اسكت» stops a recording
// as «حسبك» does (said: the stop listener; typed: say()); his own voice played back listens for both too.
// Build: client/node_modules/.bin/esbuild test/fath_reciter_1215.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/fr.mjs
// Run:   node /tmp/hw/fr.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync } from 'node:fs';
import { RecitationSession } from '../client/src/live/session';
import { hushIn, saysStop, StopListener, STOP_WORDS } from '../client/src/live/stopword';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${JSON.stringify(info)}`);
  fails += +!ok;
};
class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket | null = null;
  readyState = 1;
  sent: any[] = [];
  onopen: any; onmessage: any; onerror: any; onclose: any;
  binaryType = '';
  constructor(public url: string) { FakeSocket.last = this; }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; }
  say(m: unknown) { this.onmessage({ data: JSON.stringify(m) }); }
}
(globalThis as any).WebSocket = FakeSocket;
const tick = () => new Promise((r) => setTimeout(r, 0));
const quran: any[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const ayah = (s: number, a: number) => quran.find((x) => x.s === s && x.a === a);

// ── the word ──
for (const t of ['اسكت', 'اسكت.', 'أسكت', 'اسكُتْ', 'يا شيخ اسكت', 'حسبك']) check(`the word: ${t}`, saysStop(t));
for (const t of ['اسكن', 'اسكتوا', 'فاسكت', 'سكت', 'ولما سكت عن موسى الغضب']) check(`not the word: ${t}`, !saysStop(t));
check('«اسكت» not taken when only «حسبك» is listened for', !saysStop('اسكت', ['حسبك']));
check('a recording of 2:34 «اسكن أنت وزوجك» (Warsh) listens for «حسبك» alone', JSON.stringify(hushIn([ayah(2, 34)])) === JSON.stringify(['حسبك']), [ayah(2, 34)?.c?.slice(0, 30), hushIn([ayah(2, 34)])]);
check('…of 7:154 «سكت» too', hushIn([ayah(7, 154)]).length === 1);
check('…of 47:28 both words', JSON.stringify(hushIn([ayah(47, 28)])) === JSON.stringify(STOP_WORDS));

async function listener(words?: string[]) {
  let heard = 0;
  const l = new StopListener(async () => ({ token: 't', model: 'm' }), () => heard++, () => {}, words);
  for (let i = 0; i < 80; i++) l.feed('r', 0.05);
  await tick();
  const ws = FakeSocket.last!;
  ws.onopen();
  ws.say({ setupComplete: {} });
  const final = (text: string, level: number) => {
    l.feed('w', level);
    ws.say({ serverContent: { inputTranscription: { text } } });
  };
  return { l, final, heard: () => heard };
}
{
  const x = await listener();
  x.final('اسكت', 0.05 * 1.8);
  check('«اسكت» louder than the recording: heard', x.heard() === 1);
  x.l.close();
}
{
  const x = await listener();
  x.final('اسكت', 0.05);
  check('«اسكت» no louder: refused, as «حسبك»', x.heard() === 0);
  x.final('اسكت', 0.05 * 0.5);
  check('…alone again within 10 s: heard, as «حسبك»', x.heard() === 1);
  x.l.close();
}
{
  const x = await listener();
  x.final('اسكت حسبك', 0.05 * 0.8);
  check('«اسكت حسبك» alone together: twice, heard', x.heard() === 1);
  x.l.close();
}
{
  const x = await listener(['حسبك']);
  x.final('اسكت', 0.05 * 1.8);
  x.final('اسكت اسكت', 0.05 * 1.8);
  check('a recording that holds «اسكن»: «اسكت» does not stop it', x.heard() === 0);
  x.l.close();
}

// ── in the session ──
function session() {
  const events: string[] = [], sent: any[] = [], labels: (string | null)[] = [];
  const ev: any = new Proxy({}, { get: (_t, k) => (k === 'onEvent' ? (e: string) => events.push(e) : k === 'onMushafAudio' ? (l: string | null) => labels.push(l) : () => {}) });
  const s: any = new RecitationSession({ mushaf: { key: 'warsh', quran, surahs: [], diffs: {} }, getListenToken: async () => ({ token: 't', model: 'm' }) } as any, ev);
  s.ws = { readyState: 1, bufferedAmount: 0, close() {}, send: (x: string) => sent.push(JSON.parse(x)) };
  s.ready = true;
  s.lastActiveAt = Date.now();
  s.reopen = () => {};
  s.outCtx = {
    currentTime: 0,
    destination: {},
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => {
      const src: any = { connect: () => ({ connect() {} }), start() {}, stop() { src.onended?.(); } };
      return src;
    },
    createGain: () => ({ gain: {}, connect: () => ({ connect() {} }) }),
  };
  // his last stretch on the tape (what play_reciter plays)
  s.tape = new Int16Array(16000 * 40);
  s.tapePos = 16000 * 31;
  s.judgedAudio = { from: 16000, to: 16000 * 31, recited: true };
  // the fath clip, playing (playFath: fathClip set, fath.play awaited)
  let stopped = 0;
  s.fath = { playing: true, stop: () => { stopped++; s.fath.playing = false; }, play: async () => {}, ready: () => true };
  const tool = async (name: string, args: any = {}) => {
    sent.length = 0;
    s.handle({ toolCall: { functionCalls: [{ id: '1', name, args }] } });
    for (let i = 0; i < 100 && !sent.some((m) => m.toolResponse); i++) await new Promise((r) => setTimeout(r, 5));
    return sent.find((m) => m.toolResponse)?.toolResponse.functionResponses[0].response;
  };
  return { s, events, labels, tool, stopped: () => stopped };
}
{
  const { s, events, labels, tool, stopped } = session();
  s.fathClip = true;
  const r = await tool('play_reciter');
  check('11-21 s717: play_reciter while the fath he asked for plays: not run', /لم يُنفَّذ/.test(r?.result ?? '') && events.includes('tool play_reciter while the fath plays: not run'), { r, ev: events.slice(-3) });
  check('…the fath clip is not stopped', stopped() === 0 && s.fath.playing);
  check('…and his own voice is not played (no 30 s held)', !s.myVoice && !labels.includes('ما قلتَ') && !events.some((e) => e.startsWith('my voice')), labels);
  const r2 = await tool('play_recitation', { surah: 47, from_ayah: 28, to_ayah: 28 });
  check('play_recitation while the fath plays: not run either, the clip plays on', /لم يُنفَّذ/.test(r2?.result ?? '') && stopped() === 0, r2);
}
{
  const { s, labels, tool } = session();
  s.fathClip = false; // the clip over
  const r = await tool('play_reciter');
  check('no fath playing: play_reciter plays his voice as before', s.myVoice && labels.at(-1) === 'ما قلتَ' && /يُشغَّل الآن/.test(r?.result ?? ''), { r, labels });
  // his voice plays: the mic goes to a stop listener (none before), not to the teacher
  check('…and listens for the stop word while it plays', !!s.voiceListener);
  const n = s.voiceListener ? 1 : 0;
  s.voiceListener && (s.voiceListener as any).feed('x', 0.1);
  s.onMic(new Float32Array(1600).fill(0.2));
  check('…a mic frame goes to that listener', n === 1 && ((s.voiceListener as any)?.levels?.length ?? 0) >= 2, (s.voiceListener as any)?.levels?.length);
  s.stoppedByWord('اسكت');
  check('«اسكت» heard: his voice stops (as «حسبك» would)', !s.myVoice && labels.at(-1) === null && !s.voiceListener, labels);
}
{
  const { s, events, tool } = session();
  s.fathClip = false;
  await tool('play_reciter');
  check('typed «اسكت» while his voice plays: stopped', s.say('اسكت') === true && !s.myVoice, events.slice(-2));
}
{
  const { s, events } = session();
  s.mushafAudio = { pause() {}, removeAttribute() {} };
  s.stoppedByWord('اسكت');
  check('«اسكت» heard over the recorded mushaf: stopped, the log names the word', !s.mushafAudio && events.includes('stopped by «اسكت»'), events.slice(-2));
  s.mushafAudio = { pause() {}, removeAttribute() {} };
  s.say('اسكت');
  check('typed «اسكت» over the recorded mushaf: stopped as typed «حسبك»', !s.mushafAudio, events.slice(-2));
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
