// X14 (12-06): his real sessions: did the first ayah the app wrote lose its head? For each session, the first «you» line
// with words placed in the mushaf; the first ayah written in it and its first word written (k0). When k0 > 0, are the
// ayah's words before k0 in what he said up to that line (his «you» lines since the last teacher line, and that line)?
// node sessions.mjs DIR  →  one line per session: SES <file> | <build> | <s:a> k0=<n> | head said? | his text
import { readFileSync, readdirSync } from 'node:fs';
import { normalizeTranscript } from '../../client/src/utils/arabic';
import { sim } from '../../client/src/live/reference';

const q = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8')) as { id: number; s: number; a: number; c: string }[];
const byId = new Map(q.map((x) => [x.id, x]));
const dir = process.argv[2];
for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const d = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
  const build = (d.events ?? []).find((e: string) => / build /.test(e))?.split(' ')[2] ?? '?';
  if (d.riwaya && d.riwaya !== 'warsh') continue;
  let said: string[] = [];
  let found = false;
  for (const l of d.lines ?? []) {
    if (l.who !== 'you') {
      said = [];
      continue;
    }
    said.push(l.text ?? '');
    const ats = (l.words ?? []).map((w: any) => w.at).filter((a: any) => typeof a === 'number' && a % 1000 !== 999);
    if (!ats.length) continue;
    const id = Math.floor(Math.min(...ats) / 1000);
    const k0 = Math.min(...ats.filter((a: number) => Math.floor(a / 1000) === id).map((a: number) => a % 1000));
    const x = byId.get(id)!;
    const head = x.c.split(' ').slice(0, k0);
    const his = normalizeTranscript(said.join(' ')).split(' ').filter(Boolean);
    const hit = head.filter((w) => his.some((h) => sim(h, w) >= 0.7)).length;
    const lost = k0 > 0 && hit >= Math.max(1, Math.ceil(head.length * 0.6));
    console.log(`SES ${f} | ${build} | ${x.s}:${x.a} k0=${k0} | ${k0 === 0 ? 'from its head' : lost ? `LOST HEAD (${hit}/${head.length} said: «${head.join(' ')}»)` : `began mid-ayah (${hit}/${head.length})`} | «${said.join(' / ').slice(0, 160)}»`);
    found = true;
    break;
  }
  if (!found) console.log(`SES ${f} | ${build} | none`);
}
