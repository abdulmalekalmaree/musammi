import json,sys,collections,statistics as st
# per generation: first audio, first outText, app 'speaking' true after it; for redo answers
d1=[];d2=[];d3=[];n=0;txt_first=0
for p in [x for x in open(sys.argv[1]).read().split() if (len(sys.argv)<3 or sys.argv[2] in x)]:
    rows=[json.loads(l) for l in open(p) if l.strip()]
    if next((r.get('model') for r in rows if r.get('k')=='connected'),'')!='gemini-3.8-live': continue
    g=None
    for r in rows:
        t=r.get('t',-1)
        if t is None or t<0: continue
        if r.get('k')=='srv':
            sc=r['m'].get('serverContent') or {}
            if ('modelTurn' in sc or 'outputTranscription' in sc) and g is None: g=dict(a=None,x=None,txt='',sp=None)
            if g is None: continue
            if 'modelTurn' in sc and g['a'] is None: g['a']=t
            if 'outputTranscription' in sc:
                if g['x'] is None: g['x']=t
                g['txt']+=sc['outputTranscription'].get('text','')
            if sc.get('turnComplete') or sc.get('interrupted'):
                if g and g['a'] is not None and g['x'] is not None and ('أعد' in g['txt'] or 'أعِد' in g['txt']):
                    n+=1
                    d1.append(g['x']-g['a'])
                    if g['sp'] is not None: d2.append(g['sp']-g['a'])
                g=None
        elif r.get('k')=='speaking' and r.get('on', r.get('v', True)) and g and g['sp'] is None and g['a'] is not None:
            g['sp']=t
def s(v):
    v=sorted(v); return f'n={len(v)} min={v[0]:.2f} med={st.median(v):.2f} p90={v[int(.9*len(v))]:.2f} max={v[-1]:.2f}'
print('redo gens',n)
print('first text - first audio',s(d1))
print('speaking - first audio',s(d2))
print(collections.Counter(round(x,1) for x in d2).most_common(12))
