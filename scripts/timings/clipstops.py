#!/usr/bin/env python3
"""Every clip the app can play between two stops of a recording, heard alone by the second model.

  ~/.venvs/asr-eval/bin/python scripts/timings/clipstops.py SLUG OUT_JSON SURAH...       (TIMINGS_WORK set; the VM)

A stretch runs from the word after one stop of the reciter to the next stop (client/src/live/audio.ts stopsAfter: an
ayah's last word unless the next ayah is joined to it, or a waqf mark at which he stops), cut as the app cuts it
(stops.lead_before, stops.rest_after). Each is given alone to Abdou/quran-asr-small (crosscheck.Hearing) and what it
writes is compared with the mushaf's letters of the stretch:
  start_bad  it does not begin with the stretch's first letters (the clip starts late, or holds the end of the word
             before)
  end_bad    it does not end with its last letters (the clip holds the beginning of the next word, or ends early;
             the model writes an ending from memory when a clip stops before the ayah's end, so an end cut inside
             its last word may pass here: stops.py, on the level, is the check for that)
  cer        letters that differ / letters expected, over the whole stretch
  first,     how many of the stretch's first letters, last letters it does not write (first ≥ 3: the clip starts
  last       after the first word began)
  before,    letters it writes before the stretch's first word, after its last one, the time they span (_ms) and how
  after      many of them are written where the voice sounds (_v, on the level). Letters written in the voice: the
             clip holds more than the stretch, the words before or after it (a pause given to the wrong word: 2:251
             «…ولكن اختلفوا | فمنهم» began at «ولكن»), or words the reciter said and took up again after a breath
             (al-Kouchi 6:23 ends «…كنتم تزعمون», then «ثم لم تكن فتنتهم إلا أن قالوا», the next ayah's beginning,
             10 s, which he then says again: the first timings have the ayah end after it). Letters written into
             the clip's closing silence are an ending it writes from memory (the rest of the Hafs ayah where
             Warsh's ayah, or a waqf, ends before it: 1:6, 2:6, 67:20) and mean nothing.
Opening letters (الٓمٓ…) are not compared. OUT_JSON: {"S:A:K": {"to": "A2:K2", "lo", "hi", "start", "end", "cer"}}
per stretch (K: its first word), kept between runs: only clips that moved are heard again (heard/<slug>/).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import crosscheck as X  # noqa: E402
import stops as S  # noqa: E402
import tlib as T  # noqa: E402

MAX_MS = 150_000  # a stretch longer than this is not heard whole (the model drops passages): its ends only
EDGE_MS = 20_000


def stretches(rows: list[dict], q: dict, s: int):
    """(i0, k0, i1, k1) of every stretch of the surah: from word k0 of ayah rows[i0] through word k1 of rows[i1]."""
    marks = {x['a']: S.waqf_words(q[(s, x['a'])]['t']) for x in rows}

    def stops_after(i: int, m: int) -> bool:
        x = rows[i]
        if x['w'][0] is None:
            return True
        if m < len(x['w']) - 1:
            return m in marks[x['a']] and (m + 1) in x['j'] and x['w'][m + 1] is not None
        nxt = rows[i + 1] if i + 1 < len(rows) else None
        return nxt is None or nxt['w'][0] is None or 0 in nxt['j'] or nxt['w'][0] - x['e'] > 30_000

    out = []
    i0 = k0 = None
    for i, x in enumerate(rows):
        if x['w'][0] is None:
            i0 = None
            continue
        for m in range(len(x['w'])):
            if i0 is None:
                i0, k0 = i, m
            if stops_after(i, m):
                out.append((i0, k0, i, m))
                i0 = None
    return out


def main():
    slug, out_p = sys.argv[1:3]
    surahs = [int(x) for x in sys.argv[3:]]
    cfg = T.reciter(slug)
    q = T.quran(cfg['riwaya'])
    res = json.load(open(out_p)) if os.path.exists(out_p) else {}
    for s in surahs:
        p = T.words_path(cfg['riwaya'], cfg.get('words', slug), s)
        if os.environ.get('CLIPSTOPS_WORDS'):  # another version of the recording's words files (a comparison)
            p = os.path.join(os.environ['CLIPSTOPS_WORDS'], f'{s:03d}.json')
        if not os.path.exists(p):
            continue
        rows = json.load(open(p, encoding='utf-8'))
        H = X.Hearing(slug, s)
        rel = T.rel_of(T.db(slug, s))
        res = {k: v for k, v in res.items() if not k.startswith(f'{s}:')}
        for i0, k0, i1, k1 in stretches(rows, q, s):
            A, B = rows[i0], rows[i1]
            if any(v is None for v in A['w'][k0:]) or any(v is None for v in B['w'][:k1 + 1]):
                continue  # held for a listen: no word times, the ayah plays whole
            lo = int(S.lead_before(A, k0, k0 > 0))  # (the surah's first stretch from its own start, not the file's)
            hi = int(S.rest_after(B, k1))
            words = []
            for i in range(i0, i1 + 1):
                ws = T.printed(q[(s, rows[i]['a'])]['t'])
                words += ws[(k0 if i == i0 else 0): (k1 + 1 if i == i1 else None)]
            exp = ''.join(X.skeleton(w) for w in words)
            v = {'to': f'{B["a"]}:{k1}', 'lo': lo, 'hi': hi, 'n': len(words)}
            opening = k0 == 0 and T.opening(s, A['a'])
            if opening:
                exp = ''.join(X.skeleton(w) for w in words[1:])  # the opening letters are heard as letters or as names
            if hi - lo <= MAX_MS:
                letters = H.clip(lo, hi)
                heard = ''.join(c for c, _ in letters)
                dist, match = T.infix(exp, heard)
                v['cer'] = round(dist / max(1, len(exp)), 3)
                hit = [(i, m) for i, m in enumerate(match) if m is not None]
                if hit:
                    (i_a, m_a), (i_b, m_b) = hit[0], hit[-1]
                    v['first'], v['last'] = i_a, len(exp) - 1 - i_b  # expected letters not heard at its start, its end
                    # letters heard before the stretch's first word, after its last (crosscheck's "spill"), and the
                    # time they take: letters written from memory come one per frame, 40–80 ms apart
                    v['before'] = 0 if opening else max(0, m_a - i_a)
                    v['after'] = max(0, (len(heard) - 1 - m_b) - (len(exp) - 1 - i_b))
                    v['before_ms'] = letters[m_a][1] - letters[0][1] if v['before'] else 0
                    v['after_ms'] = letters[-1][1] - letters[m_b][1] if v['after'] else 0
                    # …and how many of them are written where the voice sounds (the level): an ending written from
                    # memory is written into the clip's closing silence
                    voiced = lambda t: bool((rel[max(0, (t - 60) // 10): (t + 70) // 10] >= 0).any())
                    v['before_v'] = sum(1 for _c, t in letters[:m_a][:v['before']] if voiced(t)) if v['before'] else 0
                    v['after_v'] = sum(1 for _c, t in letters[m_b + 1:] if voiced(t)) if v['after'] else 0
                head, tail = heard, heard
            else:
                head = ''.join(c for c, _ in H.clip(lo, lo + EDGE_MS))
                tail = ''.join(c for c, _ in H.clip(hi - EDGE_MS, hi))
            v['start'] = bool(opening or head[:3] == exp[:3] or T.lev(head[:4], exp[:4]) <= 1)
            v['end'] = bool(tail[-3:] == exp[-3:] or T.lev(tail[-4:], exp[-4:]) <= 1)
            if not v['start']:
                v['heard_start'] = head[:8]
            if not v['end']:
                v['heard_end'] = tail[-8:]
            res[f'{s}:{A["a"]}:{k0}'] = v
        H.save()
        json.dump(res, open(out_p + '.tmp', 'w'), ensure_ascii=False)
        os.replace(out_p + '.tmp', out_p)
        print(s, flush=True)


if __name__ == '__main__':
    main()
