# Word timings of a recording that has no ayah timings

For the recordings mp3quran gives no `ayat_timing` for (Benkirane, Belalia, Hadidi…). The older route
(`scripts/align_timings.py` + `scripts/build_word_timings.py`) needs those ayah timings to cut a long surah; this one
starts from the audio alone, checks every ayah twice, publishes word times only for the ayat that pass, and keeps
every timing correctable by ear at any time. Heavy work runs on hifz-vm (`TIMINGS_WORK=~/hw/night/N2/work` there);
only the small files below come to the repo.

## The files

| File | What |
|---|---|
| `scripts/timings/reciters.json` | the recordings: riwaya, name, where each surah's file is, source and licence notes |
| `client/public/riwayat/<riwaya>/words/<slug>/NNN.json` | what the app plays (same format as the other reciters) |
| `scripts/timings/review/<riwaya>/<slug>.json` | the ayat that failed a check, why, and the aligner's entry of each; the ayat joined with no pause; counts |
| `scripts/timings/overrides/<riwaya>/<slug>.json` | the listener's marks, one per line |

## The steps (all idempotent, each reads the one before)

```
export TIMINGS_WORK=~/hw/night/N2/work
scripts/timings/run_parallel.sh SLUG 7 4              # align.py in 7 processes: emissions (the slow part), walk, boundaries
~/.venvs/hifz-align/bin/python scripts/timings/build.py SLUG        # the app's entries + the checks on the audio
~/.venvs/asr-eval/bin/python  scripts/timings/crosscheck.py SLUG    # a second model listens to every ayah
python3 scripts/timings/publish.py SLUG               # words files + review file, then the marks re-applied
```

1. `align.py`: the aligner's emissions for the whole surah (kept), a walk through the surah in ~4 minute windows
   with **no star token between ayat** (the star swallows soft words), the isti'adha and basmala as text when they are
   heard, every ayah boundary in the middle of the measured pause, then each ayah aligned alone between its boundaries.
2. `build.py`: w, g, j as `build_word_timings.py` makes them (jumlas = the reciter's real pauses: ≥ 300 ms of quiet,
   ≥ 200 ms after a waqf mark; the word after the pause starts where the voice returns). Checks on the audio:
   increasing onsets, voice in every word, no onset inside a pause, the ayah's voiced time against its letters, the
   aligner's score, the walk and the ayah-alone alignment agreeing, a pause at each ayah boundary.
3. `crosscheck.py`: `Abdou/quran-asr-small` (another architecture, other training data) writes the letters it hears
   in each ayah, with times. Missing letters, a neighbour's word inside the ayah, a jumla's first word heard before
   the pause ends, a pause given to the wrong word, a repeated passage: the ayah is doubted.
4. `publish.py`: an ayah that passes everything is published with its word times. A doubted ayah is published with
   its boundaries only (the app plays it whole, from its start) and listed in the review file with the reason.

`hear.py SLUG SURAH FROM_S TO_S` prints what the aligner hears in a stretch, `show.py SLUG SURAH` the verdicts.

## Where the app cuts, and why a cut is a complete phrase

`client/src/live/audio.ts wordsSpan`: a clip starts at a word's onset less a lead (30–100 ms, never into the word
before) and ends at the next word's onset less its lead, or at the ayah's end. The units the app starts at are the
ayah and the jumla; both begin where the voice returns after a measured pause, and an ayah ends in the middle of the
pause after it. So a clip that starts at a jumla and ends at a jumla or an ayah end lies between two real silences
of the reciter. The fath stops at the next jumla start (`pausedCount`).
Two things the recording itself decides:
- **Joined ayat**: where the reciter does not stop between two ayat there is no silence to cut in. The boundary is
  put 40 ms before the next ayah's first letter; both ayat are listed under `joined` in the review file.
- **Repeated words**: after a breath a reciter may go back a few words. The text has them once; such ayat are caught
  by the second model (`repeat`, `onset`, `cut`) and held for a listen.

## Correcting by ear (any time, any reciter with word files)

```
python3 scripts/timings/listen.py                 # http://127.0.0.1:8790 : play as the app cuts, nudge, mark, accept
python3 scripts/timings/overrides.py show warsh SLUG 67:29
python3 scripts/timings/overrides.py mark warsh SLUG 67:29 --word 9 --start 355520 --ok --note "the repeat"
python3 scripts/timings/overrides.py mark warsh SLUG 67:29 --word 9 --jumla yes
python3 scripts/timings/overrides.py unmark warsh SLUG 67:29
python3 scripts/timings/overrides.py apply warsh SLUG       # after any re-alignment; publish.py does it itself
```

The app's entry of an ayah is always *the aligner's entry + its marks*; a mark never edits the aligner's entry (it is
kept in the review file), so marks survive a re-alignment and can be dropped. A doubted ayah gets its word times in
the app only with an `ok` mark (the page's «صحيحة كما هي» / «احفظ التصحيح واقبلها»). For the owner's review the
page runs on the VM: `scripts/timings/listen_vm.sh up`, then `sync` pulls the marks back, `down` stops it.

## A new reciter

Add it to `reciters.json` (one file per surah; the app cuts the fath by byte range, so the published files must be
constant bitrate and served with Range and CORS: `publish.py` prints what it found), run the four steps, add the
reciter to `RECITERS` in `client/src/live/audio.ts` with `words` and no `read`, run `test/reciter_words.ts`.
Tests of this folder: `python3 scripts/timings/test_timings.py`.
