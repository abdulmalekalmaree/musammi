#!/usr/bin/env python3
# Two offline replays of the same runs (replay_log.ts through two code variants: <campaign>/replays/<A>/<tag>/*.jsonl and
# replays/<B>/<tag>/*.jsonl), compared: every teacher line played under one and not the other, and the skip reports
# («أعد» asked = a «skip» event not followed by «skip doubted»; doubts; moves) per kind of sample. The check for a change
# that only mutes or reports (it leaves the cuts alone, so the recorded answers stay valid).
#   python3 -I replay_diff.py <campaign dir> <A> <B> <tag>[,<tag>...]
import json, glob, os, sys, re, collections

C, A, B_, TAGS = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(',')

def load(path):
    return [json.loads(l) for l in open(path) if l.strip()]

def played(ev):
    return collections.Counter(e['text'] for e in ev if e['k'] == 'teacher')

def skips(ev):
    out = []
    for i, e in enumerate(ev):
        if e['k'] != 'ev':
            continue
        if re.match(r'skip \d', e['w']):
            doubted = any(x['k'] == 'ev' and x['w'].startswith('skip doubted') for x in ev[i + 1:i + 3])
            out.append(('doubt' if doubted else 'ask', f"{e['t']:.0f}s {e['w']}"))
        elif re.match(r'moved \d', e['w']):
            out.append(('move', f"{e['t']:.0f}s {e['w']}"))
    return out

tot = collections.defaultdict(collections.Counter)
for tag in TAGS:
    for pa in sorted(glob.glob(f'{C}/replays/{A}/{tag}/*.jsonl')):
        rid = os.path.basename(pa)[:-6]
        pb = f'{C}/replays/{B_}/{tag}/{rid}.jsonl'
        if not os.path.exists(pb):
            continue
        sp = json.load(open(f'{C}/samples/{rid.split("~")[0]}.json'))
        kind = 'user' if rid.startswith('u-') else 'error' if sp.get('errors') else 'cross' if sp.get('audio_riwaya') != sp.get('app_riwaya') else 'clean'
        ea, eb = load(pa), load(pb)
        pa_, pb_ = played(ea), played(eb)
        sa, sb = skips(ea), skips(eb)
        for v, p, s in ((A, pa_, sa), (B_, pb_, sb)):
            tot[(kind, v)]['runs'] += 1
            tot[(kind, v)]['played'] += sum(p.values())
            for k, _ in s:
                tot[(kind, v)][k] += 1
        if pa_ != pb_:
            print(f'{tag}/{rid} played only under {A}: {dict(pa_ - pb_)}; only under {B_}: {dict(pb_ - pa_)}')
        if sa != sb:
            print(f'{tag}/{rid} skips {A}: {sa}; {B_}: {sb}')
print('\n| kind | variant | runs | played | skip asks | doubts | moves |')
print('|---|---|---|---|---|---|---|')
for (kind, v), c in sorted(tot.items()):
    print(f"| {kind} | {v} | {c['runs']} | {c['played']} | {c['ask']} | {c['doubt']} | {c['move']} |")
