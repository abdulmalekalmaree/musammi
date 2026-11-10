#!/usr/bin/env python3
"""Print the verdicts of a surah: python3 scripts/timings/show.py SLUG SURAH [all]   (default: only ayat with a problem)"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tlib as T  # noqa: E402

slug, s = sys.argv[1], int(sys.argv[2])
everything = len(sys.argv) > 3
rep = json.load(open(T.path('rep', slug, s, 'json')))
xp = T.path('xc', slug, s, 'json')
xc = {e['a']: e for e in json.load(open(xp))['ayat']} if os.path.exists(xp) else {}
out = {x['a']: x for x in json.load(open(T.path('out', slug, s, 'json')))}
print(rep['info'], rep['calibration'])
for v in rep['ayat']:
    x = xc.get(v['a'], {})
    probs = v['problems'] + x.get('problems', [])
    if not probs and not everything:
        continue
    print(f"{s}:{v['a']} [{v['lo']}–{v['hi']}] score {v['score']} pauses {v['pause_lo']} {v['pause_hi']} j {out[v['a']]['j']}")
    for p in probs:
        print('    ', p)
    if x.get('problems') or everything:
        print(f"     cer {x.get('cer')} heard «{x.get('heard')}»")
    if everything:
        print('     onset diffs', x.get('onset_diffs'))
