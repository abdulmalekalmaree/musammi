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
    check('late alone is not an error (long madd)', X.check_ayah(x, {**wt, 'first': [1040, 4500, 6100]}) == [])

print('FAILED' if fails else 'all passed')
sys.exit(1 if fails else 0)
