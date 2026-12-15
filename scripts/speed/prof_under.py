import json,sys,collections
p=json.load(open(sys.argv[1])); root=sys.argv[2]
nodes={n['id']:n for n in p['nodes']}; parent={}
for n in p['nodes']:
    for c in n.get('children',[]): parent[c]=n['id']
self_t=collections.Counter()
for s,d in zip(p['samples'],p['timeDeltas']): self_t[s]+=d
inc=collections.Counter(); selfu=collections.Counter(); tot=0
for nid,t in self_t.items():
    chain=[]; x=nid
    while x is not None:
        cf=nodes[x]['callFrame']; chain.append(cf['functionName'] or '(anon)'); x=parent.get(x)
    if root not in chain: continue
    tot+=t
    upto=chain[:chain.index(root)]
    selfu[chain[0]]+=t
    for f in set(upto): inc[f]+=t
print('under',root,tot/1000,'ms')
for f,t in inc.most_common(25): print(f'  inc {t/1000:7.1f} {f}')
for f,t in selfu.most_common(12): print(f'  self {t/1000:7.1f} {f}')
