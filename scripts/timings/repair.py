#!/usr/bin/env python3
"""Short repeats the walk did not see: looked for where the second model disagrees, at the reciter's breaths.

  ALIGN_THREADS=2 ~/.venvs/hifz-align/bin/python scripts/timings/repair.py SLUG [surah ...]

align.py finds a repeated passage by its consonants in the model's own hearing; a repeat of one or two short words
leaves too few. crosscheck.py then flags the ayah (a word heard well before its onset, or only after the pause that
should follow it). For each such ayah, at each breath inside it, every way the reciter may have gone back is tried:
words [a, b) said before the breath and again after it (a up to 6 words before the word that follows the breath, b up
to 6 after). A try is the ayah's letters with that passage twice, aligned between the ayah's boundaries. It is kept
only if every word of both utterances is heard (letter probability ≥ 0.10; a word that is not there scores ≈ 0), the
first utterance ends before the breath and the second begins where the voice returns. The best such try (highest
lowest-word score) replaces the ayah's words in raw/; build.py and crosscheck.py are then run again, and the second
model must hear the restart's first words where the timings say the voice returns (crosscheck «restart»).
Nothing is changed where no try passes.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)
os.environ.setdefault('ALIGN_THREADS', '2')

import numpy as np  # noqa: E402

import align as AL  # noqa: E402
import tlib as T  # noqa: E402

BACK, AHEAD = 6, 6
HEARD = 0.10
TRIGGERS = ('onset', 'cut', 'pause', 'repeat', 'spill', 'restart')


def repair_ayah(S: AL.Surah, i: int, row: dict) -> list | None:
    """The first repeat found in the ayah that passes: [a, b, pause start, pause end, lowest word score]; row changed."""
    lo, hi = row['lo'], row['hi']
    a_no = row['a']
    toks = {(k, j): [S.A.DICT[c] for c in r] for k in range(S.n) for j, r in S.toks[k]}
    index_of = {x['a']: k for k, x in enumerate(S.ayat)}
    kept = [list(x) for x in row['words']]
    extras = [[index_of[ea], j, st, en, p] for ea, j, st, en, p in row.get('extras', [])]
    best = None
    for rs, re_, _quiet in T.breaths(S.rel, kept[0][2], kept[-1][1] + 100, T.WAQF_BREATH_MS):
        if any(re_ - 150 <= st <= re_ + 400 for _k, _j, st, _en, _p in extras):
            continue  # the voice returns with a repeat that is already known
        n = T.word_after_breath(kept, rs, re_)
        if n is None:
            continue
        before = sorted([(kept[x][1], x, None) for x in range(n)] + [(st, None, (k, j)) for k, j, st, _en, _p in extras if st < rs], key=lambda t: t[0])
        after = sorted([(max(kept[x][1], re_), x, None) for x in range(n, len(kept))] + [(st, None, (k, j)) for k, j, st, _en, _p in extras if st >= rs],
                       key=lambda t: (t[0], t[1] is None))
        for a in range(max(0, n - BACK), n + 1):
            for b in range(max(a + 1, n), min(len(kept), n + AHEAD) + 1):
                # the order recited under this try: (1 kept / 0 a first utterance, ayah index, word)
                script, first_copy, second_copy = [], [], {}
                for _t, x, ex in before:  # before the breath: as it was, the words from a on now being first utterances
                    if ex is None and x >= a:
                        first_copy.append(len(script))
                    script.append((0, *ex) if ex else (1 if x < a else 0, i, kept[x][0]))
                for x in range(n, b):  # and the words up to b, said before the breath too
                    first_copy.append(len(script))
                    script.append((0, i, kept[x][0]))
                for x in range(a, n):  # after the breath: again from word a
                    second_copy[x] = len(script)
                    script.append((1, i, kept[x][0]))
                for _t, x, ex in after:
                    if ex is None and x < b:
                        second_copy[x] = len(script)
                    script.append((0, *ex) if ex else (1, i, kept[x][0]))
                tokens, own = [], []
                for m, (_kind, k, j) in enumerate(script):
                    tokens += toks[(k, j)]
                    own += [m] * len(toks[(k, j)])
                try:
                    sp = S.fa(lo, hi, tokens)
                except ValueError:
                    continue
                el = S.words(own, sp)  # [script index, start, end, score]
                worst = min(el[m][3] for m in first_copy + list(second_copy.values()))
                if worst < HEARD:
                    continue
                if max(el[m][2] for m in first_copy) > rs + 150 or not re_ - 350 <= el[second_copy[a]][1] <= re_ + 200:
                    continue
                if any(x[3] < 0.03 for x in el):  # the try must not push another word out of the audio
                    continue
                if best is None or worst > best[0]:
                    best = (worst, a, b, rs, re_, script, el)
        if best:
            break
    if not best:
        return None
    worst, a, b, rs, re_, script, el = best
    row['before_repair'] = {'words': row['words'], 'extras': row.get('extras', [])}
    row['words'] = [[script[m][2], st, en, p, letters] for m, st, en, p, letters in el if script[m][0] == 1]
    row['extras'] = [[S.ayat[script[m][1]]['a'], script[m][2], st, en, p] for m, st, en, p, _letters in el if script[m][0] == 0]
    row['extra_letters'] = sum(len(toks[(index_of[ea], j)]) for ea, j, *_ in row['extras'])
    row['rough'] = row['words']
    row['score'] = round(float(np.mean([p for _a, _b, p in S.fa(lo, hi, [t for _kind, k, j in script for t in toks[(k, j)]])])), 4)
    found = [kept[a][0], kept[b - 1][0], rs, re_, round(worst, 3)]
    row.setdefault('repaired', []).append(found)
    return found


def repair_surah(slug: str, s: int) -> dict:
    raw_path = T.path('raw', slug, s, 'json')
    raw = json.load(open(raw_path))
    xc = {e['a']: e for e in json.load(open(T.path('xc', slug, s, 'json')))['ayat']}
    todo = [i for i, r in enumerate(raw['ayat']) if 'words' in r and any(p.split(':')[0] in TRIGGERS for p in xc.get(r['a'], {}).get('problems', []))]
    stats = {'surah': s, 'flagged': len(todo), 'repaired': 0, 'repeats': 0}
    if not todo:
        return stats
    S = AL.Surah(slug, s)
    for i in todo:
        row = raw['ayat'][i]
        n = 0
        while n < 4 and repair_ayah(S, i, row):  # an ayah may hold several
            n += 1
        stats['repaired'] += 1 if n else 0
        stats['repeats'] += n
    if stats['repeats']:
        json.dump(raw, open(raw_path + '.tmp', 'w'), ensure_ascii=False)
        os.replace(raw_path + '.tmp', raw_path)
    return stats


def main():
    slug = sys.argv[1]
    surahs = [int(x) for x in sys.argv[2:]] or list(range(1, 115))
    total = {'flagged': 0, 'repaired': 0, 'repeats': 0}
    for s in surahs:
        if not all(os.path.exists(T.path(k, slug, s, 'json')) for k in ('raw', 'xc')):
            continue
        try:
            st = repair_surah(slug, s)
        except Exception as e:  # noqa
            print(f'{slug} {s:3d}: FAILED {type(e).__name__}: {str(e)[:200]}', flush=True)
            continue
        for k in total:
            total[k] += st[k]
        if st['flagged']:
            print(f'{slug} {s:3d}: {st}', flush=True)
    print('total', total, flush=True)


if __name__ == '__main__':
    main()
