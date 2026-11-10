// The quiet-voice stage (client/src/live/quiet.ts) and the app's segmenter over recorded audio, offline: for each
// 16 kHz s16le file, how much of his voice the stage raised, how often it switched, and the segmenter's cuts and
// voiced time with and without it. (No playback is known here: the echo in these recordings counts as voice, which
// only makes the stage engage less.)
// Build: client/node_modules/.bin/esbuild scripts/live-harness/quiet_levels.ts --bundle --platform=node --format=esm --outfile=.build/quiet_levels.mjs
// Run:   node .build/quiet_levels.mjs <file.s16> ...   (one JSON line per file)
import { readFileSync } from 'node:fs';
import { QuietGain } from '../../client/src/live/quiet';
import { PauseSegmenter } from '../../client/src/live/pauses';

for (const path of process.argv.slice(2)) {
  const b = readFileSync(path);
  const pcm = new Int16Array(b.buffer, b.byteOffset, b.length >> 1);
  const q = new QuietGain();
  const segA = new PauseSegmenter(), segB = new PauseSegmenter();
  let frames = 0, raised = 0, flips = 0, cutsA = 0, cutsB = 0, voicedA = 0, voicedB = 0, gainSum = 0;
  for (let at = 0; at + 1600 <= pcm.length; at += 1600) {
    frames++;
    const raw = pcm.subarray(at, at + 1600);
    const f32 = Float32Array.from(raw, (v) => v / 32768);
    if (q.process(f32, false)) flips++;
    if (q.last > 1.01) (raised++, (gainSum += q.last));
    const out = Int16Array.from(f32, (v) => Math.max(-1, Math.min(1, v)) * 0x7fff);
    for (const [seg, p, k] of [[segB, raw, 'b'], [segA, out, 'a']] as const) {
      seg.talking = false;
      const cut = seg.feed(p);
      if (k === 'a') (cutsA += +cut), (voicedA += +seg.speaking);
      else (cutsB += +cut), (voicedB += +seg.speaking);
    }
  }
  console.log(JSON.stringify({ file: path.split('/').pop(), min: +(frames / 600).toFixed(1), raised_s: raised / 10, mean_gain: raised ? +(gainSum / raised).toFixed(1) : 1, flips, cuts: [cutsB, cutsA], voiced_s: [voicedB / 10, voicedA / 10] }));
}
