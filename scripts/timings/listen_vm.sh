#!/bin/bash
# The listening page on hifz-vm, reached from the laptop through an ssh tunnel (owner's rule: review pages are served
# from the VM, 127.0.0.1 only; what the page writes is pulled back before it is used).
#   scripts/timings/listen_vm.sh up     push the timing files, start the page on the VM, open the tunnel → http://127.0.0.1:8790/
#   scripts/timings/listen_vm.sh sync   pull the marks, the review files and the re-applied words files back
#   scripts/timings/listen_vm.sh down   sync, stop the page and the tunnel (the VM itself is the main session's to stop)
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
VM=${TIMINGS_VM:-hifz-vm}; ZONE=${TIMINGS_ZONE:-europe-southwest1-b}; PORT=${PORT:-8790}
DIR=${TIMINGS_VM_DIR:-hw/timings-listen}
HOST=$(gcloud compute instances describe "$VM" --zone "$ZONE" --format='get(networkInterfaces[0].accessConfigs[0].natIP)')
SSH="ssh -i $HOME/.ssh/google_compute_engine -o StrictHostKeyChecking=accept-new"
SLUGS=$(python3 -c "import json;print(' '.join(v['riwaya']+'/words/'+k for k,v in json.load(open('$ROOT/scripts/timings/reciters.json')).items()))")
case "${1:-}" in
  up)
    $SSH "k@$HOST" "mkdir -p $DIR/client/public/riwayat $DIR/scripts"
    rsync -az -e "$SSH" "$ROOT/scripts/timings" "k@$HOST:$DIR/scripts/"
    for p in $SLUGS; do
      [ -d "$ROOT/client/public/riwayat/$p" ] || continue
      rsync -azR -e "$SSH" "$ROOT/client/public/riwayat/./$p" "$ROOT/client/public/riwayat/./${p%%/*}/quran.json" "k@$HOST:$DIR/client/public/riwayat/"
    done
    $SSH "k@$HOST" "systemctl --user stop timings-listen 2>/dev/null; systemd-run --user --unit timings-listen --collect python3 \$HOME/$DIR/scripts/timings/listen.py --port $PORT"
    systemctl --user stop timings-listen-tunnel 2>/dev/null || true
    systemd-run --user --unit timings-listen-tunnel --collect --setenv=PATH="$PATH" $SSH -N -L "$PORT:127.0.0.1:$PORT" "k@$HOST"
    echo "http://127.0.0.1:$PORT/"
    ;;
  sync|down)
    rsync -az -e "$SSH" "k@$HOST:$DIR/scripts/timings/overrides" "k@$HOST:$DIR/scripts/timings/review" "$ROOT/scripts/timings/"
    for p in $SLUGS; do
      rsync -az -e "$SSH" "k@$HOST:$DIR/client/public/riwayat/$p/" "$ROOT/client/public/riwayat/$p/" 2>/dev/null || true
    done
    if [ "$1" = down ]; then
      $SSH "k@$HOST" "systemctl --user stop timings-listen" || true
      systemctl --user stop timings-listen-tunnel || true
    fi
    ;;
  *) sed -n 2,6p "$0"; exit 2 ;;
esac
