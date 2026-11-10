#!/usr/bin/env python3
"""al-Kouchi: the app's word files (v1, scripts/align_timings.py + build_word_timings.py) take an ayah's entry from the
re-timing (laayoun-kouchi-v2, scripts/timings) only where it is clearly better (decide()): v2's ayah passed its own
checks (it has word times in words/laayoun-kouchi-v2), the second model's audit of v2 flags nothing, every v2 jumla
clip starts with its jumla's first letters when heard alone, and
  1. the audit flags v1 for a late or wrong onset or a pause given to the wrong word (cut, onset, pause), and v2's
     onsets agree with the second model at least as well (median |diff| over the words, the first left out); or
  2. a v1 jumla clip heard alone does not start with its jumla (cut inside a word or a phrase: «مِن نِّسَآئِكُمْ»).
The audits are crosscheck.py --repo on both files (xc-repo/<slug>/), the clips clipall.py's (clips/<slug>.*.json;
v1 copied as words/laayoun-kouchi-v1 to be heard): the same checks judge both versions. At a swap's edges an ayah never starts before
the one before it ends: that one's end moves to the onset. Writes the merged files over words/laayoun-kouchi and
scripts/timings/review/warsh/laayoun-kouchi-swap.json (each swapped ayah: why, v1's entry to put back, v2's).
  python3 scripts/timings/kouchi_swap.py [--dry]     (TIMINGS_WORK set)
Run it once, on the files as they were before (v1): run again it would take the swapped entries as v1."""
import glob
import json
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import tlib as T  # noqa: E402

LATE = ('cut', 'onset', 'pause')


def med(e: dict) -> float | None:
    d = [abs(x) for k, x in enumerate(e.get('onset_diffs') or []) if k and x is not None]
    return float(np.median(d)) if d else None


def decide(e1: dict, e2: dict, v2: dict | None, c1: dict | None, c2: dict | None) -> tuple[bool, str]:
    """Swap this ayah? e1, e2: the audits of v1 and v2 ({'problems', 'onset_diffs'}); v2: v2's entry; c1, c2: the
    clips of each heard alone ({'clips', 'start_bad': [jumla first words]}), None when not heard."""
    kinds = {q.split(':')[0] for q in e1['problems']}
    late = bool(kinds & set(LATE))
    c1_bad = bool(c1 and c1['start_bad'])
    if not late and not c1_bad:
        return False, 'v1 right'
    if v2 is None or any(w is None for w in v2['w']):
        return False, 'v2 held for a listen'
    if e2['problems']:
        return False, 'v2 flagged too: ' + '; '.join(e2['problems'][:2])
    if c2 is None or c2['start_bad']:
        return False, 'a v2 clip does not start right either' if c2 else 'v2 clips not heard'
    if late:
        m1, m2 = med(e1), med(e2)
        if m1 is not None and m2 is not None and m2 > m1:
            return (True, 'v1 clip starts wrong') if c1_bad else (False, f'v2 agrees less well ({m2:.0f} vs {m1:.0f} ms)')
        return True, 'v1 flagged: ' + ', '.join(sorted(kinds & set(LATE)))
    return True, 'v1 clip starts wrong'


def clips(slug: str) -> dict:
    out: dict = {}
    for p in glob.glob(os.path.join(T.WORK, 'clips', f'{slug}.*.json')):
        out.update(json.load(open(p)))
    return out


def main():
    dry = '--dry' in sys.argv
    c1s, c2s = clips('laayoun-kouchi-v1'), clips('laayoun-kouchi-v2')
    out = {'made': time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime()), 'rule': __doc__.split('\n')[1:10], 'ayat': {}, 'kept_v1': {}}
    n = {'ayat': 0, 'swapped': 0, 'edges_moved': 0, 'v1_clips_heard': len(c1s), 'v2_clips_heard': len(c2s)}
    why: dict[str, int] = {}
    for s in range(1, 115):
        p1, p2 = T.words_path('warsh', 'laayoun-kouchi', s), T.words_path('warsh', 'laayoun-kouchi-v2', s)
        x1 = {e['a']: e for e in json.load(open(T.path('xc-repo', 'laayoun-kouchi', s, 'json')))['ayat']}
        x2 = {e['a']: e for e in json.load(open(T.path('xc-repo', 'laayoun-kouchi-v2', s, 'json')))['ayat']}
        r1, r2 = json.load(open(p1)), {x['a']: x for x in json.load(open(p2))}
        rows = [dict(x) for x in r1]
        swapped = set()
        for i, x in enumerate(r1):
            a, key = x['a'], f'{s}:{x["a"]}'
            n['ayat'] += 1
            ok, reason = decide(x1.get(a, {'problems': []}), x2.get(a, {'problems': ['missing']}), r2.get(a), c1s.get(key), c2s.get(key))
            k = reason.split(':')[0].split(' (')[0]
            why[('swap: ' if ok else 'keep: ') + k] = why.get(('swap: ' if ok else 'keep: ') + k, 0) + 1
            if not ok:
                if reason != 'v1 right':
                    out['kept_v1'][key] = reason
                continue
            rows[i] = dict(r2[a])
            swapped.add(i)
            n['swapped'] += 1
            out['ayat'][key] = {'why': reason, 'v1_problems': x1.get(a, {}).get('problems', []), 'v1_clips_wrong': (c1s.get(key) or {}).get('start_bad', []), 'v1': x, 'v2': r2[a]}
        for i in range(1, len(rows)):  # the edges: an ayah never starts before the one before it ends
            if (i in swapped) != (i - 1 in swapped) and rows[i]['w'][0] is not None and rows[i]['w'][0] < rows[i - 1]['e']:
                n['edges_moved'] += 1
                rows[i - 1]['e'] = rows[i]['w'][0]
                last = [w for w in rows[i - 1]['w'] if w is not None]
                assert last[-1] < rows[i - 1]['e'], (s, rows[i - 1]['a'], last[-1], rows[i - 1]['e'])
        if not dry and swapped:
            with open(p1, 'w', encoding='utf-8') as f:
                f.write(T.dump_words(rows))
    out['counts'] = {**n, 'by_reason': dict(sorted(why.items(), key=lambda kv: -kv[1]))}
    print(json.dumps(out['counts'], ensure_ascii=False, indent=1))
    if not dry:
        json.dump(out, open(os.path.join(HERE, 'review', 'warsh', 'laayoun-kouchi-swap.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
