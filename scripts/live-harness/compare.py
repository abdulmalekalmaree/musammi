#!/usr/bin/env python3
# Two builds on the same samples, from analyze.py's runs/analysis_<tags>.json:
#   python3 -I compare.py <campaign dir> <tagA> <tagB> [clean|error|user|cross|all]
# Only samples run under both tags count. Per build: runs, audio minutes, stretches (cuts) per minute, the model's «أعد»
# urges (played + muted) per 100 stretches, false «أعد» played (per run and per 10 min), errors caught and their delay.
# The rate test is the exact conditional one for two Poisson counts (B's count given the total, binomial with the
# exposure share): a two-sided p under 0.05 is a real difference, anything above is within the model's run-to-run spread.
import json, math, sys, collections, statistics

B, A_TAG, B_TAG = sys.argv[1:4]
KIND = sys.argv[4] if len(sys.argv) > 4 else 'all'
rows = []
for tags in (f'{A_TAG}+{B_TAG}', f'{B_TAG}+{A_TAG}'):
    try:
        rows = json.load(open(f'{B}/runs/analysis_{tags}.json'))
        break
    except FileNotFoundError:
        continue
else:
    sys.exit(f'run analyze.py {B} {A_TAG},{B_TAG} first')
rows = [r for r in rows if r.get('done') and (KIND == 'all' or r['kind'] == KIND)]
by = collections.defaultdict(lambda: collections.defaultdict(list))
for r in rows:
    by[r['sample']][r['tag']].append(r)
common = sorted(s for s, t in by.items() if A_TAG in t and B_TAG in t)

def binom_two_sided(k, n, p):
    if n == 0:
        return 1.0
    pmf = [math.comb(n, i) * p ** i * (1 - p) ** (n - i) for i in range(n + 1)]
    return min(1.0, sum(x for x in pmf if x <= pmf[k] * (1 + 1e-9)))

def agg(tag):
    rs = [r for s in common for r in by[s][tag]]
    mins = sum(r['audio_s'] for r in rs) / 60
    cuts = sum(r['cuts'] for r in rs)
    urges = sum(r['aad'] + r['muted_aad'] for r in rs)
    false = sum(r['false_aad'] for r in rs)
    errs = [e for r in rs for e in r.get('errors') or []]
    delays = [e['delay'] for e in errs if e['caught']]
    return {'runs': len(rs), 'min': mins, 'cuts': cuts, 'urges': urges, 'false': false, 'errs': len(errs),
            'caught': sum(e['caught'] for e in errs), 'delay': statistics.median(delays) if delays else None,
            'first_in': statistics.median([r['first_in'] for r in rs if r.get('first_in') is not None] or [0]),
            'max_gap': statistics.median([r['max_gap'] for r in rs] or [0])}

print(f'samples run under both {A_TAG} and {B_TAG} ({KIND}): {len(common)}')
print(f'\n| sample | {A_TAG}: runs, false «أعد», urges/cuts | {B_TAG}: runs, false «أعد», urges/cuts |')
print('|---|---|---|')
for s in common:
    cells = []
    for t in (A_TAG, B_TAG):
        rs = by[s][t]
        cells.append(f"{len(rs)}, {sum(r['false_aad'] for r in rs)}, {sum(r['aad'] + r['muted_aad'] for r in rs)}/{sum(r['cuts'] for r in rs)}"
                     + (f", caught {sum(e['caught'] for r in rs for e in r.get('errors') or [])}/{sum(len(r.get('errors') or []) for r in rs)}" if any(r.get('errors') for r in rs) else ''))
    print(f'| {s} | {cells[0]} | {cells[1]} |')
a, b = agg(A_TAG), agg(B_TAG)
print(f'\n| build | runs | audio min | stretches/min | «أعد» urges /100 stretches | false «أعد» | per run | per 10 min | errors caught | median delay s | median 1st in | median max gap |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|')
for t, x in ((A_TAG, a), (B_TAG, b)):
    print(f"| {t} | {x['runs']} | {x['min']:.1f} | {x['cuts'] / x['min']:.1f} | {100 * x['urges'] / max(1, x['cuts']):.1f} | {x['false']} | {x['false'] / max(1, x['runs']):.2f} | {10 * x['false'] / x['min']:.1f} | {x['caught']}/{x['errs']} | {x['delay'] if x['delay'] is not None else ''} | {x['first_in']:.1f} | {x['max_gap']:.1f} |")
share = b['min'] / (a['min'] + b['min'])
print(f"\nfalse «أعد» per minute, {B_TAG} vs {A_TAG}: rate ratio {((b['false'] / b['min']) / max(1e-9, a['false'] / a['min'])):.2f}, "
      f"exact p = {binom_two_sided(b['false'], a['false'] + b['false'], share):.3f}")
share = b['cuts'] / max(1, a['cuts'] + b['cuts'])
print(f"«أعد» urges per stretch, {B_TAG} vs {A_TAG}: ratio {((b['urges'] / max(1, b['cuts'])) / max(1e-9, a['urges'] / max(1, a['cuts']))):.2f}, "
      f"exact p = {binom_two_sided(b['urges'], a['urges'] + b['urges'], share):.3f}")
