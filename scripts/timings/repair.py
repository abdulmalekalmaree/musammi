#!/usr/bin/env python3
"""Short repeats the walk did not see: looked for where the second model disagrees, at the reciter's breaths.

  ALIGN_THREADS=2 ~/.venvs/hifz-align/bin/python scripts/timings/repair.py SLUG [surah ...]

align.py finds a repeated passage by its consonants in the model's own hearing; a repeat of one or two short words
leaves too few. crosscheck.py then flags the ayah (a word heard well before its onset, or only after the pause that
should follow it). For each such ayah, at each breath inside it, every way the reciter may have gone back is tried:
words [a, b) said before the breath and again after it (a up to 6 words before the word that follows the breath, b up
to 6 after). A try is the ayah's letters with that passage twice, aligned between the ayah's boundaries. It is kept
only if every word of both utterances is heard (letter probability ≥ 0.10; a word that is not there scores ≈ 0), the
first utterance still sounds before the breath and the second begins where the voice returns. The best such try over
all the ayah's breaths (the one that leaves the least voice unexplained under the other words) replaces the ayah's
words in raw/; build.py and crosscheck.py are then run again, and the second model must hear the restart's first words where
the timings say the voice returns (crosscheck «restart»).
A repeat of the ayah's own words that the walk had found is looked for again the same way (the walk places some a
word or two off). Where nothing changes and the second model first hears the word before a breath just as the voice
returns, the breath is given to that word ("breath_word"). An ayah after whose last word the second model hears more
letters is tried with the next ayah's first words said there (begun, abandoned, begun again: next_start). An ayah is
tried at most twice.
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


def unexplained(S: AL.Surah, row: dict, el: list[list]) -> int:
    """Voice (ms) under the words beyond what their letters can fill (2.5 × the recording's time per letter): what a
    try leaves unexplained. A long madd counts too, but the same under every try of the ayah."""
    if not hasattr(S, '_rate'):
        S._rate = T.speech_ms(S.rel, 0, S.end) / max(1, sum(S.nlet))
    order = sorted(el, key=lambda x: x[1])
    total = 0
    for x, nxt in zip(order, order[1:] + [[None, row['hi']]]):
        total += max(0, T.speech_ms(S.rel, x[1], nxt[1]) - 2.5 * len(x[4]) * S._rate)
    return int(total)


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
    """The best repeat over the ayah's breaths not yet settled: [a, b, pause start, pause end, lowest word score].
    A word's score says its letters were found, not that the audio under it is all its own: a wrong try leaves the
    unexplained utterance under some other word, which then holds far more voice than its letters can fill. So the
    best try is the one with the least such voice (unexplained, in half seconds), then the best worst-heard word.
    (Until 11-10 the first breath that had a passing try won: in 18:31 «ثيابا» "said twice" at an earlier breath
    hid the real repeat of «من سندس وإستبرق» at the next one; in 9:34 «إنَّ» alone "said twice" left a first
    utterance of six words under «الذين ءامنوا».)"""
    index_of = {x['a']: k for k, x in enumerate(S.ayat)}
    kept = [list(x) for x in row['words']]
    extras = [[index_of[ea], j, st, en, p] for ea, j, st, en, p in row.get('extras', [])]
    printed = T.printed(S.ayat[i]['t'])
    stranded = {j for j, word in enumerate(printed) if T.vowel_first(word)}
    was = {**{(k, j): p for k, j, _st, _en, p in extras}, **{(i, x[0]): x[3] for x in kept}}  # how well each word is heard now
    best = None
    for rs, re_, _quiet in T.breaths(S.rel, kept[0][2], kept[-1][1] + 100, T.WAQF_BREATH_MS):
        if rs in done:
            continue
        n = T.word_after_breath(kept, rs, re_, stranded)
        if n is None:
            # A word laid across the breath is what an unfound repeat looks like (its first letters on the first
            # utterance, the rest on the second: 18:14 «دونه»). The tries below are each proved on the audio, so
            # the breath is still looked at, from the first word that lies mostly after it.
            n = next((x for x in range(1, len(kept)) if sum(1 for t in kept[x][4] if t > rs + 40) * 2 > len(kept[x][4])), None)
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
                try:
                    el = realign(S, row, script)
                except ValueError:
                    continue
                # every word of both utterances is heard: ≥ 0.10, or, for a word the aligner hardly hears even said
                # once (a hamza carried to the word before, 18:76 «فَأَبَوَاْ اَنْ»: 0.02), 0.6 of that; one word of each ≥ 0.10
                copies = [(m, x) for m, x in zip(first_copy, range(a, b))] + [(m, x) for x, m in second_copy.items()]
                if any(el[m][3] < min(HEARD, 0.6 * kept[x][3]) for m, x in copies):
                    continue
                if max(el[m][3] for m in first_copy) < HEARD or max(el[m][3] for m in second_copy.values()) < HEARD:
                    continue
                worst = min(el[m][3] for m, _x in copies)
                # the first utterance still sounds before the breath (T.last_sound: not its last letter's end), the
                # second begins where the voice returns
                again = T.voice_start(printed[kept[a][0]], el[second_copy[a]][4], re_ - 350)  # a hamza may be stranded before it
                if max(T.last_sound(el[m][4]) for m in first_copy) > rs + 150 or not re_ - 350 <= again <= re_ + 200:
                    continue
                scores = [x[3] for x in el]
                # the try must not push another word out of the audio (a word hardly heard before it may stay so)
                if any(x[3] < min(0.03, 0.6 * was.get(script[x[0]][1:], 1.0)) for x in el):
                    continue
                rank = (-(unexplained(S, row, el) // 500), round(min(scores), 3), float(np.mean(scores)))
                if best is None or rank > best[0]:
                    best = (rank, worst, a, b, script, el, rs, re_)
    if best is None:
        done.update(rs for rs, _re, _q in T.breaths(S.rel, kept[0][2], kept[-1][1] + 100, T.WAQF_BREATH_MS))
        return None
    _rank, worst, a, b, script, el, rs, re_ = best
    put(S, row, script, el)
    done.add(rs)
    found = [kept[a][0], kept[b - 1][0], rs, re_, round(worst, 3)]
    row.setdefault('repaired', []).append(found)
    return found


def next_start(S: AL.Surah, i: int, row: dict) -> list | None:
    """The next ayah begun, abandoned and begun again: its first words said at the end of this ayah's stretch (the
    second model hears letters after this ayah's last word; the boundary is in the pause before the second start).
    Its first b words (b ≤ 12) are tried after this ayah's words; kept if each is heard and no other word is pushed
    out, the longest such start: ["next", b, start of the first, end of the last, lowest score]."""
    if i + 1 >= S.n:
        return None
    index_of = {x['a']: k for k, x in enumerate(S.ayat)}
    extras = [[index_of[ea], j, st, en, p] for ea, j, st, en, p in row.get('extras', [])]
    if any(k == i + 1 for k, *_ in extras):
        return None
    items = sorted([(x[1], 1, i, x[0]) for x in row['words']] + [(st, 0, k, j) for k, j, st, _en, _p in extras])
    base = [(kind, k, j) for _st, kind, k, j in items]
    was = {**{(k, j): p for k, j, _st, _en, p in extras}, **{(i, x[0]): x[3] for x in row['words']}}
    best = None
    for b in range(1, min(len(S.toks[i + 1]), 12) + 1):
        script = base + [(0, i + 1, j) for j, _r in S.toks[i + 1][:b]]
        try:
            el = realign(S, row, script)
        except ValueError:
            break
        new = el[len(base):]
        if any(x[3] < HEARD for x in new) or any(x[3] < min(0.03, 0.6 * was[script[x[0]][1:]]) for x in el[:len(base)]):
            if best:
                break  # the words said are the ones before the first that is not heard
            continue
        best = (b, script, el)  # the longest start of which every word is heard (a word that is not there: ≈ 0)
    if best is None:
        return None
    b, script, el = best
    put(S, row, script, el)
    found = ['next', b, el[len(base)][1], el[-1][2], round(min(x[3] for x in el[len(base):]), 3)]
    row.setdefault('repaired', []).append(found)
    return found


SPILL_FLAG = re.compile(r'spill: \d+ letters heard before the first word, (\d+) after the last')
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
            if any(g and int(g.group(1)) >= 4 for g in map(SPILL_FLAG.match, flagged[row['a']])) and next_start(S, i, row):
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
