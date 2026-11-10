#!/bin/bash
# After the emissions exist (run_parallel.sh SLUG … --prepare): the cheap steps for one recording, in parallel.
#   TIMINGS_WORK=~/hw/night/N2/work [SURAHS="13"] scripts/timings/finish.sh SLUG [P=8] [--redo]
# walk + boundaries (align.py) → entries + checks (build.py) → second model (crosscheck.py) → short repeats
# (repair.py) → build.py and crosscheck.py again; then publish.py by hand
# (it writes into the repo copy). Only the surahs whose emissions are there are done; rerun when more are.
set -u
SLUG=$1; P=${2:-8}; REDO=${3:-}
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=${TIMINGS_WORK:-$HOME/timings-work}
ALIGN=${PY:-$HOME/.venvs/hifz-align/bin/python}
XC=${XC_PY:-$HOME/.venvs/asr-eval/bin/python}
mkdir -p "$WORK/logs"
# SURAHS="13 14" in the environment: only those (e.g. after reciters.json "absent" changed for one surah)
ONLY=${SURAHS:-}
SURAHS=${SURAHS:-$(ls "$WORK/em/$SLUG" 2>/dev/null | sed 's/.npy//; s/^0*//' | sort -n)}
N=$(echo $SURAHS | wc -w)
[ "$N" -lt "$P" ] && P=$N  # never a process with no surah: the scripts take no surah as all 114
split() { echo $SURAHS | tr ' ' '\n' | awk -v p=$P -v k=$1 'NR % p == k'; }
for k in $(seq 0 $((P - 1))); do
  ALIGN_THREADS=2 TIMINGS_WORK=$WORK $ALIGN "$HERE/align.py" "$SLUG" $(split $k) $REDO > "$WORK/logs/$SLUG.walk.$k.log" 2>&1 &
done
wait
grep -h FAILED "$WORK"/logs/$SLUG.walk.*.log
TIMINGS_WORK=$WORK $ALIGN "$HERE/build.py" "$SLUG" $ONLY | tee "$WORK/logs/$SLUG.build.json"
for k in $(seq 0 $((P - 1))); do
  XC_THREADS=2 TIMINGS_WORK=$WORK $XC "$HERE/crosscheck.py" "$SLUG" $(split $k) --redo > "$WORK/logs/$SLUG.xc.$k.log" 2>&1 &
done
wait
grep -h FAILED "$WORK"/logs/$SLUG.xc.*.log
# short repeats where the second model disagrees, then the entries and the second model's verdict again; twice
for ROUND in 1 2; do
  for k in $(seq 0 $((P - 1))); do
    ALIGN_THREADS=2 TIMINGS_WORK=$WORK $ALIGN "$HERE/repair.py" "$SLUG" $(split $k) > "$WORK/logs/$SLUG.repair.$k.log" 2>&1 &
  done
  wait
  grep -h "FAILED" "$WORK"/logs/$SLUG.repair.*.log
  grep -h "^total" "$WORK"/logs/$SLUG.repair.*.log | tr '\n' ' '; echo
  TIMINGS_WORK=$WORK $ALIGN "$HERE/build.py" "$SLUG" $ONLY | tee "$WORK/logs/$SLUG.build.json"
  for k in $(seq 0 $((P - 1))); do
    XC_THREADS=2 TIMINGS_WORK=$WORK $XC "$HERE/crosscheck.py" "$SLUG" $(split $k) --redo > "$WORK/logs/$SLUG.xc.$k.log" 2>&1 &
  done
  wait
  grep -h FAILED "$WORK"/logs/$SLUG.xc.*.log
done
echo "finished $SLUG: $(ls "$WORK/xc/$SLUG" | wc -l) surahs cross-checked"
