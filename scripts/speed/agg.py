import json,sys,glob,collections
D=sys.argv[1]
fns=collections.defaultdict(lambda: dict(n=0,sum=0.0,max=0.0)); slow=[]; nt=0
for f in glob.glob(D+'/*/*.jsonl'):
    for l in open(f):
        if '"k":"timing"' not in l: continue
        j=json.loads(l); nt+=1
        for k,v in j['fns'].items():
            a=fns[k]; a['n']+=v['n']; a['sum']+=v['sum']; a['max']=max(a['max'],v['max'])
        for s in j['slow']: slow.append((s['ms'],s['what'],f.split('/')[-2]+'/'+f.split('/')[-1],s['t'],s['info']))
print('runs with timing',nt)
for k,a in sorted(fns.items(),key=lambda x:-x[1]['sum']): print(f"{k:16} n={a['n']:7} total={a['sum']/1000:8.1f}s mean={a['sum']/max(1,a['n']):7.2f}ms max={a['max']:8.1f}ms")
slow.sort(reverse=True)
c=collections.Counter(s[1] for s in slow); print('slow>=20ms by kind',c)
for s in slow[:int(sys.argv[2]) if len(sys.argv)>2 else 40]: print(s)
