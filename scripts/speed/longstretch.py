import json,sys,collections
# stretches of recitation cut as talk: interval from the previous cut to this one, for 'you' lines that were followed ("m")
c=collections.Counter(); ex=[]; tot=0
for p in open(sys.argv[1]).read().split():
    try: rows=[json.loads(l) for l in open(p) if l.strip()]
    except Exception: continue
    if next((r.get('model') for r in rows if r.get('k')=='connected'),'')!='gemini-3.8-live': continue
    if '/X24/' not in p and '/X6w/' not in p and '/W17work/' not in p: continue
    cuts=[r['t'] for r in rows if r.get('k')=='activityEnd' and r.get('t',-1)>=0]
    starts=[r['t'] for r in rows if r.get('k')=='activityStart' and r.get('t',-1)>=0]
    for r in rows:
        if r.get('k')!='you' or not r.get('m'): continue
        t=r['t']
        prevc=[x for x in cuts if x<t-0.05]
        if not prevc: continue
        # the stretch began at the reopen before the cut that wrote this line (approx: the last activityStart before that cut)
        cut=max([x for x in cuts if x<=t+0.01] or [0])
        st_=max([x for x in starts if x<cut] or [0])
        d=cut-st_; tot+=1
        b='<3' if d<3 else '3-6' if d<6 else '6-10' if d<10 else '>=10'
        c[b]+=1
        if d>=8 and len(ex)<12: ex.append((p.split('/')[-1],round(st_,1),round(cut,1),r.get('text','')[:50]))
print('followed lines',tot,c)
for e in ex: print(e)
