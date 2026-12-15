// Exploration: every case of x5_lib.cases(), read in every way. One line per reading:
// RES <kind> | <s:a> | w<k> «mushaf» as «transcript» | <how> | ok / ctl (fails as the mushaf writes it too) / FAIL | why
// env: K (kind filter), MAX (cases per kind), SHARD=i/n, V (events of the failures)
import { cases, read, quran, ayahWords, said, type How } from './lib';
const filter = process.env.K ?? '', max = +(process.env.MAX ?? 1e9), verbose = !!process.env.V;
const [shard, of] = (process.env.SHARD ?? '0/1').split('/').map(Number);
const byKind = new Map<string, ReturnType<typeof cases>>();
for (const c of cases().filter((c) => c.kind.includes(filter))) byKind.set(c.kind, [...(byKind.get(c.kind) ?? []), c]);
const only = process.env.A ?? '';
const hows = (['whole', 'words', 'cut inside', 'cut before', 'first'] as How[]).filter((h) => !process.env.HOW || process.env.HOW === h);
let n = 0;
for (const [kind, cs] of byKind)
  for (const c of cs.slice(0, max)) {
    if (n++ % of !== shard) continue;
    const x = quran[c.idx];
    if (only && only !== `${x.s}:${x.a}`) continue;
    for (const how of hows) {
      if (how === 'first' && ayahWords[c.idx].length < 5) continue;
      const plain = await read(c, how, true);
      const r = plain.ok ? await read(c, how) : plain;
      console.log(`RES ${kind} | ${x.s}:${x.a} | w${c.k} «${ayahWords[c.idx].slice(c.k, c.k + c.span).map(said).join(' ')}» as «${c.as.join(' ')}» | ${how} | ${!plain.ok ? 'ctl' : r.ok ? 'ok' : 'FAIL'} | ${r.why.join('; ')}`);
      if (verbose && plain.ok && !r.ok) console.log('     ', JSON.stringify(r.heard), '\n     ', r.events.join('\n      '));
    }
  }
