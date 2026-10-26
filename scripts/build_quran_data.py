import json
import os
import re
import shutil
from collections import defaultdict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_RAW = os.path.join(BASE_DIR, 'data', 'warshData_v10.json')
FONT_WOFF2 = os.path.join(BASE_DIR, 'data', 'warsh.10.woff2')
CLIENT_PUBLIC = os.path.join(BASE_DIR, 'client', 'public')
CLIENT_ASSETS = os.path.join(BASE_DIR, 'client', 'src', 'assets')

os.makedirs(CLIENT_PUBLIC, exist_ok=True)
os.makedirs(CLIENT_ASSETS, exist_ok=True)

# Copy font
shutil.copy(FONT_WOFF2, os.path.join(CLIENT_PUBLIC, 'warsh.10.woff2'))
shutil.copy(FONT_WOFF2, os.path.join(CLIENT_ASSETS, 'warsh.10.woff2'))

def normalize_arabic(text):
    # Remove ayah numbers everywhere
    text = re.sub(r'[\u0660-\u0669\d]+', '', text.strip())
    # Remove waqf signs and rub el hizb
    text = re.sub(r'[\u06D6-\u06DB\u06DE\xa0]', ' ', text)
    # Convert dagger alif to regular alif to match spoken phonetic transcription
    text = re.sub(r'\u0670', 'ا', text)
    # Remove all diacritics including warsh marks without replacing with space
    text = re.sub(r'[\u0610-\u061A\u064B-\u065F\u06DC\u06DF-\u06E8\u06EA-\u06ED\u200f\u200e\u0640]', '', text)
    # Unify alifs
    text = re.sub(r'[إأآٱ]', 'ا', text)
    # Unify yaa
    text = re.sub(r'[ىيۦے]', 'ي', text)
    # Unify taa marbuta
    text = re.sub(r'ة', 'ه', text)
    # Standardize Rahman spelling
    text = re.sub(r'الرحمان', 'الرحمن', text)
    # Remove extra spaces
    text = re.sub(r'\s+', ' ', text).strip()
    return text

print("Loading raw KFGQPC Warsh JSON...")
with open(DATA_RAW, 'r', encoding='utf-8') as f:
    raw_data = json.load(f)

print(f"Total raw ayat: {len(raw_data)}")

surahs_dict = {}
compact_ayat = []

for item in raw_data:
    s_no = int(item['sura_no'])
    a_no = int(item['aya_no'])
    page_str = str(item['page'])
    # if page has range like "354-355", take start page
    p_no = int(page_str.split('-')[0]) if '-' in page_str else int(page_str)
    j_no = int(item['jozz'])
    orig_text = item['aya_text'].strip()
    norm_text = normalize_arabic(orig_text)

    if s_no not in surahs_dict:
        surahs_dict[s_no] = {
            'no': s_no,
            'name_ar': item['sura_name_ar'].strip(),
            'name_en': item['sura_name_en'].strip(),
            'ayah_count': 0,
            'start_page': p_no,
            'start_juz': j_no
        }
    surahs_dict[s_no]['ayah_count'] += 1

    compact_ayat.append({
        'id': int(item['id']),
        's': s_no,
        'a': a_no,
        'p': p_no,
        'j': j_no,
        'h': None,      # Note: KFGQPC developer data lacks explicit Moroccan Hizb column
        'th': None,     # Note: lacks explicit Moroccan Thumun column
        't': orig_text,
        'c': norm_text
    })

surahs_list = [surahs_dict[k] for k in sorted(surahs_dict.keys())]

# Precompute Mutashābihāt (>= 4 words occurring in 2 or more places)
print("Computing Mutashābihāt index...")
phrase_map = defaultdict(list)
for aya in compact_ayat:
    words = aya['c'].split()
    orig_words = aya['t'].split()
    if len(words) >= 4:
        # Check first 4, 5 words
        for w_len in (4, 5):
            if len(words) >= w_len:
                p_norm = ' '.join(words[:w_len])
                p_orig = ' '.join(orig_words[:w_len])
                # Remove ayah number from p_orig if present
                p_orig = re.sub(r'[\u0660-\u0669\d\xa0]+$', '', p_orig).strip()
                phrase_map[(w_len, p_norm)].append({
                    'sura': aya['s'],
                    'aya': aya['a'],
                    'page': aya['p'],
                    'juz': aya['j'],
                    'cue': p_orig,
                    'full_text': aya['t']
                })

# Filter to distinct occurrences in different surahs or ayat
mutashabihat_list = []
seen_pairs = set()

for (w_len, p_norm), occurrences in phrase_map.items():
    if len(occurrences) >= 2:
        # ensure not duplicate (sura, aya)
        unique_occ = []
        seen_aya = set()
        for occ in occurrences:
            key = (occ['sura'], occ['aya'])
            if key not in seen_aya:
                seen_aya.add(key)
                unique_occ.append(occ)
        if len(unique_occ) >= 2:
            # check if pair already covered
            pair_key = tuple(sorted((o['sura'], o['aya']) for o in unique_occ[:2]))
            if pair_key not in seen_pairs:
                seen_pairs.add(pair_key)
                mutashabihat_list.append({
                    'phrase_norm': p_norm,
                    'word_count': w_len,
                    'cue': unique_occ[0]['cue'],
                    'occurrences': unique_occ
                })

print(f"Total Mutashābihāt groups found: {len(mutashabihat_list)}")

# Save to client assets and public
quran_out = os.path.join(CLIENT_PUBLIC, 'warsh_quran.json')
surahs_out = os.path.join(CLIENT_PUBLIC, 'warsh_surahs.json')
mutashab_out = os.path.join(CLIENT_PUBLIC, 'mutashabihat.json')

with open(quran_out, 'w', encoding='utf-8') as f:
    json.dump(compact_ayat, f, ensure_ascii=False, separators=(',', ':'))

with open(surahs_out, 'w', encoding='utf-8') as f:
    json.dump(surahs_list, f, ensure_ascii=False, indent=2)

with open(mutashab_out, 'w', encoding='utf-8') as f:
    json.dump(mutashabihat_list, f, ensure_ascii=False, indent=2)

# Also copy to src/assets for direct bundling
shutil.copy(surahs_out, os.path.join(CLIENT_ASSETS, 'warsh_surahs.json'))

print(f"Data generation complete:")
print(f"  - Ayat count: {len(compact_ayat)}")
print(f"  - Surahs count: {len(surahs_list)}")
print(f"  - Mutashābihāt groups: {len(mutashabihat_list)}")
print(f"  - Compact JSON size: {os.path.getsize(quran_out) / 1024:.1f} KB")
