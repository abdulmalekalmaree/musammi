#!/bin/bash
# Run every offline suite of test/ (esbuild bundle + node, from the repo root) and print a pass/fail table; then tsc.
# Meant for hifz-vm (heavy for the laptop): run from a copy of the repo that has client/node_modules.
#   scripts/run_tests.sh [NAME...]     only the named suites (file names without .ts)
#   JOBS=16 scripts/run_tests.sh       suites run in parallel (default: number of cores)
#   NOTSC=1                            skip tsc
# Not run: live_check and requests_live (they open live Gemini sessions and need a key; run them by hand under a key lock).
# Checks print OK/FAIL; known open cases (false «أعد» the code still plays, judge_1205_*) print OPEN and do not fail.
# Exit status: 0 when every suite run passes and tsc is clean, else 1. Each suite's full output is in $OUT/<name>.out.
cd "$(dirname "$0")/.." || exit 2
[ -x client/node_modules/.bin/esbuild ] || { echo "no client/node_modules/.bin/esbuild: npm ci in client/ first" >&2; exit 2; }
OUT=${OUT:-/tmp/hw-tests-$$}; mkdir -p "$OUT"
JOBS=${JOBS:-$(nproc)}
SKIP=" live_check requests_live "
if [ $# -gt 0 ]; then names=("$@"); else names=(); for t in test/*.ts; do n=$(basename "$t" .ts); [[ $SKIP == *" $n "* ]] || names+=("$n"); done; fi

run_one() {
  local n=$1 out=$2 t0=$SECONDS
  if ! client/node_modules/.bin/esbuild "test/$n.ts" --bundle --platform=node --format=esm --log-level=error \
      --banner:js='import{createRequire as __cr}from"module";const require=__cr(import.meta.url);' \
      --outfile="$out/$n.mjs" > "$out/$n.out" 2>&1; then
    echo "BUILD $n $((SECONDS - t0))" > "$out/$n.res"; return
  fi
  if timeout 900 node "$out/$n.mjs" >> "$out/$n.out" 2>&1; then r=PASS; else r=FAIL; fi
  echo "$r $n $((SECONDS - t0))" > "$out/$n.res"
}
export -f run_one
printf '%s\n' "${names[@]}" | xargs -P "$JOBS" -I{} bash -c 'run_one "$1" "$2"' _ {} "$OUT"

pass=0; fail=0
printf '%-22s %-6s %7s %4s  %s\n' suite result 'ok/all' open 'failing checks (first 3)'
for n in "${names[@]}"; do
  read -r r _ _ < "$OUT/$n.res"
  ok=$(grep -cE '^(OK|PASS)( |$)' "$OUT/$n.out"); bad=$(grep -cE '^FAIL( |$)' "$OUT/$n.out"); op=$(grep -c '^OPEN' "$OUT/$n.out"); xp=$(grep -c '^XPASS' "$OUT/$n.out")
  first=$(grep '^FAIL' "$OUT/$n.out" | head -3 | cut -c1-70 | tr '\n' '|')
  [ "$xp" -gt 0 ] && first="XPASS $xp (take out of OPEN)|$first"
  printf '%-22s %-6s %3s/%-3s %4s  %s\n' "$n" "$r" "$ok" "$((ok + bad))" "$([ "$op" -gt 0 ] && echo "$op")" "$first"
  [ "$r" = PASS ] && pass=$((pass + 1)) || fail=$((fail + 1))
done
echo "suites: $pass passed, $fail failed (outputs in $OUT)"
st=$((fail > 0))
if [ -z "$NOTSC" ]; then
  (cd client && node_modules/.bin/tsc --noEmit -p . > "$OUT/tsc.out" 2>&1); t=$?
  echo "tsc: exit $t"; [ $t -eq 0 ] || { tail -8 "$OUT/tsc.out"; st=1; }
fi
exit $st
