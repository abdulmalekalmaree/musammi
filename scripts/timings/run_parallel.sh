#!/bin/bash
# Run align.py for one recording in P processes of THREADS threads each (surahs dealt longest first).
#   TIMINGS_WORK=~/hw/night/N2/work scripts/timings/run_parallel.sh SLUG [P=8] [THREADS=4] [--prepare]
# Logs: $TIMINGS_WORK/logs/SLUG.<k>.log; "ALL DONE" in SLUG.done when every process has ended.
set -u
SLUG=$1; P=${2:-8}; THREADS=${3:-4}; MODE=${4:-}
HERE=$(cd "$(dirname "$0")" && pwd)
PY=${PY:-$HOME/.venvs/hifz-align/bin/python}
WORK=${TIMINGS_WORK:-$HOME/timings-work}
mkdir -p "$WORK/logs"
rm -f "$WORK/logs/$SLUG.done"
# longest surahs first, dealt round-robin (Warsh ayah counts are close enough to order by)
ORDER="2 4 3 7 6 5 9 11 16 10 12 17 18 26 28 20 24 33 22 8 21 40 39 27 23 37 19 25 29 43 34 42 13 15 30 14 41 35 38 36 46 47 48 57 31 45 53 44 56 51 55 58 59 32 52 54 50 68 65 66 60 49 72 71 69 67 70 74 76 73 75 77 61 78 79 64 62 63 80 83 89 81 85 84 88 82 90 96 87 92 86 98 91 93 100 99 101 104 95 97 107 102 94 105 109 111 106 113 110 114 112 103 108 1"
for k in $(seq 0 $((P - 1))); do
  LIST=$(echo $ORDER | tr ' ' '\n' | awk -v p=$P -v k=$k 'NR % p == k')
  ALIGN_THREADS=$THREADS TIMINGS_WORK=$WORK nohup $PY "$HERE/align.py" "$SLUG" $LIST $MODE > "$WORK/logs/$SLUG.$k.log" 2>&1 < /dev/null &
  PIDS[$k]=$!
done
echo "${PIDS[@]}" > "$WORK/logs/$SLUG.pids"
wait
echo "ALL DONE $(date -u +%H:%M:%S)" > "$WORK/logs/$SLUG.done"
