"""Shared helpers of the word-timing pipeline for recordings that have no ayah timings (scripts/timings/README.md).

Heavy files stay in the work folder (TIMINGS_WORK, default ~/timings-work; on hifz-vm ~/hw/night/N2/work):
  audio/<slug>/NNN.mp3   the surah as published (never re-encoded: the app plays the same bytes by range)
  db/<slug>/NNN.npy      dB per 10 ms (float16), as scripts/build_word_timings.py loudness()
  em/<slug>/NNN.npy      the aligner's log-probabilities per 20 ms frame (float16), computed once
  meta/<slug>/NNN.json   length, frame duration, mp3 header
The quiet threshold is local (per second over the ±30 s around it): a recording whose level changes keeps its soft
speech out of the pauses (11-08 audit, al-Kouchi surah 4).
"""
import json
import os
import re
import subprocess

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PUB = os.path.join(ROOT, 'client', 'public', 'riwayat')
WORK = os.path.expanduser(os.environ.get('TIMINGS_WORK', '~/timings-work'))
SR = 16000
HOP = SR // 100  # 10 ms
FFMPEG = next((p for p in (os.path.expanduser('~/.local/bin/ffmpeg'), '/usr/bin/ffmpeg') if os.path.exists(p)), 'ffmpeg')

LETTERS = re.compile('[ء-يٱ-ۓ]')  # PositionTracker.setRange `printed`
WAQF = re.compile('[ۖ-ۛ]')
BREATH_MS, WAQF_BREATH_MS, INHALE_MS = 300, 200, 350  # scripts/build_word_timings.py
MUQATTAAT = {2, 3, 7, 10, 11, 12, 13, 14, 15, 19, 20, 26, 27, 28, 29, 30, 31, 32, 36, 38, 40, 41, 42, 43, 44, 45, 46, 50, 68}


def opening(s: int, a: int) -> bool:
    """An ayah that starts with opening letters: few letters, long madd (no rate or word-length check)."""
    return s in MUQATTAAT and (a == 1 or (s, a) == (42, 2))


def reciters() -> dict:
    return json.load(open(os.path.join(HERE, 'reciters.json'), encoding='utf-8'))


def reciter(slug: str) -> dict:
    r = reciters()[slug]
    r['slug'] = slug
    return r


def printed(t: str) -> list[str]:
    return [w for w in t.split() if LETTERS.search(w)]


_quran: dict = {}


def quran(key: str) -> dict[tuple[int, int], dict]:
    if key not in _quran:
        _quran[key] = {(x['s'], x['a']): x for x in json.load(open(os.path.join(PUB, key, 'quran.json'), encoding='utf-8'))}
    return _quran[key]


def surah_ayat(key: str, s: int) -> list[dict]:
    return [x for (ss, _a), x in sorted(quran(key).items()) if ss == s]


def absent(slug: str, s: int) -> set[int]:
    """The ayat a recording does not have (reciters.json "absent": {"13": [[15, 26]]}, ranges inclusive): a gap in
    the published file itself, found by the second model (Benkirane al-Ra'd goes from 13:14 to the last words of
    13:26). They are left out of the alignment, and published with no times at all (w[0] null), which the app reads
    as «not in this recording» (audio.ts ayahSpan)."""
    spans = reciter(slug).get('absent', {}).get(str(s), [])
    return {a for lo, hi in spans for a in range(lo, hi + 1)}


def absent_row(a: int, n: int, after_ms: int) -> dict:
    """The words-file entry of an ayah the recording does not have: no times; its end is the previous ayah's end, so
    the ends still increase."""
    return {'a': a, 'e': after_ms, 'w': [None] * n, 'g': [None] * n, 'j': [0]}


def skip(slug: str, s: int) -> list[tuple[int, int]]:
    """Stretches of the published file the timings leave out (reciters.json "skip": {"2": [[3464730, 4401670]]}, ms
    in the file), each between the end of one ayah and the start of another: a passage the file has twice (al-Hadidi
    al-Baqara: two tape sides joined with 2:126–167 on both), a slip the reciter then read again (al-Hadidi Hud: 11:12–13,
    then Yunus 10:39–41, then 11:12 again), or the voice around a hole of digital zeros (al-Nabulsi al-Ma'ida, whose cut
    ayat are "absent"). Every reader of the audio here sees them as digital silence (db, decode, align.Surah's
    emissions); the ayah before ends at the skip's start and the one after starts at its end, so in the app's file a
    skip is a gap of minutes between an ayah's end and the next onset, which audio.ts never plays across (SEAM_MS)."""
    return [(int(a), int(b)) for a, b in reciters().get(slug, {}).get('skip', {}).get(str(s), [])]


def skip_between(slug: str, s: int, prev: list[list], nxt: list[list], slack: int = 1000) -> tuple[int, int] | None:
    """The skipped stretch that lies between two ayat by the walk's word spans ([word, start, end, …] of each): every
    word of the one before but its last starts before the skip, every word of the one after but its first ends after
    it (1 s of slack). The walk may put a word's first letters before a hole and the rest after it (al-Nabulsi 5:10:
    «وَعَدَ» 314.7–315.4 s, «اَ۬للَّهُ» 315.5–496.3 s, the hole 315.6–495.8 s), and the boundary went there, so the
    whole skip fell inside 5:10. The boundary is then the skip itself."""
    p_ref = max(w[1] for w in prev[:-1]) if len(prev) > 1 else prev[0][1]
    n_ref = min(w[2] for w in nxt[1:]) if len(nxt) > 1 else nxt[0][2]
    return next(((a, b) for a, b in skip(slug, s) if p_ref <= a + slack and a < b and b - slack <= n_ref), None)


def skip_bounds(slug: str, s: int, lo: float, hi: float) -> tuple[float, float, bool]:
    """An ayah's [lo, hi] next to a skipped stretch: a boundary that falls inside one (the walk puts it in the middle
    of the "pause") moves to the skip's edge, so the ayah before ends where the skip starts and the one after begins
    where it ends. A skip inside the ayah itself is said (True): a skip must lie between two ayat."""
    inside = False
    for a, b in skip(slug, s):
        if a <= lo <= b:
            lo = b
        if a <= hi <= b:
            hi = a
        inside |= lo < a and b < hi
    return lo, hi, inside


def words_path(key: str, slug: str, s: int) -> str:
    return os.path.join(PUB, key, 'words', slug, f'{s:03d}.json')


def dump_words(rows: list[dict]) -> str:
    """Byte-identical to build_word_timings.py's writer."""
    return json.dumps(rows, ensure_ascii=False, separators=(',', ':'))


# ── audio ──
def path(kind: str, slug: str, s: int, ext: str) -> str:
    p = os.path.join(WORK, kind, slug, f'{s:03d}.{ext}')
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


def audio_url(cfg: dict, s: int) -> str:
    return cfg['audio'].format(s=s)


YT_DLP = [os.path.expanduser('~/.local/bin/uvx'), '-q', 'yt-dlp']


def hosted_path(slug: str, s: int) -> str:
    """A recording that has no file per surah on the web (YouTube): the file made here, the one the timings are of.
    It is kept (hosted/<slug>/NNN.mp3, 64 kbps mono, constant bitrate) to be put where the app can fetch it."""
    return path('hosted', slug, s, 'mp3')


def fetch(slug: str, s: int) -> str:
    """The surah's published file, downloaded once. From YouTube (reciters.json "yt": surah → video id; run on the
    VM only): the best audio, re-encoded once to the file that will be hosted."""
    cfg = reciter(slug)
    if cfg.get('yt'):
        p = hosted_path(slug, s)
        if not (os.path.exists(p) and os.path.getsize(p) > 1000):
            vid = cfg['yt'][str(s)]
            tmp = p[:-4] + '.src'
            subprocess.run(YT_DLP + ['-f', 'bestaudio', '--no-playlist', '-o', tmp, f'https://www.youtube.com/watch?v={vid}'], check=True, capture_output=True)
            subprocess.run([FFMPEG, '-loglevel', 'error', '-y', '-i', tmp, '-vn', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k',
                            '-write_xing', '0', '-id3v2_version', '0', p + '.tmp.mp3'], check=True)
            os.replace(p + '.tmp.mp3', p)
            os.remove(tmp)
        return p
    p = path('audio', slug, s, 'mp3')
    if os.path.exists(p) and os.path.getsize(p) > 1000:
        return p
    subprocess.run(['curl', '-sS', '-L', '--fail', '--retry', '4', '--retry-delay', '3', '-A', 'Mozilla/5.0', '-o', p + '.tmp', audio_url(cfg, s)], check=True)
    os.replace(p + '.tmp', p)
    return p


def decode(slug: str, s: int) -> np.ndarray:
    """The surah as 16 kHz mono float32 (in memory: PCM of a whole recording would not fit the disk). From the
    published file while it is there, else from the small copy kept for the checks (lo/<slug>/NNN.opus)."""
    lo = path('lo', slug, s, 'opus')
    there = os.path.exists(path('audio', slug, s, 'mp3')) or os.path.exists(hosted_path(slug, s))
    src = lo if os.path.exists(lo) and not there else fetch(slug, s)
    pcm = subprocess.run([FFMPEG, '-loglevel', 'error', '-i', src, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                         check=True, capture_output=True).stdout
    wav = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768
    for a, b in skip(slug, s):  # left out (reciters.json "skip"): the second model hears nothing there
        wav[a * SR // 1000: b * SR // 1000] = 0
    return wav


def keep_small(slug: str, s: int) -> None:
    """A 16 kHz mono copy (opus, ~11 MB per hour) for the second model and the clips; the published file (up to
    144 MB per hour) is then removed unless KEEP_AUDIO is set. A file made here to be hosted is never removed."""
    lo, mp3 = path('lo', slug, s, 'opus'), path('audio', slug, s, 'mp3')
    if os.path.exists(hosted_path(slug, s)):
        return
    if not os.path.exists(lo):
        subprocess.run([FFMPEG, '-loglevel', 'error', '-y', '-i', mp3, '-ac', '1', '-ar', str(SR), '-c:a', 'libopus', '-b:a', '24k', '-f', 'opus', lo + '.tmp'], check=True)
        os.replace(lo + '.tmp', lo)
    if not os.environ.get('KEEP_AUDIO') and os.path.exists(mp3):
        os.remove(mp3)


def loudness(wav: np.ndarray) -> np.ndarray:
    n = len(wav) // HOP
    return 20 * np.log10(np.sqrt((wav[: n * HOP].reshape(n, HOP) ** 2).mean(1)) + 1e-6)


def mp3_header(p: str) -> dict:
    """Bitrate of the first frames, and whether every sampled frame has it (the app cuts by byte range: constant
    bitrate only, client/src/live/fath.ts)."""
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,bit_rate,channels:format=duration,size',
                          '-of', 'json', p], capture_output=True, text=True).stdout
    try:
        d = json.loads(out)
        st, fm = d['streams'][0], d['format']
    except Exception:  # noqa
        return {}
    info = {'codec': st.get('codec_name'), 'rate': int(st.get('sample_rate', 0)), 'kbps': round(int(st.get('bit_rate', 0)) / 1000),
            'channels': st.get('channels'), 'duration': float(fm.get('duration', 0)), 'size': int(fm.get('size', 0))}
    # constant bitrate: packet sizes of the first 2000 frames differ only by the padding byte
    pk = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'packet=size', '-of', 'csv=p=0', '-read_intervals', '%+60', p],
                        capture_output=True, text=True).stdout.split()
    sizes = sorted({int(x.strip(',')) for x in pk if x.strip(',').isdigit()})
    info['cbr'] = bool(sizes) and sizes[-1] - sizes[0] <= 1
    with open(p, 'rb') as f:  # where the audio bytes begin (fath.ts headerOf)
        h = f.read(10)
    info['id3'] = 10 + ((h[6] << 21) | (h[7] << 14) | (h[8] << 7) | h[9]) if h[:3] == b'ID3' else 0
    return info


def meta(slug: str, s: int) -> dict:
    return json.load(open(path('meta', slug, s, 'json')))


def db(slug: str, s: int) -> np.ndarray:
    d = np.load(path('db', slug, s, 'npy')).astype(np.float32)
    for a, b in skip(slug, s):  # left out (reciters.json "skip"): digital silence, always quiet (rel_of)
        d[a // 10: b // 10] = -120.0
    return d


# ── pauses (build_word_timings.quiet_runs on a local threshold) ──
WIN_S = 30


def local_threshold(db_: np.ndarray) -> np.ndarray:
    """build_word_timings' threshold ((p5 + p70) / 2), per second over the ±30 s around it."""
    n, step, half = len(db_), 100, WIN_S * 100
    thr = np.empty(n, dtype=np.float32)
    for b in range(0, n, step):
        x = db_[max(0, b - half): min(n, b + half)]
        thr[b:b + step] = (np.percentile(x, 5) + np.percentile(x, 70)) / 2
    return thr


DIGITAL_SILENCE_DB = -100  # loudness() writes -120 for zero samples


def rel_of(db_: np.ndarray) -> np.ndarray:
    """dB above the local quiet threshold, per 10 ms: quiet where < 0. Digital silence is always quiet: where it lasts
    ±30 s the local threshold is the silence itself and every frame was 0 dB above it, i.e. voice (Benkirane 13 ends in
    290 s of zeros, counted as 278 s of trailing voice)."""
    rel = db_ - local_threshold(db_)
    zero = db_ <= DIGITAL_SILENCE_DB
    rel[zero] = np.minimum(rel[zero], -30.0)
    return rel


JOIN_REL = 0.4
_loud: dict = {}


def join_db(rel_: np.ndarray) -> float:
    """The level under which a short sound between two quiet runs is an inhale or a noise, not speech: 0.4 of the
    recording's loud level (the 90th percentile of the dB over the quiet threshold). Measured on Benkirane (7 surahs,
    414 such sounds): the ones in which two letters or more begin peak at 9.8 dB (median), the ones with no letter
    at 1.2 dB; the loud level is 12.6 dB, so the line is at 5 dB."""
    key = (id(rel_), len(rel_))
    if key not in _loud:
        _loud.clear()  # one recording at a time
        _loud[key] = JOIN_REL * float(np.percentile(rel_, 90))
    return _loud[key]


def pauses(rel_: np.ndarray, lo_ms: float, hi_ms: float, min_ms: int) -> list[tuple[int, int, int, int]]:
    """(start ms, end ms, ms of quiet in it, its longest unbroken quiet) of every pause with ≥ min_ms of quiet in
    [lo, hi]; quiet runs ≥ 100 ms are joined across an inhale: < 350 ms of sound between them that stays under the
    speech level (join_db). Joined across any sound, a breath ran on through the first syllable of the next word to
    the closure of a doubled letter after it (18:63 «فَارْتَدَّا»: the breath "ended" 0.7 s late, in the «دّ»): the
    word had its onset "inside a pause", and an ayah boundary put in the middle of such a pause fell on the next
    ayah's first letter."""
    lo, hi = max(0, int(lo_ms // 10)), min(len(rel_), int(hi_ms // 10) + 1)
    if hi <= lo:
        return []
    q = rel_[lo:hi] < 0
    edges = np.flatnonzero(np.diff(np.concatenate(([0], q.astype(np.int8), [0]))))
    runs = [[int(a + lo) * 10, int(b + lo) * 10, int(b - a) * 10, int(b - a) * 10] for a, b in zip(edges[::2], edges[1::2]) if b - a >= 10]
    out: list[list[int]] = []
    limit = join_db(rel_) if len(runs) > 1 else 0.0
    for r in runs:
        if out and r[0] - out[-1][1] < INHALE_MS and float(rel_[out[-1][1] // 10: r[0] // 10].max()) < limit:
            out[-1][1] = r[1]
            out[-1][2] += r[2]
            out[-1][3] = max(out[-1][3], r[3])
        else:
            out.append(r)
    return [(a, b, quiet, longest) for a, b, quiet, longest in out if quiet >= min_ms]


def quiet_runs(rel_: np.ndarray, lo_ms: float, hi_ms: float, min_ms: int) -> list[tuple[int, int]]:
    """build_word_timings.quiet_runs: (start ms, end ms) of every pause ≥ min_ms of quiet in [lo, hi]."""
    return [(a, b) for a, b, _quiet, _longest in pauses(rel_, lo_ms, hi_ms, min_ms)]


SOLID_MS = 160


def breaths(rel_: np.ndarray, lo_ms: float, hi_ms: float, min_ms: int) -> list[tuple[int, int, int]]:
    """The pauses that are a stop of the reciter: (start, end, ms of quiet), with ≥ 160 ms of unbroken quiet. A
    compressed recording (al-Hadidi: speech −12 dB, room −27 dB) dips under the threshold for 100–130 ms at the
    closure of a ق or a hamza; two such dips 150 ms apart were read as one pause of 350 ms inside «الملائكة»."""
    return [(a, b, quiet) for a, b, quiet, longest in pauses(rel_, lo_ms, hi_ms, min_ms) if longest >= SOLID_MS]


def speech_ms(rel_: np.ndarray, lo_ms: float, hi_ms: float) -> int:
    lo, hi = max(0, int(lo_ms // 10)), min(len(rel_), int(hi_ms // 10))
    return int((rel_[lo:hi] >= 0).sum()) * 10 if hi > lo else 0


def pause_at(rel_: np.ndarray, ms: float, min_ms: int = 200) -> tuple[int, int] | None:
    """The pause (≥ min_ms of quiet) the moment ms lies in, if any."""
    for a, b in quiet_runs(rel_, ms - 4000, ms + 4000, min_ms):
        if a <= ms <= b:
            return a, b
    return None


VOWEL_FIRST = set('ءأإآؤئاٱ')


def vowel_first(word: str) -> bool:
    """A printed word that begins with a hamza or a vowel. The aligner has nothing to place its first token by (it
    rarely hears a hamza; a vowel is the same sound as a madd before it) and leaves it anywhere between the word
    before and the word's next letter: in the madd before it, or in the silence of a breath (Benkirane 18:2: the
    hamza of «أَنَّ» 2.4 s before its «a», across the breath)."""
    ls = LETTERS.findall(word)
    return bool(ls) and ls[0] in VOWEL_FIRST


def voice_start(word: str, letters: list[int], not_before: int) -> int:
    """Where a word said after a stop begins: its first letter; for a word that begins with a hamza or a vowel, the
    first of its first three letters that is not before `not_before` (the stranded ones are skipped)."""
    if vowel_first(word):
        return next((t for t in letters[:3] if t >= not_before), letters[0])
    return letters[0]


def word_after_breath(words: list[list], rs: int, re_: int, stranded: set | frozenset = frozenset()) -> int | None:
    """Is the quiet run [rs, re_] a stop between two words, and which word begins after it (its index in words)?
    words: [word, start, end, score, [start of each letter]] as the aligner placed them.
    The level alone cannot tell: a ص or a ف is under the quiet threshold for 200 ms («مِن صَلْصَٰلٖ»), the closure of
    a doubled ب lasts 350 ms («رَبِّكُمَا»). So the letters decide. No breath if a word is under way (two of its
    letters begin before the quiet and two after the quiet begins), or if three letters of a word begin inside the
    quiet (soft consonants, not silence). One letter may be misplaced by the aligner: the last of the word before,
    late in the silence, or the first of the word after, early in it. The word after the breath is the first that
    starts no sooner than 200 ms before the quiet and whose letters, all but perhaps the first, begin after the quiet
    starts. stranded: the words (their numbers, x[0]) that begin with a hamza or a vowel: their first letter may lie
    anywhere before the quiet (vowel_first). None: no breath, or no such word."""
    if not words or any(len(x) < 5 for x in words):  # no letters kept: by the spans
        for n, (_j, st, en, *_r) in enumerate(words):
            if n and rs - 200 <= st < re_ - 60 and en > re_ + 60:
                return n
        return next((n for n, (_j, st, *_r) in enumerate(words) if n and st >= re_ - 60), None)
    for _j, _st, _en, _p, letters in words:
        before = sum(1 for t in letters if t <= rs + 40)
        inside = sum(1 for t in letters if rs + 40 < t < re_ - 40)
        if (before >= 2 and len(letters) - before >= 2) or inside >= 3:
            return None
    for n, (j, _st, _en, _p, letters) in enumerate(words):
        if n and (letters[0] >= rs - 200 or (j in stranded and len(letters) >= 3)) and sum(1 for t in letters if t > rs + 40) >= max(1, len(letters) - 1):
            return n
    return None


def last_sound(letters: list[int]) -> int:
    """Where a word said before a stop surely still sounds: the onset of its last letter but one. The last letter
    of such a word is often a final vowel the reciter drops at the stop («الكافرينَ» → «الكافرينْ»); the aligner must
    still put it somewhere and puts it anywhere in the silence, up to the next word (Benkirane 67:29: 1.06 s after
    the ن, at the end of the breath). So a word's end as the aligner gives it cannot say that the word ended before
    a breath; this can."""
    return letters[-2] if len(letters) >= 2 else letters[0]


# ── letters against letters ──
def infix(e: str, h: str, sub: int = 1, miss: int = 1, anchored: bool = False) -> tuple[int, list[int | None]]:
    """The expected letters matched inside the heard ones (what is heard after them costs nothing, and what is heard
    before them too unless anchored): the edit distance, and for each expected letter the heard letter it equals
    (None: missing or replaced). Costs: an extra heard letter 1, a missing expected letter `miss`, a replaced one
    `sub`. With miss = 2, sub = 3 the match keeps as many equal letters as it can, so a passage heard twice shows as
    one run of extra letters instead of being paid for with missing ones."""
    n, m = len(e), len(h)
    d = np.zeros((n + 1, m + 1), dtype=np.int32)
    d[:, 0] = np.arange(n + 1) * miss
    steps = np.arange(m + 1)
    if anchored:
        d[0, :] = steps
    hh = np.frombuffer(h.encode('utf-32-le'), dtype=np.uint32) if m else np.zeros(0, dtype=np.uint32)
    for i in range(1, n + 1):
        best = np.minimum(d[i - 1, :-1] + sub * (hh != ord(e[i - 1])), d[i - 1, 1:] + miss)  # without the extra letters
        row = d[i]
        # extra letters: row[j] = min(best[j-1], row[j-1] + 1)  → a running minimum of (best[k] - k) + j
        row[:] = np.minimum.accumulate(np.concatenate(([row[0]], best)) - steps) + steps
    j = int(np.argmin(d[n]))
    dist = int(d[n, j])
    match: list[int | None] = [None] * n
    i = n
    while i > 0 and j > 0:
        same = e[i - 1] == h[j - 1]
        if d[i, j] == d[i - 1, j - 1] + (0 if same else sub):
            if same:
                match[i - 1] = j - 1
            i, j = i - 1, j - 1
        elif d[i, j] == d[i - 1, j] + miss:
            i -= 1
        else:
            j -= 1
    return dist, match


def lev(a: str, b: str) -> int:
    """Edit distance of two short strings."""
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]
