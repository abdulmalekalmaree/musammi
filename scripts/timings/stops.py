#!/usr/bin/env python3
"""Every place the app can end or start a clip of a recording, as audio.ts computes it, judged on the audio's level.

  python3 scripts/timings/stops.py SLUG [surah ...] [--mq] [--list N] [--out FILE] [--review]      (TIMINGS_WORK set; the VM)

The app's rule (client/src/live/audio.ts, owner 2026-11-13): a playback ends after an ayah's last word, or after a word
that carries a waqf mark at which the recorded reciter stops (the word after it begins a jumla), never elsewhere; a
playback the app places itself starts at an ayah's first word or at the word after such a stop.
Per recording, from its words files (client/public/riwayat/<riwaya>/words/<slug>/) and the mushaf's text:
  ends    every ayah end (e) and every stop inside an ayah (restAfter: the middle of the pause before the next word,
          at most 400 ms before the voice returns)
  starts  every ayah start (w[0]) and every stretch start inside an ayah (leadBefore: up to 250 ms before the voice)
and each is judged on the loudness track (db/<slug>/NNN.npy; tlib.rel_of: dB over the local quiet level):
  end ok     the cut is in a pause (Level.pauses: at the quiet level or within 3 dB of it, his breath in it), 50 ms or more after it
             began, with nothing at speech level in the 50 ms before the cut, and no speech from the cut to 150 ms
             before the next word's onset (nothing of the phrase is left out, the next word has not begun)
  end bad    `voice`: the cut is in the voice (how long until it stops, or since it came back);
             `tail`: quiet at the cut, speech after it before the next word's onset (the last word goes on, or the
             timings put the next word late);  `brink`: the voice is back within 80 ms of the cut;
             `short`: the pause around the cut lasts under 400 ms: no stop of the reciter (a letter's closure, or
             two ayat he joins)
  start ok   the cut is in a pause, nothing at speech level in the 50 ms after it nor in the 80 ms before it
  start bad  `voice`: the cut is in the voice
  start soft nothing at speech level in the 1.5 s after the cut: a long silence before the ayah, or a soft passage
             (a ghunna, «إِنِّيَ»); no fault of the cut, counted apart
A soft word under the quiet level reads as silence here (al-Kouchi 66:8 «يقولون»): the second model's hearing of the
same clips (clipstops.py) is the other half. --mq: also mp3quran's ayah times (work/mp3q/<read>/NNN.json), which the
app used for ayah playback of the recordings that have a `read` id until 2026-11-13.
--review writes the record of the audit to scripts/timings/review/<riwaya>/<slug>-stops.json: the counts, every cut
that is not in the silence (`faults`), and a fingerprint of the words files audited. test/playback_stops.ts fails when
the files in the repo are not the ones audited (run this again on the VM after any change of timings) or when a
recording of the app has a fault it does not list.
"""
import collections
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402

import tlib as T  # noqa: E402

# ── audio.ts, to the letter (stopsAfter here is one ayah's; the ayah joined to the one before is audit()'s) ──
LEAD_MS, MIN_LEAD_MS = 100, 30
PAUSE_LEAD_MS, PAUSE_EDGE_MS, REST_MS = 250, 60, 400

TOL_DB = 3.0  # this far over the quiet level is still the room, not the voice (Level.pauses)
# A stop of the reciter is a pause of at least this long. Under it the quiet may be a letter (the closure of a doubled
# consonant lasts up to 440 ms: al-Kouchi 2:217 «تَتَفَكَّرُونَ»), and a stop that short leaves a cut no silence around it.
STOP_MS = 400


def waqf_words(text: str) -> list[int]:
    out, k = [], -1
    for t in text.split():
        if T.LETTERS.search(t):
            k += 1
        if k >= 0 and T.WAQF.search(t) and (not out or out[-1] != k):
            out.append(k)
    return out


def stops_after(x: dict, marks: list[int], m: int) -> bool:
    return m >= len(x['w']) - 1 or (m in marks and (m + 1) in x['j'] and x['w'][m + 1] is not None)


def stop_word(x: dict, marks: list[int], k: int) -> int:
    m = max(0, k)
    while not stops_after(x, marks, m):
        m += 1
    return min(m, len(x['w']) - 1)


def rest_after(x: dict, m: int) -> float:
    k = m + 1
    if k >= len(x['w']) or x['w'][k] is None:
        return x['e']
    return x['w'][k] - max(MIN_LEAD_MS, min(REST_MS, (x['g'][k] or 0) / 2))


def lead_before(x: dict, k: int, after_stop: bool) -> float:
    if k == 0:
        return x['w'][0]
    free = x['g'][k] or 0
    lead = min(PAUSE_LEAD_MS, free - PAUSE_EDGE_MS) if after_stop and free > LEAD_MS + PAUSE_EDGE_MS else max(MIN_LEAD_MS, min(LEAD_MS, free))
    return x['w'][k] - lead


# ── the level ──
class Level:
    def __init__(self, slug: str, s: int):
        self.rel = T.rel_of(T.db(slug, s))
        self.n = len(self.rel)
        self.speech = max(3.0, T.join_db(self.rel))  # under it a sound between two silences is a breath, not speech

    def quiet(self, lo: float, hi: float) -> bool:
        a, b = max(0, int(lo // 10)), min(self.n, int(-(-hi // 10)))
        return b <= a or bool((self.rel[a:b] < 0).all())

    def speech_in(self, lo: float, hi: float, min_ms: int = 60) -> int:
        """ms from lo to the first run of ≥ min_ms at speech level in [lo, hi], or -1."""
        a, b = max(0, int(lo // 10)), min(self.n, int(hi // 10))
        if b <= a:
            return -1
        loud = self.rel[a:b] >= self.speech
        run = 0
        for i, v in enumerate(loud):
            run = run + 1 if v else 0
            if run * 10 >= min_ms:
                return (i - run + 1) * 10
        return -1

    def to_quiet(self, t: float, forward: bool, limit: int = 3000) -> int:
        """ms from t to the nearest quiet stretch of ≥ 100 ms, forward or backward; limit if none."""
        i = int(t // 10)
        run = 0
        rng = range(i, min(self.n, i + limit // 10)) if forward else range(min(i, self.n - 1), max(0, i - limit // 10), -1)
        for k in rng:
            run = run + 1 if self.rel[k] < 0 else 0
            if run >= 10:
                return abs(k - i) * 10 - 90
        return limit

    def pauses(self, lo: float, hi: float, min_ms: int = 100) -> list[tuple[int, int, int]]:
        """(start ms, end ms, ms at the quiet level in it) of every pause that reaches into [lo, hi], whole. A pause is a
        stretch within TOL_DB of the quiet level (the room's noise rides at the threshold in places: al-Kouchi 10:26
        after «الجنة», 840 ms in which no 100 ms is under it, so tlib.pauses sees none), a sound of ≤ 20 ms in it not
        counted, and the reciter's breath in it part of it (a sound of < 350 ms under the speech level, tlib.join_db)."""
        a0, b0 = max(0, int(lo // 10) - 300), min(self.n, int(hi // 10) + 300)
        r = self.rel[a0:b0]
        calm = r < TOL_DB
        edges = np.flatnonzero(np.diff(np.concatenate(([0], calm.astype(np.int8), [0]))))
        runs = [[int(x), int(y)] for x, y in zip(edges[::2], edges[1::2])]
        merged: list[list[int]] = []
        for x, y in runs:  # a spike of one or two frames, then a breath
            if merged and (x - merged[-1][1] <= 2 or ((x - merged[-1][1]) * 10 < T.INHALE_MS and float(r[merged[-1][1]:x].max()) < self.speech
                                                       and merged[-1][1] - merged[-1][0] >= 10 and y - x >= 10)):
                merged[-1][1] = y
            else:
                merged.append([x, y])
        out = []
        for x, y in merged:
            if (y - x) * 10 >= min_ms and (y + a0) * 10 > lo and (x + a0) * 10 < hi:
                out.append(((x + a0) * 10, (y + a0) * 10, int((r[x:y] < 0).sum()) * 10))
        return out

    def pause_of(self, t: float) -> tuple[int, int] | None:
        """The pause the moment t lies in."""
        t = min(t, self.n * 10 - 10)  # (an end given as the file's own length)
        for a, b, _q in self.pauses(t - 10, t + 10):
            if a <= t <= b:
                return a, b
        return None

    def calm(self, lo: float, hi: float) -> bool:
        """Nothing at speech level in [lo, hi] (silence, or the reciter's breath)."""
        a, b = max(0, int(lo // 10)), min(self.n, int(-(-hi // 10)))
        return b <= a or bool((self.rel[a:b] < self.speech).all())

    def end(self, t: float, next_onset: float | None, boundary: bool = False) -> tuple[str, int]:
        if t >= self.n * 10 - 150:
            # the file's own end (a surah's last ayah in a file cut close after the voice): nothing follows it. 'file':
            # the file itself ends while the voice sounds, the recording's own cut (al-Jazairi's 111 ends 1.2 s into
            # «مَّسَدٍ» with no pause after it): the clip plays all there is, and no timing can do more
            return ('ok', 0) if self.pause_of(t) or self.calm(self.n * 10 - 200, self.n * 10) else ('file', 0)
        p = self.pause_of(t)
        if p is None or t - p[0] < 50 or not self.calm(t - 50, t + 10):
            fwd, back = self.to_quiet(t, True), self.to_quiet(t, False)
            return ('voice', -fwd) if fwd <= back else ('voice', back)  # −: ms until the voice stops; +: since it came back
        if next_onset is not None:
            sp = self.speech_in(t, next_onset - 150)
            if sp >= 0:
                return 'tail', sp
        if boundary and p[1] - p[0] < STOP_MS:
            return 'short', p[1] - p[0]
        if self.speech_in(t, t + 140, 60) >= 0:
            return 'brink', self.speech_in(t, t + 140, 60)
        return 'ok', 0

    def start(self, t: float) -> tuple[str, int]:
        if self.pause_of(t) is None or not self.calm(t - 10, t + 50) or self.speech_in(t - 80, t, 40) >= 0:
            return 'voice', min(self.to_quiet(t, True), self.to_quiet(t, False))
        if self.speech_in(t, t + 1500, 60) < 0:
            return 'soft', 1500
        return 'ok', 0


def audit(slug: str, surahs: list[int], with_mq: bool = False) -> dict:
    cfg = T.reciter(slug)
    q = T.quran(cfg['riwaya'])
    words_slug = cfg.get('words', slug)
    counts: collections.Counter = collections.Counter()
    bad: list[dict] = []
    for s in surahs:
        p = T.words_path(cfg['riwaya'], words_slug, s)
        if os.environ.get('STOPS_WORDS'):  # another version of the recording's words files (a comparison)
            p = os.path.join(os.environ['STOPS_WORDS'], f'{s:03d}.json')
        if not os.path.exists(p) or not os.path.exists(T.path('db', slug, s, 'npy')):
            continue
        rows = json.load(open(p, encoding='utf-8'))
        L = Level(slug, s)
        mq = None
        if with_mq and cfg.get('read'):
            mp = os.path.join(T.WORK, 'mp3q', str(cfg['read']), f'{s:03d}.json')
            if os.path.exists(mp):
                mq = {r['ayah']: r for r in json.load(open(mp)) if r['ayah'] >= 1}
        for i, x in enumerate(rows):
            if x['w'][0] is None:
                continue
            a = x['a']
            marks = waqf_words(q[(s, a)]['t'])
            n = len(x['w'])
            nxt = rows[i + 1] if i + 1 < len(rows) and rows[i + 1]['w'][0] is not None else None

            def note(kind: str, where: str, t: float, v: tuple[str, int], **more):
                counts[f'{kind} {where}'] += 1
                counts[f'{kind} {where}: {v[0]}'] += 1
                if v[0] != 'ok':
                    bad.append({'s': s, 'a': a, 'kind': kind, 'where': where, 't': int(t), 'why': v[0], 'ms': int(v[1]), **more})

            # the ayah's end and start
            # an ayah the reciter joins to the one before has no 0 in its j: no clip ends or starts between the two
            if nxt is not None and 0 not in nxt['j']:
                counts['ayah ends joined to the next (no cut there)'] += 1
            else:
                note('end', 'ayah', x['e'], L.end(x['e'], None, nxt is not None))
            if a != rows[0]['a'] and 0 in x['j']:  # ayah 1 plays from the file's start
                note('start', 'ayah', x['w'][0], L.start(x['w'][0]))
            if mq and a in mq:
                note('end', 'ayah (mp3quran)', mq[a]['end_time'], L.end(mq[a]['end_time'], None, nxt is not None))
                if a != rows[0]['a']:
                    note('start', 'ayah (mp3quran)', mq[a]['start_time'], L.start(mq[a]['start_time']))
            # the stops inside the ayah
            for m in range(n - 1):
                if m in marks:
                    counts['marks inside ayat'] += 1
                    counts['marks inside ayat: the reciter stops' if stops_after(x, marks, m) else 'marks inside ayat: read through'] += 1
                if not stops_after(x, marks, m):
                    continue
                k = m + 1
                note('end', 'waqf', rest_after(x, m), L.end(rest_after(x, m), x['w'][k], True), m=m, w=x['w'][k], g=x['g'][k])
                note('start', 'waqf', lead_before(x, k, True), L.start(lead_before(x, k, True)), m=k, w=x['w'][k], g=x['g'][k])
        print(f'{slug} {s}: {len(bad)} flagged so far', file=sys.stderr, flush=True)
    return {'reciter': slug, 'counts': dict(sorted(counts.items())), 'bad': bad}


def fingerprint(riwaya: str, words_slug: str) -> str:
    """The words files as audited: sha256 of the surahs' files in order, 16 hex digits (test/playback_stops.ts makes
    the same of the files in the repo, and fails when they changed since the audit)."""
    import hashlib
    h = hashlib.sha256()
    for s in range(1, 115):
        p = T.words_path(riwaya, words_slug, s)
        if os.path.exists(p):
            h.update(open(p, 'rb').read())
    return h.hexdigest()[:16]


def main():
    args = [x for x in sys.argv[1:] if not x.startswith('--')]
    opt = sys.argv[1:]
    out = opt[opt.index('--out') + 1] if '--out' in opt else None
    lst = int(opt[opt.index('--list') + 1]) if '--list' in opt else 0
    if out:
        args.remove(out)
    if lst:
        args.remove(str(lst))
    slug = args[0]
    surahs = [int(x) for x in args[1:]] or list(range(1, 115))
    res = audit(slug, surahs, '--mq' in opt)
    c = res['counts']
    for k in sorted(c):
        base = k.split(':')[0]
        print(f'{c[k]:7d}  {k}' + (f'  ({100 * c[k] / c[base]:.1f} %)' if ':' in k and c.get(base) else ''))
    for r in sorted(res['bad'], key=lambda r: -abs(r['ms']))[:lst]:
        print('  ', json.dumps(r, ensure_ascii=False))
    if out:
        json.dump(res, open(out, 'w'), ensure_ascii=False)
    if '--review' in opt:  # the record of this audit in the repo (whole recording only)
        import time
        cfg = T.reciter(slug)
        words_slug = cfg.get('words', slug)
        faults = [r for r in res['bad'] if r['why'] != 'soft' and '(mp3quran)' not in r['where']]
        rec = {'reciter': words_slug, 'made': time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime()), 'by': 'scripts/timings/stops.py --review',
               'words': fingerprint(cfg['riwaya'], words_slug),
               'counts': {k: v for k, v in c.items() if '(mp3quran)' not in k},
               'faults': [{k: v for k, v in r.items()} for r in faults]}
        p = os.path.join(HERE, 'review', cfg['riwaya'], words_slug + '-stops.json')
        with open(p, 'w', encoding='utf-8') as f:
            f.write('{\n' + ',\n'.join(f' {json.dumps(k)}: {json.dumps(v, ensure_ascii=False) if k != "faults" else "[" + ("\n  " + ",\n  ".join(json.dumps(x, ensure_ascii=False) for x in v) + "\n " if v else "") + "]"}' for k, v in rec.items()) + '\n}\n')
        print('→', os.path.relpath(p, T.ROOT), f'({len(faults)} faults)')


if __name__ == '__main__':
    main()
