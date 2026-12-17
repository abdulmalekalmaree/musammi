import json,sys,collections
c=collections.Counter(); ex=[]
for p in open(sys.argv[1]).read().split():
    try: rows=[json.loads(l) for l in open(p) if l.strip()]
    except Exception: continue
    for i,r in enumerate(rows):
        if r.get('k')=='ev' and str(r.get('w','')).startswith('turn end of the answer before this cut'):
            c['stale']+=1
            t=r['t']
            nxt=[x for x in rows[i+1:i+40] if x.get('t',0)-t<=0.05 and x.get('k')=='ev']
            prv=[x for x in rows[max(0,i-6):i] if t-x.get('t',0)<=0.05 and x.get('k')=='ev']
            w=' | '.join(x['w'][:60] for x in prv+nxt)
            tag=[]
            if 'afterTool' in w: tag.append('afterTool')
            if 'fath asked' in w or 'fath: waiting' in w: tag.append('fath')
            if 'note' in w.lower(): tag.append('note?')
            c[' '.join(tag) or 'plain']+=1
            # time to the reopen
            ro=next((x['t'] for x in rows[i+1:] if x.get('k')=='activityStart'),None)
            cut=max((x['t'] for x in rows[:i] if x.get('k')=='activityEnd'),default=None)
            if tag and len(ex)<15: ex.append((p.split('/')[-1],t,round(ro-cut,2) if ro and cut else None,w[:200]))
print(c)
for e in ex: print(e)
