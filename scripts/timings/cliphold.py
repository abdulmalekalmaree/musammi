#!/usr/bin/env python3
"""What the second model's hearing of the clips (clipstops.py) finds wrong is taken out of what the app cuts.

  ~/.venvs/asr-eval/bin/python scripts/timings/cliphold.py SLUG CLIPS_JSON... [--write] [--report FILE]     (the VM)

A stretch between two stops of the reciter whose clip, heard alone, is not its words:
  late    its first 3 letters or more are not heard: the clip starts after its first word began
  before  ≥ 4 letters heard before its first word, over ≥ 2 s: the clip holds what came before it
  after   ≥ 4 letters heard after its last word, over ≥ 2 s: the clip holds what comes after it. (Fewer seconds fit in
          the clip's closing silence: there the model writes the rest of the Hafs ayah from memory, 67:20.)
  far     more than a third of its letters differ: other words
`after`, at an ayah's end: the reciter said the next words and took them up again after a breath (al-Kouchi 6:23:
«…كنتم تزعمون», then «ثم لم تكن فتنتهم إلا أن قالوا», 10 s, then the next ayah from its start), and the timings have the
ayah end after them. Its end moves to his first stop after its last word is heard, and the next ayah keeps its start
(marks {"s","a","end"} and {"s","a+1","start"}, by "cliphold"): what he abandoned is in neither.
Every other one: the ayat of the stretch are held (overrides.hold: no word times until a listener's "ok"): the app then
plays them whole from their start, and the teacher whispers a fath in them. Run stopfix.py again after this.
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import clipstops as C  # noqa: E402
import crosscheck as X  # noqa: E402
import overrides as O  # noqa: E402
import stops as S  # noqa: E402
import stopfix as F  # noqa: E402
import tlib as T  # noqa: E402

BY = 'cliphold'
SPILL, SPILL_MS, LATE, FAR = 4, 2000, 3, 0.34


def verdict(v: dict) -> list[str]:
    out = []
    if v.get('first', 0) >= LATE:
        out.append('late')
    if v.get('before', 0) >= SPILL and v.get('before_ms', 0) >= SPILL_MS:
        out.append('before')
    if v.get('after', 0) >= SPILL and v.get('after_ms', 0) >= SPILL_MS:
        out.append('after')
    if v.get('cer', 0) > FAR:
        out.append('far')
    return out


def main():
    opt = sys.argv[1:]
    args = [x for x in opt if not x.startswith('--')]
    rep_path = opt[opt.index('--report') + 1] if '--report' in opt else None
    if rep_path:
        args.remove(rep_path)
    slug, files = args[0], args[1:]
    cfg = T.reciter(slug)
    riwaya, words_slug = cfg['riwaya'], cfg.get('words', slug)
    q = T.quran(riwaya)
    clips: dict = {}
    for f in files:
        clips.update(json.load(open(f)))
    flagged = {k: (v, verdict(v)) for k, v in clips.items() if verdict(v)}
    marks, holds, report = [], [], []
    rows_of: dict = {}
    for key, (v, why) in sorted(flagged.items(), key=lambda kv: [int(x) for x in kv[0].split(':')]):
        s, a, k = (int(x) for x in key.split(':'))
        a2, k2 = (int(x) for x in v['to'].split(':'))
        if s not in rows_of:
            rows_of[s] = json.load(open(T.words_path(riwaya, words_slug, s), encoding='utf-8'))
        rows = rows_of[s]
        idx = {x['a']: i for i, x in enumerate(rows)}
        B = rows[idx[a2]]
        nxt = rows[idx[a2] + 1] if idx[a2] + 1 < len(rows) else None
        fixed = False
        if why == ['after'] and k2 == len(B['w']) - 1 and nxt is not None and nxt['w'][0] is not None:
            # where is the stretch's last letter heard, and where does he first stop after it?
            H = X.Hearing(slug, s)
            letters = H.clip(v['lo'], v['hi'])
            words = []
            for i in range(idx[a], idx[a2] + 1):
                ws = T.printed(q[(s, rows[i]['a'])]['t'])
                words += ws[(k if i == idx[a] else 0): (k2 + 1 if i == idx[a2] else None)]
            exp = ''.join(X.skeleton(w) for w in words)
            _d, match = T.infix(exp, ''.join(c for c, _ in letters))
            hit = [m for m in match if m is not None]
            if hit:
                t_last = letters[hit[-1]][1]
                L = S.Level(slug, s)
                st = [p for p in F.stops_in(L, t_last - 100, v['hi']) if p[0] >= t_last - 300 and p[1] < v['hi'] - 300]
                if st:
                    ps, pe, _q = st[0]
                    new = int(round((ps + pe) / 2))
                    said = ''.join(c for c, _ in letters[hit[-1] + 1:])
                    note = (f'the second model hears {v["after"]} letters over {v["after_ms"]} ms after the ayah\'s last word («{said[:40]}»): words said and taken up again; '
                            f'his first stop after the last word is {ps}–{pe}')
                    marks.append({'s': s, 'a': a2, 'end': new, 'by': BY, 'note': note})
                    marks.append({'s': s, 'a': nxt['a'], 'start': int(nxt['w'][0]), 'by': BY, 'note': f'the ayah starts where it did; {s}:{a2} now ends at {new}, before words said and taken up again'})
                    report.append({'key': key, 'to': v['to'], 'why': why, 'fix': 'end', 'was': B['e'], 'end': new, 'said': said[:60]})
                    fixed = True
        if not fixed:
            text = {'late': f'the clip from word {k} starts after its first word began ({v.get("first")} letters not heard)',
                    'before': f'the clip from word {k} holds {v.get("before")} letters over {v.get("before_ms")} ms before its first word',
                    'after': f'the clip to word {k2} of {s}:{a2} holds {v.get("after")} letters over {v.get("after_ms")} ms after its last word',
                    'far': f'the clip from word {k} is not its words (cer {v.get("cer")})'}
            for ay in range(a, a2 + 1):
                holds.append((s, ay, 'second model (clipstops.py): ' + '; '.join(text[w] for w in why)))
            report.append({'key': key, 'to': v['to'], 'why': why, 'fix': 'hold', 'ayat': [a, a2]})
    print(f'{slug}: {len(clips)} stretches, {len(flagged)} flagged; {len(marks) // 2} ayah ends moved before words taken up again, {len({(s, a) for s, a, _ in holds})} ayat held')
    for r in report:
        print('  ', json.dumps(r, ensure_ascii=False))
    if '--write' in opt:
        review = O.load(O.review_file(riwaya, words_slug), {'reciter': words_slug, 'riwaya': riwaya, 'ayat': {}})
        # (a re-run starts again from nothing of its own: its holds are known by their reason, its marks by "by")
        for key, e in list(review['ayat'].items()):
            e['why'] = [w for w in e.get('why', []) if not w.startswith('second model (clipstops.py)')]
        for s, a, why in holds:
            O.hold(riwaya, words_slug, s, a, why, review)
        for m in marks:
            m.setdefault('at', time.strftime('%Y-%m-%d'))
            O.keep_base(riwaya, words_slug, m['s'], [m['a']], review)
        O.save(O.review_file(riwaya, words_slug), review)
        path = O.marks_file(riwaya, words_slug)
        data = O.load(path, {'reciter': words_slug, 'riwaya': riwaya, 'marks': []})
        data['marks'] = [m for m in data['marks'] if m.get('by') != BY] + marks
        O.save(path, data)
        st = O.apply(riwaya, words_slug, quiet=True)
        print('applied:', json.dumps({k: v for k, v in st.items() if k != 'errors'}), 'errors:', st['errors'][:8])
    if rep_path:
        json.dump({'reciter': slug, 'flagged': len(flagged), 'ends': len(marks) // 2, 'held': sorted({f'{s}:{a}' for s, a, _ in holds}), 'places': report}, open(rep_path, 'w'), ensure_ascii=False)


if __name__ == '__main__':
    main()
