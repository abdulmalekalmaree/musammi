#!/usr/bin/env python3
"""The repo's files of a recording, from the work folder: the app's word timings, the ayat to listen to, the marks.

  python3 scripts/timings/publish.py SLUG [--dry]

For every surah built (out/, rep/) and cross-checked (xc/):
  client/public/riwayat/RIWAYA/words/SLUG/NNN.json   the entry of every ayah; an ayah that failed a check keeps its
        boundaries but no word times (the app plays it from its start), until a listener accepts or corrects it
  scripts/timings/review/RIWAYA/SLUG.json            why each doubted ayah is doubted, with the aligner's own entry
        (so a listen can accept it as it is), the ayat joined to a neighbour with no pause, and the counts
Then scripts/timings/overrides.py apply: the listener's marks are put back over the new alignment.
An ayah the recording does not have (reciters.json "absent") gets an entry with no times at all (the app says it is not
in this recording); a run of three or more ayat the second model does not hear as their text is printed and listed
("suspect_runs"): that is how a gap in a published file shows before it is put under "absent".
An ayah joined to its neighbour (the reciter does not stop between them) is not a failure when everything else passes:
its timing is right, but an extract that starts or ends there starts or ends in the voice. They are listed ("joined").
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import overrides as O  # noqa: E402
import tlib as T  # noqa: E402


def main():
    args = sys.argv[1:]
    dry = '--dry' in args
    slug = [x for x in args if not x.startswith('--')][0]
    cfg = T.reciter(slug)
    riwaya = cfg['riwaya']
    # the aligner's entry of every marked ayah and of its neighbours (a boundary mark moves them) is kept for the marks
    marked = {(m['s'], m['a'] + d) for m in O.load(O.marks_file(riwaya, slug), {'marks': []})['marks'] for d in (-1, 0, 1)}
    review = {'reciter': slug, 'riwaya': riwaya, 'name': cfg['name'], 'made': time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime()), 'ayat': {}, 'joined': {}, 'absent': {}, 'suspect_runs': []}
    stats = {'surahs': 0, 'ayat': 0, 'passed': 0, 'doubted': 0, 'joined_boundaries': 0, 'onsets_moved': 0, 'repeats': 0, 'absent': 0, 'why': {}, 'missing_surahs': [], 'per_surah': {}}
    mp3 = {}
    for s in range(1, 115):
        paths = [T.path(k, slug, s, 'json') for k in ('out', 'rep', 'xc')]
        if not all(os.path.exists(p) for p in paths):
            stats['missing_surahs'].append(s)
            continue
        rows = json.load(open(paths[0]))
        stale = sorted(x['a'] for x in rows if x['a'] in T.absent(slug, s))
        if stale:  # aligned before those ayat were known to be missing: the times around them are wrong
            print(f'{s}: aligned with {stale} which reciters.json now says are absent: align.py {slug} {s} --redo, then finish.sh; not published')
            stats['missing_surahs'].append(s)
            continue
        rep = json.load(open(paths[1]))
        xc_all = json.load(open(paths[2]))
        xc = {e['a']: e for e in xc_all['ayat']}
        stats['onsets_moved'] += xc_all.get('moved', 0)  # crosscheck.settle: a hamza left in the madd before it
        stats['repeats'] += sum(1 for v in rep['ayat'] if v.get('extras'))
        review.setdefault('calibration', rep['calibration'])
        m = T.meta(slug, s).get('mp3', {})
        mp3[s] = m
        stats['surahs'] += 1
        doubted = 0
        for x, v in zip(rows, rep['ayat']):
            a = x['a']
            stats['ayat'] += 1
            joined = [p for p in v['problems'] if p.startswith('boundary:')]
            why = [p for p in v['problems'] if not p.startswith('boundary:')] + xc.get(a, {'problems': ['not cross-checked']})['problems']
            if joined:
                review['joined'][f'{s}:{a}'] = '; '.join(p.split(': ', 1)[1] for p in joined)
                stats['joined_boundaries'] += len(joined)
            if why:
                doubted += 1
                for p in why:
                    k = p.split(':')[0].split(' ')[0]
                    stats['why'][k] = stats['why'].get(k, 0) + 1
            else:
                stats['passed'] += 1
            if why or (s, a) in marked:
                review['ayat'][f'{s}:{a}'] = {'why': why, 'entry': x}
        stats['doubted'] += doubted
        if doubted:
            stats['per_surah'][s] = f'{doubted}/{len(rows)}'
        # the ayat the recording does not have (reciters.json "absent"): entries with no times, in their place
        gone = T.absent(slug, s)
        if gone:
            for a in sorted(gone):
                i = next((i for i, x in enumerate(rows) if x['a'] > a), len(rows))
                rows.insert(i, T.absent_row(a, len(T.printed(T.quran(riwaya)[(s, a)]['t'])), rows[i - 1]['e'] if i else 0))
                review['absent'][f'{s}:{a}'] = cfg.get('absent_note', 'not in the recording')
            stats['absent'] += len(gone)
        # several ayat in a row the second model does not hear as their text: a gap or a mix-up in the file itself
        # (Benkirane 13:15-26 was found so); listed, to be listened to and put under "absent" if so
        run: list[int] = []
        for a in [x['a'] for x in rows if x['a'] not in gone] + [None]:
            if a is not None and any(p.startswith('unheard') for p in xc.get(a, {'problems': []})['problems']):
                run.append(a)
                continue
            if len(run) >= 3:
                review['suspect_runs'].append(f'{s}:{run[0]}-{run[-1]}')
            run = []
        if not dry:
            p = T.words_path(riwaya, slug, s)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, 'w', encoding='utf-8') as f:
                f.write(T.dump_words(rows))
    # the recording as a file: what client/src/live/fath.ts needs to cut it by byte range
    kb = sorted({m.get('kbps') for m in mp3.values() if m})
    review['audio'] = {'folder': cfg.get('folder'), 'kbps': kb, 'constant_bitrate': all(m.get('cbr') for m in mp3.values() if m),
                       'hours': round(sum(m.get('duration', 0) for m in mp3.values()) / 3600, 2)}
    review['stats'] = stats
    print(json.dumps({k: v for k, v in stats.items() if k != 'per_surah'}, ensure_ascii=False))
    print(json.dumps(review['audio'], ensure_ascii=False))
    if review['suspect_runs']:
        print('runs of ayat not heard as their text (a gap in the file? listen, then reciters.json "absent"):', review['suspect_runs'])
    if dry:
        return
    O.save(O.review_file(riwaya, slug), review)
    O.apply(riwaya, slug)


if __name__ == '__main__':
    main()
