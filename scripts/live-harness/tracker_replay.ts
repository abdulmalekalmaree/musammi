// The tracker alone over the transcript chunks of harness runs: where the sample starts (resume place, or placed by the
// run's own first «placed»), each chunk fed as the session feeds it (Arabic: feed; LATIN=1: Latin ones by feedLatin
// too), and the words followed compared with the sample's ground truth. No model, no timing: what the transcript lets
// the tracker follow.
// Build: client/node_modules/.bin/esbuild scripts/live-harness/tracker_replay.ts --bundle --platform=node --format=esm --outfile=.build/tracker_replay.mjs
// Run:   B=~/hw/campaign/B TAG=p1 [LATIN=1] node .build/tracker_replay.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { PositionTracker, rangeFrom } from '../../client/src/live/reference';

const B = process.env.B!.replace(/^~/, process.env.HOME!);
const TAG = process.env.TAG || 'p1';
const LATIN = process.env.LATIN === '1';
const PUB = `${B}/repo/client/public/riwayat`;
const cache = new Map<string, any>();
const load = (r: string) => {
  if (!cache.has(r)) cache.set(r, { quran: JSON.parse(readFileSync(`${PUB}/${r}/quran.json`, 'utf8')), diffs: JSON.parse(readFileSync(`${PUB}/${r}/diff.json`, 'utf8')) });
  return cache.get(r);
};
let totGt = 0, totHit = 0;
const rows: string[] = [];
for (const f of readdirSync(`${B}/runs/${TAG}`).filter((x) => x.endsWith('.jsonl')).sort()) {
  const id = f.slice(0, -6);
  const sp = JSON.parse(readFileSync(`${B}/samples/${id.split('~')[0]}.json`, 'utf8'));
  if (sp.audio_riwaya !== sp.app_riwaya || !sp.gt?.some((g: any) => g.a)) continue; // a ground truth, same riwaya
  const ayahLevel = !sp.gt.some((g: any) => 'k' in g); // mp3quran ayah timings: ayat followed, not words
  const ev = readFileSync(`${B}/runs/${TAG}/${f}`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const { quran, diffs } = load(sp.app_riwaya);
  const idOf = new Map(quran.map((x: any) => [`${x.s}:${x.a}`, x.id]));
  const gt = new Set<string>(sp.gt.filter((g: any) => g.a && !g.err && (ayahLevel || 'k' in g)).map((g: any) => (ayahLevel ? `${idOf.get(`${g.s}:${g.a}`)}` : `${idOf.get(`${g.s}:${g.a}`)}:${g.k}`)));
  const first = sp.gt.find((g: any) => g.a);
  const t = new PositionTracker();
  t.setRange(rangeFrom(quran, first.s, Math.max(1, first.a - 1)), false, diffs);
  t.startAt(quran.find((x: any) => x.s === first.s && x.a === first.a), 0);
  t.matched = 6; // the place is known (as after a resume and a few words)
  const got = new Set<string>();
  let latinChunks = 0;
  for (const e of ev.filter((x) => x.k === 'in')) {
    const h0 = t.hits.length;
    if (/[ء-ي]/.test(e.text)) t.feed(e.text + ' ');
    else if (/[a-z]{2,}/i.test(e.text)) {
      latinChunks++;
      if (LATIN) t.feedLatin(e.text);
    }
    for (const k of t.hits.slice(h0)) got.add(ayahLevel ? `${t.ayahAt(k)!.id}` : `${t.ayahAt(k)!.id}:${(t as any).words[k].pk}`);
  }
  const hit = [...gt].filter((x) => got.has(x)).length;
  totGt += gt.size;
  totHit += hit;
  if (ayahLevel) {
    rows.push(`${id}\t${gt.size} ayat\t${hit}\t${(hit / gt.size).toFixed(2)}\tlatin chunks ${latinChunks}`);
    totGt -= gt.size; // words and ayat are not added up
    totHit -= hit;
  } else rows.push(`${id}\t${gt.size}\t${hit}\t${(hit / gt.size).toFixed(2)}\tlatin chunks ${latinChunks}`);
}
console.log(rows.join('\n'));
console.log(`ALL ${TAG} LATIN=${LATIN ? 1 : 0}: ${totHit}/${totGt} ground-truth words followed (${(totHit / totGt).toFixed(3)})`);
void existsSync;
