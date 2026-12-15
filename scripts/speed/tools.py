import json,sys,collections,statistics as st
# per toolCall in 3.8 logs: tool name, toolCall->toolResponse, ->reopen, how reopened (barge-in / 2.5s / 8s / end), held
c=collections.Counter(); d=collections.defaultdict(list); ex=[]
for p in open(sys.argv[1]).read().split():
    try: rows=[json.loads(l) for l in open(p) if l.strip()]
    except Exception: continue
    if next((r.get('model') for r in rows if r.get('k')=='connected'),'')!='gemini-3.8-live': continue
    for i,r in enumerate(rows):
        if r.get('k')!='toolCall': continue
        t=r['t']; names=','.join(x.get('name','?') for x in r.get('calls',r.get('functionCalls',[]))) or str(r)[:60]
        resp=next((x['t'] for x in rows[i+1:] if x.get('k')=='toolResponse'),None)
        j=next((k for k in range(i+1,len(rows)) if rows[k].get('k')=='activityStart'),None)
        if j is None: continue
        ro=rows[j]['t']
        prev=[x for x in rows[max(0,j-8):j] if ro-x.get('t',0)<=0.06]
        w=' '.join(x.get('w','') for x in prev if x.get('k')=='ev')
        lastgc=max((x['t'] for x in rows[i:j] if x.get('k')=='srv' and (x['m'].get('serverContent') or {}).get('generationComplete')),default=None)
        if 'barge-in' in w: how='barge-in'
        elif lastgc is not None and abs(ro-lastgc-2.5)<0.1: how='2.5s after silent gen'
        elif lastgc is not None and abs(ro-lastgc-8)<0.1: how='8s after silent gen'
        elif lastgc is not None and ro-lastgc<0.06: how='answer end'
        else: how='other'
        c[how]+=1; d[how].append(ro-t)
        held=next((x.get('w') for x in prev if 'held' in x.get('w','')),'')
        if how in ('2.5s after silent gen','barge-in') and len(ex)<0: ex.append((p.split('/')[-1],t,how,held))
print(c)
for k,v in d.items(): v.sort(); print(k,'toolCall->reopen med',round(st.median(v),2),'p90',round(v[int(.9*len(v))],2),'max',round(v[-1],2))
