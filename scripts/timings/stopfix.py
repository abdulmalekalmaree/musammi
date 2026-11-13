#!/usr/bin/env python3
"""Marks that put every place the app may cut a recording inside the reciter's stop there, measured on the audio.

  python3 scripts/timings/stopfix.py SLUG [surah ...] [--write] [--report FILE]      (TIMINGS_WORK set; the VM)

The app ends a clip after an ayah's last word or after a waqf mark at which the recorded reciter stops, and starts the
clips it places itself at the word after such a stop (client/src/live/audio.ts stopsAfter, owner 2026-11-13: a playback
never stops inside a jumla). What the words file says of those places is checked here against the loudness track, and
where it is wrong marks are proposed: overrides.py's, the correction path of every timing. --write puts them in
scripts/timings/overrides/<riwaya>/<slug>.json (by "stopfix") and applies them; nothing else is touched. It works from
the aligner's entries with the listener's marks (never from its own earlier marks), so it can be run again at any
time, after a re-alignment or a listen, and gives the same marks for the same entries; a run replaces its marks.

A stop of the reciter is a pause of ≥ 400 ms (stops.Level.pauses: at the quiet level or within 3 dB of it, his breath
in it part of it) with ≥ 150 ms under the quiet level. Under 400 ms the quiet may be a letter: the closure of a doubled
consonant lasts up to 440 ms (al-Kouchi 2:217 «تَتَفَكَّرُونَ», 220 ms, where the first timings put the boundary of 2:218,
which he joins to it), and where he does stop for less he takes no breath: the clip runs on to his next stop.

Between two ayat (searched from the last word's onset of the one to the second word's onset of the next):
  end     he stops, and the file's boundary (e = the next ayah's w[0]) is not well inside the pause (in the voice, or
          within 60 ms of its start, 100 ms of its end): the boundary moves to the pause's middle  {"s","a","end": ms}
  joined  he does not stop: the next ayah is marked as joined to this one  {"s","a","word":0,"jumla":false}
          (its j then has no 0, and the app never ends or starts a clip between the two)
After a waqf mark inside an ayah (word m, then k = m + 1; searched from m's onset to the onset of k + 1):
  pause   the file has a jumla at k, he stops, and the app's cuts as computed from the file (stops.rest_after,
          stops.lead_before) are not in the silence, or the file's onset of k is ≥ 60 ms after the voice's return (the
          clip would begin after its first syllable: «وَ|الصَّٰبِرِينَ», «حَ|تَّىٰ»), or the file states under 200 ms of
          pause there (g): the pause's bounds are written
          {"word":k,"start": the voice's return}, {"word":m,"end": the pause's start} (g of k = the pause's length)
  drop    the file has a jumla at k and he does not stop there: {"word":k,"jumla":false} (the clip runs on)
  add     the file has no jumla at k and he stops beyond doubt (≥ 400 ms under the quiet level, 250 unbroken; k's
          onset in the pause or within 200 ms after it; word m sounding ≥ 150 ms before it): {"word":k,"jumla":true}
          and the pause's bounds. A stop the file has is kept by the same measure where the first one finds no pause
          (a soft word m read as part of the pause): what one pass decides, the next does not undo.
The surah's last ayah, or the last before a gap of the file: an end in the voice moves to 0.5 s after it stops, the
middle of a shorter pause (`last end`; the next ayah the file has keeps its start); where the file itself ends in the
voice, to the file's end (al-Jazairi's 111: the recording's own cut, which stops.py lists as 'file').
A proposal is kept only if the entry it gives is sound (overrides.problems) and its cuts are then in the silence
(stops.Level). A stop or a boundary of the file that cannot be put in the silence is made no stop (`unfixed stop`:
jumla false; `unfixed boundary`: joined), so that no clip is cut there, and listed in the report for a listen.
A jumla that another mark decides (a listener's, cliphold.py's: {"word":k,"jumla":…}) is left as that mark has it. A soft word under the quiet level reads
as a pause (al-Kouchi 66:8 «يقولون»): of the pauses before a word the longest is taken, not the nearest, and the second
model's hearing of every clip (clipstops.py) is the check after.
"""
import copy
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import overrides as O  # noqa: E402
import stops as S  # noqa: E402
import tlib as T  # noqa: E402

BY = 'stopfix'
IN_START_MS, IN_END_MS = 60, 100  # a boundary this far inside its pause is left alone
STOP_MS, STOP_QUIET_MS = S.STOP_MS, 150  # a stop: a pause this long (400 ms), with this much of it under the quiet level
SURE_QUIET_MS, SURE_SOLID_MS = 400, 250  # beyond doubt: this much under the quiet level, this much of it unbroken
LATE_MS = 60  # the file's onset of the word after a stop this long after the voice's return: the clip began late
MIN_FREE_MS = 200  # the pause the file states before a stop's next word (g): under this the cuts have no room
PASSES = 3


def stops_in(L, lo: float, hi: float) -> list[tuple[int, int, int]]:
    """The reciter's stops in [lo, hi]: (start, end, ms under the quiet level). What it takes to keep a stop the file has."""
    return [(a, b, q) for a, b, q in L.pauses(lo, hi, STOP_MS) if q >= STOP_QUIET_MS]


def sure_stops(L, lo: float, hi: float) -> list[tuple[int, int, int]]:
    """His stops beyond doubt in [lo, hi] (tlib.pauses: runs under the quiet level). What it takes to add one."""
    out = []
    for a, b, q, longest in T.pauses(L.rel, lo, hi, SURE_QUIET_MS):
        if longest >= SURE_SOLID_MS:
            p = T.pause_at(L.rel, (a + b) / 2, 100)  # the whole pause, not only its part in the search window
            out.append((int(p[0]), int(p[1]), q) if p else (int(a), int(b), q))
    return out


def boundary_pause(L, lo: float, hi: float, near: float):
    """The reciter's stop between two ayat: of his stops in [lo, hi] (not one that began before the last word did), the
    one that holds the file's boundary (within 150 ms), else the nearest to it; None: he reads on. (The next ayah's
    first word may be followed by a stop of its own, «كلا ۖ»: the longest is not always the boundary's.)"""
    bs = [p for p in stops_in(L, lo, hi) if p[0] >= lo - 180]
    if not bs:
        return None
    a, b, _q = min(bs, key=lambda p: 0 if p[0] - 150 <= near <= p[1] + 150 else min(abs(p[0] - near), abs(p[1] - near)))
    return a, b


def mark_pause(bs: list[tuple[int, int, int]], lo: float, onset: int):
    """The reciter's stop before the word the file starts at `onset`: of the stops given that begin after the word
    before did, those that hold the onset or end within 300 ms before it, the longest. (Not the nearest: before
    «وَالصَّٰبِرِينَ» the quiet of the ص, 220 ms, ends where the first timings put the word, and the stop, 790 ms, ends
    320 ms sooner, before its «وَ».)"""
    bs = [p for p in bs if p[0] >= lo and (p[1] <= onset + 300 or p[0] <= onset <= p[1])]
    return max(bs, key=lambda p: p[1] - p[0]) if bs else None


def base_rows(riwaya: str, words_slug: str, s: int, review: dict, others: list[dict]) -> tuple[list[dict], list[dict]]:
    """The surah's entries as overrides.apply would publish them without this tool's marks: the aligner's entry of
    every ayah (the review file's where it holds one) with the listener's marks; a doubted ayah without an "ok" mark
    has no word times. And the same entries with the doubted ayat's word times left in (the same objects for the
    others): where an ayah's words are, as far as anything says, when its boundary is looked for."""
    rows = json.load(open(T.words_path(riwaya, words_slug, s), encoding='utf-8'))
    cur, ok, _errors = O.effective(rows, s, review, [m for m in others if m['s'] == s])
    out, full = [], []
    for x in rows:
        if O.gone(x):
            out.append(x)
            full.append(x)
            continue
        y = cur[x['a']]
        key = f'{s}:{x["a"]}'
        doubted = key in review['ayat'] and review['ayat'][key].get('why')
        held = (doubted and x['a'] not in ok) or bool(O.problems(y))
        out.append(O.blank(y) if held else y)
        full.append(y)
    return out, full


def fix_pass(L, rows: list[dict], s: int, q: dict, counts: dict, places: list, first: bool, pinned: frozenset = frozenset(), full: list[dict] | None = None) -> list[dict]:
    """One look at every place of the surah; the marks proposed are applied to `rows` as they are made. pinned: the
    (ayah, word) whose jumla another mark decides (a listener's, cliphold.py's): left as they are. full: the entries
    with the held ayat's word times (base_rows); none given: `rows` themselves."""
    marks: list[dict] = []
    full = full if full is not None else rows

    def count(k: str):
        if first:
            counts[k] = counts.get(k, 0) + 1

    def note(kind: str, a: int, **more):
        places.append({'s': s, 'a': a, 'kind': kind, **more})

    for i, x in enumerate(rows):
        if x['w'][0] is None:
            continue
        a = x['a']
        words = T.printed(q[(s, a)]['t'])
        n = len(x['w'])
        # ── after a waqf mark inside the ayah ──
        for m in S.waqf_words(q[(s, a)]['t']):
            k = m + 1
            if k >= n or x['w'][m] is None or x['w'][k] is None:
                continue
            count('marks')
            nxt = next((v for v in x['w'][k + 1:] if v is not None), x['e'])
            has = k in x['j']
            if (a, k) in pinned:
                count('jumla decided by another mark')
                continue
            lo, hi = x['w'][m] + 80, nxt - 20
            sure = lambda: next((p for p in [mark_pause(sure_stops(L, lo, hi), lo, x['w'][k])]
                                 if p and p[0] - x['w'][m] >= 150 and p[0] - 50 <= x['w'][k] <= p[1] + 200), None)
            p = mark_pause(stops_in(L, lo, hi), lo, x['w'][k]) if has else sure()
            if has and p is None:
                # word m itself may be soft, under the speech level, and read as part of one long pause that began
                # before it (al-Kouchi 10:53 «أَحَقٌّ هُوَۖ قُلِ»: 2 s "of pause" around «هُوَ», 0.98 s of it after the
                # word): a stop beyond doubt after it, by the measure a stop is added by, is his stop. (Dropped here,
                # it was added in the next pass and dropped again in the one after: 6 of al-Kouchi's stops.)
                p = sure()
            if has and p is None:
                counts['drop'] = counts.get('drop', 0) + 1  # (in every pass: a pause rewritten beside it may show it)
                mk = {'s': s, 'a': a, 'word': k, 'jumla': False, 'by': BY, 'note': f'the reciter does not stop after the waqf mark of word {m} ({words[m]}): no pause of 0.4 s on the audio'}
                O.apply_mark(x, mk)
                marks.append(mk)
                note('drop', a, m=m)
                continue
            if p is None:
                count('read through')
                continue
            ps, pe, _quiet = p
            ve0 = vs0 = None
            if has:
                ve0, vs0 = L.end(S.rest_after(x, m), x['w'][k], True), L.start(S.lead_before(x, k, True))
                if ve0[0] == 'ok' and vs0[0] in ('ok', 'soft') and x['w'][k] <= pe + LATE_MS and (x['g'][k] or 0) >= MIN_FREE_MS:
                    count('stop ok')
                    continue
            # the pause's bounds into the entry. The word's onset: the file's if it lies in the pause with 250 ms of
            # silence before it (a soft first letter the aligner heard under the quiet level), else the voice's return
            y = copy.deepcopy(x)
            new_w = x['w'][k] if ps + 250 <= x['w'][k] <= pe else pe
            mine = []
            if not has:
                mine.append({'s': s, 'a': a, 'word': k, 'jumla': True})
            if new_w != x['w'][k]:
                mine.append({'s': s, 'a': a, 'word': k, 'start': int(new_w)})
            mine.append({'s': s, 'a': a, 'word': m, 'end': int(ps)})
            sound = True
            try:
                for mk in mine:
                    O.apply_mark(y, mk)
            except ValueError:
                sound = False
            ve, vs = (L.end(S.rest_after(y, m), y['w'][k], True), L.start(S.lead_before(y, k, True))) if sound else (('bad', 0), ('bad', 0))
            if not sound or O.problems(y) or ve[0] != 'ok' or vs[0] not in ('ok', 'soft'):
                if has:  # a stop whose cut cannot be put in the silence is no stop until someone has listened to it
                    mk = {'s': s, 'a': a, 'word': k, 'jumla': False, 'by': BY, 'note': f'a pause {ps}–{pe} after word {m} ({words[m]}), but the cut there is not in the silence ({ve[0]} / {vs[0]}): no stop until a listen'}
                    O.apply_mark(x, mk)
                    marks.append(mk)
                    counts['unfixed stop (dropped)'] = counts.get('unfixed stop (dropped)', 0) + 1
                    note('unfixed stop', a, m=m, pause=[ps, pe], w=x['w'][k], g=x['g'][k], end=ve, start=vs)
                elif first:
                    count('not added')
                    note('not added', a, m=m, pause=[ps, pe], w=x['w'][k], g=x['g'][k], end=ve, start=vs)
                continue
            why = f'the reciter\'s pause after word {m} ({words[m]}) is {ps}–{pe} on the audio' + (
                f'; the file had word {k} at {x["w"][k]} with {x["g"][k]} ms free before it' if has else '; the file had no jumla there')
            for mk in mine:
                mk.update({'by': BY, 'note': why})
            marks += mine
            counts['pause' if has else 'add'] = counts.get('pause' if has else 'add', 0) + 1
            note('pause' if has else 'add', a, m=m, pause=[ps, pe], was=[x['w'][k], x['g'][k]], end=ve0, start=vs0)
            x.update(y)
        # ── between this ayah and the next ──
        y = rows[i + 1] if i + 1 < len(rows) else None
        after_gap = None
        if y is not None and (y['w'][0] is None or y['w'][0] - x['e'] > 30_000):
            # an ayah the file lacks, a stretch left out of it: this ayah's end is where its own voice stops, and the
            # next ayah the file has keeps its start
            after_gap = next((r for r in rows[i + 1:] if r['w'][0] is not None), None)
            y = None
        if y is None:  # the surah's last ayah (or the last before a gap): the voice must have stopped at its end
            count('last ayat')
            v = L.end(x['e'], None)
            if v[0] != 'ok':
                fx = full[i]  # (a held ayah: by its own word times, as between two ayat below)
                last_on = fx['w'][-1] if fx['w'][-1] is not None and fx['w'][-1] < x['e'] else max(x['w'][0], x['e'] - 2500)
                e = x['e']
                bs = [p for p in L.pauses(last_on + 80, min(L.n * 10, e + 2500), 200) if p[0] >= last_on]
                if bs:  # the pause that holds the end, else the nearest to it
                    ps, pe, _q = min(bs, key=lambda p: 0 if p[0] <= e <= p[1] else min(abs(p[0] - e), abs(p[1] - e)))
                    new = int(min((ps + pe) / 2, ps + 500))
                    mk = {'s': s, 'a': a, 'end': new, 'by': BY, 'note': f'the ayah, the last before {"a gap in the file" if after_gap is not None else "the surah ends"}, ended at {e} ({v[0]}); the voice stops at {ps}'}
                    marks.append(mk)
                    if after_gap is not None and after_gap['w'][0] is not None:
                        marks.append({'s': s, 'a': after_gap['a'], 'start': int(after_gap['w'][0]), 'by': BY, 'note': f'keeps its start: {s}:{a}, the ayah before it in the file, now ends at {new}'})
                    counts['last end'] = counts.get('last end', 0) + 1
                    note('last end', a, was=e, pause=[ps, pe])
                    x['e'] = fx['e'] = new
                elif after_gap is None and v[0] != 'file' and L.n * 10 - e <= 2500:
                    # no pause after the last word and the file ends: the recording itself is cut in the voice. The
                    # ayah plays to the file's end, all there is (stops.Level.end says 'file' of it: the audit lists it)
                    new = L.n * 10
                    marks.append({'s': s, 'a': a, 'end': new, 'by': BY, 'note': f'the recording itself ends in the voice, {new - e} ms after the ayah\'s end in the file ({e}) and with no pause after its last word: the ayah plays to the file\'s end'})
                    counts['last end (the file itself ends in the voice)'] = counts.get('last end (the file itself ends in the voice)', 0) + 1
                    note('file end', a, was=e, file=new)
                    x['e'] = fx['e'] = new
                elif first and v[0] != 'file':
                    count('unfixed last end')
                    note('unfixed last end', a, was=x['e'], why=v)
            continue
        count('boundaries')
        if (y['a'], 0) in pinned:
            count('joined or not by another mark')
            continue
        # between the last word of the one and the second word of the next, by the held ayat's own word times too
        # (doubted, but all there is; with none at all: 2.5 s on each side of the boundary)
        fx, fy = full[i], full[i + 1]
        last_on = fx['w'][-1] if fx['w'][-1] is not None and fx['w'][-1] < x['e'] else max(x['w'][0], x['e'] - 2500)
        second = fy['w'][1] if len(fy['w']) > 1 and fy['w'][1] is not None and fy['w'][1] > y['w'][0] else min(y['e'], y['w'][0] + 2500)
        p = boundary_pause(L, last_on + 80, second - 20, x['e'])
        joined_now = 0 not in y['j']
        if p is None:
            if joined_now:
                count('joined (already)')
                continue
            mk = {'s': s, 'a': y['a'], 'word': 0, 'jumla': False, 'by': BY, 'note': f'the reciter joins {s}:{y["a"]} to {s}:{a}: no pause of 0.4 s on the audio between them ({int(last_on + 80)}–{int(second - 20)})'}
            O.apply_mark(y, mk)
            marks.append(mk)
            counts['joined'] = counts.get('joined', 0) + 1
            note('joined', a, searched=[int(last_on + 80), int(second - 20)], mark=bool(T.WAQF.search(words[-1])))
            continue
        ps, pe = p
        e, w0 = x['e'], y['w'][0]
        inside = lambda t, a, b: a + IN_START_MS <= t <= b - IN_END_MS
        # the next ayah may start after a later stop of its own: between the two lie words the reciter said and took
        # up again, left out of both ayat (cliphold.py's marks)
        later = L.pause_of(w0) if w0 > pe else None
        gap = bool(later) and later[1] - later[0] >= STOP_MS and inside(w0, later[0], later[1])
        fine = inside(e, ps, pe) and (inside(w0, ps, pe) or gap)
        new = int(round((ps + pe) / 2))
        if not fine and not (last_on + 40 < new < second - 40):
            # his pause is not between the two ayat as the file has their words: no cut there until a listen
            if not joined_now:
                mk = {'s': s, 'a': y['a'], 'word': 0, 'jumla': False, 'by': BY, 'note': f'the boundary of {s}:{a} and {s}:{y["a"]} ({e}) is not in a pause, and the pause found ({ps}–{pe}) is not between their words: no cut there until a listen'}
                O.apply_mark(y, mk)
                marks.append(mk)
                counts['unfixed boundary (joined)'] = counts.get('unfixed boundary (joined)', 0) + 1
                note('unfixed boundary', a, pause=[ps, pe], e=e)
            continue
        if joined_now:  # marked as joined, and he does stop there
            mk = {'s': s, 'a': y['a'], 'word': 0, 'jumla': True, 'by': BY, 'note': f'a pause {ps}–{pe} on the audio before the ayah'}
            O.apply_mark(y, mk)
            marks.append(mk)
            counts['unjoined'] = counts.get('unjoined', 0) + 1
        if fine:
            count('boundary ok' + (' (words taken up again between the two ayat)' if gap and not inside(w0, ps, pe) else ''))
            continue
        mk = {'s': s, 'a': a, 'end': new, 'by': BY, 'note': f'the reciter\'s pause between {s}:{a} and {s}:{y["a"]} is {ps}–{pe} on the audio; the boundary was at {e}' + ('' if w0 == e else f' (the next ayah began at {w0})')}
        marks.append(mk)
        counts['end'] = counts.get('end', 0) + 1
        note('end', a, was=e, pause=[ps, pe], off=int(e - ps if e < ps + IN_START_MS else e - pe))
        x['e'] = fx['e'] = new
        y['w'][0] = fy['w'][0] = new
    return marks


def fix_surah(slug: str, riwaya: str, words_slug: str, s: int, q: dict, review: dict, others: list[dict], report: dict) -> list[dict]:
    rows, full = base_rows(riwaya, words_slug, s, review, others)
    L = S.Level(slug, s)
    marks: list[dict] = []
    pinned = frozenset((m['a'], m['word']) for m in others if m['s'] == s and 'jumla' in m and 'word' in m)
    for n in range(PASSES):  # a corrected place moves the search of its neighbours: looked at again until nothing changes
        new = fix_pass(L, rows, s, q, report['counts'], report['places'], n == 0, pinned, full)
        marks += new
        if not new:
            break
    return marks


def write(riwaya: str, slug: str, new: list[dict], surahs: list[int]) -> dict:
    """overrides.add_marks for many marks at once: the base entries kept first, this tool's marks of these surahs
    replaced by the new ones, all marks applied."""
    review = O.load(O.review_file(riwaya, slug), {'reciter': slug, 'riwaya': riwaya, 'ayat': {}})
    by_surah: dict[int, set[int]] = {}
    for m in new:
        m.setdefault('at', time.strftime('%Y-%m-%d'))
        # the entries a mark changes: its own ayah, and for a boundary the next one
        by_surah.setdefault(m['s'], set()).update([m['a'], m['a'] + 1] if 'end' in m and 'word' not in m else [m['a']])
    for s, ayat in by_surah.items():
        O.keep_base(riwaya, slug, s, sorted(ayat), review)
    O.save(O.review_file(riwaya, slug), review)
    path = O.marks_file(riwaya, slug)
    data = O.load(path, {'reciter': slug, 'riwaya': riwaya, 'marks': []})
    data['marks'] = [m for m in data['marks'] if not (m.get('by') == BY and m['s'] in surahs)] + new
    O.save(path, data)
    return O.apply(riwaya, slug, quiet=True)


def main():
    opt = sys.argv[1:]
    args = [x for x in opt if not x.startswith('--')]
    rep_path = opt[opt.index('--report') + 1] if '--report' in opt else None
    if rep_path:
        args.remove(rep_path)
    slug = args[0]
    surahs = [int(x) for x in args[1:]] or list(range(1, 115))
    cfg = T.reciter(slug)
    riwaya, words_slug = cfg['riwaya'], cfg.get('words', slug)
    q = T.quran(riwaya)
    review = O.load(O.review_file(riwaya, words_slug), {'reciter': words_slug, 'riwaya': riwaya, 'ayat': {}})
    others = [m for m in O.load(O.marks_file(riwaya, words_slug), {'marks': []})['marks'] if m.get('by') != BY]
    report = {'reciter': slug, 'made': time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime()), 'counts': {}, 'places': []}
    marks: list[dict] = []
    done = []
    for s in surahs:
        if os.path.exists(T.words_path(riwaya, words_slug, s)) and os.path.exists(T.path('db', slug, s, 'npy')):
            marks += fix_surah(slug, riwaya, words_slug, s, q, review, others, report)
            done.append(s)
    report['marks'] = len(marks)
    for k in sorted(report['counts']):
        print(f'{report["counts"][k]:7d}  {k}')
    print(f'{len(marks):7d}  marks proposed')
    if '--write' in opt:
        st = write(riwaya, words_slug, marks, done)
        report['applied'] = st
        print('applied:', json.dumps({k: v for k, v in st.items() if k != 'errors'}), 'errors:', st['errors'][:10])
    if rep_path:
        json.dump(report, open(rep_path, 'w'), ensure_ascii=False)


if __name__ == '__main__':
    main()
