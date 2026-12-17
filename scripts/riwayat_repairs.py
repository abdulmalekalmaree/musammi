#!/usr/bin/env python3
"""Repairs of the KFGQPC text that build_riwayat.py applies to every riwaya it builds (quran.json `c`, diff.json).

«اللاتي» (Hafs «ٱلَّٰتِي», allātī) is printed in the KFGQPC Warsh text without the lam's shadda and dagger alif:
«وَالتِے», «اَ۬لتِےٓ», the letters of «التي». All ten readers read it allātī (the readings differ in «اللائي» only,
33:4, 58:2, 65:4), so it is no farsh: the app's spoken form (`c`) had «التي», the model was told Warsh reads «التي»
there (diff.json → the prompt), and his right «اللاتي» was not followed: false «أعِد» 12-08 10:22:03 50 s and
10:23:15 114 s at 33:50, and he tried «التي» to please it (S2 2026-12-15, bug 3). 10 words: 4:15, 4:23 ×3, 4:34,
4:126, 12:50, 24:58, 33:50 ×2 (Warsh numbers). Their `c` takes Hafs's letters («الاتي», as Hafs and Qaloon have it)
and diff.json drops them; `t` (the text drawn in the riwaya's own font) stays as printed.

  python3 scripts/riwayat_repairs.py      applies the repairs to client/public/riwayat/*/ in place (idempotent)
"""
import json, os, re, sys

DIAC = re.compile('[ً-ٟۡ-ۭـ]')  # vowels, shadda, sukun, small high/low marks, tatweel


def _bare(w):
    """Letters with the dagger alif kept."""
    return DIAC.sub('', w).replace('ٱ', 'ا').replace('ے', 'ي').replace('ى', 'ي')


def is_lati(warsh_word, hafs_word):
    """The farsh pair is «اللاتي» printed without its dagger alif: same letters, Hafs's has «لٰت»."""
    h, w = _bare(hafs_word), _bare(warsh_word)
    m = re.fullmatch(r'(و?)الٰتي', h)
    return bool(m) and w == m.group(1) + 'التي'


def repair(ayat, diff):
    """In place: `c` of each «اللاتي» word gets Hafs's letters, and its diff.json entry goes. Returns the count."""
    by_key = {f"{x['s']}:{x['a']}": x for x in ayat}
    n = 0
    for key in list(diff):
        keep = []
        for e in diff[key]:
            if not is_lati(e[0], e[1]):
                keep.append(e)
                continue
            x = by_key[key]
            c = x['c'].split(' ')
            want = _bare(e[0]).replace('ٰ', '')  # «التي» / «والتي» as it stands in `c`
            spots = [i for i, t in enumerate(c) if t == want]
            # several in the ayah: the entry's third element is which of the ayah's words it is (its tokens with
            # letters); `c` has the same tokens in the same order
            i = e[2] if len(e) > 2 else (spots[0] if len(spots) == 1 else None)
            if i is None or i >= len(c) or c[i] != want:
                raise SystemExit(f'{key}: «{e[0]}» not found once in c: {spots}')
            c[i] = want[:-3] + 'لاتي'  # «التي» → «الاتي»
            x['c'] = ' '.join(c)
            n += 1
        if keep:
            diff[key] = keep
        else:
            del diff[key]
    return n


if __name__ == '__main__':
    pub = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'public', 'riwayat')
    for key in sorted(os.listdir(pub)):
        qf, df = os.path.join(pub, key, 'quran.json'), os.path.join(pub, key, 'diff.json')
        if not (os.path.exists(qf) and os.path.exists(df)):
            continue
        ayat, diff = json.load(open(qf)), json.load(open(df))
        n = repair(ayat, diff)
        if n:
            dump = lambda f, o: json.dump(o, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
            dump(qf, ayat)
            dump(df, diff)
        print(f'{key:7} {n} words repaired', file=sys.stderr)
