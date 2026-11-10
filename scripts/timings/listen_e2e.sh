#!/bin/bash
# The listening page tried in a real (headless) Chrome, on a copy of the timing files: no mark reaches the repo.
#   scripts/timings/listen_e2e.sh [SLUG=abdelmoujib-benkirane]      (on hifz-vm: google-chrome and Node ≥ 22 are there)
# Starts listen.py on the copy and Chrome with a debugging port, runs listen_e2e.mjs, stops both by PID.
set -u
SLUG=${1:-abdelmoujib-benkirane}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
D=$(mktemp -d); PORT=${PORT:-8791}; DBG=${DBG:-9333}
[ -d "$HOME/opt/node/bin" ] && export PATH=$HOME/opt/node/bin:$PATH
mkdir -p "$D/client/public/riwayat/warsh/words" "$D/scripts"
cp -r "$ROOT/scripts/timings" "$D/scripts/"
cp "$ROOT/client/public/riwayat/warsh/quran.json" "$D/client/public/riwayat/warsh/"
cp -r "$ROOT/client/public/riwayat/warsh/words/$SLUG" "$D/client/public/riwayat/warsh/words/"
rm -rf "$D/scripts/timings/overrides"
python3 - "$D/scripts/timings/reciters.json" "$SLUG" <<'PY'
import json, sys
p, slug = sys.argv[1:]
d = json.load(open(p, encoding='utf-8'))
json.dump({slug: d[slug]}, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
PY
python3 "$D/scripts/timings/listen.py" --port "$PORT" > "$D/server.log" 2>&1 &
SRV=$!
google-chrome --headless=new --no-sandbox --disable-gpu --remote-debugging-port="$DBG" --autoplay-policy=no-user-gesture-required \
  --user-data-dir="$D/chrome" about:blank > "$D/chrome.log" 2>&1 &
CHR=$!
sleep 4
node "$ROOT/scripts/timings/listen_e2e.mjs" "http://127.0.0.1:$PORT/" "$DBG"
RC=$?
kill $CHR $SRV 2>/dev/null; wait $CHR 2>/dev/null
rm -rf "$D"
exit $RC
