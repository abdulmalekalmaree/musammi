#!/usr/bin/env python3
"""Corrections to a recording's word timings, kept apart from the aligner's output and applied over it every time.

  python3 scripts/timings/overrides.py apply RIWAYA SLUG            re-apply every mark (after any re-alignment, any edit)
  python3 scripts/timings/overrides.py mark RIWAYA SLUG S:A [--ok] [--start MS] [--end MS]
                                            [--word K --start MS | --word K --end MS | --word K --jumla yes|no]
                                            [--w MS,MS,…] [--note TEXT] [--by NAME]
  python3 scripts/timings/overrides.py show RIWAYA SLUG S:A         the ayah: words, times, jumlas, why it is doubted
  python3 scripts/timings/overrides.py unmark RIWAYA SLUG S:A       drop the ayah's marks (the aligner's entry returns)
  python3 scripts/timings/overrides.py hold RIWAYA SLUG S:A --why TEXT   doubt an ayah: no word times until an "ok" mark

Three files per recording, all small and in the repo:
  client/public/riwayat/RIWAYA/words/SLUG/NNN.json   what the app plays (scripts/build_word_timings.py's format)
  scripts/timings/review/RIWAYA/SLUG.json            "ayat": {"S:A": {"why": [...], "entry": {...}}}: the aligner's own
        entry of every ayah that failed a check (why) or carries a mark (why may be empty). Never changed by a mark.
  scripts/timings/overrides/RIWAYA/SLUG.json         "marks": [...], what a listener decided, in order
The app's entry of an ayah = the aligner's entry + its marks. An ayah that failed a check and has no "ok" mark is
published without word times (the app then plays it from its start, as it does for a surah without timings).
Marks (ms in the surah's file; word K = the K-th printed word of the ayah, 0-based, as in the app's files):
  {"s":2,"a":255,"ok":true}                 listened: right as it stands (with the marks below, if any)
  {"s":2,"a":255,"start":123400}            the ayah starts here (the previous ayah ends here too, unless it has its own end mark)
  {"s":2,"a":255,"end":180250}              the ayah ends here (the next ayah starts here too, unless it has its own start mark)
  {"s":2,"a":255,"word":3,"start":125000}   word 3 begins here
  {"s":2,"a":255,"word":3,"end":126100}     word 3 ends here: the free time before word 4 (a clip that stops after
                                            word 3 stops at most 100 ms before word 4); on the last word: the ayah end
  {"s":2,"a":255,"word":3,"jumla":true}     a jumla (a breath of the reciter) starts at word 3; false: it does not
  {"s":2,"a":45,"word":0,"jumla":false}     the reciter joins this ayah to the one before, with no pause between them
                                            (its j then has no 0): no clip ends or starts between the two ayat, the app
                                            plays on to his next stop (audio.ts stopsAfter). true: he does stop there
  {"s":2,"a":255,"w":[…]}                   every word onset at once
Every mark may carry "by", "at", "note". Marks are checked when applied: onsets must increase inside the ayah.
"""
import copy
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PUB = os.path.join(ROOT, 'client', 'public', 'riwayat')


def words_file(riwaya: str, slug: str, s: int) -> str:
    return os.path.join(PUB, riwaya, 'words', slug, f'{s:03d}.json')


def review_file(riwaya: str, slug: str) -> str:
    return os.path.join(HERE, 'review', riwaya, slug + '.json')


def marks_file(riwaya: str, slug: str) -> str:
    return os.path.join(HERE, 'overrides', riwaya, slug + '.json')


def load(path: str, default):
    return json.load(open(path, encoding='utf-8')) if os.path.exists(path) else default


def dumps(data: dict) -> str:
    """One ayah, one mark per line: a correction shows as one changed line in a diff."""
    line = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    out = ['{']
    items = list(data.items())
    for n, (k, v) in enumerate(items):
        comma = ',' if n + 1 < len(items) else ''
        if k in ('ayat', 'joined') and isinstance(v, dict) and v:
            sub = list(v.items())
            out.append(f' {json.dumps(k)}: {{')
            out += [f'  {json.dumps(kk)}: {line(vv)}' + (',' if i + 1 < len(sub) else '') for i, (kk, vv) in enumerate(sub)]
            out.append(' }' + comma)
        elif k == 'marks' and v:
            out.append(' "marks": [')
            out += ['  ' + json.dumps(m, ensure_ascii=False) + (',' if i + 1 < len(v) else '') for i, m in enumerate(v)]
            out.append(' ]' + comma)
        else:
            out.append(f' {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}' + comma)
    out.append('}')
    return '\n'.join(out) + '\n'


def save(path: str, data: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + '.tmp', 'w', encoding='utf-8') as f:
        f.write(dumps(data))
    os.replace(path + '.tmp', path)


def gone(x: dict) -> bool:
    """An ayah the recording does not have (publish.py, reciters.json "absent"): no time at all, not even its start."""
    return x['w'][0] is None


def blank(x: dict) -> dict:
    """An entry without word times: the ayah plays from its start. (No 0 in j stays so: the reciter joins the ayah to
    the one before, and no clip is cut between them.)"""
    n = len(x['w'])
    return {'a': x['a'], 'e': x['e'], 'w': [x['w'][0]] + [None] * (n - 1), 'g': [0] + [None] * (n - 1), 'j': [0] if 0 in x['j'] else []}


def apply_mark(x: dict, m: dict) -> None:
    """One mark on one entry (in place)."""
    n = len(x['w'])
    if 'w' in m:
        if len(m['w']) != n:
            raise ValueError(f'{m["s"]}:{m["a"]}: {len(m["w"])} onsets for {n} words')
        g = x['g'] + [None] * n
        x['g'] = [None if v is None else (g[k] if g[k] is not None else 0) for k, v in enumerate(m['w'])]
        x['w'] = list(m['w'])
        x['j'] = [k for k in x['j'] if x['w'][k] is not None]
    if 'word' not in m:
        if 'start' in m:
            x['w'][0] = m['start']
        if 'end' in m:
            x['e'] = m['end']
        return
    k = m['word']
    if not 0 <= k < n:
        raise ValueError(f'{m["s"]}:{m["a"]}: no word {k} (the ayah has {n})')
    if 'start' in m:
        x['w'][k] = m['start']
        if k and x['g'][k] is None:
            x['g'][k] = 0
    if 'end' in m:
        if k == n - 1:
            x['e'] = m['end']
        elif x['w'][k + 1] is not None:
            x['g'][k + 1] = max(0, x['w'][k + 1] - m['end'])
    if 'jumla' in m:  # word 0: whether the reciter stops before the ayah (false: joined to the one before)
        j = set(x['j'])
        (j.add if m['jumla'] else j.discard)(k)
        x['j'] = sorted(j)


def problems(x: dict) -> list[str]:
    bad = []
    known = [(k, v) for k, v in enumerate(x['w']) if v is not None]
    for (k1, v1), (k2, v2) in zip(known, known[1:]):
        if v2 <= v1:
            bad.append(f'word {k2} ({v2}) does not come after word {k1} ({v1})')
    if known and known[-1][1] >= x['e']:
        bad.append(f'the ayah ends ({x["e"]}) before its last timed word ({known[-1][1]})')
    if any(k >= len(x['w']) or x['w'][k] is None for k in x['j']):
        bad.append('a jumla starts at a word without a time')
    return bad


def effective(rows: list[dict], s: int, review: dict, marks: list[dict]) -> tuple[dict[int, dict], set[int], list[str]]:
    """A surah's entries as they stand after the marks (the aligner's entry + marks), the ayat a listener accepted,
    and what is wrong with the marks. rows: the surah's published file (the entry of every ayah nothing touches). An
    ayah the recording does not have (no time at all, reciters.json "absent") is not there for the marks, and the
    neighbour a boundary mark moves skips it."""
    index = {x['a']: i for i, x in enumerate(rows) if not gone(x)}
    # the aligner's entry where the review file has it (never the published one, which may hold older marks)
    cur = {a: copy.deepcopy(review['ayat'][f'{s}:{a}']['entry']) if f'{s}:{a}' in review['ayat'] else copy.deepcopy(rows[i]) for a, i in index.items()}
    missing = {x['a'] for x in rows if gone(x)}
    errors = [f'{s}:{m["a"]}: ' + ('not in the recording (absent)' if m['a'] in missing else 'not in the words file') for m in marks if m['a'] not in cur]
    mine = [m for m in marks if m['a'] in cur]
    starts = lambda m: 'word' not in m and 'start' in m
    ends = lambda m: 'end' in m and ('word' not in m or m['word'] == len(cur[m['a']]['w']) - 1)
    own_start = {m['a'] for m in mine if starts(m)}
    own_end = {m['a'] for m in mine if ends(m)}
    order = [x['a'] for x in rows if not gone(x)]
    ok: set[int] = set()
    for m in mine:
        a = m['a']
        try:
            apply_mark(cur[a], m)
        except ValueError as e:
            errors.append(str(e))
            continue
        if m.get('ok'):
            ok.add(a)
        i = order.index(a)
        # a boundary belongs to both ayat: the neighbour follows, unless it has its own mark
        if starts(m) and i and order[i - 1] not in own_end:
            cur[order[i - 1]]['e'] = m['start']
        if ends(m) and i + 1 < len(order) and order[i + 1] not in own_start:
            cur[order[i + 1]]['w'][0] = m['end']
    return cur, ok, errors


def apply(riwaya: str, slug: str, quiet: bool = False) -> dict:
    """Rewrite the app's files of every surah that has a doubted or marked ayah: aligner's entry + marks."""
    review = load(review_file(riwaya, slug), {'reciter': slug, 'riwaya': riwaya, 'ayat': {}})
    marks = load(marks_file(riwaya, slug), {'marks': []})['marks']
    by_surah: dict[int, list[dict]] = {}
    for m in marks:
        by_surah.setdefault(m['s'], []).append(m)
    # a mark written by hand on an ayah the review file does not hold yet: its entry is kept first
    for s, ms in by_surah.items():
        keep_base(riwaya, slug, s, sorted({a for m in ms for a in (m['a'] - 1, m['a'], m['a'] + 1)}), review)
    surahs = sorted({int(k.split(':')[0]) for k in review['ayat']} | set(by_surah))
    stats = {'surahs': 0, 'marks': len(marks), 'accepted': 0, 'held': 0, 'errors': []}
    for s in surahs:
        path = words_file(riwaya, slug, s)
        if not os.path.exists(path):
            stats['errors'].append(f'{s}: no words file')
            continue
        rows = json.load(open(path, encoding='utf-8'))
        cur, ok, errors = effective(rows, s, review, by_surah.get(s, []))
        stats['errors'] += errors
        for i, row in enumerate(rows):
            if gone(row):
                if i:  # its end is the end of the ayah before it (publish.py), wherever a mark has moved that
                    row['e'] = rows[i - 1]['e']
                continue
            a = row['a']
            key = f'{s}:{a}'
            x = cur[a]
            doubted = key in review['ayat'] and review['ayat'][key].get('why')
            bad = problems(x)
            if bad:
                stats['errors'].append(f'{key}: ' + '; '.join(bad))
            if (doubted and a not in ok) or bad:
                rows[i] = blank(x)
                stats['held'] += 1
            else:
                rows[i] = x
                stats['accepted'] += 1 if doubted else 0
        with open(path, 'w', encoding='utf-8') as f:
            f.write(json.dumps(rows, ensure_ascii=False, separators=(',', ':')))
        stats['surahs'] += 1
    if not quiet:
        print(json.dumps(stats, ensure_ascii=False))
    return stats


def keep_base(riwaya: str, slug: str, s: int, ayat: list[int], review: dict | None = None) -> None:
    """Before a first mark: the aligner's entry of the ayah (and of the neighbours a boundary mark moves) goes to the
    review file, so that the marks can always be re-applied to, or removed from, the same starting point."""
    path = review_file(riwaya, slug)
    given = review is not None
    review = review if given else load(path, {'reciter': slug, 'riwaya': riwaya, 'ayat': {}})
    rows = {x['a']: x for x in load(words_file(riwaya, slug, s), []) if not gone(x)}
    changed = False
    for a in ayat:
        if f'{s}:{a}' not in review['ayat'] and a in rows:
            review['ayat'][f'{s}:{a}'] = {'why': [], 'entry': rows[a]}
            changed = True
    if changed:
        save(path, review)


def hold(riwaya: str, slug: str, s: int, a: int, why: str, review: dict | None = None) -> None:
    """An ayah a check found wrong after it was published (clipstops.py: its clips do not hold its words): it goes to
    the review file as doubted, with the reason and its entry, and apply() then publishes it without word times (the
    app plays it whole, and the teacher whispers a fath in it) until a listener's "ok" mark. `why` is added once."""
    path = review_file(riwaya, slug)
    given = review is not None
    review = review if given else load(path, {'reciter': slug, 'riwaya': riwaya, 'ayat': {}})
    keep_base(riwaya, slug, s, [a], review)
    v = review['ayat'].get(f'{s}:{a}')
    if v is not None and why not in v['why']:
        v['why'].append(why)
    if not given:
        save(path, review)


def add_marks(riwaya: str, slug: str, new: list[dict]) -> dict:
    path = marks_file(riwaya, slug)
    data = load(path, {'reciter': slug, 'riwaya': riwaya, 'marks': []})
    for m in new:
        m.setdefault('at', time.strftime('%Y-%m-%d'))
        keep_base(riwaya, slug, m['s'], [m['a'] - 1, m['a'], m['a'] + 1])
        data['marks'].append(m)
    save(path, data)
    return apply(riwaya, slug, quiet=True)


def show(riwaya: str, slug: str, s: int, a: int) -> None:
    quran = json.load(open(os.path.join(PUB, riwaya, 'quran.json'), encoding='utf-8'))
    import re
    text = next(x['t'] for x in quran if x['s'] == s and x['a'] == a)
    printed = [w for w in text.split() if re.search('[ء-يٱ-ۓ]', w)]
    review = load(review_file(riwaya, slug), {'ayat': {}})['ayat'].get(f'{s}:{a}')
    row = next((x for x in load(words_file(riwaya, slug, s), []) if x['a'] == a), None)
    x = review['entry'] if review else row
    print(f'{s}:{a}  published: {"word times" if row and all(v is not None for v in row["w"]) else "ayah only"}  e {x["e"]}')
    if review and review.get('why'):
        print('  doubted:', *review['why'], sep='\n    ')
    for k, w in enumerate(printed):
        print(f'  {k:3d} {"J" if k in x["j"] else " "} {x["w"][k]!s:>9} free {x["g"][k]!s:>5}  {w}')
    for m in load(marks_file(riwaya, slug), {'marks': []})['marks']:
        if (m['s'], m['a']) == (s, a):
            print('  mark:', json.dumps(m, ensure_ascii=False))


def main():
    args = sys.argv[1:]
    if len(args) < 3 or args[0] not in ('apply', 'mark', 'show', 'unmark', 'hold'):
        print(__doc__)
        sys.exit(2)
    cmd, riwaya, slug = args[:3]
    if cmd == 'apply':
        st = apply(riwaya, slug)
        sys.exit(1 if st['errors'] else 0)
    s, a = (int(v) for v in args[3].split(':'))
    if cmd == 'show':
        return show(riwaya, slug, s, a)
    if cmd == 'hold':
        why = args[args.index('--why') + 1] if '--why' in args else 'held by hand'
        hold(riwaya, slug, s, a, why)
        return apply(riwaya, slug)
    if cmd == 'unmark':
        path = marks_file(riwaya, slug)
        data = load(path, {'marks': []})
        data['marks'] = [m for m in data['marks'] if (m['s'], m['a']) != (s, a)]
        save(path, data)
        return apply(riwaya, slug)
    opt = args[4:]
    val = lambda name: opt[opt.index(name) + 1] if name in opt else None
    extra = {k: v for k, v in (('note', val('--note')), ('by', val('--by'))) if v}
    new = []
    base = {'s': s, 'a': a}
    if val('--w'):
        new.append({**base, 'w': [None if v in ('', 'null') else int(v) for v in val('--w').split(',')], **extra})
    if val('--word') is not None:
        m = {**base, 'word': int(val('--word')), **extra}
        if val('--start'):
            m['start'] = int(val('--start'))
        if val('--end'):
            m['end'] = int(val('--end'))
        if val('--jumla'):
            m['jumla'] = val('--jumla') in ('yes', 'true', '1')
        new.append(m)
    else:
        if val('--start'):
            new.append({**base, 'start': int(val('--start')), **extra})
        if val('--end'):
            new.append({**base, 'end': int(val('--end')), **extra})
    if '--ok' in opt:
        new.append({**base, 'ok': True, **extra})
    if not new:
        print('nothing to mark')
        sys.exit(2)
    st = add_marks(riwaya, slug, new)
    print(json.dumps(st, ensure_ascii=False))
    sys.exit(1 if st['errors'] else 0)


if __name__ == '__main__':
    main()
