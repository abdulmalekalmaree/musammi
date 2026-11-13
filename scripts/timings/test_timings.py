#!/usr/bin/env python3
"""Checks of the correction path and of the second model's comparison: python3 scripts/timings/test_timings.py
(plain asserts, a temporary folder, no audio; exit 1 on a failure)."""
import copy
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import overrides as O  # noqa: E402

fails = 0


def check(label: str, ok: bool, info=''):
    global fails
    print(('OK   ' if ok else 'FAIL ') + label, info if not ok else '')
    fails += 0 if ok else 1


tmp = tempfile.mkdtemp()
O.PUB, O.HERE = os.path.join(tmp, 'pub'), os.path.join(tmp, 'timings')
RW, SL = 'warsh', 'someone'
ROWS = [
    {'a': 1, 'e': 5000, 'w': [1000, 2000, 3000], 'g': [0, 100, 60], 'j': [0]},
    {'a': 2, 'e': 9000, 'w': [5000, 6000, 7000, 8000], 'g': [0, 80, 400, 20], 'j': [0, 2]},
    {'a': 3, 'e': 12000, 'w': [9000, 10000], 'g': [0, 40], 'j': [0]},
]


def publish(rows, doubted):
    """What publish.py does: the app's file with every entry, the review file with the doubted ones."""
    p = O.words_file(RW, SL, 7)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w').write(json.dumps(rows, separators=(',', ':')))
    marked = {(m['s'], m['a'] + d) for m in O.load(O.marks_file(RW, SL), {'marks': []})['marks'] for d in (-1, 0, 1)}
    review = {'reciter': SL, 'riwaya': RW, 'ayat': {f'7:{x["a"]}': {'why': doubted.get(x['a'], []), 'entry': x} for x in rows if x['a'] in doubted or (7, x['a']) in marked}}
    O.save(O.review_file(RW, SL), review)
    return O.apply(RW, SL, quiet=True)


read = lambda: {x['a']: x for x in json.load(open(O.words_file(RW, SL, 7)))}

# 1. a doubted ayah is published without word times, its neighbours untouched
st = publish(copy.deepcopy(ROWS), {2: ['cut: word 2 is heard 700 ms before its clip starts']})
r = read()
check('doubted ayah: boundaries only', r[2] == {'a': 2, 'e': 9000, 'w': [5000, None, None, None], 'g': [0, None, None, None], 'j': [0]}, r[2])
check('its neighbours keep their words', r[1] == ROWS[0] and r[3] == ROWS[2])
check('held is counted', st['held'] == 1 and not st['errors'], st)

# 2. a word marked from a listen, then accepted
O.add_marks(RW, SL, [{'s': 7, 'a': 2, 'word': 2, 'start': 6800}])
check('a mark alone does not publish a doubted ayah', read()[2]['w'][1] is None)
st = O.add_marks(RW, SL, [{'s': 7, 'a': 2, 'ok': True}])
r = read()
check('accepted: the aligner\'s entry with the mark', r[2]['w'] == [5000, 6000, 6800, 8000] and r[2]['j'] == [0, 2], r[2])
check('accepted is counted', st['accepted'] == 1 and st['held'] == 0, st)

# 3. applying again changes nothing
before = open(O.words_file(RW, SL, 7)).read()
O.apply(RW, SL, quiet=True)
O.apply(RW, SL, quiet=True)
check('apply is idempotent', open(O.words_file(RW, SL, 7)).read() == before)

# 4. an ayah start moves the previous ayah's end; a word end sets the free time before the next word
O.add_marks(RW, SL, [{'s': 7, 'a': 2, 'start': 5200}, {'s': 7, 'a': 2, 'word': 0, 'end': 5900}, {'s': 7, 'a': 2, 'word': 3, 'end': 8800}])
r = read()
check('ayah start mark: this ayah and the end of the one before', r[2]['w'][0] == 5200 and r[1]['e'] == 5200, (r[1], r[2]))
check('word end mark: free time before the next word', r[2]['g'][1] == 100, r[2])
check('end of the last word: the ayah end, and the next ayah\'s start', r[2]['e'] == 8800 and r[3]['w'][0] == 8800, (r[2], r[3]))

# 5. a jumla added and removed
O.add_marks(RW, SL, [{'s': 7, 'a': 2, 'word': 1, 'jumla': True}, {'s': 7, 'a': 2, 'word': 2, 'jumla': False}])
check('jumla marks', read()[2]['j'] == [0, 1], read()[2])

# 6. a re-alignment: new numbers from the aligner, the marks come back over them
new = copy.deepcopy(ROWS)
for x in new:
    x['w'] = [v + 30 for v in x['w']]
    x['e'] += 30
st = publish(new, {2: ['onset: word 2 is heard 500 ms before its onset']})
r = read()
check('after a re-alignment the marks are re-applied', r[2]['w'] == [5200, 6030, 6800, 8030] and r[2]['e'] == 8800 and r[2]['j'] == [0, 1] and r[1]['e'] == 5200 and r[3]['w'][0] == 8800, r)
check('and unmarked words follow the new alignment', r[1]['w'] == [1030, 2030, 3030] and r[3]['e'] == 12030, r)

# 7. a mark that breaks the order is refused: the ayah is held, the error is said
st = O.add_marks(RW, SL, [{'s': 7, 'a': 3, 'word': 1, 'start': 100}])
r = read()
check('a word marked before the one before it: held and reported', r[3]['w'] == [8800, None] and any('7:3' in e for e in st['errors']), (r[3], st))

# 8. dropping the marks of an ayah brings the aligner's entry back
data = O.load(O.marks_file(RW, SL), {'marks': []})
data['marks'] = [m for m in data['marks'] if m['a'] != 3]
O.save(O.marks_file(RW, SL), data)
st = O.apply(RW, SL, quiet=True)
check('unmarked: the aligner\'s entry returns', read()[3]['w'] == [8800, 10030] and not st['errors'], (read()[3], st))

# 9. ayat the recording does not have (reciters.json "absent"): published with no time, untouched by the marks, and
#    a boundary mark moves the ayah heard before the gap, not the missing one
data['marks'] = []
O.save(O.marks_file(RW, SL), data)
try:
    import tlib as T
except ImportError as e:
    print('skipped the absent checks:', e)
else:
    gap = [ROWS[0], T.absent_row(2, 4, ROWS[0]['e']), {**ROWS[2], 'w': [5600, 10000]}]
    check('an absent ayah: no time at all, the previous end', gap[1] == {'a': 2, 'e': 5000, 'w': [None] * 4, 'g': [None] * 4, 'j': [0]} and O.gone(gap[1]), gap[1])
    st = publish(copy.deepcopy(gap), {})
    check('apply leaves it as it is, with no error', read()[2] == gap[1] and not st['errors'] and st['held'] == 0, (read()[2], st))
    st = O.add_marks(RW, SL, [{'s': 7, 'a': 3, 'start': 5400}])
    r = read()
    moved = {**gap[1], 'e': 5400}  # no time at all, and the end of the ayah before it wherever that now is
    check('a start mark after the gap ends the ayah before the gap, and the absent ayah\'s end follows it', r[3]['w'][0] == 5400 and r[1]['e'] == 5400 and r[2] == moved, r)
    st = O.add_marks(RW, SL, [{'s': 7, 'a': 2, 'start': 5100}])
    check('a mark on the absent ayah is refused and said', read()[2] == moved and any('7:2' in e for e in st['errors']), (read()[2], st))
    data9 = O.load(O.marks_file(RW, SL), {'marks': []})
    data9['marks'] = [m for m in data9['marks'] if m['a'] != 2] + [{'s': 7, 'a': 1, 'end': 5200}]
    O.save(O.marks_file(RW, SL), data9)
    st = O.apply(RW, SL, quiet=True)
    r = read()
    check('an end mark before the gap: the ayah after the gap keeps the start its own mark gives it', r[1]['e'] == 5200 and r[2] == {**gap[1], 'e': 5200} and r[3]['w'][0] == 5400 and not st['errors'], (r, st))
    save_cfg = T.reciters
    T.reciters = lambda: {'x': {'riwaya': 'warsh', 'absent': {'13': [[15, 17], [20, 20]]}}}
    check('absent ranges are inclusive, per surah', T.absent('x', 13) == {15, 16, 17, 20} and T.absent('x', 12) == set(), T.absent('x', 13))
    T.reciters = save_cfg
    import numpy as np
    db_ = np.concatenate([np.random.default_rng(1).uniform(-30, -10, 6000), np.full(9000, -120.0)]).astype(np.float32)
    rel_ = T.rel_of(db_)
    check('digital silence is quiet even where it fills the threshold window', T.speech_ms(rel_, 60_000, 150_000) == 0 and T.speech_ms(rel_, 0, 60_000) > 30_000, T.speech_ms(rel_, 60_000, 150_000))

    # 10. a stretch of the file left out (reciters.json "skip": a passage the file has twice, a slip read again): quiet
    #     for every reader, and the ayah boundary that falls in it moves to its edges
    T.reciters = lambda: {'x': {'riwaya': 'warsh', 'skip': {'2': [[30_000, 90_000]]}}}
    check('skip spans per surah, none elsewhere (and none for an unknown slug)', T.skip('x', 2) == [(30_000, 90_000)] and T.skip('x', 3) == [] and T.skip('y', 2) == [])
    check('a boundary in the skip: the ayah before ends at its start', T.skip_bounds('x', 2, 20_000, 60_000) == (20_000, 30_000, False))
    check('and the ayah after begins at its end', T.skip_bounds('x', 2, 60_000, 95_000) == (90_000, 95_000, False))
    check('a skip inside an ayah is said', T.skip_bounds('x', 2, 20_000, 95_000)[2] is True)
    check('an ayah away from it is left alone', T.skip_bounds('x', 2, 1_000, 20_000) == (1_000, 20_000, False))
    before = [[0, 20_000, 24_000], [1, 25_000, 29_500]]
    after = [[0, 90_200, 92_000], [1, 92_500, 94_000]]
    check('a skip between two ayat by their words is their boundary', T.skip_between('x', 2, before, after) == (30_000, 90_000))
    check('even when the walk stretched the word next to it across (5:10 «وعد» began before the hole)', T.skip_between('x', 2, before, [[0, 29_700, 91_000], [1, 92_500, 94_000]]) == (30_000, 90_000)
          and T.skip_between('x', 2, [[0, 20_000, 24_000], [1, 25_000, 91_000]], after) == (30_000, 90_000)
          and T.skip_between('x', 2, before, [[0, 29_000, 29_600], [1, 29_700, 90_800], [2, 91_000, 92_000]]) == (30_000, 90_000))
    check('not when the next ayah\'s words are inside it, nor for two ayat after it', T.skip_between('x', 2, before, [[0, 40_000, 41_000], [1, 50_000, 60_000]]) is None
          and T.skip_between('x', 2, [[0, 91_000, 92_000], [1, 93_000, 94_000]], [[0, 95_000, 96_000], [1, 97_000, 98_000]]) is None)
    wdir = tempfile.mkdtemp()
    save_work, T.WORK = T.WORK, wdir
    np.save(T.path('db', 'x', 2, 'npy'), np.full(15_000, -15.0, dtype=np.float16))  # 150 s of voice
    d2 = T.db('x', 2)
    check('the loudness is digital silence in the skip, voice around it', (d2[3000:9000] == -120).all() and (d2[:3000] == -15).all() and (d2[9000:] == -15).all())
    check('so the walk sees no voice there', T.speech_ms(T.rel_of(d2), 30_000, 90_000) == 0 and T.speech_ms(T.rel_of(d2), 0, 30_000) > 20_000)
    T.WORK = save_work
    T.reciters = save_cfg

# ── the second model's comparison ──
try:
    import crosscheck as X
except ImportError as e:  # numpy missing here
    print('skipped the comparison checks:', e)
else:
    d, m = X.infix('قلهواللهاحد', 'الرحيمقلهواللهاحداللهالصمد')
    check('letters found inside what was heard', d == 0 and m[0] == 6, (d, m))
    d, m = X.infix('اللهالصمد', 'قلهواللهاحداللهالصمد')
    check('the nearest full match wins', d == 0, (d, m))
    check('skeleton levels hamza and alef forms', X.skeleton('اِ۬لْمُومِنُونَ') == 'المومنون' and X.skeleton('شَےْءٖ') == 'شي' and X.skeleton('أَحْسَنُ') == 'احسن', X.skeleton('شَےْءٖ'))
    x = {'a': 1, 'e': 9000, 'w': [1000, 3000, 6000], 'g': [0, 60, 500], 'j': [0, 2]}
    wt = {'cer': 0.0, 'first': [1040, 3050, 6100], 'last': [2000, 4000, 8000], 'before': 0, 'after': 0, 'inside': 0}
    check('a right ayah passes', X.check_ayah(x, wt) == [], X.check_ayah(x, wt))
    check('a jumla whose word is heard before the pause ends', any(p.startswith('cut') for p in X.check_ayah(x, {**wt, 'first': [1040, 3050, 5000]})))
    check('a pause given to the wrong word', any(p.startswith('pause') for p in X.check_ayah(x, {**wt, 'first': [1040, 6050, 6800]})))
    check('a neighbour\'s word inside the clip', any(p.startswith('spill') for p in X.check_ayah(x, {**wt, 'after': 6})))
    check('a repeated passage', any(p.startswith('repeat') for p in X.check_ayah(x, {**wt, 'inside': 9})))
    check('a little late alone is not an error (a ghunna, a madd)', X.check_ayah(x, {**wt, 'first': [1040, 3900, 6100]}) == [])
    check('a word first heard 1.5 s after its onset is doubted', any(p.startswith('onset') for p in X.check_ayah(x, {**wt, 'first': [1040, 4500, 6100]})))

    # the next ayah begun and abandoned inside this ayah's stretch, written a letter short by the second model
    said = 'قلهواللهاحد' + 'اللهالصم'
    heard_l = [[c, 1000 + 100 * n] for n, c in enumerate(said)]
    xa = {'a': 1, 'e': 3200, 'w': [1000, 1200, 1500, 1900], 'g': [0, 0, 0, 0], 'j': [0]}
    wta = X.word_times(xa, 'قُلْ هُوَ اَ۬للَّهُ أَحَدٌ', 112, heard_l, True, [(2200, -1, 'الله'), (2600, -1, 'الصمد')])
    check('abandoned words of the next ayah, known and heard a letter short, are not a neighbour\'s word', wta['after'] == 0 and X.check_ayah(xa, wta) == [], (wta['after'], wta['cer']))
    wtb = X.word_times(xa, 'قُلْ هُوَ اَ۬للَّهُ أَحَدٌ', 112, heard_l, True)
    check('unknown, they are', wtb['after'] >= 4 and any(p.startswith('spill') for p in X.check_ayah(xa, wtb)), wtb['after'])

    # ── an onset left inside the madd before a word that begins with a hamza: moved only when all three agree ──
    import numpy as np
    import tlib as T
    words = ['أَيُّكُمُۥٓ', 'أَحْسَنُ', 'عَمَلاٗۖ']
    rel = np.full(1000, 12.0, dtype=np.float32)  # 10 s of voice, 12 dB over the quiet threshold
    rel[289:295] = 2.0  # the closure of the hamza at 2.89–2.95 s
    base = {'a': 2, 'e': 9000, 'w': [500, 1500, 4000], 'g': [0, 0, 0], 'j': [0]}
    heard = {'first': [520, 2900, 3990]}
    letters = {0: [500, 600, 700, 800], 1: [1500, 2996, 3096, 3236], 2: [4000, 4100, 4200]}
    x = copy.deepcopy(base)
    moved = X.settle(x, heard, words, letters, rel)
    check('a hamza left 1.4 s early in the madd is moved to where it is heard', moved == [[1, 1500, 2920]] and x['w'] == [500, 2920, 4000], (moved, x))
    check('and the ayah then passes', X.check_ayah(x, {**wt, **heard, 'last': [900, 3500, 8000]}) == [], X.check_ayah(x, {**wt, **heard, 'last': [900, 3500, 8000]}))
    x = copy.deepcopy(base)
    check('no dip in the level at the heard time: not moved', X.settle(x, heard, words, letters, np.full(1000, 12.0, dtype=np.float32)) == [] and x == base)
    x = copy.deepcopy(base)
    check('the aligner\'s own letters are not at the heard time: not moved', X.settle(x, heard, words, {**letters, 1: [1500, 1600, 1700, 1800]}, rel) == [] and x == base)
    x = copy.deepcopy(base)
    check('a word that begins with a consonant (a ghunna before it) is not moved', X.settle(x, heard, ['رَجُلٞ', 'يَسْع۪ىٰ', 'عَمَلاٗۖ'], letters, rel) == [] and x == base)
    x = {**copy.deepcopy(base), 'j': [0, 1]}
    check('a jumla start is the pause\'s, not moved', X.settle(x, heard, words, letters, rel) == [])
    x = copy.deepcopy(base)
    check('a word heard where the aligner put it is not moved', X.settle(x, {'first': [520, 1490, 3990]}, words, letters, rel) == [])

    # ── the aligner's helpers ──
    check('a final vowel dropped at a stop does not say where the word ended', T.last_sound([353405, 354426, 355487]) == 354426 and T.last_sound([100]) == 100)
    # a breath, then «أَنَّ لَهُمُ»: the hamza was left 2.4 s before its «a», before the breath (18:2)
    spans = [[10, 27518, 28619, 0.29, [27518, 27558, 27598, 28599]], [11, 30861, 34103, 0.25, [30861, 33322, 33983, 34083]], [12, 34163, 34603, 0.21, [34163, 34243, 34343]]]
    check('a word whose hamza is stranded before the breath is still the word after it', T.word_after_breath(spans, 32420, 33280, {11}) == 1, T.word_after_breath(spans, 32420, 33280, {11}))
    check('but a consonant said before the breath is not', T.word_after_breath(spans, 32420, 33280) == 2, T.word_after_breath(spans, 32420, 33280))
    check('where such a word begins after a stop', T.voice_start('أَنَّ', [30861, 33322, 33983, 34083], 33280 - 350) == 33322 and T.voice_start('لَهُمُ', [30861, 33322, 33983], 32930) == 30861)
    # a breath, the first syllable of the next word, then the closure of its doubled letter (18:63 «فَارْتَدَّا»)
    lvl = np.full(3000, 13.0, dtype=np.float32)
    lvl[1000:1070] = -12.0  # the breath, 10.00–10.70 s
    lvl[1095:1120] = -4.0  # the closure, 10.95–11.20 s
    check('a breath is not joined to a closure across a spoken syllable', T.pauses(lvl, 9000, 12000, 100) == [(10000, 10700, 700, 700), (10950, 11200, 250, 250)], T.pauses(lvl, 9000, 12000, 100))
    lvl[1070:1095] = 2.0  # an inhale instead of the syllable
    check('but it is across an inhale', T.pauses(lvl, 9000, 12000, 100) == [(10000, 11200, 950, 700)], T.pauses(lvl, 9000, 12000, 100))
    # ── al-Kouchi v2 swapped in only where clearly better (kouchi_swap.decide) ──
    import kouchi_swap as KS
    ok2 = {'problems': [], 'onset_diffs': [0, 20, 30]}
    v2e = {'a': 1, 'e': 9000, 'w': [1000, 3000], 'g': [0, 300], 'j': [0, 1]}
    good, bad = {'clips': 2, 'start_bad': []}, {'clips': 2, 'start_bad': [1]}
    late = {'problems': ['cut: word 1 is heard 400 ms before its clip starts'], 'onset_diffs': [0, 400, 30]}
    check('v1 right: kept', KS.decide(ok2, ok2, v2e, good, good)[0] is False)
    check('v1 late, v2 clean and closer: swapped', KS.decide(late, ok2, v2e, good, good)[0] is True)
    check('v1 clip cut mid-phrase, not flagged: swapped', KS.decide(ok2, ok2, v2e, bad, good) == (True, 'v1 clip starts wrong'))
    check('v2 held: kept', KS.decide(late, ok2, {**v2e, 'w': [1000, None]}, bad, good)[0] is False)
    check('v2 flagged: kept', KS.decide(late, {'problems': ['onset: x']}, v2e, bad, good)[0] is False)
    check('a v2 clip starting wrong: kept', KS.decide(late, ok2, v2e, bad, bad)[0] is False)
    check('v2 clips not heard: kept', KS.decide(late, ok2, v2e, bad, None)[0] is False)
    check('v1 late but v2 farther from the second model, v1 clips right: kept', KS.decide(late, {**ok2, 'onset_diffs': [0, 500, 500]}, v2e, good, good)[0] is False)
    import align as AL
    try:
        import torch
    except ImportError:
        print('skipped the CTC length check: no torch here')
    else:
        fake = AL.Surah.__new__(AL.Surah)
        fake.fms, fake.torch = 20.0, torch
        fake.em = torch.zeros(10, 5)  # 10 frames
        try:
            fake.fa(0, 180, [1, 1, 1, 1, 2, 3])  # 6 letters, 9 frames with the blanks between the repeats
            said = 'no error'
        except ValueError as e:
            said = str(e)
        check('letters that cannot fit (blanks between repeats counted): a ValueError, which every caller handles', 'frames' in said, said)
    check('opening letters are one word (one start, every name\'s letters)', AL.Surah.one_per_word([(0, 'ya'), (0, 'sin'), (1, 'walquran')]) == [(0, 'yasin'), (1, 'walquran')])

# ── where the app may cut (K1, 2026-11-13): stops.py mirrors audio.ts, stopfix.py writes the marks ──
try:
    import numpy as np
    import stops as S
    import stopfix as F
except ImportError as e:
    print('skipped the stop checks:', e)
else:
    check('waqf marks by printed word (on it, inside it before a last alif, a token of its own)', S.waqf_words('أَلَٓمِّٓۖ ذَٰلِكَ لَا رَيْبَۖ فِيهِ ١') == [0, 3] and S.waqf_words('مَفْعُولۖاً كلمة ۖ كلمة') == [0, 1])
    # the made ayah of test/fath_run.ts: a mark where he stops (jumla at 2), a breath with no mark (3), a mark read through
    x = {'a': 1, 'e': 9000, 'w': [1000, 2000, 3600, 4800, 5600, 6600, 7600], 'g': [0, 60, 800, 420, 60, 0, 60], 'j': [0, 2, 3]}
    mk = [1, 4]
    check('a clip ends after a mark where he stops, not at a breath with no mark nor at a mark he reads through', [m for m in range(7) if S.stops_after(x, mk, m)] == [1, 6] and S.stop_word(x, mk, 2) == 6)
    check('…in the middle of his pause, at most 400 ms before the voice returns (audio.ts restAfter)', S.rest_after(x, 1) == 3200 and S.rest_after({**x, 'g': [0, 60, 1800, 420, 60, 0, 60]}, 1) == 3200 and S.rest_after(x, 6) == 9000)
    check('a clip placed after a stop starts up to 250 ms before the voice (audio.ts leadBefore)', S.lead_before(x, 2, True) == 3350 and S.lead_before(x, 2, False) == 3500 and S.lead_before(x, 1, False) == 1940 and S.lead_before(x, 0, True) == 1000)

    # a level track: voice 12 dB over the quiet level, his pauses under it
    def level(spans, n=4000, noise=(), soft=()):
        L = S.Level.__new__(S.Level)
        rel = np.full(n, 12.0, dtype=np.float32)
        for a, b in spans:
            rel[a // 10: b // 10] = -10.0
        for a, b in soft:  # a soft word: over the quiet level, under the level a pause may hold
            rel[a // 10: b // 10] = 2.0
        for a, b in noise:  # the room riding at the threshold: 30 ms over it, 20 ms under
            for f in range(a // 10, b // 10):
                rel[f] = 1.5 if (f % 5) < 3 else -2.0
        L.rel, L.n, L.speech = rel, n, 5.0
        return L

    L = level([(3000, 3800), (9000, 9700), (12000, 12250)], noise=[(20000, 20900)])
    check('pauses on the level', [p[:2] for p in L.pauses(0, 15000)] == [(3000, 3800), (9000, 9700), (12000, 12250)], L.pauses(0, 15000))
    check('a pause in which the room rides at the quiet level is one (no 100 ms under it: tlib.pauses sees none)', [p[:2] for p in L.pauses(19000, 22000)] == [(20000, 20900)] and L.pauses(19000, 22000)[0][2] >= 150, L.pauses(19000, 22000))
    check('an end in his pause is right; in the voice, at its brink, or with speech left before the next word, not', L.end(3400, 3800)[0] == 'ok' and L.end(2900, 3800)[0] == 'voice' and L.end(3020, 3800)[0] == 'voice' and L.end(3750, None)[0] == 'brink' and L.end(3400, 9000)[0] == 'tail', [L.end(3400, 3800), L.end(2900, 3800), L.end(3020, 3800), L.end(3750, None), L.end(3400, 9000)])
    check('a start in his pause is right, in the voice not', L.start(3550)[0] == 'ok' and L.start(3900)[0] == 'voice' and L.start(2950)[0] == 'voice', [L.start(3550), L.start(3900), L.start(2950)])
    check('a cut in a quiet of 250 ms is at no stop of his (a letter, or two ayat he joins)', L.end(12100, None, True)[0] == 'short' and L.end(3400, 3800, True)[0] == 'ok', L.end(12100, None, True))
    Lq = level([(39000, 40000)])
    check('the file\'s own end: right where the file ends in his silence, the recording\'s cut where it ends in the voice', Lq.end(40000, None)[0] == 'ok' and Lq.end(39900, None)[0] == 'ok' and L.end(40000, None)[0] == 'file' and L.end(39700, None)[0] == 'voice', [Lq.end(40000, None), L.end(40000, None), L.end(39700, None)])

    # the fixer on a made surah. Ayah 1: its mark (word 1) where he stops 3000–3800, but the file puts word 2 at 4100
    # (after its first syllable) with 1500 ms "free"; a jumla at word 4 after a mark where the audio has no pause.
    # Its end is in the voice (8000) while he stops 9000–9700. Ayah 2 is joined to ayah 3 (no pause at 15000).
    q = {(9, 1): {'t': 'كلمة كلمةۖ كلمة كلمةۖ كلمة كلمة'}, (9, 2): {'t': 'كلمة كلمة كلمة'}, (9, 3): {'t': 'كلمة كلمة'}}
    rows = [
        {'a': 1, 'e': 8000, 'w': [1000, 2000, 4100, 5000, 6000, 7000], 'g': [0, 60, 1500, 0, 300, 0], 'j': [0, 2, 4]},
        {'a': 2, 'e': 15000, 'w': [8000, 11000, 13000], 'g': [0, 60, 60], 'j': [0]},
        {'a': 3, 'e': 20000, 'w': [15000, 17000], 'g': [0, 60], 'j': [0]},
    ]
    Lf = level([(0, 900), (3000, 3800), (9000, 9700), (19500, 21000)], n=2100)
    counts, places = {}, []
    marks = F.fix_pass(Lf, rows, 9, q, counts, places, True)
    kinds = [(m['a'], m.get('word'), 'end' if 'end' in m else 'start' if 'start' in m else 'jumla', m.get('end', m.get('start', m.get('jumla')))) for m in marks]
    check('the pause after a mark written where the audio has it (the word at the voice\'s return, the pause\'s start)', (1, 2, 'start', 3800) in kinds and (1, 1, 'end', 3000) in kinds, kinds)
    check('a jumla after a mark with no pause on the audio is dropped', (1, 4, 'jumla', False) in kinds, kinds)
    check('an ayah end in the voice moves to the middle of his pause', (1, None, 'end', 9350) in kinds and rows[0]['e'] == 9350 and rows[1]['w'][0] == 9350, kinds)
    check('two ayat with no pause between them: the second is marked as joined', (3, 0, 'jumla', False) in kinds and rows[2]['j'] == [], kinds)
    check('nothing else is touched', len(marks) == 5 and counts.get('pause') == 1 and counts.get('drop') == 1 and counts.get('end') == 1 and counts.get('joined') == 1, (len(marks), counts))
    check('a second look changes nothing', F.fix_pass(Lf, rows, 9, q, {}, [], False) == [])
    check('the cuts are then in the silence', Lf.end(S.rest_after(rows[0], 1), rows[0]['w'][2])[0] == 'ok' and Lf.start(S.lead_before(rows[0], 2, True))[0] == 'ok' and Lf.end(rows[0]['e'], None, True)[0] == 'ok')
    # a soft word before the stop («أَحَقٌّ هُوَۖ قُلِ»): the level reads it as part of one long pause that began before it
    # (2600–5000), and he stops beyond doubt after it (4000–5000). The stop stays, in every pass.
    qs = {(9, 1): {'t': 'كلمة كلمة كلمةۖ كلمة كلمة'}}
    soft_rows = [{'a': 1, 'e': 9000, 'w': [1000, 2000, 3400, 5000, 7000], 'g': [0, 60, 60, 900, 60], 'j': [0, 3]}]
    Ls = level([(0, 900), (2600, 3400), (4000, 5000), (8500, 10000)], n=1000, soft=[(3400, 4000)])
    check('…the level reads the soft word as part of his pause', [p[:2] for p in Ls.pauses(2000, 6000, 400)] == [(2600, 5000)], Ls.pauses(2000, 6000, 400))
    passes = [F.fix_pass(Ls, soft_rows, 9, qs, {}, [], n == 0) for n in range(3)]
    check('a stop after a soft word is kept, and no pass undoes what another did', soft_rows[0]['j'] == [0, 3] and not any(m.get('jumla') is False for ms in passes for m in ms) and passes[1] == [] and passes[2] == [], (soft_rows, passes))
    # a surah's last ayah whose end is in the voice: to 0.5 s after the voice stops; a file that ends in the voice: to its end
    last = lambda e, spans, n: (lambda r, c: (F.fix_pass(level(spans, n=n), r, 9, q, c, [], True), r[0]['e'], c))([{'a': 3, 'e': e, 'w': [15000, 17000], 'g': [0, 60], 'j': [0]}], {})
    mk1, e1, _c1 = last(18000, [(18400, 21000)], 2100)
    mk2, e2, c2 = last(20000, [], 2030)
    check('the last ayah ends in the voice: its end moves to 0.5 s after the voice stops', e1 == 18900 and [m['end'] for m in mk1] == [18900], (mk1, e1))
    check('the file itself ends in the voice: the ayah plays to the file\'s end', e2 == 20300 and [m['end'] for m in mk2] == [20300] and c2.get('last end (the file itself ends in the voice)') == 1, (mk2, e2, c2))
    # an ayah held without word times: its boundary is looked for by its own (doubted) word times, never before its last word
    held = [{'a': 1, 'e': 8000, 'w': [1000, None, None, None, None, None], 'g': [0, None, None, None, None, None], 'j': [0]},
            {'a': 2, 'e': 15000, 'w': [8000, 11000, 13000], 'g': [0, 60, 60], 'j': [0]}]
    full = [{'a': 1, 'e': 8000, 'w': [1000, 2000, 4100, 5000, 6000, 7900], 'g': [0, 60, 1500, 0, 300, 0], 'j': [0]}, held[1]]
    mk3 = F.fix_pass(level([(7000, 7600), (9000, 9700)], n=2100), held, 9, q, {}, [], True, frozenset(), full)
    check('…a held ayah: the pause before its last word (7000–7600, word at 7900) is not taken for its end', [m.get('end') for m in mk3 if 'end' in m] == [9350] and held[0]['e'] == 9350, mk3)

# ── marks: an ayah joined to the one before; an ayah held after a check ──
ROWS4 = [
    {'a': 1, 'e': 5000, 'w': [1000, 2000, 3000], 'g': [0, 100, 60], 'j': [0]},
    {'a': 2, 'e': 9000, 'w': [5000, 6000, 7000, 8000], 'g': [0, 80, 400, 20], 'j': [0, 2]},
]
SL4 = 'someone-else'
p4 = O.words_file(RW, SL4, 3)
os.makedirs(os.path.dirname(p4), exist_ok=True)
open(p4, 'w').write(json.dumps(ROWS4, separators=(',', ':')))
read4 = lambda: {x['a']: x for x in json.load(open(p4))}
st = O.add_marks(RW, SL4, [{'s': 3, 'a': 2, 'word': 0, 'jumla': False}])
check('a mark says the reciter joins an ayah to the one before: no 0 in its j', read4()[2]['j'] == [2] and not st['errors'], (read4()[2], st))
O.add_marks(RW, SL4, [{'s': 3, 'a': 2, 'word': 0, 'jumla': True}])
check('…and another that he does stop there', read4()[2]['j'] == [0, 2], read4()[2])
O.hold(RW, SL4, 3, 1, 'second model (clipstops.py): the clip from word 1 is not its words')
st = O.apply(RW, SL4, quiet=True)
check('an ayah held after a check: published without word times, its entry kept for the listener', read4()[1]['w'] == [1000, None, None] and st['held'] == 1 and O.load(O.review_file(RW, SL4), {})['ayat']['3:1']['entry']['w'] == [1000, 2000, 3000], read4()[1])
O.add_marks(RW, SL4, [{'s': 3, 'a': 2, 'word': 0, 'jumla': False}])
O.hold(RW, SL4, 3, 2, 'second model (clipstops.py): the clip from word 2 is not its words')
O.apply(RW, SL4, quiet=True)
check('a held ayah that is joined to the one before stays joined (no 0 in its j)', read4()[2] == {'a': 2, 'e': 9000, 'w': [5000, None, None, None], 'g': [0, None, None, None], 'j': []}, read4()[2])
st = O.add_marks(RW, SL4, [{'s': 3, 'a': 1, 'ok': True}])
check('…until a listener accepts it', read4()[1]['w'] == [1000, 2000, 3000] and st['accepted'] == 1, read4()[1])

print('FAILED' if fails else 'all passed')
sys.exit(1 if fails else 0)
