#!/usr/bin/env python3
"""Builds client/public/translations/: one JSON per translation of the meanings of the Quran, from QuranEnc.com, and
index.json, the catalog the app reads (client/src/translations/catalog.ts). Run it on hifz-vm, never the laptop:

    python3 scripts/build_translations.py [--cache DIR] [--only KEY,KEY] [--refresh]

Source: the QuranEnc API (https://quranenc.com/en/home/api): /api/v1/translation/sura/<key>/<n> for the text,
/api/v1/translations/list for the version, title and «transcript information» (description) of the keys it lists. Some
keys the site serves (french_hameedullah, bosnian_korkut, korean_hamid…) are not in that list: their version is then
the one the site gives nowhere, so the catalog says «as published on QuranEnc on <date>» and keeps the text's sha256.

QuranEnc's terms (checked 2026-11-21, the «Terms and Policies» on every page of quranenc.com), and how they are kept:
 1. no modification, addition or deletion of the content: the text is stored exactly as the API returns it (the
    footnote marks «[1]» and a leading ayah number too); the voice alone gets it without them (voice.ts), and the
    footnotes are kept beside it in <key>.notes.json.gz, shown on a tap;
 2. the publisher and the source (QuranEnc.com) cited: index.json `publisher`, `source`, shown under every translation;
 3. the version number cited: `version` (or the fetch date and sha256 when QuranEnc publishes none), shown too;
 4. the transcript information kept: `description`, as QuranEnc gives it, shown in the sheet's source line;
 5. notes on a translation go to QuranEnc (the owner's, by hand);
 6. kept to the latest version: run this again; `fetched` says when it was last done;
 7. no unsuitable advertisements: the app has none.

Format of <key>.json.gz (gzip of JSON): {"key", "version", "t": [6236 strings]}, t[i] = the translation of the Hafs ayah of global id
i + 1 (QuranEnc numbers by Hafs, as Hafs's surahs.json counts: 6236). Riwayat other than Hafs map onto it through
their to_hafs.json (client/src/translations/hafs.ts). <key>.notes.json.gz: {"<hafs id>": "footnotes"} for the ayat
that have any. index.json stays plain JSON.
"""
import argparse, concurrent.futures, datetime, gzip, hashlib, json, os, re, sys, time, urllib.request

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(BASE, 'client', 'public', 'translations')
HAFS_SURAHS = os.path.join(BASE, 'client', 'public', 'riwayat', 'hafs', 'surahs.json')
API = 'https://quranenc.com/api/v1'
UA = 'Mozilla/5.0 (compatible; translations-build)'

# One translation per language, the best-regarded one QuranEnc carries (chosen 2026-11-21, agent T; the owner may
# swap any: change the key and run again). code: BCP-47; voice: the Live API lists the language among the ones it
# speaks (docs/live-api/capabilities#supported-languages, 99 languages, read 2026-11-21); alt: other keys QuranEnc has.
LANGS = [
    # key, code, native name, Arabic name, translator (as the catalog shows it), alternatives
    ('french_hameedullah', 'fr', 'Français', 'الفرنسية', 'Muhammad Hamidullah', ['french_rashid', 'french_montada']),
    ('english_saheeh', 'en', 'English', 'الإنجليزية', 'Saheeh International', ['english_hilali_khan', 'english_rwwad']),
    ('spanish_garcia', 'es', 'Español', 'الإسبانية', 'Muhammad Isa García', ['spanish_montada_eu', 'spanish_montada_latin']),
    ('german_bubenheim', 'de', 'Deutsch', 'الألمانية', 'Frank Bubenheim & Nadeem Elyas', ['german_rwwad', 'german_aburida']),
    ('italian_rwwad', 'it', 'Italiano', 'الإيطالية', 'Rowwad Translation Center', []),
    ('portuguese_nasr', 'pt', 'Português', 'البرتغالية', 'Helmi Nasr', []),
    ('turkish_shahin', 'tr', 'Türkçe', 'التركية', 'Ali Özek, Hayreddin Karaman et al.', ['turkish_rwwad', 'turkish_shaban']),
    ('urdu_junagarhi', 'ur', 'اردو', 'الأردية', 'Muhammad Junagarhi', ['urdu_luqman']),
    ('indonesian_affairs', 'id', 'Bahasa Indonesia', 'الإندونيسية', 'Ministry of Religious Affairs', ['indonesian_sabiq', 'indonesian_complex']),
    ('malay_basumayyah', 'ms', 'Bahasa Melayu', 'الملايوية', 'Abdullah Basmeih', []),
    ('persian_ih', 'fa', 'فارسی', 'الفارسية', 'Rowwad Translation Center', []),
    ('russian_aboadel', 'ru', 'Русский', 'الروسية', 'Abu Adel', ['russian_rwwad']),
    ('bengali_zakaria', 'bn', 'বাংলা', 'البنغالية', 'Abu Bakr Zakaria', ['bengali_rwwad']),
    ('hindi_omari', 'hi', 'हिन्दी', 'الهندية', 'Azizul Haq al-Omari', []),
    ('chinese_makin', 'zh', '中文', 'الصينية', 'Muhammad Makin (Ma Jian)', ['chinese_suliman']),
    ('hausa_gummi', 'ha', 'Hausa', 'الهوسا', 'Abubakar Mahmud Gumi', []),
    ('swahili_barawani', 'sw', 'Kiswahili', 'السواحلية', 'Ali Muhsin al-Barwani', ['swahili_rwwad', 'swahili_abubakr']),
    ('somali_yacob', 'so', 'Soomaali', 'الصومالية', 'Abdullah Hasan Yaqub', []),
    ('amharic_sadiq', 'am', 'አማርኛ', 'الأمهرية', 'Muhammad Sadiq & Muhammad Sani Habib', ['amharic_zain']),
    ('yoruba_mikail', 'yo', 'Yorùbá', 'اليوروبا', 'Abu Rahimah Mikail Aykyuni', []),
    ('fulani_rwwad', 'ff', 'Fulfulde', 'الفولانية', 'Rowwad Translation Center', []),
    ('dutch_center', 'nl', 'Nederlands', 'الهولندية', 'Rowwad Translation Center', []),
    ('bosnian_korkut', 'bs', 'Bosanski', 'البوسنية', 'Besim Korkut', ['bosnian_mihanovich', 'bosnian_rwwad']),
    ('albanian_nahi', 'sq', 'Shqip', 'الألبانية', 'Hasan Efendi Nahi', ['albanian_rwwad']),
    ('japanese_saeedsato', 'ja', '日本語', 'اليابانية', 'Saeed Sato', []),
    ('korean_hamid', 'ko', '한국어', 'الكورية', 'Hamed Choi', ['korean_rwwad']),
    # beyond the brief's list: large Muslim readerships the Live voice also speaks
    ('tamil_baqavi', 'ta', 'தமிழ்', 'التاميلية', 'Abdulhamid Baqavi', ['tamil_omar']),
    ('uzbek_mansour', 'uz', 'Oʻzbekcha', 'الأوزبكية', 'Alauddin Mansour', ['uzbek_rwwad', 'uzbek_sadiq']),
    ('pashto_zakaria', 'ps', 'پښتو', 'البشتو', 'Zakaria Abulsalam', ['pashto_rwwad', 'pashto_sarfaraz']),
    ('kurdish_bamoki', 'ku', 'کوردی', 'الكردية', 'Muhammad Salih Bamoki', ['kurdish_salahuddin']),
    ('azeri_musayev', 'az', 'Azərbaycanca', 'الأذربيجانية', 'Alikhan Musayev', []),
    ('kazakh_altai', 'kk', 'Қазақша', 'الكازاخية', 'Khalifa Altai', []),
    ('thai_complex', 'th', 'ไทย', 'التايلاندية', 'King Fahd Complex (Thai)', ['thai_rwwad']),
    ('vietnamese_hassan', 'vi', 'Tiếng Việt', 'الفيتنامية', 'Hassan Abdul Karim', ['vietnamese_rwwad']),
    ('tagalog_rwwad', 'fil', 'Filipino', 'الفلبينية (التاغالوغية)', 'Rowwad Translation Center', []),
    ('ukrainian_yakubovych', 'uk', 'Українська', 'الأوكرانية', 'Mykhaylo Yakubovych', []),
]
RTL = {'ur', 'fa', 'ps', 'ku', 'ar', 'he', 'ug'}
# the 99 languages of the Live API's list that are in LANGS (Fulani is not: shown, not read aloud)
VOICE = {'fr', 'en', 'es', 'de', 'it', 'pt', 'tr', 'ur', 'id', 'ms', 'fa', 'ru', 'bn', 'hi', 'zh', 'ha', 'sw', 'so', 'am',
         'yo', 'nl', 'bs', 'sq', 'ja', 'ko', 'ta', 'uz', 'ps', 'ku', 'az', 'kk', 'th', 'vi', 'fil', 'uk'}


def write_gz(path, body):
    # stored gzipped (lossless: the text is QuranEnc's byte for byte): 49 MB of JSON for 36 languages is 12 MB so,
    # under the repo's and the Worker's budget; the loader inflates it (DecompressionStream), whatever the server's
    # Content-Encoding. mtime 0: the same text gives the same file, so a rebuild changes only what QuranEnc changed.
    with open(path, 'wb') as f:
        with gzip.GzipFile(fileobj=f, mode='wb', compresslevel=9, mtime=0, filename='') as g:
            g.write(body)


def get(url, tries=5):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as e:  # 404 = unknown key: no retry
            if getattr(e, 'code', None) == 404:
                raise
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))


def sura(cache, key, n, refresh):
    path = os.path.join(cache, key, f'{n}.json')
    if refresh or not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        raw = get(f'{API}/translation/sura/{key}/{n}')
        json.loads(raw)  # refuse a broken page before caching it
        with open(path, 'wb') as f:
            f.write(raw)
    with open(path, encoding='utf-8') as f:
        return json.load(f)['result']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', default=os.path.expanduser('~/hw/c21/T/qe/raw'))
    ap.add_argument('--only', default='')
    ap.add_argument('--refresh', action='store_true')
    args = ap.parse_args()
    only = set(filter(None, args.only.split(',')))
    counts = [x['ayah_count'] for x in json.load(open(HAFS_SURAHS, encoding='utf-8'))]
    assert sum(counts) == 6236
    listed = {x['key']: x for x in json.loads(get(f'{API}/translations/list'))['translations']}
    today = datetime.date.today().isoformat()
    os.makedirs(OUT, exist_ok=True)
    index_path = os.path.join(OUT, 'index.json')
    old = {x['key']: x for x in json.load(open(index_path, encoding='utf-8'))['translations']} if os.path.exists(index_path) else {}
    entries = []
    for key, code, native, ar, translator, alt in LANGS:
        if only and key not in only:
            if key in old:
                entries.append(old[key])
            continue
        with concurrent.futures.ThreadPoolExecutor(4) as ex:
            suras = list(ex.map(lambda n: sura(args.cache, key, n, args.refresh), range(1, 115)))
        texts, notes = [], {}
        for n, rows in enumerate(suras, 1):
            assert len(rows) == counts[n - 1], (key, n, len(rows), counts[n - 1])
            for i, row in enumerate(rows, 1):
                assert int(row['sura']) == n and int(row['aya']) == i, (key, n, i, row['sura'], row['aya'])
                t = row['translation']
                assert t.strip(), (key, n, i, 'empty')
                texts.append(t)
                if (row.get('footnotes') or '').strip():
                    notes[str(len(texts))] = row['footnotes']
        assert len(texts) == 6236
        meta = listed.get(key)
        sha = hashlib.sha256('\n'.join(texts).encode('utf-8')).hexdigest()
        version = meta['version'] if meta else None
        doc = {'key': key, 'version': version or f'QuranEnc {today}', 't': texts}
        body = json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        write_gz(os.path.join(OUT, f'{key}.json.gz'), body)
        nbody = json.dumps(notes, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        if notes:
            write_gz(os.path.join(OUT, f'{key}.notes.json.gz'), nbody)
        elif os.path.exists(os.path.join(OUT, f'{key}.notes.json.gz')):
            os.remove(os.path.join(OUT, f'{key}.notes.json.gz'))
        title = meta['title'] if meta else None
        if not title:
            # not in the API's list: the title the site shows (its page <title>)
            try:
                page = get(f'https://quranenc.com/en/browse/{key}').decode('utf-8', 'replace')
                m = re.search(r'<title>\s*(.*?)\s*-\s*Encyclopedia', page, re.S)
                title = m.group(1).strip() if m else key
            except Exception:
                title = key
        marks = sum(len(re.findall(r'\[\d+\]', t)) for t in texts)
        brackets = sum(1 for t in texts if re.search(r'[\[(]\s*[^\d\]\)]', t))
        entries.append({
            'key': key,
            'lang': code,
            'native': native,
            'ar': ar,
            'dir': (meta or {}).get('direction') or ('rtl' if code in RTL else 'ltr'),
            'translator': translator,
            'title': title,
            'description': (meta or {}).get('description', ''),
            'publisher': 'QuranEnc.com',
            'source': f'https://quranenc.com/en/browse/{key}',
            'version': version,
            'updated': datetime.date.fromtimestamp(meta['last_update']).isoformat() if meta and meta.get('last_update') else None,
            'fetched': today,
            'sha256': sha,
            'voice': code in VOICE,
            'notes': len(notes),
            'marks': marks,
            'bracketed': brackets,
            'bytes': len(body),
            'gzip': os.path.getsize(os.path.join(OUT, f'{key}.json.gz')),
            'notes_gzip': os.path.getsize(os.path.join(OUT, f'{key}.notes.json.gz')) if notes else 0,
            'alt': [a for a in alt],
        })
        e = entries[-1]
        print(f"{key:24} {code:4} v={e['version'] or '-':8} {e['bytes']/1e6:5.2f} MB gz {e['gzip']/1e3:6.0f} KB notes {len(notes):5} gz {e['notes_gzip']/1e3:5.0f} KB", flush=True)
    order = {k[0]: i for i, k in enumerate(LANGS)}
    entries.sort(key=lambda e: order.get(e['key'], 999))
    index = {
        'source': 'QuranEnc.com — Encyclopedia of the Translations of the Meanings of the Noble Quran',
        'terms': 'https://quranenc.com (Terms and Policies): no change to the text; publisher, source and version cited; '
                 'transcript information kept; kept to the latest version; no unsuitable advertisements.',
        'numbering': 'hafs',
        'footnotes': 'Text as published (marks [n] kept, shown as links); footnotes in <key>.notes.json.gz, shown on a tap; '
                     'the marks and a leading ayah number are left out of what the teacher reads aloud, nothing else.',
        'built': today,
        'translations': entries,
    }
    with open(index_path, 'w', encoding='utf-8') as f:
        json.dump(index, f, ensure_ascii=False, indent=1)
    tot = sum(e['bytes'] for e in entries)
    gz = sum(e['gzip'] + e['notes_gzip'] for e in entries)
    print(f'{len(entries)} translations: text {tot/1e6:.1f} MB as JSON; stored gzipped: text '
          f'{sum(e["gzip"] for e in entries)/1e6:.1f} MB + notes {sum(e["notes_gzip"] for e in entries)/1e6:.1f} MB = {gz/1e6:.1f} MB')


if __name__ == '__main__':
    sys.exit(main())
