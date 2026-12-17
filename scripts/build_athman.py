#!/usr/bin/env python3
"""Builds client/public/riwayat/warsh/athman.json: the 480 athman (eighths of a hizb) of the Warsh mushaf, as
[surah, ayah, word] (word = the printed word it starts at, 1-based, as play_recitation's from_word), in order.
Hizb n starts at athman[8(n-1)], its rub' every 2, its nisf every 4 (60 ahzab).

Source (N7, 2026-11-10): the «۞» the KFGQPC Warsh text prints at 434 thumn starts (12 of them inside an ayah), the
45 athman that start a surah (no «۞» there, the margin mark only), and 15:22, whose «۞» the KFGQPC text lacks (the
printed mushaf has it, page 230): the last 46 from the npm package hizbs-warsh-dataset 1.0.1 (quran_athman.sql, 480
rows), which agrees with all 434 «۞» at the ayah level. Checked against the Madina Warsh mushaf (1428, archive.org
WARSHMADINAHE) margins: see archive/campaign-2026-11-10/N7-user-answers.md.
Other riwayat: Qaloon prints 440 «۞», Doori/Soosi 433; Hafs/Shu'ba/Bazzi/Qunbul 199 (rub' marks): not built yet.
"""
import json, os, re

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
PUBLIC = os.path.join(BASE, 'client', 'public', 'riwayat')
LETTERS = re.compile('[ء-يٱ-ۓ]')  # audio.ts printedWords: a token with letters
# the surahs whose first ayah starts a thumn (1:1 included): the mushaf prints no «۞» there
SURAH_STARTS = [1, 6, 14, 15, 16, 17, 18, 20, 21, 22, 23, 26, 28, 33, 34, 38, 40, 45, 46, 49, 51, 55, 56, 58, 60, 61,
                62, 63, 65, 66, 67, 70, 72, 75, 76, 78, 79, 81, 82, 87, 90, 92, 94, 98, 106]
MISSING_MARK = {(15, 22)}  # the printed mushaf's «۞وَأَرْسَلْنَا اَ۬لرِّيَٰحَ», not in the KFGQPC text


def athman(quran):
    out = []
    for x in quran:
        if x['a'] == 1 and x['s'] in SURAH_STARTS:
            out.append([x['s'], 1, 1])
        if (x['s'], x['a']) in MISSING_MARK:
            out.append([x['s'], x['a'], 1])
        if '۞' not in x['t']:
            continue
        before = x['t'].split('۞')[0]
        k = sum(1 for t in before.split() if LETTERS.search(t))
        if x['a'] == 1 and k == 0 and x['s'] in SURAH_STARTS:
            continue  # already there
        out.append([x['s'], x['a'], k + 1])
    return out


if __name__ == '__main__':
    q = json.load(open(os.path.join(PUBLIC, 'warsh', 'quran.json'), encoding='utf8'))
    a = athman(q)
    assert len(a) == 480, len(a)
    assert len({tuple(x) for x in a}) == 480
    with open(os.path.join(PUBLIC, 'warsh', 'athman.json'), 'w', encoding='utf8') as f:
        f.write('[' + ',\n'.join(json.dumps(x) for x in a) + ']\n')
    print('athman', len(a), 'mid-ayah', [f'{s}:{y}@{w}' for s, y, w in a if w > 1])
