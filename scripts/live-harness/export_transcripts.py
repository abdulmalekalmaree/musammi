#!/usr/bin/env python3
# The listener's transcripts of every harness run, per riwaya and reciter, for the riwaya-fingerprint study: one file per
# run (each transcript chunk on its own line, with its time and the tracker's place after it) and index.tsv.
# usage: python3 -I export_transcripts.py <campaign dir> <out dir> <tag> [<tag> ...]
import json, os, sys

B, OUT, tags = sys.argv[1], sys.argv[2], sys.argv[3:]
rows = []
for tag in tags:
    d = f'{B}/runs/{tag}'
    if not os.path.isdir(d):
        continue
    for f in sorted(os.listdir(d)):
        if not f.endswith('.jsonl'):
            continue
        ev = [json.loads(l) for l in open(f'{d}/{f}') if l.strip()]
        if not any(e['k'] == 'summary' for e in ev):
            continue
        sid = f[:-6]
        sp = json.load(open(f'{B}/samples/{sid.split("~")[0]}.json'))
        r, rec = sp.get('audio_riwaya', '?'), sp.get('reciter', '?')
        os.makedirs(f'{OUT}/{r}/{rec}', exist_ok=True)
        ins = [e for e in ev if e['k'] == 'in']
        path = f'{OUT}/{r}/{rec}/{sid}__{tag}.txt'
        with open(path, 'w') as o:
            o.write(f"# sample {sid} run {tag}: {r} by {rec} ({sp.get('pace')}), app on {sp.get('app_riwaya')}, surah {sp.get('surah')} "
                    f"from {sp.get('from', 1)}{' (' + sp['note'] + ')' if sp.get('note') else ''}; errors spliced: {len(sp.get('errors') or [])}\n")
            for e in ins:
                o.write(f"{e['t']:7.2f}\t{e.get('pos') or '-'}\t{e['text'].strip()}\n")
        rows.append((r, rec, sp.get('pace', ''), sp.get('app_riwaya', ''), sid, tag, len(ins), ' '.join(e['text'].strip() for e in ins)[:200]))
with open(f'{OUT}/index.tsv', 'w') as o:
    o.write('riwaya\treciter\tpace\tapp\tsample\trun\tchunks\tstart of the transcript\n')
    for row in sorted(rows):
        o.write('\t'.join(map(str, row)) + '\n')
print(len(rows), 'transcripts in', OUT)
