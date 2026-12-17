#!/usr/bin/env python3
"""Every jumla clip of every fully timed ayah, cut as audio.ts wordsSpan cuts it and heard alone by the second model:
per ayah, how many clips, how many do not start with their jumla's first letters, how many do not end with its last.
  python3 scripts/timings/clipall.py WORDS_SLUG AUDIO_SLUG OUT_JSON SURAH...     (TIMINGS_WORK set)
kouchi_swap.py reads OUT_JSON as $TIMINGS_WORK/clips/<WORDS_SLUG>.*.json."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crosscheck as X  # noqa: E402
import tlib as T  # noqa: E402

words_slug, audio_slug, out_p = sys.argv[1:4]
surahs = [int(x) for x in sys.argv[4:]]
LEAD, MIN_LEAD = 100, 30  # audio.ts
Q = T.quran('warsh')
res = json.load(open(out_p)) if os.path.exists(out_p) else {}
for s in surahs:
    p = T.words_path('warsh', words_slug, s)
    if not os.path.exists(p):
        continue
    H = X.Hearing(audio_slug, s)
    H.cache = {}
    for x in json.load(open(p)):
        if not x['w'] or any(v is None for v in x['w']):
            continue
        words = T.printed(Q[(s, x['a'])]['t'])
        js = x['j'] + [len(words)]
        on = lambda m: x['w'][m] - (0 if m == 0 else max(MIN_LEAD, min(LEAD, x['g'][m] or 0)))
        v = {'clips': 0, 'start_bad': [], 'end_bad': []}
        for k in range(len(js) - 1):
            a, b = js[k], js[k + 1]
            lo, hi = on(a), (on(b) if b < len(words) else x['e'])
            heard = ''.join(c for c, _ in H.clip(int(lo), int(hi)))
            exp = ''.join(X.skeleton(w) for w in words[a:b])
            v['clips'] += 1
            if not (heard[:3] == exp[:3] or T.lev(heard[:4], exp[:4]) <= 1):
                v['start_bad'].append(a)
            if not (heard[-3:] == exp[-3:] or T.lev(heard[-4:], exp[-4:]) <= 1):
                v['end_bad'].append(a)
        res[f'{s}:{x["a"]}'] = v
    json.dump(res, open(out_p + '.tmp', 'w'))
    os.replace(out_p + '.tmp', out_p)
    print(s, flush=True)
