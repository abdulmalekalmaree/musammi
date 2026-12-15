import json,glob,collections,statistics as st,sys
D=sys.argv[1]
r=collections.defaultdict(list)
for f in glob.glob(D+'/*.jsonl'):
    name,V,rd=f.split('/')[-1].rsplit('.',3)[:3]
    for l in open(f):
        if '"k":"timing"' in l:
            j=json.loads(l)
            outs=[s['ms'] for s in j['slow'] if s['what']=='handle:out' and ('أعد' in s['info'] or 'أعِد' in s['info'])]
            redo_tot=sum(outs)
            r[(name,V)].append((max(outs) if outs else 0, j['fns'].get('earOpinion',{}).get('sum',0), j['fns'].get('handle:in',{}).get('sum',0), j['fns'].get('handle:out',{}).get('sum',0)))
print(f"{'run':10} {'V':5} {'worst «أعد» ms':>15} {'earOpinion ms':>14} {'handle:in ms':>13} {'handle:out ms':>14}  (median of rounds)")
for (name,V),v in sorted(r.items()):
    print(f"{name:10} {V:5} {st.median(x[0] for x in v):15.0f} {st.median(x[1] for x in v):14.0f} {st.median(x[2] for x in v):13.0f} {st.median(x[3] for x in v):14.0f}  n={len(v)}")
