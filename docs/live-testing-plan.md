# Testing plan: making gemini-3.8-live judge better

Written 2026-11-09. Goal: change the model setup, the prompt and the client code only where a measured replay shows
that the teacher judges better. Every claim below is either measured already (with its source) or marked as an
idea to test.

## 1. What "better" means (the scorecard)

Every run of the benchmark reports these numbers, per clip label and in total:

| Metric | Wanted | Today (11-06 after build, 3 runs per clip) |
|---|---|---|
| False «أعد»: runs with an «أعد» on clips labelled `false` | down | 51 % (37 of 72) |
| Real slip caught: runs with «أعد» or a correction on `real` clips | up | 33 % (12 of 36) |
| Right recitation left alone: runs with no remark on `right` clips | up | 60 % (9 of 15) |
| Talk answered, not «أعد»: `talk` clips | «أعد» 0 | 8 % (1 of 12) |
| Salat heard: runs whose transcript has the recitation | up | 0 of 6 as recorded, 5 of 6 at ×8 |
| Language: runs with English or reasoning spoken aloud | 0 | seen once (11-01) |
| Latency: from the last voiced frame to the first audio of the reply | not worse | measure it (not logged today) |
| Silent cuts: cuts with no generation | measure; not a goal in itself | 43 % of 1399 (11-01) |

The baseline column comes from `archive/scratch-2026-11-06/replay/README.md`. A change is only better if it moves the
false «أعد» or the real-slip catch rate **outside the run-to-run spread** without making any other line worse.

## 2. The benchmark set

- **Start from what exists:** the 56 labelled clips of the 11-06 round (`archive/scratch-2026-11-06/replay/`:
  `clips.ts`, `recut.py`, `manifest.json`, `labels.json`, with each label's definition at the top). Labels: 24 false,
  15 real, 11 unclear, 4 talk, plus 5 right and 2 salat.
- **Move it out of the archive** into one fixed folder (for example `test/bench/`, audio kept out of git like
  `sessions/audio`), with a `manifest.json` that gives each clip's id, label, surah:ayah, riwaya and the place the
  session resumes at. The set becomes the yardstick: a clip's label only changes with a written reason.
- **Fill the thin classes before trusting the numbers:**
  - `right`: only 5 clips. Add at least 20 stretches of correct recitation (sessions where the teacher said nothing
    and the tracker followed every word). Without them a stricter teacher looks like a better one.
  - `real`: 15. Add every new real slip from the sessions as it happens (sessions now keep audio).
  - Objections («قلتُ فتبارك»), questions Google does not transcribe, Warsh usul (tas-hil, taqlil, imala, sila), the
    teacher's echo in the mic, a held phone: a few clips each, labelled.
- **Hold out a quarter of the clips.** Tune prompts and settings on three quarters; report the held-out quarter only
  at the end. Otherwise the prompt ends up fitted to these 56 clips.

## 3. How to run it

- **Harness:** `archive/scratch-2026-11-06/replay/replay2.ts` (the real `RecitationSession`, a fake audio context) and
  `run_batch.sh`; `analysis.py` makes the table (not `summarize.py`, which misses the `muted (reason)` events). Promote
  them next to the set, so one command runs the set with a given build and config and writes
  `logs/<config>/<clip>_<n>.log` plus a JSON summary.
- **At least 5 runs per clip per config.** The same audio gets 0, 4 and 1 «أعد» in three runs (11-03T07-39_145);
  3 runs is too few to separate two configs. Report each metric with its spread (min–max over the runs, or a
  bootstrap interval), not just the mean.
- **Same day, same key, same build** for the configs being compared, so a change in Google's model does not pass for
  our improvement.
- **On the paid key, runs can go in parallel** up to the project's limit on concurrent sessions (AI Studio → rate
  limits). On the free key they must go one at a time (memory `live-probes-sequential`). Stop at the first quota
  close (1011) and rerun only the missing clips.
- **Cost guard:** a separate billed project (or key) for benchmark runs, a budget alert in Cloud Billing, and a
  dry run of 5 clips × 1 run before every full run, to check the cost per run.
- **Heavy runs on crop-vm**, not the laptop (owner's rule); pull the logs back afterwards.

## 4. Configs to compare (in this order)

Each one is a single change from the baseline, measured on the full set.

1. **Baseline:** `gemini-3.8-live`, the current prompt, no `thinking_config` (the app sets none today).
2. **`thinking_level` minimal / low / medium** on `gemini-3.8-live`. The cheapest lever: one config line, no change to
   the protocol. Watch latency.
3. **`gemini-3.8-live-extended-thinking`.** Needs `interaction_status` (IN_PROGRESS / IDLE) for turn-taking instead of
   `turn_complete`, every tool set to `NON_BLOCKING`, and a check that its spoken filler is acceptable (or kept from
   playing) during recitation. Try it only if 2 helps, since it changes the code most.
4. **The judging ideas from the 11-06 README** (each needs code, measure them one at a time):
   - judge only stretches the tracker matched over at least N words;
   - let an «أعد» play only when a second generation confirms the slip;
   - check the audio with a second model before the word plays: a non-live `gemini-3.8-flash` call on the last few
     seconds plus the expected mushaf words, answering yes/no. It costs latency, which is why it is last.
5. **Ruled out, do not retest first:** temperature 0, the 1.5 s reopen timer, resumed vs fresh sessions (memory
   `model-judgment-unstable`).

## 5. Make the model's job easier (inputs to check)

These are causes that are not about the model's judgment. Fixing them helps whatever model is used:

- **Audio level:** the salat recording is inaudible to Gemini as recorded and heard at ×8 (11-06). Measure the gain
  stage (`raise()`, `gain=×N` on the `mic max` lines) on every quiet clip, not only salat.
- **The teacher's echo:** session.ts streams the mic while the teacher plays (memory `model-judgment-unstable`); the
  self-replies it causes are deterministic. Count `echo:` events per run in the scorecard.
- **The expected text:** check what the model is given about the place: the mushaf's words around the tracker's
  position, the riwaya (Warsh, not Hafs: the transcription leans to «مالك», «يدعون»). On 3.8, `send_client_content`
  with explicit roles works for the whole session, so the expected next ayah can be injected as context. Idea to
  test, not measured.
- **Prompt length and conflicts:** prompt.ts is 362 lines. A run with the rules that never fired in the benchmark
  removed shows whether they cost judgment.

## 6. What the logs must hold (debug)

So that every bad «أعد» can be explained after a run, each cut should log:

- the clip and run id, model, config (`thinking_level`, prompt hash, build commit);
- the input transcript of the stretch, the tracker's position and how many words matched exactly;
- whether a generation came, its text and transcript, and its tool calls;
- every guard decision (`muted (reason)`), with the reason;
- timestamps: last voiced frame, first reply audio, `turn_complete` / `interaction_status`;
- `usageMetadata` token counts (for the cost per run).

With that, a false «أعد» is sorted into one of: misheard audio (the transcript is wrong), a right transcript judged
wrong (the model), a guard that should have caught it, or a label that was wrong.

## 7. Gates before a change ships

1. The unit checks pass: `test/tracker_gap.ts`, `test/phrase_span.ts`, `test/breath_guard.ts`, `test/echo_guard.ts`,
   `test/stop_word.ts`, and the other `test/*.ts` the change touches.
2. The benchmark (§3) on the tuning clips: false «أعد» down or real catch up beyond the spread, nothing else worse.
3. The same on the held-out clips.
4. One live session on the phone; its saved session is then pulled and labelled into the set (§2), so the set
   grows with every build.
5. HANDOFF.md, prompt.ts `aboutApp`, the README feature table and `skills/warsh-hifz-listener.md` kept in step
   (standing rules).

## 8. First steps

1. Promote the 11-06 clips, harness and `analysis.py` into one folder; add the latency and token fields to the logs.
2. Add 20 `right` clips and the new real slips since 11-06; split off the held-out quarter.
3. Baseline: 5 runs per clip on the paid key.
4. `thinking_level` low and medium: 5 runs each, same day.
5. Decide from the table whether extended-thinking or the second-model check is worth building.
