import json,sys,collections
p=json.load(open(sys.argv[1]))
nodes={n['id']:n for n in p['nodes']}
self_t=collections.Counter()
dt=p['timeDeltas']; samples=p['samples']
for s,d in zip(samples,dt): self_t[s]+=d
# self by function
byfn=collections.Counter()
for nid,t in self_t.items():
    cf=nodes[nid]['callFrame']; byfn[(cf['functionName'] or '(anon)', cf['lineNumber'])]+=t
tot=sum(byfn.values())
print('total ms',tot/1000)
for (fn,ln),t in byfn.most_common(25): print(f'{t/1000:8.1f}ms {fn} L{ln}')
# inclusive: build parent map
parent={}
for n in p['nodes']:
    for c in n.get('children',[]): parent[c]=n['id']
inc=collections.Counter()
for nid,t in self_t.items():
    seen=set(); x=nid
    while x is not None:
        cf=nodes[x]['callFrame']; key=(cf['functionName'] or '(anon)', cf['lineNumber'])
        if key not in seen: inc[key]+=t; seen.add(key)
        x=parent.get(x)
print('--- inclusive')
for (fn,ln),t in inc.most_common(45): print(f'{t/1000:8.1f}ms {fn} L{ln}')
