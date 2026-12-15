#!/usr/bin/env python3
"""P4 (2026-12-15): per-turn timings of logged live runs (harness jsonl: client activityEnd/activityStart, srv lines).
For each cut: Google's ACTIVITY_END ack, the first message of the answer (tagged W17b-style: a generation whose first
message comes < 0.3 s after a cut belongs to the turn before), its first audio, its text, its ends, the reopen and what
caused it (end / 1.5 s timer after the ack / 5 s hard timer / other), an owed cut right after the reopen.
usage: turns.py OUT.tsv LOG.jsonl...   (model taken from the 'connected' line)"""
import json, sys

FRESH = 0.30

def runs(paths):
    for p in paths:
        try:
            rows = [json.loads(l) for l in open(p, encoding='utf8') if l.strip()]
        except Exception:
            continue
        model = next((r.get('model') for r in rows if r.get('k') == 'connected'), '?')
        yield p, model, rows

def analyse(rows):
    turns, cur, gen = [], None, None  # gen: {turn, first, audio, text, gc, tc, cut}
    last_end = None  # time of the last gc/tc (to classify a reopen)
    for r in rows:
        k, t = r.get('k'), r.get('t')
        if t is None or t < 0:
            continue
        if k == 'activityEnd':
            cur = dict(cut=t, ack=None, first=None, audio=None, txt='', gc=None, tc=None, intr=None, reopen=None, kind='', owed=False, late_first=None, late_audio=False, late_txt='')
            turns.append(cur)
            continue
        if k == 'activityStart':
            if cur and cur['reopen'] is None:
                cur['reopen'] = t
                if last_end is not None and 0 <= t - last_end <= 0.06:
                    cur['kind'] = 'end'
                elif cur['ack'] is not None and abs(t - cur['ack'] - 1.5) <= 0.08:
                    cur['kind'] = 'timer1.5'
                elif abs(t - cur['cut'] - 5) <= 0.08:
                    cur['kind'] = 'hard5'
                else:
                    cur['kind'] = 'other'
            continue
        if k == 'ev' and cur and cur['reopen'] is not None and str(r.get('w', '')).startswith('cut ') and 0 <= t - cur['reopen'] <= 0.15:
            cur['owed'] = True
            continue
        if k != 'srv':
            continue
        m = r.get('m', {})
        va = m.get('voiceActivity', {})
        if va.get('type') == 'ACTIVITY_END' and cur and cur['ack'] is None:
            cur['ack'] = t
        sc = m.get('serverContent')
        if not sc:
            continue
        out = 'modelTurn' in sc or 'outputTranscription' in sc or sc.get('generationComplete')
        if out and (gen is None or gen.get('done')):
            # a new generation: which turn?
            owner = None
            if turns:
                owner = len(turns) - 1
                if t - turns[-1]['cut'] < FRESH and len(turns) >= 2:
                    owner -= 1
            gen = dict(turn=owner, first=t, done=False)
            if owner is not None:
                T = turns[owner]
                if T['reopen'] is not None and t > T['reopen']:
                    T['late_first'] = T['late_first'] or t  # began after the mic reopened: cut short by that reopen
                elif T['first'] is None:
                    T['first'] = t
        if gen is None:
            continue
        T = turns[gen['turn']] if gen.get('turn') is not None else None
        late = T is not None and T['late_first'] is not None and gen.get('first', 0) >= T['late_first']
        if 'modelTurn' in sc and any('inlineData' in p for p in sc['modelTurn'].get('parts', [])):
            if T is not None:
                if late: T['late_audio'] = True
                elif T['audio'] is None: T['audio'] = t
        if 'outputTranscription' in sc and T is not None:
            if late: T['late_txt'] += sc['outputTranscription'].get('text', '')
            else: T['txt'] += sc['outputTranscription'].get('text', '')
        if sc.get('generationComplete'):
            last_end = t
            if T is not None and T['gc'] is None and not late: T['gc'] = t
        if sc.get('interrupted') and T is not None and T['intr'] is None:
            T['intr'] = t
        if sc.get('turnComplete'):
            last_end = t
            if T is not None and T['tc'] is None and not late: T['tc'] = t
            gen = dict(done=True)
    return turns

def f(x):
    return '' if x is None else f'{x:.2f}'

if __name__ == '__main__':
    out = open(sys.argv[1], 'w')
    out.write('run\tmodel\tcut\tack\tfirst\taudio\tgc\ttc\tintr\treopen\tkind\towed\tlate_first\tlate_audio\ttxt\tlate_txt\n')
    n = 0
    for p, model, rows in runs(sys.argv[2:]):
        n += 1
        for T in analyse(rows):
            out.write('\t'.join([p, model, f(T['cut']), f(T['ack']), f(T['first']), f(T['audio']), f(T['gc']), f(T['tc']), f(T['intr']), f(T['reopen']), T['kind'], str(int(T['owed'])), f(T['late_first']), str(int(T['late_audio'])), T['txt'].replace('\t', ' ').replace('\n', ' '), T['late_txt'].replace('\t', ' ').replace('\n', ' ')]) + '\n')
    print(n, 'runs', file=sys.stderr)
