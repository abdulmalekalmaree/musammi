#!/usr/bin/env python3
"""The numbers of a recording after finish.sh: python3 scripts/timings/stats.py SLUG [surah ...]

Coverage and failure rates, how the two models agree on the word onsets of the ayat that pass, where the cuts fall
(ayah boundaries in a pause or joined, jumla starts and the quiet before them), and the repeats.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402

import tlib as T  # noqa: E402


def main():
    slug = sys.argv[1]
    n = {'surahs': 0, 'ayat': 0, 'words': 0, 'passed': 0, 'doubted': 0, 'words_published': 0, 'with_repeat': 0, 'repeat_passed': 0,
         'boundaries': 0, 'boundaries_in_pause': 0, 'jumla_starts': 0, 'onsets_moved': 0, 'absent': 0}
    why: dict[str, int] = {}
    diffs, lead_quiet, pause_len, hours = [], [], [], 0.0
    only = [int(x) for x in sys.argv[2:]]
    for s in only or range(1, 115):
        paths = [T.path(k, slug, s, 'json') for k in ('out', 'rep', 'xc')]
        if not all(os.path.exists(p) for p in paths):
            continue
        rows = json.load(open(paths[0]))
        rep = json.load(open(paths[1]))
        xc_all = json.load(open(paths[2]))
        xc = {e['a']: e for e in xc_all['ayat']}
        n['onsets_moved'] += xc_all.get('moved', 0)
        n['surahs'] += 1
        n['absent'] += len(T.absent(slug, s))  # not in the recording: not counted among the ayat
        hours += rep['info']['ms'] / 3.6e6
        for x, v in zip(rows, rep['ayat']):
            e = xc.get(x['a'], {'problems': ['not cross-checked']})
            bad = [p for p in v['problems'] if not p.startswith('boundary')] + e['problems']
            n['ayat'] += 1
            n['words'] += len(x['w'])
            rep_here = bool(v.get('extras'))
            n['with_repeat'] += rep_here
            for side in ('pause_lo', 'pause_hi'):
                n['boundaries'] += 1
                if v[side] is not None and v[side][1] - v[side][0] >= 200:
                    n['boundaries_in_pause'] += 1
                    pause_len.append(v[side][1] - v[side][0])
            if bad:
                n['doubted'] += 1
                for k in {p.split(':')[0].split(' ')[0] for p in bad}:
                    why[k] = why.get(k, 0) + 1
                continue
            n['passed'] += 1
            n['repeat_passed'] += rep_here
            n['words_published'] += len(x['w'])
            n['jumla_starts'] += sum(1 for k in x['j'] if k)  # (no 0 in j: the ayah is joined to the one before)
            lead_quiet += [x['g'][k] for k in x['j'] if k]
            diffs += [d for k, d in enumerate(e.get('onset_diffs', [])) if k and d is not None]
    print(json.dumps(n, ensure_ascii=False))
    print(f'hours {hours:.1f}; passed {100 * n["passed"] / max(1, n["ayat"]):.1f} % of the ayat, {100 * n["words_published"] / max(1, n["words"]):.1f} % of the words')
    print('ayat doubted, per kind (an ayah may have several):', dict(sorted(why.items(), key=lambda kv: -kv[1])))
    if diffs:
        d = np.abs(np.array(diffs))
        print(f'word onsets, second model − aligner, over {len(d)} words of the ayat that pass: median {np.median(diffs):+.0f} ms; '
              f'|diff| median {np.median(d):.0f}, p90 {np.percentile(d, 90):.0f}, p99 {np.percentile(d, 99):.0f} ms; within 100 ms {100 * (d <= 100).mean():.1f} %')
    if pause_len:
        print(f'ayah boundaries in a pause ≥ 200 ms: {100 * n["boundaries_in_pause"] / n["boundaries"]:.1f} % (median pause {np.median(pause_len):.0f} ms); the rest are joined')
    if lead_quiet:
        g = np.array(lead_quiet)
        print(f'jumla starts in the ayat that pass: {len(g)}; quiet before them: median {np.median(g):.0f} ms, p5 {np.percentile(g, 5):.0f} ms')


if __name__ == '__main__':
    main()
