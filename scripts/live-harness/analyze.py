#!/usr/bin/env python3
# Metrics of harness runs (runs/<tag>/<id>.jsonl) against their samples' ground truth (samples/<id>.json).
# usage: python3 -I analyze.py <campaign dir> <tag>[,<tag>...] [--rows]   → a table per run and aggregates (markdown)
# Ayah ids are the app riwaya's (quran.json id); a Hafs recording on the Warsh app is mapped through to_hafs.json.
import json, os, re, sys, statistics, collections

B = sys.argv[1]
TAGS = sys.argv[2].split(',')
ROWS = '--rows' in sys.argv
PUB = f'{B}/repo/client/public/riwayat'
_q = {}
def quran(r):
    if r not in _q:
        q = json.load(open(f'{PUB}/{r}/quran.json'))
        th = json.load(open(f'{PUB}/{r}/to_hafs.json'))
        _q[r] = {'id': {(x['s'], x['a']): x['id'] for x in q}, 'sa': {x['id']: (x['s'], x['a']) for x in q},
                 'th': th, 'p': {x['id']: x['p'] for x in q}}
    return _q[r]

def app_ids(audio_r, app_r, s, a):
    """The app's ayah ids for ayah (s, a) of the recording's riwaya."""
    if audio_r == app_r:
        i = quran(app_r)['id'].get((s, a))
        return [i] if i else []
    h = quran(audio_r)['th'].get(f'{s}:{a}')
    if h is None:
        return []
    return [quran(app_r)['id'][tuple(map(int, k.split(':')))] for k, v in quran(app_r)['th'].items() if v == h]

def is_aad(text):
    t = re.sub(r'[ً-ْٰ]', '', text).strip()
    return t.startswith('أعد') or t.startswith('اعد') or t.startswith('سبحان الله')

def analyze(tag, path):
    ev = [json.loads(l) for l in open(path) if l.strip()]
    sid = os.path.basename(path)[:-6]
    base = sid.split('~')[0]
    sp = json.load(open(f'{B}/samples/{base}.json'))
    summ = next((e for e in ev if e['k'] == 'summary'), None)
    r = {'tag': tag, 'id': sid, 'sample': base, 'riwaya': sp.get('audio_riwaya'), 'app': sp.get('app_riwaya'),
         'reciter': sp.get('reciter'), 'pace': sp.get('pace'), 'start': (sp.get('start') or {}).get('kind'),
         'mode': sp.get('mode') or 'talk', 'audio_s': sp.get('audio_s'), 'done': bool(summ)}
    kind = 'user' if base.startswith('u-') else 'error' if sp.get('errors') else 'cross' if sp.get('audio_riwaya') != sp.get('app_riwaya') else 'clean'
    r['kind'] = kind
    if not summ:
        return r
    A = sp['audio_s']
    teacher = [e for e in ev if e['k'] == 'teacher']
    r['played'] = len(teacher)
    r['aad'] = sum(is_aad(e['text']) for e in teacher)
    r['remarks'] = [f"{e['t']:.0f}s «{e['text'][:40]}»" for e in teacher]
    muted = [e['w'] for e in ev if e['k'] == 'ev' and e['w'].startswith('muted')]
    r['muted'] = collections.Counter(re.match(r'muted(?: \(([^)]*)\))?', m).group(1) or '?' for m in muted)
    r['muted_aad'] = sum(is_aad(re.sub(r'^muted[^:]*:\s*', '', m)) for m in muted)
    r['tools'] = [f"{e['name']}{json.dumps(e.get('args') or {}, ensure_ascii=False)}" for e in ev if e['k'] == 'toolCall']
    r['switch'] = [e['to'] for e in ev if e['k'] == 'switchRiwaya']
    r['events'] = [e['w'] for e in ev if e['k'] == 'ev' and re.match(r'(placed|skip|moved|slip|resumed|reference|echo|unheard|stopped|why|handover|reconnect|page|screen|exam|fath)', e['w'])]
    ins = [e for e in ev if e['k'] == 'in']
    ends = [e['t'] for e in ev if e['k'] == 'activityEnd']
    r['cuts'] = len(ends)
    r['gens'] = sum(1 for e in ev if e['k'] == 'ev' and e['w'].startswith('gen '))
    r['first_in'] = ins[0]['t'] if ins else None
    r['first_cut'] = ends[0] if ends else None
    ts = [0.0] + [e['t'] for e in ins if 0 <= e['t'] <= A + 3]
    r['max_gap'] = round(max((b - a for a, b in zip(ts, ts[1:])), default=A), 1) if len(ts) > 1 else round(A, 1)
    # cut → transcript, cut → remark
    def since_cut(t):
        prev = [c for c in ends if c <= t + 0.01]
        return t - prev[-1] if prev else None
    lat_in = [since_cut(e['t']) for e in ins]
    lat_in = [x for x in lat_in if x is not None and x < 15]
    r['lat_in'] = round(statistics.median(lat_in), 2) if lat_in else None
    lat_t = [since_cut(e['t']) for e in teacher]
    lat_t = [x for x in lat_t if x is not None and x < 30]
    r['lat_teacher'] = round(statistics.median(lat_t), 2) if lat_t else None
    r['transcript'] = ''.join(e['text'] for e in ins).strip()
    # transcripts that came back in another script (Latin, Devanagari...): no Arabic letter in the chunk
    r['latin'] = sum(1 for e in ins if e['text'].strip() and not re.search('[\u0621-\u064a]', e['text']))
    r['chunks'] = sum(1 for e in ins if e['text'].strip())
    # ── tracking against the ground truth ──
    gt = [g for g in sp.get('gt', []) if g.get('a') and not g.get('err')]
    hits = set()
    for e in ins:
        for h in (e.get('hits') or '').split():
            hits.add(h)
    hit_ids = {int(h.split(':')[0]) for h in hits}
    if gt and sp.get('audio_riwaya') and sp.get('app_riwaya'):
        ar, pr = sp['audio_riwaya'], sp['app_riwaya']
        gt_ayat = []
        for g in gt:
            ids = app_ids(ar, pr, g['s'], g['a'])
            g['ids'] = ids
            if ids and (not gt_ayat or gt_ayat[-1] != tuple(ids)):
                gt_ayat.append(tuple(ids))
        all_ids = sorted({i for g in gt for i in g['ids']})
        if all_ids:
            uniq = []
            for t in gt_ayat:
                if t not in uniq:
                    uniq.append(t)
            r['gt_ayat'] = len(uniq)
            r['ayah_cov'] = round(sum(1 for t in uniq if any(i in hit_ids for i in t)) / len(uniq), 2)
            words = [g for g in gt if 'k' in g and ar == pr]
            if words:
                gw = {f"{g['ids'][0]}:{g['k']}" for g in words if g['ids']}
                r['word_cov'] = round(len(gw & hits) / len(gw), 2)
            lo, hi = all_ids[0], all_ids[-1]
            stray = [i for i in hit_ids if i < lo - 1 or i > hi + 1]
            r['stray_ayat'] = len(stray)
            r['stray'] = sorted({'%d:%d' % quran(pr)['sa'][i] for i in stray})[:6]
            # place after each transcript chunk vs the ayah being recited at the cut that brought it
            errs = []
            for e in ins:
                c = [x for x in ends if x <= e['t'] + 0.01]
                tc = (c[-1] if c else e['t']) * 1000
                cur = [g for g in gt if g['t0'] <= tc]
                if not cur or e.get('id') is None:
                    continue
                gid = cur[-1]['ids']
                if not gid:
                    continue
                d = min(e['id'] - i for i in gid) if all(e['id'] - i > 0 for i in gid) else max(e['id'] - i for i in gid) if all(e['id'] - i < 0 for i in gid) else 0
                errs.append(d)
            if errs:
                r['pos_ok'] = round(sum(1 for d in errs if -1 <= d <= 1) / len(errs), 2)
                r['pos_far'] = sum(1 for d in errs if abs(d) > 2)
                r['pos_worst'] = max(errs, key=abs)
    r['end_pos'] = next((e.get('pos') for e in ev if e['k'] == 'end'), None)
    # ── injected errors: caught by a correction within the window, and how soon ──
    errs = sp.get('errors') or []
    caught = []
    aad_t = [e['t'] for e in teacher if is_aad(e['text'])]
    skip_ev = [e['t'] for e in ev if e['k'] == 'ev' and re.match(r'skip \d', e['w'])]
    for i, er in enumerate(errs):
        t0 = er['t'] / 1000
        t1 = errs[i + 1]['t'] / 1000 if i + 1 < len(errs) else t0 + 30
        hit = [t for t in aad_t if t0 <= t <= t1]
        caught.append({'kind': er['kind'], 'desc': er['desc'], 'caught': bool(hit), 'delay': round(hit[0] - t0, 1) if hit else None,
                       'app_skip_note': any(t0 <= t <= t1 for t in skip_ev)})
    r['errors'] = caught
    windows = [(er['t'] / 1000, (errs[i + 1]['t'] / 1000 if i + 1 < len(errs) else er['t'] / 1000 + 30)) for i, er in enumerate(errs)]
    r['false_aad'] = sum(1 for t in aad_t if not any(a <= t <= b for a, b in windows))
    r['other_remarks'] = [f"{e['t']:.0f}s «{e['text'][:50]}»" for e in teacher if not is_aad(e['text'])]
    return r

rows = []
for tag in TAGS:
    d = f'{B}/runs/{tag}'
    if not os.path.isdir(d):
        continue
    for f in sorted(os.listdir(d)):
        if f.endswith('.jsonl'):
            try:
                rows.append(analyze(tag, f'{d}/{f}'))
            except Exception as e:
                print('ERR', f, e, file=sys.stderr)

done = [r for r in rows if r.get('done')]
json.dump(rows, open(f'{B}/runs/analysis_{"+".join(TAGS)}.json', 'w'), ensure_ascii=False, default=lambda o: dict(o) if isinstance(o, collections.Counter) else str(o))
def fmt(v):
    return '' if v is None else str(v)
if ROWS:
    print('| run | kind | riwaya/app | reciter | pace | start | min | «أعد» false/all | muted | other remarks | word cov | ayah cov | pos ok | far | stray | 1st in | max gap | cut→in | cut→remark | errors caught |')
    print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
    for r in done:
        er = ' '.join(f"{c['kind']}:{'Y' + str(c['delay']) + 's' if c['caught'] else 'N'}{'(note)' if c['app_skip_note'] else ''}" for c in r['errors'])
        print(f"| {r['id']} | {r['kind']} | {r['riwaya']}/{r['app']} | {r['reciter']} | {r['pace']} | {r['start']}{'/m' if r['mode'] == 'mushaf' else ''} | {r['audio_s'] / 60:.1f} | {r['false_aad']}/{r['aad']} | {sum(r['muted'].values())} | {len(r['other_remarks'])} | {fmt(r.get('word_cov'))} | {fmt(r.get('ayah_cov'))} | {fmt(r.get('pos_ok'))} | {fmt(r.get('pos_far'))} | {fmt(r.get('stray_ayat'))} | {fmt(r['first_in'])} | {r['max_gap']} | {fmt(r['lat_in'])} | {fmt(r['lat_teacher'])} | {er} |")
# aggregates, each run tag (a build) apart: per riwaya × reciter × pace (clean recitation, cross-riwaya), per error kind
def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else ''
def med(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 1) if xs else ''
agg = collections.defaultdict(list)
for r in done:
    if r['kind'] in ('clean', 'cross'):
        agg[(r['tag'], r['kind'], r['riwaya'], r['app'], r['reciter'], r['pace'])].append(r)
print('\n| build | kind | riwaya/app | reciter | pace | runs | audio min | false «أعد» | per 10 min | other remarks | muted «أعد» | word cov | ayah cov | pos ok | far | stray | median 1st in | median max gap |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for k, rs in sorted(agg.items(), key=lambda kv: (kv[0][1], kv[0][2], kv[0][4], kv[0][5], kv[0][0])):
    mins = sum(r['audio_s'] for r in rs) / 60
    fa = sum(r['false_aad'] for r in rs)
    print(f"| {k[0]} | {k[1]} | {k[2]}/{k[3]} | {k[4]} | {k[5]} | {len(rs)} | {mins:.1f} | {fa} | {fa / mins * 10:.1f} | {sum(len(r['other_remarks']) for r in rs)} | {sum(r['muted_aad'] for r in rs)} | {mean([r.get('word_cov') for r in rs])} | {mean([r.get('ayah_cov') for r in rs])} | {mean([r.get('pos_ok') for r in rs])} | {sum(r.get('pos_far') or 0 for r in rs)} | {sum(r.get('stray_ayat') or 0 for r in rs)} | {med([r['first_in'] for r in rs])} | {med([r['max_gap'] for r in rs])} |")
# per build, all clean recitation together, and by pace
print('\n| build | pace | runs | audio min | false «أعد» | per 10 min | other remarks | word cov | median 1st in | median max gap |')
print('|---|---|---|---|---|---|---|---|---|---|')
tot = collections.defaultdict(list)
for r in done:
    if r['kind'] == 'clean':
        tot[(r['tag'], 'all')].append(r)
        tot[(r['tag'], r['pace'])].append(r)
for k, rs in sorted(tot.items()):
    mins = sum(r['audio_s'] for r in rs) / 60
    fa = sum(r['false_aad'] for r in rs)
    print(f"| {k[0]} | {k[1]} | {len(rs)} | {mins:.1f} | {fa} | {fa / mins * 10:.1f} | {sum(len(r['other_remarks']) for r in rs)} | {mean([r.get('word_cov') for r in rs])} | {med([r['first_in'] for r in rs])} | {med([r['max_gap'] for r in rs])} |")
ek = collections.defaultdict(list)
for r in done:
    for c in r['errors']:
        ek[(r['tag'], c['kind'])].append((r['id'], c, r))
if ek:
    print('\n| build | error | runs | caught | median delay s | app skip note | false «أعد» in those runs | runs |')
    print('|---|---|---|---|---|---|---|---|')
    for k, cs in sorted(ek.items(), key=lambda kv: (kv[0][1], kv[0][0])):
        y = [c for _, c, _ in cs if c['caught']]
        print(f"| {k[0]} | {k[1]} | {len(cs)} | {len(y)} | {med([c['delay'] for c in y])} | {sum(c['app_skip_note'] for _, c, _ in cs)} | {sum(r['false_aad'] for _, _, r in cs)} | {' '.join(i for i, _, _ in cs)} |")
# per sample, the builds side by side (every run tag given; repeats of a sample averaged): the loop's evidence
if len(TAGS) > 1:
    by = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in done:
        by[r['sample']][r['tag']].append(r)
    hdr = ' | '.join(f'{t}: runs, false «أعد», remarks, 1st in, max gap, caught (delay)' for t in TAGS)
    print(f'\n| sample | kind | {hdr} |')
    print('|---|---|' + '---|' * len(TAGS))
    for sid in sorted(by):
        cells = []
        for t in TAGS:
            rs = by[sid].get(t, [])
            if not rs:
                cells.append('—')
                continue
            cs = [c for r in rs for c in r['errors']]
            caught = f" {sum(c['caught'] for c in cs)}/{len(cs)} ({med([c['delay'] for c in cs if c['caught']])})" if cs else ''
            lat = f" latin {sum(r.get('latin', 0) for r in rs)}/{sum(r.get('chunks', 0) for r in rs)}"
            cells.append(f"{len(rs)}, {sum(r['false_aad'] for r in rs)}, {sum(len(r['other_remarks']) for r in rs)}, {med([r['first_in'] for r in rs])}, {med([r['max_gap'] for r in rs])},{caught}{lat}")
        print(f"| {sid} | {next(iter(by[sid].values()))[0]['kind']} | " + ' | '.join(cells) + ' |')
    print('\n| build | runs | audio min | false «أعد» (clean, cross, user) | per 10 min | other remarks | median 1st in | median max gap | errors caught | median delay | latin chunks |')
    print('|---|---|---|---|---|---|---|---|---|---|---|')
    for t in TAGS:
        rs = [r for r in done if r['tag'] == t]
        cl = [r for r in rs if r['kind'] != 'error']
        mins = sum(r['audio_s'] for r in cl) / 60 or 1
        cs = [c for r in rs for c in r['errors']]
        print(f"| {t} | {len(rs)} | {mins:.1f} | {sum(r['false_aad'] for r in cl)} | {sum(r['false_aad'] for r in cl) / mins * 10:.1f} | {sum(len(r['other_remarks']) for r in cl)} | {med([r['first_in'] for r in rs])} | {med([r['max_gap'] for r in rs])} | {sum(c['caught'] for c in cs)}/{len(cs)} | {med([c['delay'] for c in cs if c['caught']])} | {sum(r.get('latin', 0) for r in rs)}/{sum(r.get('chunks', 0) for r in rs)} |")
