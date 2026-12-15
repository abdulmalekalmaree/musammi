// X14 (12-06): his real sessions' first «you» lines (up to the first one the app wrote placed words in), each a breath,
// fed to a fresh RecitationSession of this tree: which ayah is placed, and which of its words are followed.
// node replay_first.mjs SESSIONS_DIR FILE...
import { readFileSync } from 'node:fs';
import { session, quran } from '../word_counts/lib';

const dir = process.argv[2];
for (const f of process.argv.slice(3)) {
  const d = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
  const lines: string[] = [];
  for (const l of d.lines ?? []) {
    if (l.who !== 'you') {
      lines.length = 0;
      continue;
    }
    lines.push(l.text);
    if ((l.words ?? []).some((w: any) => typeof w.at === 'number')) break;
  }
  const t = session();
  lines.forEach((c, i) => {
    t.say(Math.max(1.5, c.split(' ').length * 0.5));
    t.stop();
    t.hear(c + ' ');
    if (i < lines.length - 1) t.silent();
  });
  const T = t.s.tracker as any;
  const by = new Map<number, number[]>();
  for (const k of T.hits) {
    const x = T.ayahAt(k);
    const i0 = (() => { for (let j = k; j >= 0; j--) if (T.ayahAt(j)?.id !== x.id) return j + 1; return 0; })();
    by.set(x.id, [...(by.get(x.id) ?? []), k - i0]);
  }
  const got = [...by].map(([id, ks]) => { const x = quran.find((q) => q.id === id)!; return `${x.s}:${x.a} w${ks.join(',')}`; });
  console.log(`FIRST ${f} | ${got.join(' ; ') || 'nothing followed'} | ${t.events.filter((e) => /^placed|^his words|^slip/.test(e)).join(' / ')} | «${lines.join(' / ').slice(0, 140)}»`);
}
process.exit(0);
