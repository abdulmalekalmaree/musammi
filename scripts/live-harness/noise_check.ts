// The app's segmenter (pauses.ts) over a recorded session's mic, offline, with and without the noise rules (NOISE):
// per 100 ms frame whether it counts as his voice, and where the stretches are cut. For archive/campaign-2026-12-05/
// W2's measurements (the frames are compared there with the speech really in the recording: Silero + Whisper).
// Build: client/node_modules/.bin/esbuild scripts/live-harness/noise_check.ts --bundle --platform=node --format=esm --outfile=.build/noise_check.mjs
// Run:   [ON=0|1] [K=0.25] [CAP=0.04] [SPARSE=1000] [WARM=30] [HANG=1500] [KQ=0] [LO=0.004] [KF=0] [JOIN=400] [TAIL=200] [PAUSE=300] [DIP=180] node .build/noise_check.mjs <file.f32> ...   (one JSON line per file)
import { readFileSync } from 'node:fs';
import { PauseSegmenter, NOISE, DEFAULT_PAUSES } from '../../client/src/live/pauses';

const env = (k: string, d: number) => (process.env[k] === undefined ? d : Number(process.env[k]));
NOISE.on = env('ON', 1) === 1;
NOISE.k = env('K', NOISE.k);
NOISE.cap = env('CAP', NOISE.cap);
NOISE.sparseMs = env('SPARSE', NOISE.sparseMs);
NOISE.warm = env('WARM', NOISE.warm);
NOISE.hangMs = env('HANG', NOISE.hangMs);
NOISE.kq = env('KQ', NOISE.kq);
NOISE.lo = env('LO', NOISE.lo);
NOISE.kf = env('KF', NOISE.kf);
NOISE.quietPause = env('QP', 0) === 1;
NOISE.joinMs = env('JOIN', NOISE.joinMs);
NOISE.tailMs = env('TAIL', NOISE.tailMs);
for (const path of process.argv.slice(2)) {
  const b = readFileSync(path);
  const f32 = new Float32Array(b.buffer, b.byteOffset, b.length >> 2);
  const seg = new PauseSegmenter({ pauseMs: env('PAUSE', DEFAULT_PAUSES.pauseMs), maxStretchMs: DEFAULT_PAUSES.maxStretchMs, dipMs: env('DIP', DEFAULT_PAUSES.dipMs) });
  const cuts: number[] = [];
  let voiced = '';
  const pcm = new Int16Array(1600);
  let n = 0, own = 0;
  for (let at = 0; at + 1600 <= f32.length; at += 1600, n++) {
    for (let i = 0; i < 1600; i++) pcm[i] = Math.max(-1, Math.min(1, f32[at + i])) * 0x7fff;
    if (seg.feed(pcm)) cuts.push(n);
    voiced += seg.speaking ? '1' : '0';
    own = seg.ownLevel;
  }
  console.log(JSON.stringify({ file: path.split('/').pop(), frames: n, cuts, voiced, own: +own.toFixed(4) }));
}
