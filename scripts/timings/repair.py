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
A repeat of the ayah's own words that the walk had found is looked for again the same way (the walk places some a
word or two off). Where nothing changes and the second model first hears the word before a breath just as the voice
returns, the breath is given to that word ("breath_word"). An ayah is tried at most twice.
"""
import json
import os
import re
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


def tokens_of(S: AL.Surah) -> dict:
    if not hasattr(S, '_wt'):
        S._wt = {(k, j): [S.A.DICT[c] for c in r] for k in range(S.n) for j, r in S.toks[k]}
    return S._wt


def realign(S: AL.Surah, row: dict, script: list[tuple[int, int, int]]) -> list[list]:
    """The script (1 kept / 0 first utterance, ayah index, word) aligned between the ayah's boundaries:
    [script index, start, end, score, letters] of each element."""
    toks = tokens_of(S)
    tokens, own = [], []
    for m, (_kind, k, j) in enumerate(script):
        tokens += toks[(k, j)]
        own += [m] * len(toks[(k, j)])
    return S.words(own, S.fa(row['lo'], row['hi'], tokens))


def put(S: AL.Surah, row: dict, script: list, el: list[list]) -> None:
    toks = tokens_of(S)
    index_of = {x['a']: k for k, x in enumerate(S.ayat)}
    row['words'] = [[script[m][2], st, en, p, letters] for m, st, en, p, letters in el if script[m][0] == 1]
    row['extras'] = [[S.ayat[script[m][1]]['a'], script[m][2], st, en, p] for m, st, en, p, _letters in el if script[m][0] == 0]
    row['extra_letters'] = sum(len(toks[(index_of[ea], j)]) for ea, j, *_ in row['extras'])
    row['rough'] = row['words']
    row['score'] = round(float(np.mean([x[3] for x in el])), 4)


def strip_own(S: AL.Surah, i: int, row: dict) -> None:
    """Forget the repeats of the ayah's own words (the walk may have placed one a word or two off): its words once,
    with the next ayah's abandoned first words where they were, aligned again."""
    index_of = {x['a']: k for k, x in enumerate(S.ayat)}
    if not any(ea == row['a'] for ea, *_ in row.get('extras', [])):
        return
    other = [(st, 0, index_of[ea], j) for ea, j, st, _en, _p in row['extras'] if ea != row['a']]
    items = sorted([(st, 1, i, j) for j, st, *_r in row['words']] + other)
    script = [(kind, k, j) for _st, kind, k, j in items]
    put(S, row, script, realign(S, row, script))
    row.pop('repaired', None)


def repair_ayah(S: AL.Surah, i: int, row: dict, done: set) -> list | None:
    """The first repeat found at a breath not yet looked at: [a, b, pause start, pause end, lowest word score]."""
    index_of = {x['a']: k for k, x in enumerate(S.ayat)}
    kept = [list(x) for x in row['words']]
    extras = [[index_of[ea], j, st, en, p] for ea, j, st, en, p in row.get('extras', [])]
    for rs, re_, _quiet in T.breaths(S.rel, kept[0][2], kept[-1][1] + 100, T.WAQF_BREATH_MS):
        if rs in done:
            continue
        done.add(rs)
        n = T.word_after_breath(kept, rs, re_)
        if n is None:
            continue
        before = sorted([(kept[x][1], x, None) for x in range(n)] + [(st, None, (k, j)) for k, j, st, _en, _p in extras if st < rs], key=lambda t: t[0])
        after = sorted([(max(kept[x][1], re_), x, None) for x in range(n, len(kept))] + [(st, None, (k, j)) for k, j, st, _en, _p in extras if st >= rs],
                       key=lambda t: (t[0], t[1] is None))
        best = None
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
                try:
                    el = realign(S, row, script)
                except ValueError:
                    continue
                worst = min(el[m][3] for m in first_copy + list(second_copy.values()))
                if worst < HEARD:
                    continue
                if max(el[m][2] for m in first_copy) > rs + 150 or not re_ - 350 <= el[second_copy[a]][1] <= re_ + 200:
                    continue
                if any(x[3] < 0.03 for x in el):  # the try must not push another word out of the audio
                    continue
                if best is None or worst > best[0]:
                    best = (worst, a, b, script, el)
        if best:
            worst, a, b, script, el = best
            put(S, row, script, el)
            found = [kept[a][0], kept[b - 1][0], rs, re_, round(worst, 3)]
            row.setdefault('repaired', []).append(found)
            return found
    return None


PAUSE_FLAG = re.compile(r'pause: word (\d+) is first heard ([+-]\d+) ms from the end of the pause before word (\d+)')


def repair_surah(slug: str, s: int) -> dict:
    raw_path = T.path('raw', slug, s, 'json')
    raw = json.load(open(raw_path))
    xc = {e['a']: e for e in json.load(open(T.path('xc', slug, s, 'json')))['ayat']}
    flagged = {r['a']: xc[r['a']]['problems'] for r in raw['ayat'] if 'words' in r and xc.get(r['a'], {}).get('problems')}
    todo = [i for i, r in enumerate(raw['ayat']) if r['a'] in flagged and any(p.split(':')[0] in TRIGGERS for p in flagged[r['a']])]
    stats = {'surah': s, 'flagged': len(todo), 'repaired': 0, 'repeats': 0, 'pauses_moved': 0}
    if not todo:
        return stats
    S = AL.Surah(slug, s)
    for i in todo:
        row = raw['ayat'][i]
        if row.get('repair_round', 0) >= 2:
            continue
        before = json.dumps([row['words'], row.get('extras')])
        try:
            strip_own(S, i, row)
            done: set = set()
            n = 0
            while n < 5 and repair_ayah(S, i, row, done):  # an ayah may hold several
                n += 1
        except ValueError:
            continue
        changed = json.dumps([row['words'], row.get('extras')]) != before
        row['repair_round'] = row.get('repair_round', 0) + 1
        stats['repaired'] += 1 if n else 0
        stats['repeats'] += n
        if not changed:
            # The second model first hears the word before a breath just as the voice returns: the aligner began
            # that word's first letter before the silence, and the breath was given to the next word. It is this
            # word's (build.py reads "breath_word": {word given: word it belongs to}).
            for p in flagged[row['a']]:
                g = PAUSE_FLAG.match(p)
                if g and -150 <= int(g.group(2)) <= 150:
                    row.setdefault('breath_word', {})[g.group(3)] = int(g.group(1))
                    stats['pauses_moved'] += 1
    json.dump(raw, open(raw_path + '.tmp', 'w'), ensure_ascii=False)
    os.replace(raw_path + '.tmp', raw_path)
    return stats


def main():
    slug = sys.argv[1]
    surahs = [int(x) for x in sys.argv[2:]] or list(range(1, 115))
    total = {'flagged': 0, 'repaired': 0, 'repeats': 0, 'pauses_moved': 0}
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
