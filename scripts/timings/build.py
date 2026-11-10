#!/usr/bin/env python3
"""The app's word-timing entries from align.py's raw output, and the checks every ayah must pass.

  python3 scripts/timings/build.py SLUG [surah ...]

Per ayah the entry is built as scripts/build_word_timings.py does (w, g, j; the jumlas from the pauses measured on
the audio; the word after a pause is the one nearest the voice's return, or the first one after the pause starts),
then checked. Cheap: it reads only raw/ and db/, so thresholds can be changed and everything rebuilt in seconds.
Checks (each failure is written with its numbers in rep/<slug>/NNN.json):
  boundary   the ayah starts and ends in a measured pause (≥ 200 ms of quiet); none: joined to its neighbour
  words      increasing onsets ≥ 40 ms apart, every word has a time, the last word before the ayah end
  voice      every word's span holds voice (≥ 60 ms) and not more than the recording's longest plausible word
  pause      no onset inside a pause more than 0.5 s before the voice returns
  rate       the ayah's voiced time fits its letters (×/÷ 3 of the recording's median ms per letter)
  score      the aligner hears the ayah's letters at all (mean letter probability ≥ 0.05; the recording's low tail is only noted)
  stable     the walk (many ayat aligned together) and the ayah aligned alone put the words at the same places
Output out/<slug>/NNN.json (entries of every ayah, the app's format) and rep/<slug>/NNN.json (the verdicts).
scripts/timings/crosscheck.py then listens with a second model; scripts/timings/publish.py writes the repo files.
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402

import tlib as T  # noqa: E402

BOUNDARY_MS = 200  # quiet at an ayah boundary
DEV_MAX = 1.1  # |log(voiced / expected)| per ayah (×/÷ 3; the 11-08 audit used 0.75 with no second model behind it)
MIN_VOICE_MS = 60
EARLY_MS = 500
STABLE_MS = 600  # walk vs alone, per word onset
MAXW_FLOOR = 7000
SCORE_FLOOR = 0.05  # mean letter probability under which the ayah is not what is heard there
SOFT_LETTERS = set('فحخسشصثهزذ')  # voiceless or weak at the start of a word
SNAP_MS = 1500  # a pause is a word's only if the word begins this near the voice's return
SHORT_LETTERS, SHORT_DEV = 15, 1.4  # an ayah of a few letters with a long madd: ×/÷ 4
RULES = ('after',)


def quiet_before(rel, ms: float) -> int:
    """ms of quiet in the 120 ms before a moment: the room a clip has to start before a word without the word before."""
    lo, hi = max(0, int(ms // 10) - 12), max(0, int(ms // 10))
    return int((rel[lo:hi] < 0).sum()) * 10


def build_one(rel, text: str, a: int, lo: int, hi: int, spans: list[list], rule: str, extras: list[list] = (), breath_word: dict | None = None) -> dict:
    """build_word_timings.build() for one ayah, with these differences.
    g (the free time before a word) is not more than the quiet measured just before its onset: the aligner's letters
    end before the sound does, and a clip must not start inside the previous word's madd.
    A pause after which the voice returns with the first utterance of a repeated passage (extras) starts no jumla,
    and a pause is given to a word only if that word begins within 1.5 s of the voice's return.
    A pause counts by the quiet in it (≥ 300 ms, ≥ 200 ms after a waqf mark), not by its span, only with 160 ms of
    unbroken quiet (T.breaths), and only if the letters say it lies between two words (T.word_after_breath)."""
    printed = T.printed(text)
    n = len(printed)
    w: list = [None] * n
    g: list = [None] * n
    ws = [(j, lo if k == 0 else st, en) for k, (j, st, en, *_r) in enumerate(spans) if j < n]
    prev_end = None
    for j, st, en in ws:
        w[j] = st
        g[j] = 0 if j == 0 or prev_end is None else min(max(0, st - prev_end), quiet_before(rel, st))
        prev_end = en
    if w[0] is None:
        w[0], g[0] = lo, 0
    stops = lambda k, ms: ms >= T.BREATH_MS or ms >= T.WAQF_BREATH_MS and T.WAQF.search(printed[k - 1])
    stranded = {j for j, word in enumerate(printed) if T.vowel_first(word)}  # their hamza may lie before the breath
    jumla = {0}
    for rs, re_, quiet in T.breaths(rel, ws[0][2] - 100, ws[-1][1] + 100, T.WAQF_BREATH_MS) if len(ws) > 1 else []:
        if any(re_ - 150 <= st <= re_ + 400 for _a, _j, st, _en, _p in extras):
            continue
        # Is it a stop between two words, and which word begins after it? (T.word_after_breath: by the letters)
        m = T.word_after_breath(spans, rs, re_, stranded)
        k = spans[m][0] if m is not None and spans[m][0] < n else None
        if k is not None and breath_word and str(k) in breath_word and w[breath_word[str(k)]] is not None:
            k = breath_word[str(k)]  # repair.py: the second model hears this word begin where the voice returns
            if not rs - 3000 < w[k] < re_ + 200:
                continue
            w[k] = re_
        if k is None or not stops(k, quiet) or w[k] - re_ > SNAP_MS:
            continue
        prv = next((w[m] for m in range(k - 1, -1, -1) if w[m] is not None), 0)
        nxt = next((w[m] for m in range(k + 1, n) if w[m] is not None), hi)
        if not prv < re_ < nxt:
            continue
        jumla.add(k)
        # The word begins where the voice returns. But a soft first letter (ف، ح، س، ص…) stays under the quiet
        # threshold, up to 440 ms (al-Hadidi 97:5 «حتى», Benkirane 78:20 «فكانت»: both models hear it before the
        # level rises): an onset the aligner puts inside the quiet is kept. An onset before the quiet is the
        # aligner starting the letter in the previous word's tail: then the voice's return, 200 ms sooner for a
        # soft letter (silence at a clip's start costs nothing, a clipped consonant does).
        ls = T.LETTERS.findall(printed[k])
        soft = bool(ls) and (ls[2] if len(ls) > 2 and ls[0] in 'اٱ' and ls[1] == 'ل' else ls[0]) in SOFT_LETTERS
        at = w[k] if rs + 40 <= w[k] < re_ - 60 else max(rs + 40, re_ - (200 if soft else 0))
        w[k], g[k] = at, max(0, at - rs)
    return {'a': a, 'e': hi, 'w': w, 'g': g, 'j': sorted(jumla)}


def word_voice(rel, x: dict, extras: list[list] = ()) -> list[int]:
    """Voiced ms in each timed word's span; the first utterance of a repeated passage (extras: [ayah, word, start,
    end, score]) lies in the span of the word before it and is not counted."""
    w, e = x['w'], x['e']
    known = [(k, v) for k, v in enumerate(w) if v is not None]
    out = []
    for (_k1, v1), (_k2, v2) in zip(known, known[1:] + [(len(w), e)]):
        inside = [(max(v1, st), min(v2, en)) for _a, _j, st, en, _p in extras if st < v2 and en > v1]
        out.append(T.speech_ms(rel, v1, v2) - (T.speech_ms(rel, min(a for a, _b in inside), max(b for _a, b in inside)) if inside else 0))
    return out


def validate(rel, s: int, x: dict, text: str, letters: int, rate: float | None, maxw: int, extras: list[list] = ()) -> list[str]:
    """Why an entry cannot be trusted (empty: it can). letters: of everything recited in the ayah's stretch."""
    w, e, a = x['w'], x['e'], x['a']
    bad = []
    n = len(T.printed(text))
    if len(w) != n:
        bad.append(f'words: {len(w)} for {n} printed')
    if any(v is None for v in w):
        bad.append(f'words: {sum(v is None for v in w)} without a time')
    known = [(k, v) for k, v in enumerate(w) if v is not None]
    for (k1, v1), (k2, v2) in zip(known, known[1:]):
        if v2 - v1 < 40:
            bad.append(f'words: {k1},{k2} are {v2 - v1} ms apart')
    if known and known[-1][1] >= e - 50:
        bad.append('words: the last word is at the ayah end')
    for (k1, _v), voiced in zip(known, word_voice(rel, x, extras)):
        if voiced < MIN_VOICE_MS:
            bad.append(f'voice: word {k1} has {voiced} ms of voice')
        if voiced > maxw and not (k1 == 0 and T.opening(s, a)):
            bad.append(f'voice: word {k1} has {voiced} ms of voice (> {maxw})')
    for ps, pe, _quiet in T.breaths(rel, w[0], e, T.BREATH_MS):
        for k, v in known:
            if k and ps + 300 < v < pe - EARLY_MS:
                bad.append(f'pause: word {k} onset {pe - v} ms before the voice returns from the pause [{ps},{pe}]')
    if rate and not T.opening(s, a):
        d = abs(math.log((T.speech_ms(rel, w[0], e) + 200) / (letters * rate + 200)))
        if d > (SHORT_DEV if letters < SHORT_LETTERS else DEV_MAX):
            bad.append(f'rate: voiced time off by ×{math.exp(d):.2f}')
    return bad


def load(slug: str, s: int):
    raw = json.load(open(T.path('raw', slug, s, 'json')))
    rel = T.rel_of(T.db(slug, s))
    return raw, rel


def surah_rate(raw: dict, rel) -> float | None:
    xs = [T.speech_ms(rel, r['lo'], r['hi']) / (r['letters'] + r.get('extra_letters', 0)) for r in raw['ayat'] if r['letters'] >= 20]
    return float(np.median(xs)) if len(xs) >= 3 else None


def build_all(slug: str, surahs: list[int]) -> dict:
    cfg = T.reciter(slug)
    q = T.quran(cfg['riwaya'])
    # the recording's own numbers are taken over every surah aligned, also when only some are rebuilt (finish.sh
    # SURAHS=13): the checks of one surah must not depend on which others were built with it
    every = {s: load(slug, s) for s in range(1, 115) if os.path.exists(T.path('raw', slug, s, 'json'))}
    data = {s: every[s] for s in surahs if s in every}
    # the recording's own numbers: ms of voice per letter, the longest plausible word, the low tail of the scores
    rates, voices, scores = [], [], []
    for s, (raw, rel) in every.items():
        for r in raw['ayat']:
            if 'words' not in r:
                continue
            if r['letters'] >= 20:
                rates.append(T.speech_ms(rel, r['lo'], r['hi']) / (r['letters'] + r.get('extra_letters', 0)))
            x = build_one(rel, q[(s, r['a'])]['t'], r['a'], r['lo'], r['hi'], r['words'], 'after', r.get('extras', ()))
            voices += word_voice(rel, x, r.get('extras', ()))[(1 if T.opening(s, r['a']) else 0):]
            scores.append(r['score'])
    rate_all = float(np.median(rates)) if rates else None
    maxw = max(MAXW_FLOOR, int(round(1.15 * float(np.percentile(voices, 99.9)), -2))) if len(voices) > 1000 else MAXW_FLOOR
    med = float(np.median(scores)) if scores else 0.0
    mad = float(np.median(np.abs(np.array(scores) - med))) if scores else 0.0
    score_min = round(med - 5 * 1.4826 * mad, 3)  # five robust sigmas under the recording's median
    cal = {'rate_ms_per_letter': round(rate_all or 0, 1), 'maxw_ms': maxw, 'score_median': round(med, 3), 'score_min': score_min, 'ayat': len(scores)}
    totals = {'ayat': 0, 'ok': 0}
    why: dict[str, int] = {}
    for s, (raw, rel) in data.items():
        rate = surah_rate(raw, rel) or rate_all
        rows, rep = [], []
        for r in raw['ayat']:
            a = r['a']
            text = q[(s, a)]['t']
            totals['ayat'] += 1
            v = {'a': a, 'lo': r['lo'], 'hi': r['hi'], 'score': r.get('score'), 'problems': []}
            if 'words' not in r:
                v['problems'].append('align: ' + r.get('error', 'failed'))
                rows.append({'a': a, 'e': r['hi'], 'w': [r['lo']] + [None] * (len(T.printed(text)) - 1), 'g': [0] + [None] * (len(T.printed(text)) - 1), 'j': [0]})
            else:
                extras = r.get('extras', [])
                tried = [(rule, build_one(rel, text, a, r['lo'], r['hi'], r['words'], rule, extras, r.get('breath_word'))) for rule in RULES]
                checked = [(rule, x, validate(rel, s, x, text, r['letters'] + r.get('extra_letters', 0), rate, maxw, extras)) for rule, x in tried]
                rule, x, bad = next(((ru, x, b) for ru, x, b in checked if not b), checked[0])
                v['rule'] = rule
                v['problems'] += bad
                rows.append(x)
                for side, p in (('start', r['pause_lo']), ('end', r['pause_hi'])):
                    first, last = side == 'start' and a == raw['ayat'][0]['a'], side == 'end' and a == raw['ayat'][-1]['a']
                    if p is None and not (last and r['hi'] >= raw['info']['ms'] - 300):
                        v['problems'].append(f'boundary: no pause at the {side} (joined)')
                    elif p is not None and p[1] - p[0] < BOUNDARY_MS and not first:
                        v['problems'].append(f'boundary: only {p[1] - p[0]} ms of quiet at the {side}')
                if r['score'] < SCORE_FLOOR:
                    v['problems'].append(f'score: {r["score"]:.3f} < {SCORE_FLOOR}')
                elif r['score'] < score_min:
                    v['low_score'] = True  # said, not held: «ءَالَآءِ» alone pulls an ayah down (the model rarely writes ')
                ro = {j: st for j, st, *_ in r['rough']}
                drift = [(j, st - ro[j]) for k, (j, st, *_r) in enumerate(r['words']) if k and j in ro and abs(st - ro[j]) > STABLE_MS]
                if drift:
                    v['problems'].append(f'stable: {len(drift)} words moved, word {drift[0][0]} by {drift[0][1]:+d} ms between the walk and the ayah alone')
                v['word_score_min'] = min(wd[3] for wd in r['words'])
                if extras:  # a repeated passage: its first utterance, for the second model and the listener
                    v['extras'] = extras
                if r.get('repaired'):
                    v['repaired'] = r['repaired']
            v['pause_lo'], v['pause_hi'] = r['pause_lo'], r['pause_hi']
            if not v['problems']:
                totals['ok'] += 1
            for p in v['problems']:
                why[p.split(':')[0]] = why.get(p.split(':')[0], 0) + 1
            rep.append(v)
        with open(T.path('out', slug, s, 'json'), 'w', encoding='utf-8') as f:
            f.write(T.dump_words(rows))
        json.dump({'info': raw['info'], 'calibration': cal, 'ayat': rep}, open(T.path('rep', slug, s, 'json'), 'w'), ensure_ascii=False)
    return {'calibration': cal, 'totals': totals, 'problems': dict(sorted(why.items(), key=lambda kv: -kv[1]))}


def main():
    slug = sys.argv[1]
    surahs = [int(x) for x in sys.argv[2:]] or list(range(1, 115))
    print(json.dumps(build_all(slug, surahs), ensure_ascii=False))


if __name__ == '__main__':
    main()
