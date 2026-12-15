#!/bin/bash
# P4: pinned replays (X23's w20pin/regress_pin) of tree ~/hw/N15/P4/<V> with driver <DRV>.ts (in work/), output
# ~/hw/N15/P4/replays/<OUT>. JOBS parallel (default 10). LINK=1 as in w20pin.sh.
#   bash pin.sh <V> <DRV> <OUT>
export PATH=$HOME/opt/node/bin:$PATH
P=~/hw/N15/P4; V=$1; DRV=$2; OUTV=$3; J=${JOBS:-10}
B=$P/work/build/$V-$DRV; mkdir -p $B
sed "s#'\.\./\.\./client/src/#'$P/$V/client/src/#g" $P/work/$DRV.ts > $B/drv.ts
$P/$V/client/node_modules/.bin/esbuild $B/drv.ts --bundle --platform=node --format=esm --outfile=$B/drv.mjs --log-level=warning || exit 1
M=$B/drv.mjs
cd $P/$V || exit 1
O=$P/replays/$OUTV; rm -rf $O
one() { ( SAMPLE=$1 LOG=$2 OUT=$3 EAR=$4 timeout 900 node $M > /dev/null 2>&1 ) &
  while [ $(jobs -r | wc -l) -ge $J ]; do sleep 0.2; done; }
B2=~/hw/campaign/B
for T in p5 p6 p7; do D=$O/corpus-$T; mkdir -p $D
  for f in $B2/runs/$T/*.jsonl; do id=$(basename $f .jsonl); grep -q '"k":"summary"' $f || continue
    [ -s $B2/samples/${id%%~*}.json ] || continue; one $B2/samples/${id%%~*}.json $f $D/$id.jsonl ""; done; done
N1=~/hw/night/N1
for T in ear2 ear3 ear4 ear5; do D=$O/n1-$T; mkdir -p $D
  for f in $N1/runs/$T/*.jsonl; do id=$(basename $f .jsonl); grep -q '"k":"summary"' $f || continue
    one $N1/samples/${id%%~*}.json $f $D/$id.jsonl pin; done; done
R2=~/hw/night/R2
for T in $(ls $R2/runs); do [ -d $R2/runs/$T ] || continue; D=$O/r2-$T; mkdir -p $D
  for f in $R2/runs/$T/*.jsonl; do id=$(basename $f .jsonl); grep -q '"k":"summary"' $f || continue
    [ -s $R2/samples/${id%%~*}.json ] || continue; ear=""; grep -q '"k":"ear"' $f && ear=pin
    one $R2/samples/${id%%~*}.json $f $D/$id.jsonl "$ear"; done; done
for TAG in a1 a2 a3 a4 a5 b1 b2 c1 cb1 cb2 d1 d2 d3 e1 e2 e3 g1 g2 g3 gb1 gb2 h1 h2 p8 p9; do D=$O/mine-$TAG; mkdir -p $D
  for f in ~/hw/int/runs/$TAG/*.jsonl; do id=$(basename $f .jsonl); grep -q '"k":"summary"' $f || continue
    ear=""; grep -q '"k":"ear"' $f && ear=pin
    one ~/hw/int/samples/${id%%~*}.json $f $D/$id.jsonl "$ear"; done; done
wait
echo "$(find $O -name '*.jsonl' | wc -l) runs in $O"
