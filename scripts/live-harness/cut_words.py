#!/usr/bin/env python3
# Stretches cut inside a word, and what the teacher does after them.
#   python3 -I cut_words.py <campaign dir> <tag>[,<tag>...]
# 1. Deterministic: the app's segmenter (pauses.ts, recitation mode, ported here) over every sample with word timings,
#    with the after-1.5 s dip at 2 frames (dipMs 180, the app) and at 3 frames (dipMs 280): cuts, cuts inside a word,
#    median stretch.
# 2. Live runs (the tags): every cut classified inside a word / between words, and the model's «أعد» urges (played or
#    muted) after it — on clean audio, and outside the injected errors' windows.
# A cut is inside a word when the word whose timing holds the start of its silence has voice both before the silence
# and after it (the app's word timings tile the audio: a pause belongs to a word's interval but has no voice after it).
import json, os, re, sys, glob, wave, array, math, collections, statistics

B = sys.argv[1]
TAGS = sys.argv[2].split(',')
FR = 1600  # 100 ms at 16 kHz

def frames_rms(path):
    w = wave.open(path)
    raw = w.readframes(w.getnframes())
    try:
        import numpy as np
        a = np.frombuffer(raw, dtype='<i2').astype(np.float64) / 32768
        n = len(a) // FR
        return list(np.sqrt((a[:n * FR].reshape(n, FR) ** 2).mean(axis=1)))
    except ImportError:
        a = array.array('h', raw)
        return [math.sqrt(sum((x / 32768) ** 2 for x in a[i:i + FR]) / FR) for i in range(0, len(a) - FR + 1, FR)]

def voicing(rms):
    floor, out = 0.004, []
    for r in rms:
        floor = floor * 0.9 + r * 0.1 if r < floor else floor * 0.998 + r * 0.002
        out.append(r > max(0.012, floor * 2.5))
    return out

def segment(voiced, dip_frames, pause_frames=3, max_stretch=15):
    cuts, silent, vms, sms = [], 0, 0, 0
    for j, v in enumerate(voiced):
        sms += 1
        if v:
            vms += 1; silent = 0; continue
        silent += 1
        if vms < 3:
            continue
        if silent >= (dip_frames if sms > max_stretch else pause_frames):
            cuts.append(j); vms = 0; sms = 0
    return cuts

def silence_span(voiced, j):
    a = j
    while a > 0 and not voiced[a - 1]:
        a -= 1
    b = j
    while b + 1 < len(voiced) and not voiced[b + 1]:
        b += 1
    return a, b  # silent frames a..b

def inside_word(voiced, words, j):
    a, b = silence_span(voiced, j)
    t = a * 0.1
    w = next((w for w in words if w['t0'] / 1000 <= t < w['t1'] / 1000), None)
    if not w:
        return False
    f0, f1 = int(w['t0'] / 100 + 0.5), int(w['t1'] / 100 - 0.5)
    before = any(voiced[k] for k in range(max(0, f0), a))
    after = any(voiced[k] for k in range(b + 1, min(len(voiced), f1)))
    return before and after

def is_aad(text):
    t = re.sub(r'[ً-ْٰ]', '', text).strip()
    return t.startswith('أعد') or t.startswith('اعد') or t.startswith('سبحان الله')

samples = {}
for f in sorted(glob.glob(f'{B}/samples/*.json')):
    if '~' in f:
        continue
    sp = json.load(open(f))
    words = [g for g in sp.get('gt', []) if 'k' in g and g.get('t1') is not None and not g.get('err')]
    if len(words) >= 10 and os.path.exists(sp.get('wav', '')):
        samples[sp['id']] = (sp, words)

print('## The segmenter over the word-timed samples (deterministic)')
print('| dip after 1.5 s | samples | cuts | inside a word | share | median stretch s | p90 s |')
print('|---|---|---|---|---|---|---|')
V = {}
for sid, (sp, words) in samples.items():
    V[sid] = voicing(frames_rms(sp['wav']))
for dip in (2, 3):
    n = inside = 0
    lens = []
    for sid, (sp, words) in samples.items():
        cuts = segment(V[sid], dip)
        n += len(cuts)
        inside += sum(inside_word(V[sid], words, j) for j in cuts)
        lens += [(b - a) / 10 for a, b in zip([0] + cuts, cuts)]
    lens.sort()
    print(f"| {dip * 100} ms ({'app' if dip == 2 else 'dipMs 280'}) | {len(samples)} | {n} | {inside} | {inside / max(1, n):.1%} | {statistics.median(lens):.1f} | {lens[int(0.9 * len(lens))]:.1f} |")

print('\n## Live runs: the model\'s «أعد» after a cut inside a word vs between words (clean audio only)')
stats = collections.defaultdict(lambda: collections.Counter())
for tag in TAGS:
    for path in sorted(glob.glob(f'{B}/runs/{tag}/*.jsonl')):
        rid = os.path.basename(path)[:-6]
        sid = rid.split('~')[0]
        if sid not in samples:
            continue
        sp, words = samples[sid]
        if sp.get('audio_riwaya') != sp.get('app_riwaya'):
            continue
        ev = [json.loads(l) for l in open(path) if l.strip()]
        if not any(e['k'] == 'summary' for e in ev):
            continue
        A = sp['audio_s']
        wins = [(er['t'] / 1000, er['t'] / 1000 + 30) for er in sp.get('errors') or []]
        ends = [e['t'] for e in ev if e['k'] == 'activityEnd' and 0 < e['t'] < A]
        urges = [e['t'] for e in ev if (e['k'] == 'teacher' and is_aad(e['text'])) or
                 (e['k'] == 'ev' and e['w'].startswith('muted') and is_aad(re.sub(r'^muted[^:]*:\s*', '', e['w'])))]
        played = [e['t'] for e in ev if e['k'] == 'teacher' and is_aad(e['text'])]
        voiced = V[sid]
        for c in ends:
            if any(a - 2 <= c <= b for a, b in wins):
                continue
            j = min(len(voiced) - 1, int(round(c * 10)))
            kind = 'inside a word' if inside_word(voiced, words, j) else 'between words'
            # an urge belongs to the last cut at least 0.5 s before it
            mine = lambda t: max((x for x in ends if x <= t - 0.5), default=None) == c
            stats[(tag, kind)]['cuts'] += 1
            stats[(tag, kind)]['urged'] += any(mine(t) for t in urges)
            stats[(tag, kind)]['played'] += any(mine(t) for t in played)
print('| build | cut | cuts | followed by a «أعد» urge | share | played | share |')
print('|---|---|---|---|---|---|---|')
tot = collections.defaultdict(collections.Counter)
for (tag, kind), c in sorted(stats.items()):
    tot[kind].update(c)
    print(f"| {tag} | {kind} | {c['cuts']} | {c['urged']} | {c['urged'] / max(1, c['cuts']):.1%} | {c['played']} | {c['played'] / max(1, c['cuts']):.1%} |")
for kind, c in tot.items():
    print(f"| all | {kind} | {c['cuts']} | {c['urged']} | {c['urged'] / max(1, c['cuts']):.1%} | {c['played']} | {c['played'] / max(1, c['cuts']):.1%} |")
