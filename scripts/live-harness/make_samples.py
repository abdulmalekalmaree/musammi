#!/usr/bin/env python3
# Cuts test samples (16 kHz mono WAV + a sample JSON with its ground truth) from mp3quran recordings, for harness.ts.
# A spec line names the reciter's folder, the surah and the ayat, the app's riwaya and starting place, and optional
# edits (errors spliced in by the recording's own timings: words skipped, an ayah skipped, an ayah swapped for a
# mutashabih, a wrong word). Timings: the app's word timings (client/public/riwayat/<r>/words/<slug>/NNN.json), an
# mp3quran ayat_timing read (ayah level), or none (a surah start cut by seconds).
# usage: python3 -I make_samples.py <spec.jsonl> <out dir> <dl dir> <repo>   (run with -I: the downloads are data)
import json, os, subprocess, sys, urllib.request, wave

spec_path, OUT, DL, REPO = sys.argv[1:5]
os.makedirs(OUT, exist_ok=True)
SR = 16000

def fetch(url, path):
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=300) as r, open(path + '.part', 'wb') as f:
            while True:
                b = r.read(1 << 20)
                if not b:
                    break
                f.write(b)
        os.replace(path + '.part', path)
    return path

_pcm = {}
def pcm(server, surah):
    """The whole surah decoded (a full decode: exact sample offsets)."""
    key = (server, surah)
    if key not in _pcm:
        rel = server.split('://', 1)[1].strip('/').replace('/', '_')
        mp3 = fetch(f'{server}{surah:03d}.mp3', f'{DL}/mp3/{rel}/{surah:03d}.mp3')
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', mp3, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                             check=True, capture_output=True).stdout
        _pcm.clear()  # one or two surahs at a time: memory
        _pcm[key] = raw
    return _pcm[key]

def ms2b(ms):  # byte offset in s16 mono
    return int(round(ms * SR / 1000)) * 2

class Timing:
    """Per ayah: start ms, end ms, and the printed words' start ms when known (None: ayah level only)."""
    def __init__(self, sp, surah):
        t = sp.get('timing') or {}
        self.ayat = {}
        if 'words' in t:
            for x in json.load(open(f"{REPO}/client/public/riwayat/{t['words']}/{surah:03d}.json")):
                ws = x['w']
                first = next((w for w in ws if w is not None), None)
                self.ayat[x['a']] = {'s': first, 'e': x['e'], 'w': ws}
            # an ayah starts where its first word does; the one before ends at its own end mark
        elif 'read' in t:
            path = fetch(f"https://www.mp3quran.net/api/v3/ayat_timing?surah={surah}&read={t['read']}",
                         f"{DL}/timing/{t['read']}_{surah:03d}.json")
            for x in json.load(open(path)):
                if x['ayah'] >= 1:
                    self.ayat[x['ayah']] = {'s': x['start_time'], 'e': x['end_time'], 'w': None}
        self.ok = bool(self.ayat)

    def word_span(self, a, k):
        x = self.ayat[a]
        ws = x['w']
        st = ws[k]
        nxt = next((w for w in ws[k + 1:] if w is not None), x['e'])
        return st, nxt

def write_wav(path, data):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data)

def fade_join(parts):
    """Joins byte pieces with a 10 ms fade out/in at each junction (no clicks)."""
    import array
    out = array.array('h')
    n = int(0.01 * SR)
    for i, p in enumerate(parts):
        a = array.array('h')
        a.frombytes(p[: len(p) // 2 * 2])
        if i > 0:
            for j in range(min(n, len(a))):
                a[j] = int(a[j] * j / n)
        if i < len(parts) - 1:
            for j in range(min(n, len(a))):
                a[len(a) - 1 - j] = int(a[len(a) - 1 - j] * j / n)
        out.extend(a)
    return out.tobytes()

for line in open(spec_path, encoding='utf8'):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    sp = json.loads(line)
    sid = sp['id']
    if os.path.exists(f'{OUT}/{sid}.json') and not os.environ.get('FORCE'):
        continue
    surah = sp['surah']
    tm = Timing(sp, surah)
    raw = pcm(sp['server'], surah)
    total_ms = len(raw) / 2 / SR * 1000
    max_ms = sp.get('max_s', 75) * 1000
    pieces = []  # (bytes, label list)
    gt = []  # {t0, t1, s, a, k?} in sample ms, for the analysis
    errors = []
    edits = {}
    for e in sp.get('edits', []):
        edits.setdefault(e['ayah'], []).append(e)
    if not tm.ok:
        # no timings: from the file's start (isti'adha, basmala) for max_s
        start_ms, end_ms = 0, min(total_ms, max_ms)
        pieces.append(raw[ms2b(start_ms):ms2b(end_ms)])
        gt.append({'t0': 0, 't1': end_ms - start_ms, 's': surah, 'a': None})
    else:
        a0 = sp.get('from', 1)
        last = max(tm.ayat)
        to = min(sp.get('to', last), last)
        # the sample starts at the file start for a surah start with pre=file (isti'adha + basmala), else at the ayah
        if a0 == 1 and sp.get('pre', 'file') == 'file':
            cur = 0
        else:
            prev_end = tm.ayat[a0 - 1]['e'] if a0 - 1 in tm.ayat else None
            st = tm.ayat[a0]['s']
            cur = max(prev_end if prev_end is not None else st - 400, st - 600)
        t_out = 0.0  # sample clock (ms)
        pre_end = tm.ayat[a0]['s']
        if cur < pre_end:
            pieces.append(raw[ms2b(cur):ms2b(pre_end)])
            gt.append({'t0': 0, 't1': pre_end - cur, 's': surah, 'a': 0})  # isti'adha / basmala / lead
            t_out += pre_end - cur
            cur = pre_end
        # seq: the ayat in the order read, with a repeat or a pause where he takes one ({"gap": ms} of silence)
        order = sp.get('seq') or list(range(a0, to + 1))
        for a in order:
            if isinstance(a, dict):
                n = int(a['gap'] * SR / 1000)
                pieces.append(b'\0\0' * n)
                t_out += a['gap']
                continue
            x = tm.ayat[a]
            a_end = tm.ayat[a + 1]['s'] if a + 1 in tm.ayat and a < to else x['e']
            ed = edits.get(a, [])
            if t_out + (a_end - x['s']) > max_ms and a > a0 and not ed:
                break
            if any(e['op'] == 'skip_ayah' for e in ed):
                errors.append({'t': t_out, 'kind': 'skip_ayah', 's': surah, 'a': a, 'desc': f'ayah {a} left out'})
                continue
            sw = next((e for e in ed if e['op'] == 'swap_ayah'), None)
            if sw:
                o = sw['with']
                otm = Timing({'timing': sp['timing']}, o['surah'])
                oraw = pcm(sp['server'], o['surah'])
                ox = otm.ayat[o['ayah']]
                o_end = otm.ayat[o['ayah'] + 1]['s'] if o['ayah'] + 1 in otm.ayat else ox['e']
                pieces.append(oraw[ms2b(ox['s']):ms2b(o_end)])
                raw = pcm(sp['server'], surah)
                errors.append({'t': t_out, 'kind': 'swap_ayah', 's': surah, 'a': a, 'desc': f"{o['surah']}:{o['ayah']} read for {surah}:{a}"})
                gt.append({'t0': t_out, 't1': t_out + o_end - ox['s'], 's': o['surah'], 'a': o['ayah'], 'err': True})
                t_out += o_end - ox['s']
                continue
            skips = {k for e in ed if e['op'] == 'skip_words' for k in range(e['word'], e['word'] + e.get('count', 1))}
            wrong = {e['word']: e for e in ed if e['op'] == 'wrong_word'}
            if (skips or wrong) and x['w']:
                ws = x['w']
                k_err_done = False
                for k in range(len(ws)):
                    st, en = tm.word_span(a, k)
                    if k == len(ws) - 1:
                        en = a_end
                    if k == 0 and st > x['s']:
                        st = x['s']
                    if st is None:
                        continue
                    if k in skips:
                        if not k_err_done:
                            errors.append({'t': t_out, 'kind': 'skip_words', 's': surah, 'a': a, 'k': k, 'desc': f'{len(skips)} word(s) left out from word {k + 1} of {surah}:{a}'})
                            k_err_done = True
                        continue
                    if k in wrong:
                        o = wrong[k]['with']
                        otm = Timing({'timing': sp['timing']}, o['surah'])
                        oraw = pcm(sp['server'], o['surah'])
                        ost, oen = otm.word_span(o['ayah'], o['word'])
                        pieces.append(oraw[ms2b(ost):ms2b(oen)])
                        raw = pcm(sp['server'], surah)
                        errors.append({'t': t_out, 'kind': 'wrong_word', 's': surah, 'a': a, 'k': k, 'desc': f"word {k + 1} of {surah}:{a} replaced by {o['surah']}:{o['ayah']} word {o['word'] + 1}"})
                        gt.append({'t0': t_out, 't1': t_out + oen - ost, 's': surah, 'a': a, 'k': k, 'err': True})
                        t_out += oen - ost
                        continue
                    pieces.append(raw[ms2b(st):ms2b(en)])
                    gt.append({'t0': t_out, 't1': t_out + en - st, 's': surah, 'a': a, 'k': k})
                    t_out += en - st
                continue
            pieces.append(raw[ms2b(x['s']):ms2b(a_end)])
            if x['w']:
                for k in range(len(x['w'])):
                    st, en = tm.word_span(a, k)
                    if st is None:
                        continue
                    if k == len(x['w']) - 1:
                        en = a_end
                    gt.append({'t0': t_out + st - x['s'], 't1': t_out + en - x['s'], 's': surah, 'a': a, 'k': k})
            else:
                gt.append({'t0': t_out, 't1': t_out + a_end - x['s'], 's': surah, 'a': a})
            t_out += a_end - x['s']
            if t_out > max_ms:
                break
    data = fade_join(pieces) if len(pieces) > 1 else pieces[0]
    tempo = sp.get('tempo')
    if tempo:
        # a faster pace from a murattal recording (time-stretched, pitch kept): only where no real ḥadr exists
        data = subprocess.run(['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
                               '-filter:a', f'atempo={tempo}', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-'],
                              input=data, check=True, capture_output=True).stdout
        for g in gt:
            g['t0'] /= tempo
            g['t1'] /= tempo
        for e in errors:
            e['t'] /= tempo
    wav = f'{OUT}/{sid}.wav'
    write_wav(wav, data)
    sample = {k: v for k, v in sp.items() if k not in ('edits',)}
    sample.update({'wav': os.path.abspath(wav), 'audio_s': round(len(data) / 2 / SR, 2), 'gt': gt, 'errors': errors,
                   'edits': sp.get('edits', [])})
    json.dump(sample, open(f'{OUT}/{sid}.json', 'w'), ensure_ascii=False)
    print(sid, sample['audio_s'], 's', len(gt), 'gt units', len(errors), 'errors')
