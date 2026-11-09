// How the app's segmenter (pauses.ts) cuts a sample's audio in recitation mode and in talk mode: the stretch lengths
// it would send. Run: node .build/segment_check.mjs <sample.json> ...
import { readFileSync } from 'node:fs';
import { PauseSegmenter } from '../../client/src/live/pauses';

for (const path of process.argv.slice(2)) {
  const sp = JSON.parse(readFileSync(path, 'utf8'));
  const wav = readFileSync(sp.wav);
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) >> 1);
  const out: string[] = [];
  for (const talking of [false, true]) {
    const seg = new PauseSegmenter();
    seg.talking = talking;
    let last = 0;
    const lens: number[] = [];
    for (let i = 0; i + 1600 <= pcm.length; i += 1600) {
      if (seg.feed(pcm.subarray(i, i + 1600))) {
        const t = (i + 1600) / 16000;
        lens.push(t - last);
        last = t;
      }
    }
    lens.sort((a, b) => a - b);
    const q = (p: number) => (lens.length ? lens[Math.min(lens.length - 1, Math.floor(p * lens.length))].toFixed(1) : '-');
    out.push(`${talking ? 'talk' : 'recitation'}: ${lens.length} cuts, median ${q(0.5)} s, p90 ${q(0.9)} s, max ${q(1)} s`);
  }
  console.log(`${sp.id} (${sp.audio_s} s): ${out.join(' | ')}`);
}
