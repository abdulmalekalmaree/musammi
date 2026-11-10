#!/usr/bin/env python3
"""A second model listens to every ayah, and every place the app could cut is checked against what it heard.

  ~/.venvs/asr-eval/bin/python scripts/timings/crosscheck.py SLUG [surah ...] [--redo]
  ~/.venvs/asr-eval/bin/python scripts/timings/crosscheck.py SLUG surah ... --repo     (audit the files already in the app)

The model is Abdou/quran-asr-small (a conformer CTC trained on Quran recitation, Warsh included; sherpa-onnx): it shares
nothing with the aligner (torchaudio MMS_FA), writes the Uthmani letters it hears and gives each letter a time.
It was trained on single ayat: on a whole ayah cut in its pauses it is exact, but on long stretches it drops
passages, and on a clip that stops before the ayah's end it writes an ending from memory (measured 11-10 on
Benkirane's al-Mulk and al-Ikhlas). So it is given one ayah at a time, between the built boundaries; an ayah joined
to its neighbour (no pause) is also given with its neighbours, from pause to pause, and the better hearing counts.
Per ayah, the mushaf's letters of its words are matched to the letters heard, by edit distance. Then:
  unheard  too many of the ayah's letters are not in what was heard (text, place or model wrong: a listen decides)
  spill    letters heard before the ayah's first word or after its last, in its own clip: a neighbour's word is inside
  cut      a word that begins a clip (the ayah, a jumla) is heard before the clip starts, or the last word of the
           ayah is still heard after its end: the extract would not be the complete phrase
  pause    the word before a jumla is first heard after the pause that should follow it: the pause is another word's
  onset    a word is first heard more than 400 ms before the aligner's onset, more than 1 s after it, or only after
           the next word's onset
  repeat   a run of letters heard inside the ayah that its text does not have: the reciter went back and repeated
           (a breath, then again from a few words before); the timings of the repeated words need a listen
One kind of onset is corrected here, not only checked (settle): a word that begins with a hamza or a vowel, after a
long vowel («أَيُّكُمُۥٓ أَحْسَنُ», «بِمَآ أَنزَلَ», «جَآءَ اَ۬لْحَقُّ»). The aligner has nothing to place its first token by (it rarely
hears a hamza, and a vowel is the same sound as the madd before it): it leaves it anywhere in that madd, up to 1.4 s
early, and puts the word's next letters where the word is (Benkirane, 7 surahs: 80 of the 91 words the two models
placed ≥ 0.5 s apart in ayat that passed). The second model writes the hamza where it is said, and the level shows
the closure there (a dip of ≥ 6 dB for 60–100 ms, none where the aligner put the onset). When all three agree (the
second model's time, the aligner's own next letters, the dip) the onset is moved to the second model's time; the
out/ file is rewritten and the moves are counted in xc/ ("moved").
Elsewhere "a little later than the aligner" proves nothing (a tanween merged into the next word's و or ي: the
aligner starts that word with the ghunna, the second model after it, 0.4–0.9 s); "earlier" does, and so does ≥ 1 s.
Output xc/<slug>/NNN.json; what was heard is kept in heard/<slug>/NNN.json per clip, so a rerun after a change of
timings only listens to the clips that moved. A flagged ayah is not proved wrong: it goes to the listen list.
"""
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402

import tlib as T  # noqa: E402

LEAD_MS, MIN_LEAD_MS = 100, 30  # audio.ts
CER_MAX = 0.34
CUT_MS = 160  # a clip's first word heard this long before the clip starts (the letter's time is ± 40 ms)
ONSET_MS = 400
MARGIN_MS = 1500
SPILL = 4  # letters heard outside the ayah's words in its own clip
REPEAT = 5  # letters heard inside the ayah that its text does not have, in one run
GROUP_MAX_MS = 90_000
LATE_MS = 1000  # a word first heard this long after its onset (and before the next word's): a listen decides
STRANDED_MS, DIP_DB = 200, 6  # settle: heard this much later than the aligner's onset, with this dip in the level
MODEL_LEAD_MS = 20  # the second model writes a letter this long before the aligner's onset where they agree (median)
MAP = {'ٱ': 'ا', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ؤ': 'و', 'ئ': 'ي', 'ى': 'ي', 'ے': 'ي', 'ۓ': 'ي', 'ة': 'ه', 'ء': ''}
BASE = re.compile('[^ء-غف-يٱےۓ]')  # the letters only (no tatweel, marks, small letters)


def skeleton(w: str) -> str:
    """The bare letters of a printed or heard word, hamza forms and alef variants levelled."""
    return ''.join(MAP.get(c, c) for c in BASE.sub('', w))


infix = T.infix


# ── 1. hearing ──
class Hearing:
    """What the second model hears in [lo, hi] of a surah: [letter, ms in the surah], kept per clip."""

    def __init__(self, slug: str, s: int):
        self.slug, self.s = slug, s
        self.path = T.path('heard', slug, s, 'json')
        self.cache = json.load(open(self.path)) if os.path.exists(self.path) else {}
        self.wav = None
        self.rec = None
        self.new = 0

    def clip(self, lo: int, hi: int) -> list[list]:
        key = f'{lo}-{hi}'
        if key not in self.cache:
            if self.wav is None:
                self.wav = T.decode(self.slug, self.s)
                self.rec = recognizer(int(os.environ.get('XC_THREADS', '2')))
            x = self.wav[lo * 16: hi * 16]
            out = []
            if len(x) >= 1600:
                st = self.rec.create_stream()
                st.accept_waveform(T.SR, x)
                self.rec.decode_stream(st)
                r = st.result
                for tok, t in zip(r.tokens, r.timestamps):
                    for c in tok:
                        c = MAP.get(c, c)
                        if c and not BASE.search(c):
                            out.append([c, round(lo + float(t) * 1000)])
            self.cache[key] = out
            self.new += 1
        return self.cache[key]

    def save(self):
        if self.new:
            json.dump(self.cache, open(self.path + '.tmp', 'w'), ensure_ascii=False)
            os.replace(self.path + '.tmp', self.path)


_rec = None


def recognizer(threads: int = 2):
    global _rec
    if _rec is None:
        import sherpa_onnx
        mdir = sorted(glob.glob(os.path.expanduser('~/.cache/huggingface/hub/models--Abdou--quran-asr-small/snapshots/*')))[-1]
        _rec = sherpa_onnx.OfflineRecognizer.from_zipformer_ctc(model=mdir + '/model.onnx', tokens=mdir + '/tokens.txt', num_threads=threads, decoding_method='greedy_search')
    return _rec


# ── 2. the checks ──
def word_times(x: dict, text: str, s: int, heard: list[list], own: bool, extras: list[tuple[int, int, str]] = ()) -> dict:
    """The ayah's words in what was heard: per word the time of its first and last heard letter; own = the clip is
    the ayah alone (then letters heard outside its words are a neighbour's). extras: the first utterances of repeated
    words in the ayah's stretch, as (start ms, word of this ayah it repeats or -1, letters): expected where they were
    said; when the model wrote the passage once, the text without them is compared, and the better reading counts.
    A repeated word's own time is not checked (the model may have written either utterance)."""
    ws = [skeleton(w) for w in T.printed(text)]
    skip = 1 if T.opening(s, x['a']) else 0  # opening letters: heard as letters or as their names, not compared
    h = ''.join(c for c, _t in heard)
    readings = []
    for with_extras in ([True, False] if extras else [False]):
        seq = [(x['w'][k], k, ws[k]) for k in range(skip, len(ws))]
        if with_extras:
            seq = sorted(seq + [(st, None, sk) for st, _k, sk in extras], key=lambda t: (t[0], t[1] is None))
        e = ''.join(sk for _t, _k, sk in seq)
        out = {'cer': 0.0, 'first': [None] * len(ws), 'last': [None] * len(ws), 'heard': h, 'before': 0, 'after': 0, 'inside': 0}
        if not e:
            return out
        dist, match = infix(e, h)
        pos = 0
        said_first = [0, 0]  # letters of the first utterances: heard, expected
        for _t, k, sk in seq:
            m = [match[i] for i in range(pos, pos + len(sk)) if match[i] is not None]
            if k is None:
                said_first = [said_first[0] + len(m), said_first[1] + len(sk)]
            if m and k is not None:
                # the word's start is known only if one of its first two letters was heard as written
                head = [match[i] for i in range(pos, min(pos + 2, pos + len(sk))) if match[i] is not None]
                if head:
                    out['first'][k] = heard[head[0]][1]
                out['last'][k] = heard[m[-1]][1]
            pos += len(sk)
        hit = [(i, m) for i, m in enumerate(match) if m is not None]
        out['cer'] = round(dist / len(e), 3)
        if hit and own:
            (i0, m0), (i1, m1) = hit[0], hit[-1]
            out['before'] = 0 if skip else max(0, m0 - i0)
            out['after'] = max(0, (len(h) - 1 - m1) - (len(e) - 1 - i1))
        if hit:  # the longest run of heard letters between two matched ones that the text does not account for
            for (i_a, m_a), (i_b, m_b) in zip(hit, hit[1:]):
                out['inside'] = max(out['inside'], (m_b - m_a) - (i_b - i_a))
            out['heard'] = h[hit[0][1]: hit[-1][1] + 1]
        out['said_first'] = said_first[0] / said_first[1] if said_first[1] else 0.0
        readings.append(out)
    # With the first utterances when the model wrote them (0.6 of their letters), else the reading nearer the text.
    # (By the nearer reading alone, an abandoned start of the next ayah that the model wrote a letter short lost
    # to the text without it, where every letter of it is "heard after the last word": 18:11 was held for it.)
    best = readings[0] if extras and readings[0]['said_first'] >= 0.6 and readings[0]['cer'] <= CER_MAX else min(readings, key=lambda o: o['cer'])
    for _st, k, _sk in extras:
        if k >= 0:
            best['first'][k] = best['last'][k] = None
    return best


def settle(x: dict, wt: dict, words: list[str], letters: dict[int, list[int]], rel) -> list[list[int]]:
    """Onsets the aligner left inside the madd before a word that begins with a hamza or a vowel, moved (in place) to
    where the second model hears the word, when the aligner's own next letters and the level agree (see the top).
    letters: per word, the aligner's start of each letter. Returns [word, old onset, new onset] of each move."""
    w, g, e = x['w'], x['g'], x['e']
    moved = []
    for k in range(1, len(w)):
        f = wt['first'][k]
        if f is None or w[k] is None or k in x['j'] or not T.vowel_first(words[k]) or k not in letters:
            continue
        nxt = next((w[m] for m in range(k + 1, len(w)) if w[m] is not None), e)
        new = f + MODEL_LEAD_MS
        if f - w[k] < STRANDED_MS or new > nxt - 100:
            continue
        # the aligner's own letters: at most the hamza and its vowel before the heard time, the next one at it
        early = [t for t in letters[k] if t < f - 120]
        rest = [t for t in letters[k] if t >= f - 120]
        if len(early) > 2 or not rest or rest[0] > f + 250:
            continue
        # the level: the closure of the hamza (or the break between the two vowels) at the heard time
        at, before = rel[max(0, (f - 60) // 10): (f + 130) // 10], rel[max(0, (f - 400) // 10): max(0, (f - 80) // 10)]
        if not len(at) or not len(before) or float(np.median(before) - at.min()) < DIP_DB:
            continue
        moved.append([k, w[k], new])
        w[k] = new
        lo, hi = max(0, new // 10 - 12), max(0, new // 10)
        g[k] = int((rel[lo:hi] < 0).sum()) * 10  # build.quiet_before
    return moved


def check_ayah(x: dict, wt: dict) -> list[str]:
    w, g, j, e = x['w'], x['g'], x['j'], x['e']
    first, last = wt['first'], wt['last']
    bad = []
    if wt['cer'] > CER_MAX:
        bad.append(f'unheard: {wt["cer"]:.2f} of the letters differ from what the second model hears')
    if wt['before'] >= SPILL or wt['after'] >= SPILL:
        bad.append(f'spill: {wt["before"]} letters heard before the first word, {wt["after"]} after the last')
    if wt['inside'] >= REPEAT:
        bad.append(f'repeat: {wt["inside"]} letters heard inside that the text does not have')
    onset = lambda m: w[0] if m == 0 else w[m] - max(MIN_LEAD_MS, min(LEAD_MS, g[m] or 0))
    for k in j:
        if first[k] is not None and first[k] < onset(k) - CUT_MS:
            bad.append(f'cut: word {k} is heard {round(onset(k) - first[k])} ms before its clip starts')
        if k and first[k - 1] is not None and first[k - 1] > w[k] - 100:
            bad.append(f'pause: word {k - 1} is first heard {round(first[k - 1] - w[k]):+d} ms from the end of the pause before word {k}')
    if last[-1] is not None and last[-1] > e + CUT_MS:
        bad.append(f'cut: the last word is still heard {round(last[-1] - e)} ms after the ayah end')
    for k in range(1, len(w)):
        if first[k] is None:
            continue
        nxt = w[k + 1] if k + 1 < len(w) else e
        if first[k] < w[k] - ONSET_MS:
            bad.append(f'onset: word {k} is heard {round(w[k] - first[k])} ms before its onset')
        elif first[k] > nxt + CUT_MS:
            bad.append(f'onset: word {k} is first heard {round(first[k] - nxt)} ms after the next word\'s onset')
        elif first[k] > w[k] + LATE_MS:
            bad.append(f'onset: word {k} is first heard {round(first[k] - w[k])} ms after its onset')
    return bad


def check_surah(slug: str, s: int, repo: bool = False) -> dict:
    """repo: the words file already in the app (any reciter of reciters.json) instead of this pipeline's output: an
    audit of timings made another way. Nothing is known then of joins and repeats, so they show as flags."""
    cfg = T.reciter(slug)
    q = T.quran(cfg['riwaya'])
    if repo:
        rows = json.load(open(T.words_path(cfg['riwaya'], cfg.get('words', slug), s)))
        rep = {x['a']: {'pause_lo': [0, 0], 'pause_hi': [0, 0]} for x in rows}
    else:
        rows = json.load(open(T.path('out', slug, s, 'json')))
        rep = {v['a']: v for v in json.load(open(T.path('rep', slug, s, 'json')))['ayat']}
        letters = {r['a']: {wd[0]: wd[4] for wd in r.get('words', []) if len(wd) > 4} for r in json.load(open(T.path('raw', slug, s, 'json')))['ayat']}
        rel = T.rel_of(T.db(slug, s))
    H = Hearing(slug, s)
    res = []
    moves = 0
    for i, x in enumerate(rows):
        a = x['a']
        if any(v is None for v in x['w']):
            res.append({'a': a, 'problems': ['no word times']})
            continue
        text = q[(s, a)]['t']
        views = [(x['w'][0], x['e'], True)]
        # joined to a neighbour: also from pause to pause, with the neighbours
        i0, i1 = i, i
        while i0 > 0 and rep[rows[i0]['a']]['pause_lo'] is None and x['e'] - rows[i0 - 1]['w'][0] < GROUP_MAX_MS:
            i0 -= 1
        while i1 + 1 < len(rows) and rep[rows[i1]['a']]['pause_hi'] is None and rows[i1 + 1]['e'] - x['w'][0] < GROUP_MAX_MS:
            i1 += 1
        if (i0, i1) != (i, i):
            views.append((rows[i0]['w'][0], rows[i1]['e'], False))
        # the first utterances of repeated words inside this ayah's stretch (build.py: [ayah, word, start, end, score])
        extras = [(st, j if ea == a else -1, skeleton(T.printed(q[(s, ea)]['t'])[j])) for ea, j, st, _en, _p in rep[a].get('extras', [])]
        best = None
        for lo, hi, own in views:
            wt = word_times(x, text, s, H.clip(lo, hi), own, extras)
            x2 = {**x, 'w': list(x['w']), 'g': list(x['g'])}
            moved = [] if repo else settle(x2, wt, T.printed(text), letters.get(a, {}), rel)
            bad = check_ayah(x2, wt)
            if best is None or len(bad) < len(best[1]):
                best = (wt, bad, [lo, hi], x2, moved)
            if not bad:
                break
        wt, bad, clip, x, moved = best
        rows[i] = x
        moves += len(moved)
        if extras:
            bad = [p for p in bad if not p.startswith('repeat')] if wt['inside'] < REPEAT + sum(len(sk) for _st, _k, sk in extras) else bad
            # Each restart inside the ayah: from where the timings say the voice returns to the ayah's end, the second
            # model must hear the repeated words first (their own times were not checked above).
            ws = [skeleton(w) for w in T.printed(text)]
            runs, prev = [], None
            for st, j, _sk in sorted(extras):
                if j >= 0 and (prev is None or j != prev + 1):
                    runs.append(j)
                prev = j
            for j in runs:
                start = x['w'][j] - max(MIN_LEAD_MS, min(LEAD_MS, x['g'][j] or 0)) if j else x['w'][0]
                heard = H.clip(start, x['e'])
                tail = ''.join(ws[j:j + 3])
                _d, m = infix(tail, ''.join(c for c, _t in heard[:len(tail) + 8]))
                hit = [(i_, m_) for i_, m_ in enumerate(m) if m_ is not None]
                if len(hit) < 0.6 * len(tail) or hit[0][1] - hit[0][0] > 2:
                    bad.append(f'restart: where word {j} is said again the second model hears «{"".join(c for c, _t in heard[:len(tail) + 4])}»')
        res.append({'a': a, 'cer': wt['cer'], 'heard': wt['heard'] if len(wt['heard']) < 400 else wt['heard'][:400] + '…', 'clip': clip,
                    'onset_diffs': [None if f is None else round(f - v) for f, v in zip(wt['first'], x['w'])], 'problems': bad,
                    **({'repeated': len(extras)} if extras else {}), **({'moved': moved} if moved else {})})
    H.save()
    if moves:  # the entries with the settled onsets are what is published
        with open(T.path('out', slug, s, 'json'), 'w', encoding='utf-8') as f:
            f.write(T.dump_words(rows))
    out = {'surah': s, 'moved': moves, 'ayat': res}
    json.dump(out, open(T.path('xc-repo' if repo else 'xc', slug, s, 'json'), 'w'), ensure_ascii=False)
    return out


def main():
    args = sys.argv[1:]
    redo, repo = '--redo' in args, '--repo' in args
    args = [x for x in args if not x.startswith('--')]
    slug = args[0]
    surahs = [int(x) for x in args[1:]] or list(range(1, 115))
    kinds: dict[str, int] = {}
    ayat = flagged = 0
    for s in surahs:
        try:
            if repo:
                out = check_surah(slug, s, repo=True)
            elif not os.path.exists(T.path('out', slug, s, 'json')) or (not redo and os.path.exists(T.path('xc', slug, s, 'json'))):
                continue
            else:
                out = check_surah(slug, s)
            bad = [e for e in out['ayat'] if e['problems']]
            ayat, flagged = ayat + len(out['ayat']), flagged + len(bad)
            for e in bad:
                for k in {p.split(':')[0] for p in e['problems']}:
                    kinds[k] = kinds.get(k, 0) + 1
            print(f'{slug} {s:3d}: {len(out["ayat"])} ayat, {len(bad)} flagged', flush=True)
        except Exception as e:  # noqa
            print(f'{slug} {s:3d}: FAILED {type(e).__name__}: {str(e)[:200]}', flush=True)
    if repo:
        print(f'{slug}: {flagged} of {ayat} ayat flagged; ayat per kind: {kinds}')


if __name__ == '__main__':
    main()
