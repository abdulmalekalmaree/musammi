#!/usr/bin/env python3
"""UserPromptSubmit hook: nudge to start a fresh chat when this session is old or its transcript is big.
Long sessions re-read their whole history every turn, which is what burns the usage limit.
Prints one line of context (stdout is added to the prompt); silent otherwise. Nudges at most once per 2 hours."""
import json, sys, os, time, datetime
try:
    d = json.load(sys.stdin)
    p = d.get("transcript_path") or ""
    if not os.path.exists(p):
        sys.exit(0)
    size_mb = os.path.getsize(p) / 1e6
    with open(p) as f:
        first = next((json.loads(l) for l in f if '"timestamp"' in l), {})
    age_h = 0.0
    ts = first.get("timestamp")
    if ts:
        t = datetime.datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()
        age_h = (time.time() - t) / 3600
    if age_h < 4 and size_mb < 5:
        sys.exit(0)
    mark = p + ".nudge"
    if os.path.exists(mark) and time.time() - os.path.getmtime(mark) < 7200:
        sys.exit(0)
    open(mark, "w").close()
    print(f"[session-age hook] This chat is {age_h:.1f} h old and {size_mb:.1f} MB; every turn re-reads it and drains "
          "the usage limit. If the task is at a natural break, tell the user in one line: update HANDOFF.md/STATUS.md, "
          "then start a fresh chat (/clear). Do not interrupt work in progress for this.")
except Exception:
    sys.exit(0)
