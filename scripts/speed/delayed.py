import json,sys
for p in [x for x in open(sys.argv[1]).read().split() if sys.argv[2] in x]:
    rows=[json.loads(l) for l in open(p) if l.strip()]
    if next((r.get('model') for r in rows if r.get('k')=='connected'),'')!='gemini-3.8-live': continue
    g=None
    for i,r in enumerate(rows):
        t=r.get('t',-1)
        if t is None or t<0: continue
        if r.get('k')=='srv':
            sc=r['m'].get('serverContent') or {}
            if 'modelTurn' in sc and g is None: g=dict(a=t,i=i,sp=None)
            if g and (sc.get('turnComplete') or sc.get('interrupted')): g=None
        elif r.get('k')=='speaking' and r.get('on') and g and g['sp'] is None:
            g['sp']=t
            if t-g['a']>=0.1:
                print('==',p.split('/')[-1],f"{g['a']} -> {t} (+{t-g['a']:.2f})")
                for rr in rows[max(0,g['i']-6):i+1]:
                    if rr.get('k') in ('ev','ear','outText','verdict','you','in') or (rr.get('k')=='srv' and 'outputTranscription' in json.dumps(rr)):
                        print('   ',json.dumps(rr,ensure_ascii=False)[:160])
