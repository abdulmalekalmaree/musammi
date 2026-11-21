#!/usr/bin/env python3
"""Checks the recorded translation audio manifest (client/public/translations/audio.json) against its hosts.

The manifest is written by hand from the sources study (archive/campaign-2026-11-21/A-translation-audio.md); this
script builds nothing but the proof: for every source, the first and the last ayah of every surah (Hafs count), or
every surah file of a per-surah source, is fetched from the app's origin with a one-byte Range request, and must
answer 200/206 with an audio type; the host's CORS answer must be what the manifest says (`cors`), since the player
routes a CORS recording through Web Audio and plays any other as a plain media element.

Run on hifz-vm (network work stays off the laptop):
    python3 scripts/build_translation_audio.py --check [--only fr.leclerc,en.walk] [--out report.json]
"""
import argparse
import json
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / 'client/public/translations/audio.json'
ORIGIN = 'https://musammi.benjelloun.dev'
HAFS_COUNTS = [
    7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88,
    75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
    29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
]
START = [1]
for n in HAFS_COUNTS[:-1]:
    START.append(START[-1] + n)


def url_of(src, s, a=1):
    """The same template rules as translationAudio.ts trackUrl."""
    return (src['url'].replace('{s3}', f'{s:03d}').replace('{a3}', f'{a:03d}')
            .replace('{g}', str(START[s - 1] + a - 1)).replace('{s}', str(s)).replace('{a}', str(a)))


def probe(url):
    req = urllib.request.Request(url, headers={'Origin': ORIGIN, 'Range': 'bytes=0-0', 'User-Agent': 'translation-audio-check'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return {'url': url, 'status': r.status, 'type': r.headers.get('Content-Type', ''),
                    'acao': r.headers.get('Access-Control-Allow-Origin', ''), 'range': r.headers.get('Content-Range', '')}
    except urllib.error.HTTPError as e:
        return {'url': url, 'status': e.code, 'type': '', 'acao': '', 'range': ''}
    except Exception as e:  # noqa: BLE001 (a network failure is a result here)
        return {'url': url, 'status': 0, 'type': str(e)[:80], 'acao': '', 'range': ''}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--only', default='')
    ap.add_argument('--out', default='')
    args = ap.parse_args()
    if not args.check:
        ap.error('--check is the only mode')
    man = json.loads(MANIFEST.read_text())
    only = set(filter(None, args.only.split(',')))
    report, bad = {}, 0
    for src in man['sources']:
        if only and src['id'] not in only:
            continue
        if src['by'] == 'surah':
            urls = [url_of(src, s) for s in range(1, 115)]
        else:
            urls = sorted({url_of(src, s, a) for s in range(1, 115) for a in (1, HAFS_COUNTS[s - 1])})
        with ThreadPoolExecutor(8) as ex:
            res = list(ex.map(probe, urls))
        fail = [r for r in res if r['status'] not in (200, 206) or not r['type'].startswith('audio/')]
        cors = [r for r in res if (r['acao'] in ('*', ORIGIN)) != src['cors']]
        ranged = sum(1 for r in res if r['status'] == 206)
        report[src['id']] = {'urls': len(res), 'failed': fail[:5], 'n_failed': len(fail), 'cors_mismatch': len(cors), 'ranged': ranged}
        ok = not fail and not cors
        bad += not ok
        print(f"{'OK  ' if ok else 'FAIL'} {src['id']:20} {len(res):4} urls, {len(fail)} failed, {len(cors)} CORS other than the manifest's ({src['cors']}), {ranged} answered 206")
        for r in fail[:3]:
            print('       ', r['status'], r['type'], r['url'])
    if args.out:
        Path(args.out).write_text(json.dumps(report, indent=1))
    print(f'sources failing: {bad}')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
