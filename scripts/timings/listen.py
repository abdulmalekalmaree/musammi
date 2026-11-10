#!/usr/bin/env python3
"""A page to listen to an ayah's timings and correct them: python3 scripts/timings/listen.py [--port 8790]

Serves on 127.0.0.1 only. It plays the recording from its published address, cut as the app cuts it (from a word's
onset less the lead, to the next word's onset or the ayah's end), shows the ayat that failed a check with the reason,
and writes what the listener decides as marks (scripts/timings/overrides.py): a word's start, the ayah's start or end,
a jumla added or removed, or «right as it is». Every save re-applies the marks to the app's files.
For the owner's review it runs on the VM (scripts/timings/listen_vm.sh up), the marks are pulled back with `sync`.
"""
import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import overrides as O  # noqa: E402

LETTERS = re.compile('[ء-يٱ-ۓ]')
_quran: dict = {}


def reciters() -> dict:
    return json.load(open(os.path.join(HERE, 'reciters.json'), encoding='utf-8'))


def quran(riwaya: str) -> dict:
    if riwaya not in _quran:
        _quran[riwaya] = {(x['s'], x['a']): x for x in json.load(open(os.path.join(O.PUB, riwaya, 'quran.json'), encoding='utf-8'))}
    return _quran[riwaya]


def listing(slug: str) -> dict:
    cfg = reciters()[slug]
    review = O.load(O.review_file(cfg['riwaya'], slug), {'ayat': {}})
    ok = {(m['s'], m['a']) for m in O.load(O.marks_file(cfg['riwaya'], slug), {'marks': []})['marks'] if m.get('ok')}
    ayat = [{'k': k, 'why': v['why'], 'ok': tuple(int(n) for n in k.split(':')) in ok} for k, v in review['ayat'].items() if v.get('why')]
    ayat.sort(key=lambda x: [int(n) for n in x['k'].split(':')])
    return {'slug': slug, 'name': cfg['name'], 'ayat': ayat, 'joined': review.get('joined', {}), 'stats': review.get('stats', {})}


def ayah(slug: str, key: str) -> dict:
    cfg = reciters()[slug]
    riwaya = cfg['riwaya']
    s, a = (int(n) for n in key.split(':'))
    rows = O.load(O.words_file(riwaya, slug, s), [])
    if not any(x['a'] == a for x in rows):
        return {'error': f'no timings for {key}'}
    if any(x['a'] == a and O.gone(x) for x in rows):
        return {'error': f'{key} is not in this recording (reciters.json "absent")'}
    rows = [x for x in rows if not O.gone(x)]
    review = O.load(O.review_file(riwaya, slug), {'ayat': {}})
    marks = [m for m in O.load(O.marks_file(riwaya, slug), {'marks': []})['marks'] if m['s'] == s]
    cur, ok, errors = O.effective(rows, s, review, marks)
    text = quran(riwaya)[(s, a)]['t']
    order = [x['a'] for x in rows]
    return {'k': key, 'words': [w for w in text.split() if LETTERS.search(w)], 'entry': cur[a], 'ok': a in ok,
            'why': review['ayat'].get(key, {}).get('why', []), 'joined': review.get('joined', {}).get(key, ''),
            'marks': [m for m in marks if m['a'] == a], 'errors': errors, 'url': (cfg.get('audio') or '/audio/' + slug + '/{s:03d}.mp3').format(s=s),
            'published': all(v is not None for v in next(x for x in rows if x['a'] == a)['w']),
            'prev': f'{s}:{order[order.index(a) - 1]}' if order.index(a) else None,
            'next': f'{s}:{order[order.index(a) + 1]}' if order.index(a) + 1 < len(order) else None}


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, kind='application/json', code=200):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', kind + '; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):  # noqa: N802
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path == '/':
                return self.reply(open(os.path.join(HERE, 'listen.html'), 'rb').read(), 'text/html')
            if u.path.startswith('/audio/'):  # a recording kept on this machine only (TIMINGS_WORK/hosted): whole file
                slug, name = u.path.split('/')[2:4]
                f = os.path.join(os.path.expanduser(os.environ.get('TIMINGS_WORK', '~/timings-work')), 'hosted', os.path.basename(slug), os.path.basename(name))
                return self.reply(open(f, 'rb').read(), 'audio/mpeg')
            if u.path == '/api/reciters':
                return self.reply([{'slug': k, 'name': v['name'], 'riwaya': v['riwaya']} for k, v in reciters().items()
                                   if os.path.isdir(os.path.dirname(O.words_file(v['riwaya'], k, 1)))])
            if u.path == '/api/list':
                return self.reply(listing(q['r']))
            if u.path == '/api/ayah':
                return self.reply(ayah(q['r'], q['k']))
        except Exception as e:  # noqa
            return self.reply({'error': f'{type(e).__name__}: {e}'}, code=500)
        self.reply({'error': 'not found'}, code=404)

    def do_POST(self):  # noqa: N802
        try:
            body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))) or b'{}')
            cfg = reciters()[body['r']]
            if self.path == '/api/save':
                marks = [{k: m[k] for k in ('s', 'a', 'word', 'start', 'end', 'jumla', 'ok', 'w', 'note') if k in m} for m in body['marks']]
                for m in marks:
                    m['by'] = 'listen'
                return self.reply(O.add_marks(cfg['riwaya'], body['r'], marks))
            if self.path == '/api/unmark':
                s, a = (int(n) for n in body['k'].split(':'))
                path = O.marks_file(cfg['riwaya'], body['r'])
                data = O.load(path, {'reciter': body['r'], 'riwaya': cfg['riwaya'], 'marks': []})
                data['marks'] = [m for m in data['marks'] if (m['s'], m['a']) != (s, a)]
                O.save(path, data)
                return self.reply(O.apply(cfg['riwaya'], body['r'], quiet=True))
        except Exception as e:  # noqa
            return self.reply({'error': f'{type(e).__name__}: {e}'}, code=500)
        self.reply({'error': 'not found'}, code=404)

    def log_message(self, *args):
        pass


def main():
    port = int(sys.argv[sys.argv.index('--port') + 1]) if '--port' in sys.argv else 8790
    print(f'http://127.0.0.1:{port}/', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()


if __name__ == '__main__':
    main()
