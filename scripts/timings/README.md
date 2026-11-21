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
scripts/timings/run_parallel.sh SLUG 7 4 --prepare    # the aligner's emissions for every surah: the slow part
scripts/timings/finish.sh SLUG 8 --redo               # walk, entries + checks, second model, repair, both again
python3 scripts/timings/publish.py SLUG               # words files + review file, then the marks re-applied
```

`finish.sh` runs, for the surahs whose emissions exist:

1. `align.py`: a walk through the surah in ~4 minute windows with **no star token between ayat** (the star swallows
   soft words), the isti'adha and basmala as text when they are heard, every ayah boundary in the middle of the
   measured pause, then each ayah aligned alone between its boundaries. A passage the reciter says twice (a breath,
   then again from a few words back) is found in the model's own hearing and aligned as said twice.
2. `build.py`: w, g, j as `build_word_timings.py` makes them, with a stricter idea of a breath: ≥ 300 ms of quiet
   (≥ 200 ms after a waqf mark) with 160 ms unbroken, **and between two words by the aligner's letters** (a ص, a ف
   or the closure of a doubled ب is quiet for 200–400 ms inside a word). Two quiet runs are one pause only across
   an inhale (a short sound under the speech level), never across a spoken syllable. Checks on the audio:
   increasing onsets, voice in every word, no onset inside a pause, the ayah's voiced time against its letters, the
   walk and the ayah-alone alignment agreeing, a pause at each ayah boundary.
3. `crosscheck.py`: `Abdou/quran-asr-small` (another architecture, other training data) writes the letters it hears
   in each ayah, with times. Missing letters, a neighbour's word inside the ayah, a jumla's first word heard before
   its clip starts, a pause given to the wrong word, a repeated passage, a restart that is not where the timings
   say, a word first heard 0.4 s before its onset or 1 s after it: the ayah is doubted.
   One kind of onset is **corrected** here: a word that begins with a hamza or a vowel after a long vowel
   («أَيُّكُمُۥٓ أَحْسَنُ»). The aligner leaves its first token anywhere in the madd before it (up to 1.4 s early; 2 % of
   Benkirane's words). Where the second model's time, the aligner's own next letters and a dip in the level (the
   hamza's closure) agree, the onset is moved there and `out/` is rewritten (`"moved"` in `xc/`).
4. `repair.py`: in the doubted ayat, at every breath, every way the reciter may have gone back (up to 6 words) is
   tried as text said twice, and kept only if all its words are heard and the restart is where the voice returns;
   of the tries that pass, the one that leaves the least voice unexplained under the other words. Then 2 and 3
   again (twice).
5. `publish.py`: an ayah that passes everything is published with its word times. A doubted ayah is published with
   its boundaries only (the app plays it whole, from its start) and listed in the review file with the reason.
   An ayah the recording does not have (`reciters.json` `"absent": {"13": [[15, 26]]}`) is left out of the text in
   step 1 and published with no time at all (`w[0]` null): the app says it is not in this recording and refuses a
   range across it (`audio.ts ayahSpan`) rather than play a recitation that skips ayat. A run of three ayat or more
   that the second model does not hear as their text is printed and listed as `suspect_runs`: that is how such a gap
   shows. After changing `absent` for a surah: `SURAHS=13 finish.sh SLUG 1 --redo`, then `publish.py`.
   A stretch of the file that is not one reading of the text goes under `"skip": {"2": [[3464730, 4401670]]}` (ms in
   the file, from a pause before one ayah to the pause before another): a passage the file has twice (al-Hadidi
   al-Baqara, two tape sides joined with 2:126–167 on both), a slip the reciter then read again (al-Hadidi 11:12–13 →
   Yunus 10:39–41 → 11:12 again), the voice around a hole of zeros whose cut ayat are `absent` (al-Nabulsi al-Ma'ida,
   seven holes). Every reader of the audio sees it as digital silence (`tlib.db`, `tlib.decode`, the emissions in
   `align.Surah`); the ayah before ends at its start, the one after begins at its end (`tlib.skip_bounds`). In the
   app's file this is a gap of minutes between two ayat, and `audio.ts` never plays across one (`SEAM_MS`, `seamIn`):
   one clip would replay or drop minutes. `test/reciter_words.ts` fails on a gap over 30 s with no skip under it.

`hear.py SLUG SURAH FROM_S TO_S` prints what the aligner hears in a stretch, `show.py SLUG SURAH` the verdicts,
`crosscheck.py SLUG SURAH… --repo` audits the words files already in the app (any reciter of `reciters.json`).

## Where the app cuts, and why a cut is a complete phrase

`client/src/live/audio.ts wordsSpan`: a clip starts at a word's onset less a lead (30–100 ms, never into the word
before) and ends at the next word's onset less its lead, or at the ayah's end. The units the app starts at are the
ayah and the jumla; both begin where the voice returns after a measured pause, and an ayah ends in the middle of the
pause after it. So a clip that starts at a jumla and ends at a jumla or an ayah end lies between two real silences
of the reciter. The fath stops at the next jumla start (`pausedCount`).
Two things the recording itself decides:
- **Joined ayat**: where the reciter does not stop between two ayat there is no silence to cut in. The boundary is
  put 40 ms before the next ayah's first letter; both ayat are listed under `joined` in the review file.
- **Repeated words**: after a breath a reciter may go back a few words (Benkirane does in about one ayah in seven).
  The words' times are those of the second utterance, the one that goes on, and the jumla starts at the restart; the
  first utterance stays at the end of the stretch before it. So a clip that ends just before the restart word holds
  the abandoned words too (the reciter's own stop), and the fath, which stops at the next jumla, stops there.

## Where a clip may end: the reciter's stops (2026-11-13)

No playback stops inside a jumla (owner 2026-11-13, after al-Kouchi's faths and ayat that stopped mid-phrase). In the
app (`audio.ts stopsAfter`) a clip ends only where the reciter stops: after an ayah's last word, unless he joins the
next ayah to it, or after a word that carries a waqf mark when the word after it begins a jumla. It ends in the middle
of his pause (at most 400 ms before the voice returns); a clip the app places itself starts at such a stop, up to
250 ms before the voice. A breath where the mushaf has no mark, a mark he reads through and a count of words end
nothing: the clip runs on. So three things in the words files carry it, and each is checked on the audio:

- `j` at the word after a waqf mark: he stops there. The pause is `[w − g, w]` of that word.
- **no 0 in `j`**: he joins the ayah to the one before (no pause between them): no clip ends or starts there.
- `e` / the next ayah's `w[0]`: inside his pause between two ayat.

A stop is a pause of at least 0.4 s. Under it the quiet may be a letter (the closure of a doubled consonant lasts up
to 440 ms: al-Kouchi 2:217 «تَتَفَكَّرُونَ»), and a cut needs silence on both sides.

```
export TIMINGS_WORK=~/hw/night/K1/work                        # on hifz-vm: db/ (loudness), lo/ (audio copies), heard/
python3 scripts/timings/stops.py SLUG [--mq] [--list 20]      # every cut of the app, judged on the level
python3 scripts/timings/stopfix.py SLUG [--write]             # marks (by "stopfix") that put every cut in his pause
~/.venvs/asr-eval/bin/python scripts/timings/clipstops.py SLUG OUT.json SURAH…   # every stretch heard alone (second model)
~/.venvs/asr-eval/bin/python scripts/timings/cliphold.py SLUG OUT*.json [--write]  # what it finds wrong: held, or its end moved
python3 scripts/timings/stopfix.py SLUG --write               # again: the held ayat changed the stretches
python3 scripts/timings/stops.py SLUG --review                # the record: review/<riwaya>/<slug>-stops.json
```

- `stops.py` mirrors `audio.ts` (same constants and functions, `test_timings.py` holds both to the same made ayah) and
  judges each cut on the loudness track: in a pause, the voice stopped ≥ 50 ms before, nothing left of the phrase
  before the next word. Its pauses tolerate the room's noise riding at the quiet level (`Level.pauses`), which
  `tlib.pauses` does not. `--review` writes the record that `test/playback_stops.ts` holds the repo's files to: the
  test fails when a words file changed since the audit, so **run it again on the VM after any change of timings**.
  A file that itself ends while the voice sounds is listed with `why: file` (al-Jazairi's 111 ends 1.2 s into its
  last word with no silence after it: the recording's own cut, the clip plays all there is); the test names the
  known ones, so a new one is seen.
- `stopfix.py` writes marks only (`overrides.py`): `end` (a boundary moved into his pause), word 0 `jumla: false` (an
  ayah joined to the one before), `start` + `end` of the words around a waqf (the pause's bounds: first timings put
  the word after its first syllable, «وَ|الصَّٰبِرِينَ»), `jumla: false` (no stop there), `jumla: true` (a stop the
  timings lack, only beyond doubt). It works from the aligner's entries + the listener's marks, never from its own
  marks: a run replaces them. What it cannot put in the silence becomes no stop, and is listed for a listen.
  The boundary of an ayah held without word times is looked for by its own word times (doubted, but all there is):
  between its last word and the next ayah's second, never before its last word (al-Jazairi 47:21: the pause before
  the last word was taken for the ayah's end when the search went 2.5 s back from the boundary).
- `clipstops.py` gives every stretch between two stops to the second model. It catches what the level cannot: a clip
  that holds words the reciter said and took up again (al-Kouchi 6:23: the timings had the ayah end after the next
  ayah's first seven words, abandoned and said again), or other words altogether (an ayah the first aligner
  misplaced). `cliphold.py` moves such an ayah's end before the abandoned words, or holds the ayat (review file,
  `why`): they play whole and the teacher whispers a fath in them, until a listener's `ok`.
- The second model writes the rest of a Hafs ayah from memory when a clip ends before it (a Warsh ayah end, a waqf):
  letters after the stretch's last word count only when they span 2 s or more.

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
constant bitrate and served with Range and CORS: `publish.py` prints what it found), run the steps, add the reciter
to `RECITERS` in `client/src/live/audio.ts` with `words` and no `read`, run `test/reciter_words.ts`.
A recording that exists only on YouTube ("yt": surah → video id; yt-dlp on the VM, never the laptop) is re-encoded
once per surah to `$TIMINGS_WORK/hosted/SLUG/NNN.mp3` (64 kbps mono, constant bitrate): those are the files the
timings are of, and they must be put on storage the app can fetch before the reciter is added to the app.
Tests of this folder: `python3 scripts/timings/test_timings.py` (the correction path, the comparison, the pauses);
`scripts/timings/listen_e2e.sh` drives the listening page in a headless Chrome on a copy of the files (on hifz-vm).

## What the aligner cannot know (found on Benkirane, 2026-11-10; each has a test)

- **A final vowel dropped at a stop** («الكافرينَ» → «الكافرينْ»): its token is put anywhere in the breath, so a
  word's end as aligned does not say the word ended before the breath (`tlib.last_sound`).
- **A hamza or a vowel at the start of a word**: its token is put anywhere between the word before and the word's
  next letter, in a madd or across a breath (`tlib.vowel_first`, `crosscheck.settle`).
- **Opening letters** come from `words_of` as one entry per letter name with the same word index: they are joined
  into one word (`align.Surah.one_per_word`), else the ayah's start was the last name's.
- **A word's score** says its letters were found, not that the audio under it is its own: an unfound repeat hides
  under a neighbour that scores well. Hence the second model, and `repair.unexplained`.
- **A gap in the published file**: Benkirane's al-Ra'd goes from 13:14 straight to the last words of 13:26 and ends in
  290 s of zeros. Aligned as complete, 30 of its 44 ayat were wrong (and held). Now `absent`; digital silence is always
  quiet (`tlib.rel_of`: where zeros fill the ±30 s window the local threshold was the silence itself).
- **A passage twice in the file, or a slip kept in it** (al-Hadidi 2 and 11, 2026-11-10): the walk squeezes the text
  over the extra audio (2:168–229 over about 100 ayat of recitation, all held, with wrong boundaries). Shown by
  `suspect_runs`; the second model's hearing in 20 s windows says what is there; then `"skip"`.
  One fault can hide another: once 2:126–167 was skipped, `suspect_runs` showed 2:226-285, a cut with no zeros (after
  2:226 «… واليوم الآخر» the file goes on with 2:229, so 2:226–228 are absent). Publish again after every skip.
- **Holes of zeros inside a file** (al-Nabulsi 5 from YouTube, 7 holes): `suspect_runs` caught two; the other five cut
  one or two ayat each. Scan every recording for zero runs over 1 s inside the file before trusting it.

## al-Kouchi: v2 swapped in where clearly better (2026-11-10)

The app's al-Kouchi word files (v1, the older route) were audited whole (`crosscheck.py laayoun-kouchi --repo`):
1541 of 6214 ayat flagged, mostly a jumla clip that starts after its first word is heard (a quiet ص/ف/closure taken for
a breath). The re-timing `laayoun-kouchi-v2` was audited the same way. Where v1 is flagged for a late or wrong onset
or pause, v2 has word times, the same audit flags nothing in v2, and v2 agrees with the second model at least as well,
v2's entry replaces v1's (840 ayat); the list, with v1's entry to put back, is
`scripts/timings/review/warsh/laayoun-kouchi-swap.json` (made by `kouchi_swap.py`, once, on the v1 files).
Ayah playback for al-Kouchi still uses mp3quran's ayah times (`read: 16`); the swap changes jumla and word clips only.
