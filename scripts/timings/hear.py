#!/usr/bin/env python3
"""What the aligner hears in a stretch of a recording (greedy decoding of the kept emissions, romanized), with the
pauses measured on the audio: a quick look before a listen.

  python3 scripts/timings/hear.py SLUG SURAH FROM_S TO_S
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402

import tlib as T  # noqa: E402

# torchaudio MMS_FA dictionary with the star: index → character
LABELS = ['-', 'a', 'i', 'e', 'n', 'o', 'u', 't', 's', 'r', 'm', 'k', 'l', 'd', 'g', 'h', 'y', 'b', 'p', 'w', 'c', 'v', 'j', 'z', 'f', "'", 'q', 'x', '*']


def heard(slug: str, s: int, lo_s: float, hi_s: float) -> list[tuple[float, str]]:
    em = np.load(T.path('em', slug, s, 'npy'), mmap_mode='r')
    fms = T.meta(slug, s)['frame_ms']
    f0, f1 = int(lo_s * 1000 / fms), min(em.shape[0], int(hi_s * 1000 / fms))
    x = np.asarray(em[f0:f1, :-1]).astype(np.float32)  # without the star
    best = x.argmax(1)
    out, prev = [], 0
    for k, c in enumerate(best):
        if c != prev and c != 0:
            out.append(((f0 + k) * fms / 1000, LABELS[c]))
        prev = c
    return out


def main():
    slug, s, lo, hi = sys.argv[1], int(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4])
    rel = T.rel_of(T.db(slug, s))
    letters = heard(slug, s, lo, hi)
    pauses = T.quiet_runs(rel, lo * 1000, hi * 1000, 120)
    line, t_line = '', lo
    events = sorted([(t, c) for t, c in letters] + [(a / 1000, f' [{(b - a)} ms quiet] ') for a, b in pauses])
    for t, c in events:
        if t - t_line > 5 and c.startswith(' ['):
            print(f'{t_line:8.2f}  {line}{c}')
            line, t_line = '', t
        else:
            line += c
    if line:
        print(f'{t_line:8.2f}  {line}')


if __name__ == '__main__':
    main()
