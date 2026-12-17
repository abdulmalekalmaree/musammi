#!/bin/bash
# A/B CPU of the «أعد» path: the same replays, base then p4, one at a time, 3 rounds
export PATH=$HOME/opt/node/bin:$PATH
P=~/hw/N15/P4; O=$P/work/ab; rm -rf $O; mkdir -p $O
R2=~/hw/night/R2; N1=~/hw/night/N1; I=~/hw/int
ALL=("$R2/samples/s1241f.json $R2/runs/fb9/s1241f.jsonl r2fb9" "$I/samples/f6-matar.json $I/runs/a1/f6-matar.jsonl a1matar" "$N1/samples/s4-2302.json $N1/runs/ear4/s4-2302.jsonl n1s4" "$I/samples/f3-naml.json $I/runs/a1/f3-naml.jsonl a1naml" "$R2/samples/s1241.json $R2/runs/b2/s1241.jsonl r2b2" "$I/samples/f13-chat.json $I/runs/a5/f13-chat.jsonl a5chat"); set -- "${ALL[@]}"
for round in 1 2 3; do for x in "$@"; do set -- $x; for V in base p4; do
  (cd $P/$V && SAMPLE=$1 LOG=$2 OUT=$O/$3.$V.$round.jsonl EAR=pin LINK=1 node $P/work/build/$V-replay_time/drv.mjs > /dev/null 2>&1)
done; done; set -- "${ALL[@]}"; done
