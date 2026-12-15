import sys,glob,os
A,B=sys.argv[1],sys.argv[2]
fa=sorted(os.path.relpath(f,A) for f in glob.glob(A+'/*/*.jsonl')); fb=set(os.path.relpath(f,B) for f in glob.glob(B+'/*/*.jsonl'))
same=diff=missing=0; ex=[]
for r in fa:
    if r not in fb: missing+=1; continue
    la=[l for l in open(os.path.join(A,r)) if '"k":"timing"' not in l]
    lb=[l for l in open(os.path.join(B,r)) if '"k":"timing"' not in l]
    if la==lb: same+=1
    else:
        diff+=1
        i=next((i for i,(x,y) in enumerate(zip(la,lb)) if x!=y),min(len(la),len(lb)))
        ex.append((r,len(la),len(lb),la[i][:200] if i<len(la) else '-',lb[i][:200] if i<len(lb) else '-'))
print(f'identical {same}, differ {diff}, missing {missing} (of {len(fa)})')
for e in ex[:10]: print(e[0],e[1],e[2]); print('  A',e[3]); print('  B',e[4])
