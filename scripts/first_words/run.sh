#!/bin/bash
# On hifz-vm, from the tree's root: the first-words sweep, 8 processes at a time (heap capped: the VM is shared),
# one process per 20 ayat (≤2.5 GB each; the sessions' timers keep them alive).  run.sh OUTDIR [HOW]
export PATH=$HOME/opt/node/bin:$PATH
client/node_modules/.bin/esbuild scripts/first_words/sweep.ts --bundle --platform=node --format=esm --log-level=error --banner:js='import{createRequire as __cr}from"module";const require=__cr(import.meta.url);' --outfile=.build/sweep.mjs || exit 1
mkdir -p $1
export HOW=${2:-whole,2,3,s3,s3x2}
seq 0 20 6213 | xargs -P 8 -I{} bash -c 'IDX={}-$(({}+19)) nice node --max-old-space-size=2500 .build/sweep.mjs > '$1'/{}.txt 2> '$1'/{}.err'
cat $1/[0-9]*.txt > $1/all.txt; touch $1/done
