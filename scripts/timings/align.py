#!/usr/bin/env python3
"""Ayah boundaries and word spans of a recording that has no ayah timings, from the audio alone.

  ALIGN_THREADS=4 ~/.venvs/hifz-align/bin/python scripts/timings/align.py SLUG [surah ...] [--redo]

Unlike scripts/align_timings.py (which needs mp3quran's ayah timings to cut a long surah, and puts a star token
between ayat that swallows soft words), this:
1. computes the aligner's emissions for the whole surah once, in 30 s windows (kept in em/, so every later step and
   rerun is cheap);
2. walks the surah in windows of ~4 minutes: the letters of as many ayat as surely fit (60 % of the window's voiced
   time at the recording's speech rate), no star between them, one star at the window's end for the rest; all but the
   last ayah are kept and the next window starts in the pause after them. Before ayah 1 the isti'adha and the basmala
   are tried as text (with and without each): the variant under which the first ayat are heard best wins;
3. puts every ayah boundary in the middle of the measured pause between the two ayat (none: they are joined, the
   boundary goes 40 ms before the next ayah's first letter, and both are flagged);
4. re-aligns each ayah alone between its two boundaries, with no star: every letter is placed inside the ayah.
Repeated passages (the reciter stops for a breath, goes back a few words and reads on) are in the audio twice and
in the text once: the model's own hearing of each window is compared to the text, a run of consonants the text does
not have that reads like the neighbouring words is tried as those words said twice, and kept only if every word of
both utterances is heard. The words' times are then those of the second utterance (the one that goes on); the first
utterance stays inside the stretch before it and is written as "extras".
Output raw/<slug>/NNN.json: per ayah the boundaries, the pause at each, the word spans with the model's probability
of each word's letters. scripts/timings/build.py turns it into the app's files and checks them.
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)
os.environ.setdefault('ALIGN_THREADS', '4')

import numpy as np  # noqa: E402

import tlib as T  # noqa: E402

ISTIADHA = 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ'
BASMALA = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ'
WINDOW_MS = 240_000
FILL = 0.6  # of the window's voiced time is given to letters; the star takes the rest
NEAR_PAUSE_MS = 120  # a boundary pause: this much unbroken quiet between the two ayat
JOIN_LEAD_MS = 40  # joined ayat: the boundary this long before the next ayah's first letter
VOWELS = set("aiueo'")
REPEAT_MIN = 5  # consonants heard that the text does not have, in one run
REPEAT_WORDS = 10  # a repeated passage is at most this many words
REPEAT_SIM = 0.55  # how alike the run and the words it repeats must be
REPEAT_HEARD = 0.12  # every word of both utterances is heard at least this well (a word that is not there: ≈ 0;
# 0.05 let through passages placed two words off, 4:97, 5:68: repair.py then looks again at the breath)
PRE_HEARD = 0.05  # every word of the isti'adha / basmala is heard at least this well when it is spoken


def prepare(slug: str, s: int) -> None:
    """Decode the surah and keep its loudness track and the aligner's emissions."""
    mp, dp, ep = T.path('meta', slug, s, 'json'), T.path('db', slug, s, 'npy'), T.path('em', slug, s, 'npy')
    if all(os.path.exists(p) for p in (mp, dp, ep)):
        return
    import align_timings as A
    wav = T.decode(slug, s)
    np.save(dp + '.tmp.npy', T.loudness(wav).astype(np.float16))
    os.replace(dp + '.tmp.npy', dp)
    em = A.emissions(wav).numpy().astype(np.float16)
    np.save(ep + '.tmp.npy', em)
    os.replace(ep + '.tmp.npy', ep)
    json.dump({'ms': len(wav) / 16, 'frames': int(em.shape[0]), 'frame_ms': len(wav) / 16 / em.shape[0],
               'mp3': T.mp3_header(T.fetch(slug, s))}, open(mp + '.tmp', 'w'))
    T.keep_small(slug, s)
    os.replace(mp + '.tmp', mp)


class Surah:
    def __init__(self, slug: str, s: int):
        import torch
        import align_timings as A
        self.A, self.torch = A, torch
        self.slug, self.s = slug, s
        self.cfg = T.reciter(slug)
        self.key = self.cfg['riwaya']
        gone = T.absent(slug, s)  # not in the recording (a gap in the published file): not in the text either
        self.ayat = [x for x in T.surah_ayat(self.key, s) if x['a'] not in gone]
        self.n = len(self.ayat)
        self.rel = T.rel_of(T.db(slug, s))
        self.end = len(self.rel) * 10
        m = T.meta(slug, s)
        self.fms = m['frame_ms']
        self.em = torch.from_numpy(np.load(T.path('em', slug, s, 'npy')).astype(np.float32))
        for a, b in T.skip(slug, s):  # left out (reciters.json "skip"): nothing but the blank there
            f0, f1 = int(a / self.fms), min(self.em.shape[0], int(b / self.fms) + 1)
            self.em[f0:f1] = -30.0
            self.em[f0:f1, 0] = 0.0
        self.toks = [self.one_per_word(A.words_of(a['t'], s, a['a'])) for a in self.ayat]  # per ayah: [(printed word, romanized)]
        self.nlet = [sum(len(r) for _, r in t) for t in self.toks]
        self.star = A.DICT['*']
        self.chars = {v: k for k, v in A.DICT.items()}

    @staticmethod
    def one_per_word(toks: list[tuple[int, str]]) -> list[tuple[int, str]]:
        """One entry per printed word. words_of gives the opening letters one entry per letter name, all with the
        printed word's index («يسٓ» → (0, ya), (0, sin)); everything here is keyed by (ayah, word), so the names
        after the first replaced it: the ayah alone was aligned as «sin sin», and the word's onset, which is the
        ayah's start in the app's file, was that of the last name (36:1 began at «سين», 0.5 s late, and passed)."""
        out: list[tuple[int, str]] = []
        for j, r in toks:
            if out and out[-1][0] == j:
                out[-1] = (j, out[-1][1] + r)
            else:
                out.append((j, r))
        return out

    def seq(self, text_or_i) -> list[tuple[int, int]]:
        """(word, token id) of every letter of ayah i, or of a free text (the isti'adha, the basmala)."""
        toks = self.toks[text_or_i] if isinstance(text_or_i, int) else self.A.words_of(text_or_i)
        return [(j, self.A.DICT[c]) for j, r in toks for c in r]

    def fa(self, lo_ms: float, hi_ms: float, tokens: list[int], total: bool = False):
        """Forced alignment of the tokens in [lo, hi]: (start ms, end ms, probability) of each; with total, also the
        log-probability of the whole path (every frame, blanks included: which text explains the audio best)."""
        import torchaudio.functional as TF
        f0, f1 = max(0, int(lo_ms / self.fms)), min(self.em.shape[0], int(hi_ms / self.fms) + 1)
        # CTC needs a frame per letter and a blank between two equal letters in a row: short of that, torchaudio raises
        # a RuntimeError that the callers' ValueError guard missed (al-Hadidi 2: a repair try lost the whole surah)
        need = len(tokens) + sum(1 for a, b in zip(tokens, tokens[1:]) if a == b)
        if need > f1 - f0 - 2:
            raise ValueError(f'{len(tokens)} letters ({need} frames with the blanks between repeats) in {f1 - f0} frames')
        labels, scores = TF.forced_align(self.em[f0:f1].unsqueeze(0), self.torch.tensor([tokens], dtype=self.torch.int32), blank=0)
        sp = TF.merge_tokens(labels[0], scores[0].exp())
        assert len(sp) == len(tokens), (len(sp), len(tokens))
        out = [((x.start + f0) * self.fms, (x.end + f0) * self.fms, float(x.score)) for x in sp]
        return (out, float(scores[0].sum())) if total else out

    def words(self, own: list[int], sp: list[tuple[float, float, float]]) -> list[list]:
        """Letters → words: [word, start ms, end ms, mean letter probability, [start ms of each letter]]."""
        out: dict[int, list] = {}
        for j, (a, b, p) in zip(own, sp):
            x = out.setdefault(j, [j, a, b, [], []])
            x[2] = b
            x[3].append(p)
            x[4].append(round(a))
        return [[j, round(a), round(b), round(float(np.mean(ps)), 3), starts] for j, a, b, ps, starts in out.values()]

    # ── 2. the walk ──
    def script_align(self, lo: float, hi: float, pre_tok: list[int], W: list[tuple[int, int, list[int]]], script: list[tuple[int, bool]]):
        """The window's words in the order recited (script: index into W, kept or a first utterance that was repeated),
        aligned in [lo, hi] with a star at the end: (the preamble's letter spans, [start, end, score] of each element)."""
        tokens, own = list(pre_tok), [-1] * len(pre_tok)
        for n, (q, _kept) in enumerate(script):
            tokens += W[q][2]
            own += [n] * len(W[q][2])
        sp = self.fa(lo, hi, tokens + [self.star])
        el: list[list] = [None] * len(script)  # type: ignore
        for o, (a, b, p) in zip(own, sp):
            if o < 0:
                continue
            if el[o] is None:
                el[o] = [a, b, [p], [round(a)]]
            else:
                el[o][1] = b
                el[o][2].append(p)
                el[o][3].append(round(a))
        return sp[:len(pre_tok)], [[round(a), round(b), round(float(np.mean(ps)), 3), starts] for a, b, ps, starts in el]

    def greedy(self, lo: float, hi: float) -> tuple[str, list[float]]:
        """The consonants the model hears by itself in [lo, hi] (no text), and the time of each."""
        f0, f1 = max(0, int(lo / self.fms)), min(self.em.shape[0], int(hi / self.fms) + 1)
        best = self.em[f0:f1, :-1].argmax(1).numpy()
        out, times, prev = [], [], 0
        for k, c in enumerate(best):
            if c != prev and c != 0 and self.chars[c] not in VOWELS:
                out.append(self.chars[c])
                times.append((f0 + k) * self.fms)
            prev = c
        return ''.join(out), times

    def repeats(self, lo: float, hi: float, W: list[tuple[int, int, list[int]]], log: list | None = None) -> list[tuple[int, int]]:
        """Passages the reciter says twice (he stops, goes back a few words and reads on), as word ranges [a, b) of W.
        The model's own hearing of the window (from lo, where W's first word begins) is matched to the text's
        consonants, keeping as many equal letters as possible: a passage said twice then shows as one run of
        consonants the text does not have. If the text matched its first utterance up to word qa and its second from
        word qb on, the run is the rest of the first utterance and the start of the second: words (qa, b) + [a, qb)."""
        cons = [''.join(self.chars[t] for t in toks if self.chars[t] not in VOWELS) for _k, _j, toks in W]
        e = ''.join(cons)
        start = np.cumsum([0] + [len(c) for c in cons])  # first letter of each word in e
        word_of = [q for q, c in enumerate(cons) for _ in c]
        g, times = self.greedy(lo, hi)
        if not e or not g:
            return []
        _dist, match = T.infix(e, g, sub=3, miss=2, anchored=True)
        hit = [(i, m) for i, m in enumerate(match) if m is not None]
        found: list[tuple[int, int]] = []
        for (ia, ma), (ib, mb) in zip(hit, hit[1:]):
            extra = (mb - ma - 1) - (ib - ia - 1)
            if extra < REPEAT_MIN:
                continue
            x = g[ma + 1: mb]
            qa, qb = word_of[ia], word_of[ib]
            best = None
            for a in range(max(0, qb - REPEAT_WORDS), qb + 1):
                for b in range(max(a + 1, qa + 1), min(len(W), a + REPEAT_WORDS) + 1):
                    c = e[ia + 1: start[b]] + e[start[a]: ib]
                    if not c:
                        continue
                    sim = 1 - T.lev(x, c) / max(len(x), len(c))
                    if best is None or sim > best[0]:
                        best = (sim, a, b)
            ok = bool(best and best[0] >= REPEAT_SIM and (not found or best[1] >= found[-1][1]))
            if log is not None:
                log.append({'at': round(times[ma + 1]), 'heard': x, 'words': [self.ayat[W[best[1]][0]]['a'], W[best[1]][1], self.ayat[W[best[2] - 1][0]]['a'], W[best[2] - 1][1]] if best else None,
                            'sim': round(best[0], 2) if best else None, 'taken': ok})
            if ok:
                found.append((best[1], best[2]))
        return found

    def walk(self) -> tuple[list[list[list]], dict]:
        """Rough word spans of every ayah, what was found before ayah 1, and the first utterances of repeated
        passages (self.extras: [start, end, ayah index, word, score])."""
        voiced = T.speech_ms(self.rel, 0, self.end)
        pre_letters = len(self.seq(BASMALA))
        rate = voiced / max(1, sum(self.nlet) + pre_letters)  # voiced ms per letter, first guess
        variants = {'none': [], 'basmala': [BASMALA], 'istiadha': [ISTIADHA], 'istiadha+basmala': [ISTIADHA, BASMALA]}
        rough: list[list[list]] = [[] for _ in range(self.n)]
        self.extras: list[list] = []
        info = {'rate_guess': round(rate, 1), 'windows': 0, 'repeats': 0}
        t0, i, first = 0.0, 0, True
        while i < self.n:
            w = WINDOW_MS
            while True:
                hi = min(self.end, t0 + w)
                final = hi >= self.end - 10_000
                budget = FILL * T.speech_ms(self.rel, t0, hi) - (2.2 * pre_letters * rate if first else 0)
                i1, acc = i, 0.0
                while i1 < self.n and acc + self.nlet[i1] * rate <= budget:
                    acc += self.nlet[i1] * rate
                    i1 += 1
                if final:
                    i1, hi = self.n, self.end
                    break
                if i1 >= self.n:  # every remaining ayah fits well inside the window: the last window
                    final = True
                    hi = self.end if self.end - hi < 120_000 else hi
                    break
                if i1 - i >= 2:
                    break
                w *= 1.5
            W = [(k, j, [self.A.DICT[c] for c in r]) for k in range(i, i1) for j, r in self.toks[k]]
            plain = [(q, True) for q in range(len(W))]
            # Before ayah 1: the isti'adha and the basmala as text when they are in the audio. A text that is not there
            # has words the model does not hear (probability ≈ 0; a spoken one ≥ 0.2), so the longest variant whose
            # words are all heard wins. Left out while spoken, the basmala would be read as the ayah's first words
            # when the reciter joins them (Benkirane, al-Mulk).
            names = ['istiadha+basmala', 'basmala', 'istiadha', 'none'] if first else ['']
            if first and self.s == 9:
                names = ['istiadha', 'none']
            best = None
            for name in names:
                pre = [(ti, j, tok) for ti, t in enumerate(variants.get(name, [])) for j, tok in self.seq(t)]
                pre_tok = [tok for _ti, _j, tok in pre]
                try:
                    pre_sp, el = self.script_align(t0, hi, pre_tok, W, plain)
                except ValueError:
                    continue
                heard: dict = {}
                for (ti, j, _tok), (_a, _b, p) in zip(pre, pre_sp):
                    heard.setdefault((ti, j), []).append(p)
                worst = min((float(np.mean(v)) for v in heard.values()), default=1.0)
                if first:
                    info.setdefault('tried', {})[name] = round(worst, 3)
                if worst >= PRE_HEARD:
                    best = (name, pre_tok, pre_sp, el)
                    break
            if best is None:
                raise RuntimeError(f'window at {t0:.0f} ms: no alignment')
            name, pre_tok, pre_sp, el = best
            if first:
                info['before'] = name
                info['pre_end'] = round(pre_sp[-1][1]) if pre_sp else None
                info['pre_start'] = round(pre_sp[0][0]) if pre_sp else None
            info['windows'] += 1
            # Repeated passages: each is tried as text said twice; it stays only if every word of both utterances is heard
            script = plain
            log: list = []
            reps = self.repeats(pre_sp[-1][1] if pre_sp else t0, hi, W, log)
            for _round in range(2):
                if not reps:
                    break
                script, q = [], 0
                for a, b in reps:
                    script += [(x, not a <= x < b) for x in range(q, b)]
                    q = a
                script += [(x, True) for x in range(q, len(W))]
                try:
                    _pre, el2 = self.script_align(t0, hi, pre_tok, W, script)
                except ValueError:
                    reps, script = [], plain
                    break
                good = []
                for a, b in reps:
                    both = [el2[n][2] for n, (x, _kept) in enumerate(script) if a <= x < b]
                    # heard: ≥ 0.12, or for a word the model hardly hears even said once (a hamza carried to the
                    # word before, «فَأَبَوَاْ اَنْ»: 0.02) 0.6 of that; and one word of the passage really heard
                    heard = max(both) >= REPEAT_HEARD and all(el2[n][2] >= min(REPEAT_HEARD, 0.6 * el[x][2]) for n, (x, _kept) in enumerate(script) if a <= x < b)
                    # where the first utterance still sounds (not its last letter's end: a final vowel dropped at the
                    # stop is put anywhere in the breath, and 54 repeats heard well were refused for it on 11-10)
                    first_end = max(T.last_sound(el2[n][3]) for n, (x, kept) in enumerate(script) if a <= x < b and not kept)
                    n2 = next(n for n, (x, kept) in enumerate(script) if x == a and kept)
                    word = T.printed(self.ayat[W[a][0]]['t'])[W[a][1]]
                    # where the second utterance may begin: its first letter; if it begins with a hamza or a vowel,
                    # any of its first three (the first ones may be stranded before the breath, T.vowel_first)
                    starts = el2[n2][3][:3] if T.vowel_first(word) else el2[n2][3][:1]
                    # if he breathed in between, the second utterance begins where the voice returns
                    stops = [(rs, re_) for rs, re_, _q in T.breaths(self.rel, first_end - 300, starts[-1] + 300, T.WAQF_BREATH_MS)]
                    anchored = not stops or any(first_end <= rs + 150 and any(re_ - 350 <= t <= re_ + 200 for t in starts) for rs, re_ in stops)
                    if heard and anchored:
                        good.append((a, b))
                    else:
                        for entry in log:
                            if entry['taken'] and entry['words'][:2] == [self.ayat[W[a][0]]['a'], W[a][1]]:
                                entry['taken'], entry['unheard'] = False, round(min(both), 3)
                if good == reps:
                    el = el2
                    break
                reps, script = good, plain
            else:
                script = plain
            if script is plain and reps:
                reps = []
            keep = range(i, i1) if final else range(i, i1 - 1)
            info.setdefault('repeat_log', []).extend(x for x in log if x['words'] and (final or x['at'] < el[-1][0]))
            per: dict[int, list] = {}
            window_extras = []
            for (q, kept), (a, b, p, letters) in zip(script, el):
                k, j, _toks = W[q]
                if kept:
                    per.setdefault(k, []).append([j, a, b, p, letters])
                else:
                    window_extras.append([a, b, k, j, p])
            for k in keep:
                rough[k] = per[k]
            if final:
                self.extras += window_extras
                info['repeats'] += len(reps)
                break
            k = i1 - 1  # the first ayah not kept starts the next window, in the pause before it
            nxt = per[k]
            t0, _ = self.boundary(self.tail(rough[k - 1], nxt, window_extras), nxt)
            self.extras += [x for x in window_extras if x[0] < t0]
            info['repeats'] += sum(1 for a, _b in reps if W[a][0] in keep)
            i, first = k, False
        self.extras.sort()
        return rough, info

    @staticmethod
    def tail(prev: list[list], nxt: list[list], extras: list[list]) -> list[list]:
        """The previous ayah's words, with the last thing said before the next ayah put last: its own last word, or
        the first utterance of a repeated passage that lies between the two."""
        between = [x for x in extras if prev[-1][1] <= x[0] < nxt[0][1]]
        return prev + [[-1, between[-1][0], between[-1][1], between[-1][4]]] if between else prev

    # ── 3. boundaries ──
    def boundary(self, prev: list[list], nxt: list[list]) -> tuple[float, tuple[int, int] | None]:
        """Between two ayat: the middle of the longest pause between the last word of one and the first of the next
        (looked for from 300 ms before the last letter ends to 400 ms after the first starts, and kept between the
        start of the last word and the start of the second: a soft first word is not read as the pause), and the pause."""
        prev_end, first = prev[-1][2], nxt[0][1]
        lo = max(prev[-1][1] + 20, min(prev_end, first) - 300)
        hi = first + 400
        if len(nxt) > 1:
            hi = min(hi, nxt[1][1] - 20)
        runs = [(a, b) for a, b, _q, longest in T.pauses(self.rel, lo, hi, 100) if longest >= NEAR_PAUSE_MS]
        if len(prev[-1]) > 4 and len(nxt[0]) > 4:  # a quiet ص or a closure inside one of the two words is no pause
            runs = [(a, b) for a, b in runs if T.word_after_breath([prev[-1], nxt[0]], a, b) == 1]
        if not runs:  # joined: the previous word sounds until the next one begins, so the cut is just before its onset
            return max(lo, first - JOIN_LEAD_MS), None
        a, b = max(runs, key=lambda r: (r[1] - r[0], -abs((r[0] + r[1]) / 2 - first)))
        full = T.pause_at(self.rel, (a + b) / 2, 100) or (a, b)  # the whole pause, not only its part in the window
        a2, b2 = max(full[0], lo - 200), min(full[1], hi + 400)
        return (a2 + b2) / 2, (int(full[0]), int(full[1]))

    def bounds(self, rough: list[list[list]], info: dict) -> tuple[list[float], list]:
        B: list[float] = []
        P: list = []
        # before ayah 1: after the basmala (the pause before the first word), else just before the voice
        first = rough[0][0][1]
        pre_end = info.get('pre_end')
        lo = (pre_end - 300) if pre_end is not None else first - 3000
        runs = [(a, b) for a, b, _q, longest in T.pauses(self.rel, max(0, lo), first + 400, 100) if longest >= NEAR_PAUSE_MS]
        if runs:
            a, b = max(runs, key=lambda r: (r[1] > first - 600, r[1] - r[0]))
            B.append((a + b) / 2)
            P.append((int(a), int(b)))
        else:
            B.append(max(0.0, first - JOIN_LEAD_MS if pre_end is not None else first - 200))
            P.append(None)
        for i in range(1, self.n):
            b, p = self.boundary(self.tail(rough[i - 1], rough[i], self.extras), rough[i])
            B.append(b)
            P.append(p)
        # after the last ayah: the pause after its last word (the first 500 ms of it), else 400 ms after the last letter
        last_end = rough[-1][-1][2]
        runs = [(a, b) for a, b, _q, longest in T.pauses(self.rel, rough[-1][-1][1] + 20, min(self.end, last_end + 2500), 100) if longest >= NEAR_PAUSE_MS and b > last_end - 300]
        if runs:
            a, b = runs[0]
            full = T.pause_at(self.rel, (a + b) / 2, 100) or (a, b)
            B.append(min((full[0] + full[1]) / 2, full[0] + 500))
            P.append((int(full[0]), int(full[1])))
        else:
            B.append(min(float(self.end), last_end + 400))
            P.append(None)
        return B, P

    # ── 4. one ayah alone ──
    def alone(self, i: int, lo: float, hi: float, rough: list[list]) -> tuple[list[list], list[list], float]:
        """The ayah's words aligned between its boundaries, the first utterances of repeated passages that lie there
        aligned with them (in the order recited), and the mean letter probability."""
        word_toks = {(k, j): [self.A.DICT[c] for c in r] for k in range(self.n) for j, r in self.toks[k]} if not hasattr(self, '_wt') else self._wt
        self._wt = word_toks
        items = [(st, 1, i, j) for j, st, *_r in rough] + [(st, 0, k, j) for st, _en, k, j, _p in self.extras if lo <= st < hi]
        items.sort()
        tokens, own = [], []
        for n, (_st, _kept, k, j) in enumerate(items):
            tokens += word_toks[(k, j)]
            own += [n] * len(word_toks[(k, j)])
        sp = self.fa(lo, hi, tokens)
        el = self.words(own, sp)
        words = [[items[n][3], a, b, p, letters] for n, a, b, p, letters in el if items[n][1]]
        extras = [[items[n][2], items[n][3], a, b, p] for n, a, b, p, _letters in el if not items[n][1]]
        return words, extras, float(np.mean([p for _a, _b, p in sp]))


def run(slug: str, s: int) -> dict:
    t = time.time()
    prepare(slug, s)
    S = Surah(slug, s)
    rough, info = S.walk()
    B, P = S.bounds(rough, info)
    rows = []
    span = [[round(B[i]), round(B[i + 1])] for i in range(S.n)]
    for i in range(1, S.n):  # a skipped stretch between two ayat (reciters.json "skip"): it is their boundary
        sk = rough[i - 1] and rough[i] and T.skip_between(slug, s, rough[i - 1][-1][2], rough[i][0][1])
        if sk:
            span[i - 1][1], span[i][0] = sk
    for i, a in enumerate(S.ayat):
        lo, hi, inside = T.skip_bounds(slug, s, *span[i])
        row = {'a': a['a'], 'lo': lo, 'hi': hi, 'pause_lo': P[i], 'pause_hi': P[i + 1], 'letters': S.nlet[i], 'rough': rough[i]}
        if inside:  # reciters.json "skip" cuts this ayah: held (build.py "align:"), the skip must be moved
            row['error'] = 'a skipped stretch (reciters.json "skip") lies inside the ayah'
            rows.append(row)
            continue
        try:
            row['words'], extras, score = S.alone(i, lo, hi, rough[i])
            row['score'] = round(score, 4)
            if extras:  # first utterances of repeated words: [ayah, word, start, end, score], and their letters
                row['extras'] = [[S.ayat[k]['a'], j, a_, b_, p] for k, j, a_, b_, p in extras]
                row['extra_letters'] = sum(len(r) for k, j, *_ in extras for jj, r in S.toks[k] if jj == j)
        except Exception as e:  # noqa
            row['error'] = str(e)[:120]
        rows.append(row)
    info.update({'surah': s, 'ms': S.end, 'trailing_voice_ms': T.speech_ms(S.rel, B[-1], S.end), 'seconds': round(time.time() - t, 1)})
    out = {'info': info, 'ayat': rows}
    p = T.path('raw', slug, s, 'json')
    json.dump(out, open(p + '.tmp', 'w'), ensure_ascii=False)
    os.replace(p + '.tmp', p)
    return info


def main():
    args = sys.argv[1:]
    redo, only = '--redo' in args, '--prepare' in args
    args = [x for x in args if not x.startswith('--')]
    slug = args[0]
    surahs = [int(x) for x in args[1:]] or list(range(1, 115))
    for s in surahs:
        try:
            if only:
                t = time.time()
                prepare(slug, s)
                print(f'{slug} {s:3d}: prepared in {time.time() - t:.0f} s', flush=True)
                continue
            if not redo and os.path.exists(T.path('raw', slug, s, 'json')):
                continue
            info = run(slug, s)
            print(f'{slug} {s:3d}: {info}', flush=True)
        except Exception as e:  # noqa
            print(f'{slug} {s:3d}: FAILED {type(e).__name__}: {str(e)[:200]}', flush=True)


if __name__ == '__main__':
    main()
