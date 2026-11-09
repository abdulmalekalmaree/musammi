// How the app's segmenter (pauses.ts) cuts a sample's audio in recitation mode and in talk mode: the stretch lengths
// it would send; MIN=<ms> also tries a minimum of voice before a short pause cuts (a long pause, LONG=<ms>, still cuts).
// Run: [MIN=1200 LONG=700] node .build/segment_check.mjs <sample.json> ...
import { readFileSync } from 'node:fs';
import { PauseSegmenter } from '../../client/src/live/pauses';

const MIN = Number(process.env.MIN || 0), LONG = Number(process.env.LONG || 700);
for (const path of process.argv.slice(2)) {
  const sp = JSON.parse(readFileSync(path, 'utf8'));
  const wav = readFileSync(sp.wav);
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) >> 1);
  const out: string[] = [];
  for (const [talking, min] of [[false, 0], [false, MIN], [true, 0]] as [boolean, number][]) {
    if (min === 0 && MIN && !talking && out.length) continue;
    const seg = new PauseSegmenter();
    seg.talking = talking;
    let last = 0, voiced = 0, owed = false;
    const lens: number[] = [];
    for (let i = 0; i + 1600 <= pcm.length; i += 1600) {
      let cut = seg.feed(pcm.subarray(i, i + 1600));
      if (seg.speaking) voiced += 100;
      // the minimum: a cut on a short pause before MIN ms of voice is held until the pause is LONG or voice goes on
      if (min && cut && voiced < min && seg.silentMs < LONG) { owed = true; cut = false; }
      if (min && owed && !cut && seg.silentMs >= LONG) cut = true;
      if (min && owed && seg.speaking) owed = false;
      if (cut) {
        const t = (i + 1600) / 16000;
        lens.push(t - last);
        last = t;
        voiced = 0;
        owed = false;
      }
    }
    lens.sort((a, b) => a - b);
    const q = (p: number) => (lens.length ? lens[Math.min(lens.length - 1, Math.floor(p * lens.length))].toFixed(1) : '-');
    out.push(`${talking ? 'talk' : min ? `recitation, min ${min} ms` : 'recitation'}: ${lens.length} cuts, under 2 s ${lens.filter((x) => x < 2).length}, median ${q(0.5)} s, p90 ${q(0.9)} s, max ${q(1)} s`);
  }
  console.log(`${sp.id} (${sp.audio_s} s): ${out.join(' | ')}`);
}
