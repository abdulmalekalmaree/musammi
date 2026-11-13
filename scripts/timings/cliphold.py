#!/usr/bin/env python3
"""What the second model's hearing of the clips (clipstops.py) finds wrong is taken out of what the app cuts.

  ~/.venvs/asr-eval/bin/python scripts/timings/cliphold.py SLUG CLIPS_JSON... [--write [--reset]] [--report FILE]     (the VM)

A stretch between two stops of the reciter whose clip, heard alone, is not its words:
  far     more than a third of its letters differ: other words
  before  ≥ 4 letters heard before its first word, over ≥ 2 s: the clip holds what came before it
  after   ≥ 4 letters heard after its last word, over ≥ 2 s: the clip holds what comes after it. (Fewer seconds fit in
          the clip's closing silence: there the model writes the rest of the Hafs ayah from memory, 67:20, and it
          writes it early, over the last word's madd: no count of letters "in the voice" tells the two apart.)
  late    its first 3 letters or more are not heard: the clip starts after its first word began
  edge    2 letters or more heard before its first word, over ≥ 0.4 s or in the voice: the clip starts before its
          first word, inside the word before (al-Kouchi 2:26 began at the «ـقين» of 2:25's «الفاسقين»: the quiet of
          its ق, 350 ms, had passed for his pause between two ayat he joins)
`after` alone: the reciter said the next words and took them up again after a breath (al-Kouchi 6:23: «…كنتم تزعمون»,
then «ثم لم تكن فتنتهم إلا أن قالوا», 10 s, then the next ayah from its start; the model hears it at some 130 of
Benkirane's ayah ends), and the timings have the stretch end after them.
- At an ayah's end, when he stops between its last word and those words: the ayah's end moves to that stop and the
  next ayah keeps its start (marks {"s","a","end"} and {"s","a+1","start"}, by "cliphold"): what he abandoned is in
  neither ayah.
- Else the stop after the stretch is made no stop, and the clip runs on through the words he took up again to his
  next stop: {"word":k,"jumla":false} inside an ayah, {"word":0,"jumla":false} on the next ayah (joined) at its end.
`late` or `edge` alone: the stop before the stretch is not where the timings have it. It is made no stop the same way
(the jumla of the stretch's first word, or the ayah joined to the one before). stopfix.py leaves a jumla that another
mark decides alone.
Every other one: the ayat of the stretch are held (overrides.hold: no word times until a listener's "ok"): the app then
plays them whole from their start, and the teacher whispers a fath in them. Run stopfix.py again after this.
A run adds to what earlier runs held or moved (--reset: starts again from nothing of its own).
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
SPILL, SPILL_MS, LATE, FAR, EDGE_MS = 4, 2000, 3, 0.34, 400


def verdict(v: dict) -> list[str]:
    out = []
    if v.get('first', 0) >= LATE:
        out.append('late')
    if v.get('before', 0) >= SPILL and v.get('before_ms', 0) >= SPILL_MS:
        out.append('before')
    elif v.get('before', 0) >= 2 and (v.get('before_ms', 0) >= EDGE_MS or v.get('before_v', 0) >= 2):
        out.append('edge')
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
        if not fixed and why == ['after']:
            # no stop of his before the words taken up again: the stop after the stretch is none, the clip runs on
            if k2 < len(B['w']) - 1:
                marks.append({'s': s, 'a': a2, 'word': k2 + 1, 'jumla': False, 'by': BY,
                              'note': f'second model (clipstops.py): the clip to word {k2} holds {v.get("after")} letters over {v.get("after_ms")} ms after it (words said and taken up again): no stop there'})
                report.append({'key': key, 'to': v['to'], 'why': why, 'fix': 'no stop'})
                fixed = True
            elif nxt is not None and nxt['w'][0] is not None:
                marks.append({'s': s, 'a': nxt['a'], 'word': 0, 'jumla': False, 'by': BY,
                              'note': f'second model (clipstops.py): the clip of {s}:{a2} holds {v.get("after")} letters over {v.get("after_ms")} ms after its last word (words said and taken up again): joined to it, no cut between them'})
                report.append({'key': key, 'to': v['to'], 'why': why, 'fix': 'joined'})
                fixed = True
        if not fixed and set(why) <= {'late', 'edge'} and (k > 0 or idx[a] > 0):
            # the stop before the stretch is not where the timings have it: no stop there, the clip runs on through
            word = k
            what = f'the clip from word {k} ' + ('starts after its first word began' if 'late' in why else f'starts before it ({v.get("before")} letters of the word before, {v.get("before_ms")} ms)')
            marks.append({'s': s, 'a': a, 'word': word, 'jumla': False, 'by': BY,
                          'note': 'second model (clipstops.py): ' + what + (': no stop before this word' if k else ': joined to the ayah before, no cut between them')})
            report.append({'key': key, 'to': v['to'], 'why': why, 'fix': 'no stop' if k else 'joined'})
            fixed = True
        if not fixed:
            text = {'late': f'the clip from word {k} starts after its first word began ({v.get("first")} letters not heard)',
                    'before': f'the clip from word {k} holds {v.get("before")} letters over {v.get("before_ms")} ms before its first word',
                    'after': f'the clip to word {k2} of {s}:{a2} holds {v.get("after")} letters over {v.get("after_ms")} ms after its last word',
                    'edge': f'the clip from word {k} starts before its first word ({v.get("before")} letters, {v.get("before_ms")} ms)',
                    'far': f'the clip from word {k} is not its words (cer {v.get("cer")})'}
            for ay in range(a, a2 + 1):
                holds.append((s, ay, 'second model (clipstops.py): ' + '; '.join(text[w] for w in why)))
            report.append({'key': key, 'to': v['to'], 'why': why, 'fix': 'hold', 'ayat': [a, a2]})
    ends = sum(1 for m in marks if 'end' in m)
    print(f'{slug}: {len(clips)} stretches, {len(flagged)} flagged; {ends} ayah ends moved before words taken up again, {sum(1 for m in marks if "jumla" in m)} stops made no stop, {len({(s, a) for s, a, _ in holds})} ayat held')
    for r in report:
        print('  ', json.dumps(r, ensure_ascii=False))
    if '--write' in opt:
        review = O.load(O.review_file(riwaya, words_slug), {'reciter': words_slug, 'riwaya': riwaya, 'ayat': {}})
        path = O.marks_file(riwaya, words_slug)
        data = O.load(path, {'reciter': words_slug, 'riwaya': riwaya, 'marks': []})
        # What it held or moved before stays: a held ayah has no clips of its own to be found wrong again, and an end it
        # moved is found right. --reset drops them first (then run the whole chain again: stopfix, clipstops, this).
        if '--reset' in opt:
            for e in review['ayat'].values():
                e['why'] = [w for w in e.get('why', []) if not w.startswith('second model (clipstops.py)')]
            data['marks'] = [m for m in data['marks'] if m.get('by') != BY]
        for s, a, why in holds:
            O.hold(riwaya, words_slug, s, a, why, review)
        sig = lambda m: (m['s'], m['a'], m.get('word'), 'end' in m, 'start' in m, 'jumla' in m)
        have = {sig(m) for m in data['marks'] if m.get('by') == BY}
        # (one mark per place: an ayah whose boundary is late is found twice, by the clip before it, which holds its
        # first words, and by its own, which starts late)
        marks = [m for n, m in enumerate(marks) if sig(m) not in have and sig(m) not in {sig(o) for o in marks[:n]}]
        for m in marks:
            m.setdefault('at', time.strftime('%Y-%m-%d'))
            O.keep_base(riwaya, words_slug, m['s'], [m['a']], review)
        O.save(O.review_file(riwaya, words_slug), review)
        data['marks'] += marks
        O.save(path, data)
        st = O.apply(riwaya, words_slug, quiet=True)
        print('applied:', json.dumps({k: v for k, v in st.items() if k != 'errors'}), 'errors:', st['errors'][:8])
    if rep_path:
        json.dump({'reciter': slug, 'flagged': len(flagged), 'ends': sum(1 for r in report if r['fix'] == 'end'), 'nostop': sum(1 for r in report if r['fix'] in ('no stop', 'joined')),
                   'held': sorted({f'{s}:{a}' for s, a, _ in holds}), 'places': report}, open(rep_path, 'w'), ensure_ascii=False)


if __name__ == '__main__':
    main()
