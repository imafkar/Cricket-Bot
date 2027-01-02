# Multiplayer reliability audit

## Live request optimisation rerun

The full suite passed 156/156 after the Scout test was made to wait for queued lobby updates before inserting its synthetic match. The new tests cover dispatch timestamps, attachment-preserving interaction edits, expired or superseded edits and duplicate suppression. The 200-match human flow test verified all three fixes. The separate buried-control observation remains open.

- 10,000 engine matches (423,040 deliveries), 496,700 rule comparisons, 14 probes, 15 restart stages, 200 double-tapped tosses and 1,000 repeated games passed. No open lobbies remained in the cleanup check.
- Four 18-second randomized runs with seed 23 and 12 concurrent games per mode completed 397 matches, 179 reloads, 46 substitutions and 711 injected failures. No cancellations or invariant failures were reported.
- Standard and heavy 200-match runs were isolated from the tests and each other. See [performance comparison](PERFORMANCE.md) for request counts, timing and limitations.

## Second engine audit — human 11v11 flow

The original observations below describe the pre-fix run. Buried controls remain open. Three fixes apply to new turns.

- Captain, batting, bowling and catch windows start on successful delivery. If the displayed second changes, the bot silently edits the card without starting another timer or pinging again. The first estimate can remain visible until that edit lands.
- Reminders use a relative deadline. The scheduler checks the active turn and missing players again before dispatch. A lock during delivery triggers a silent correction or removal. Discord notifications already in flight cannot be recalled.
- After a second mutual catch timeout the bowler keeps the wicket. The fielding timeline keeps the assignment as an AFK dismissal with neither a catch nor a drop. Prior saved results are unchanged.

| Finding | Evidence | Recommended check after changes |
| --- | --- | --- |
| Buried controls | In systems/flow.js, noteChatter increments a counter but needs another card update. All 1,200 prompts remained buried after 22 chat events and 100 ms. A separate idle prompt stayed buried for three seconds. | Provide access while waiting. Budget and combine moves, preserve locks and timers and avoid repeat mentions. |
| Deadline mismatch | With 1.25 s delivery, the captain deadline was 1.26 s early. The player card was 1.38 s early including timestamp rounding. displayChoice and openPhase build timestamps before sending but start timers after delivery. | Preserve the full response window. Compare the first visible card, edits and reminders against the timer under slow sends and retries. |
| Stale reminders | A reminder delayed 1.2 s still named a player who had locked and said two seconds remained with 924 ms left. A visible reminder also kept the locked name while waiting for the opponent. | Recheck the phase, missing picks and time at dispatch. Update or retire stale reminders. |
| Fielding credit | After two mutual catch timeouts, timeUp passes a caught result with the absent fielder ID to applyBall. The batter was out and the absent fielder got one catch. | Preserve the dismissal and assignee in history. Decide whether to exclude absent fielders from catch credit and derived awards. |

### Verification after fixes

All 154 regression tests and 14 targeted probes passed. The 200-match text audit repeated 1,200 deliveries and 200 sixth-ball catches. Delayed captain, ball and catch prompts matched their server deadlines after correction. Mutual timeout produced one wicket and zero catches. Queued, visible and in-flight reminders were checked separately.

The separate 25-second simulated graphics run with 200 matches processed 571 deliveries and averaged 41.6 ordinary requests/s (previously 35.5). The correction can add an edit when delivery crosses a timestamp boundary. Tests overlapped other workloads, so the difference is indicative only. Forced closure delivered 800/800 images, with a 7.70 s median result, 10.00 s last result and no stale live images after cleanup.

### Original audit coverage

- 200 concurrent 20-over lobbies, 4,400 distinct human player IDs and 26,400 calls to the chat counter. Each played the first over and opened the second. All reached 14/1 with one catch, the original partner on strike and both captain prompts handled. Duplicate taps and stale batting inputs during catches did not add deliveries or picks.
- 15 restart stages plus channel loss, inactivity and unavailable attack checks passed. Randomized runs completed 94 chaos, 100 restart and 104 fault matches with 152 checkpoint reloads, 710 injected faults, 58 substitutions and no reported invariant failures or cancellations. These used mixed sizes and scenarios.
- All 152 regression tests passed. A separate rate-limited 200-match simulation with graphics played 658 deliveries in the 25-second measurement window. Forced closure delivered 800/800 images, median result 7.55 s and last result 9.87 s, with no fallback or remaining live images. Local runs overlapped.
- These were scripted interactions. No actual Discord pings, viewport scrolling, gateway reconnects or mobile clients were exercised. Restart tests reload saved state. Inactivity represents missing inputs. See [reproduction instructions](TESTING.md).

## Role and catch follow-up

- 151 tests passed, including the double-tap catch race, server-scoped role choices, a saved SQLite timeline and existing WebP pixel and PNG fallback tests. The race harness now waits for the prior highlight to finish before forcing a fresh turn.
- 10,000 engine matches, 496,700 rule checks, 14 regression probes, 15 restart stages, 200 double-tapped tosses and 1,000 repeated matches passed.
- Four short randomized runs with seed 12, 24 seconds and 16 simultaneous games per mode finished 524 games with 164 checkpoint reloads and 925 injected failures. The harness reported zero cancellations or invariant issues.
- A separate 200-match drop test found exactly one alert and one three-run delivery per channel. The channel reuse test covered 398 games with zero missing or duplicate results and zero remaining live images. See [performance results](PERFORMANCE.md).
- The simulator exercises the bot payloads. Discord mobile presentation, notification delivery and actual application emoji installation still need the private-server checks.

## Follow-up to 7326553

The ten reported faults have fixes and regression checks. No renderer, graphics assets, scoring rules, quotas or match durations changed. One additional restriction affects bowler selection as described below. All runs used simulated Discord.

| Original issue | Fix and regression coverage |
|---|---|
| 1. Break during upload | Each phase has a token. Late uploads cannot arm a second ball or catch deadline after resume. |
| 2. Cup cooldown | Report the failed start and release the lobby. The same pairing can retry via `-cup next`. |
| 3. Duel rematch | Keep the new host on side A with their team details so the challenger seat can be refilled. |
| 4. Toss storage failure | Restore the prior stage on failed call or decision saves, rearm the timer and prompt a retry. Bots retry automatically. |
| 5. Super Over storage failure | Reuse normal start recovery. A failed start save pauses play so `-live` can resume it. |
| 6. Substitution during wicket upload | Remap the pending batter task before opening the captain menu. |
| 7. Deleted lobby | Reject late toss starts and remove an in-flight toss card if its lobby closes. |
| 8. Autopilot deputy | Skip the second human deadline when the deputy is automated. |
| 9. Quick toss timeout | Offer a working Toss retry without enabling roster changes. |
| 10. Final panel error | Log the failed innings panel and continue sending the saved result and award. The missing panel itself is not reconstructed. |

### Additional rotation finding

In a 6v6, 18-over replay the captain could exhaust the alternatives by over 16 and leave only the previous bowler. The bot now omits a pick only when that pick prevents completion and another legal rotation exists. The check covers advance picks and automatic selections. An independent exhaustive test compares choices against possible schedules for three bowlers. See [RULES.md](RULES.md) for exceptions.

### The 49 image mismatches

The old check grouped sends by arrival time. A late live strip or innings break could then count against a different expected closing sequence. The original run did not record enough information to prove the final state of each message.

The controlled replay held 47 live strips and two innings breaks until forced closure. Those two breaks each delivered batting and bowling images. Both chases were empty, so each needed only a result and award at closure. The other 198 games needed four images each. All **796 of 796** expected closing images arrived, with 200 results, 200 awards, no text fallback and zero live strips left after cleanup.

The audit now tags forfeit sends by origin, compares ordered filenames per channel and reports overlapping sends separately. It still fails on duplicate results, unexpected innings pairs or leftover live strips. The channel-reuse test also models interaction edits that convert live cards into permanent over recaps.

### Verification

| Check | Follow-up result |
|---|---|
| Regression suite | 146 passed, including 14 isolated probes, WebP pixel equality and PNG fallback |
| Engine stress | 10,000 games, 423,040 balls, 45,450 wickets |
| Rules | 496,700 checks, zero mismatches |
| Restarts and AFK | 15 restart stages plus deleted channel, all players idle and unavailable attack passed |
| Concurrent double-tapped tosses | 200 decided, zero duplicates or lost cards. Guild and season checks passed |
| Memory | 1,000 games in 40 channels, 40 latest finishes retained, zero open. Sampled heap 18.9–21.3 MB |
| Limited simultaneous closes | 794/794 images with three empty innings, 800/800 with all innings under way |
| 200 active for ten minutes | 15,188 balls, 35.6 ordinary requests/s, 569 MB peak sampled RSS, 800/800 closing images |
| 200 slots with one-over games | 200 replacements in 120 seconds. 400 games including forced closure, zero missing or duplicate result sets. 212 converted over recaps, zero live strips left |

The ten-minute run began after the ten fixes but before the rotation safeguard and final simulator refinements. Shorter follow-ups exercised the updated build. Some runs shared CPU with other tests. Treat times as observations on this machine. No games finished naturally in the ten-minute run, which is why the shorter channel-reuse check matters.

Seven randomized runs recorded **2,181 completed games**, 142,736 actions, 1,188 checkpoint reloads and 3,979 injected failures with no reported invariant violations. Separately, 108 attempts reached the harness's 25-second cap and six expired after the deliberately shortened 1.5-second pause timeout. These are not completed games. The harness checks the cancelled state at release and fails on unexplained disappearances.

| Mode | Seed / seconds / parallel games |
|---|---|
| Play and chaos | 2 / 75 / 72 each |
| Restart | 2 / 75 / 72, 3 / 60 / 48, 4 / 50 / 45 |
| Fault | 5 / 55 / 42 and 6 / 48 / 32 |

See [PERFORMANCE.md](PERFORMANCE.md) for standard and mixed burst results.

### Repeat the checks

```sh
npm test
node tests/stress.js
node tests/audit/probe.js
node tests/audit/rules.js
node tests/audit/stages.js
node tests/audit/tosses.js
node --expose-gc tests/audit/leak.js
node tests/audit/fuzz.js . 2 75 72 chaos
node tests/performance.js 200 --matches --audit --limited
node tests/performance.js 200 --matches --audit --played --limited
node tests/performance.js 200 --matches --overlap --limited
node tests/performance.js 200 120 --matches --turnover --limited
node tests/performance.js 200 600 --matches --limited
node tests/performance.js 200 25 --matches
node tests/performance.js 200 --matches --burst --limited --mixed
```

Fuzz arguments are repository, seed, seconds, parallel games and mode. Repeat with `play`, `restart` and `fault`. Real timer interleavings vary. The focused probes run in the normal suite. Longer standalone scripts return a failing status on detected violations. The audit scripts use in-memory test data and the performance harness uses temporary storage.

Before launch, check actual Discord rate limits, attachment edits and deletion, captain pings, mobile controls and host storage recovery in a private server. See [TESTING.md](TESTING.md).

---

## Historical report before fixes

The findings, proposed fixes and line references below describe the original snapshot only.

31 December 2026, commit 7326553, Node 22.19.0 on Windows 11. No bot code was changed.

### Verdict

Fix issues 1 to 5 before a public launch. Scoring, rules, restarts and saved results held up under every test. The faults found are in rare timing windows, two duel and cup paths, and recovery from a storage error.

All testing used a simulated Discord. Real rate limits, notifications and mobile clients still need a check on a private server.

### Issues

Each issue has a repeatable check in `tests/audit/probe.js`.

#### 🔴 Critical

**1. A turn can close early after a break and quick resume**
- **What happens:** If a captain uses `-break` while a new card is still sending, and someone types `-live` before that card arrives, two pick timers run. The older one can close the turn, or the catch that follows it, too soon. In the test, a catch closed 436 ms early in a 500 ms window and the batter was given out.
- **Likelihood:** Low. The gap is only as long as Discord takes to deliver a card, so it widens under load.
- **Cause:** `openPhase` sets a timer without clearing the earlier one (`systems/flow.js:314` and `:316`).
- **Fix:** Clear both timers immediately before setting them.

#### 🟠 High

**2. A cup fixture never starts if a player is on an AFK cooldown**
- **What happens:** After the toss, the lobby says "Starting match" and stays there. Nobody is told about the cooldown, and `-s` leads to "Setup is closed".
- **Way out today:** `-yeet`, or wait for the 15-minute lobby expiry. The fixture is blocked again until the cooldown ends.
- **Cause:** `decideToss` discards the error from `begin` (`systems/setup.js:124`).
- **Fix:** Post the reason and close the fixture so that `-cup next` can retry it.

**3. A duel rematch can become impossible to join**
- **What happens:** The challenger opens the rematch and the original host leaves. Nobody can then join; everyone sees "A duel needs two different players".
- **Cause:** The leave and join code assumes the host is always on Team A (`systems/actions.js:47` and `:64`).
- **Fix:** Put the rematch host on Team A, or clear and refill whichever side is empty.

**4. One storage error during the toss leaves it stuck**
- **What happens:** If a save fails as the captain calls, the card still shows Heads and Tails, but they no longer work and `-toss` says the toss is already happening. In a quick match, a failed save on the bat or bowl choice means the match never starts.
- **Way out today:** `-yeet`, or wait for the lobby expiry.
- **Cause:** The toss timer is cleared and the stage changed before an unprotected save (`systems/setup.js:111` and `:122`).
- **Fix:** Undo the change if the save fails, so the captain can tap again.

**5. One storage error as a Super Over starts freezes it**
- **What happens:** The match is marked live with no ball, menu or timer. Resume says it isn't paused.
- **Cause:** An unprotected save in `startSuperOver` (`systems/flow.js:820`). A normal start already handles this at `:796`.
- **Fix:** Use the same pause-and-resume handling.

#### 🟡 Medium

**6. The captain's batter menu refuses valid players after a substitution**
- **What happens:** A wicket falls, and the incoming batter is substituted while the wicket card is posting. The captain's menu then lists the replaced player, and choosing anyone else says "That player isn't available". Play continues with the substitute when the timer ends.
- **Cause:** The menu is built from a player ID saved before the substitution (`systems/flow.js:520`).
- **Fix:** Update the pending choices when a substitution is applied, as `systems/substitutions.js:60` does for open menus.

#### 🟢 Low

**7. Deleting a lobby as someone taps Toss** posts a toss card with dead buttons (`systems/setup.js:88`).

**8. A deputy on autopilot** who inherits a missed captain choice holds play for another 20 seconds instead of choosing at once (`systems/flow.js:214`).

**9. A quick match has no Toss button after a toss timeout.** The message correctly says to use `-toss`, but the lobby card offers nothing to tap (`utils/views.js:112`).

**10. An error while building the final innings card** stops the result card from posting (`systems/flow.js:937`). The result is already saved. This was forced in the test, and no natural trigger was found.

### Test results

| Test | Target | Done | Result |
|---|---|---|---|
| Existing regression tests | 144 | 144 | All pass |
| Complete matches, engine only | 10,000 | 10,000 | Totals and winners all correct |
| Complete matches through commands and buttons | – | 6,814 | No wrong, duplicate or missing results |
| Randomized player interactions | 100,000 | 624,874 | Issue 6 only |
| Rule combinations checked against RULES.md | – | 496,699 | No mismatches |
| Simultaneous tosses, every tap doubled | 200 | 200 | No duplicates, none lost |
| Simultaneous match endings | 200 | 200 | Every image delivered |
| Restart and recovery | 1,000 | 1,641 | No lost balls, picks or catches |
| Injected send, edit and save failures | 1,000 | 17,935 | Issues 4 and 5 confirmed separately |
| Sustained load, 200 matches | 10–15 min | 10 min, 14,702 balls | Stayed responsive; see the note below |
| Memory over repeated matches in the same channels | – | 1,000 | Flat at 19–21 MB |

The 10,000-match target was met by the engine-only run. The matches through commands and buttons came to 6,814.

To confirm that the random tests can find faults, three bugs were planted in separate copies: a lost save, a wrong wicket count and a freeze. All three were caught.

**Speed when 200 matches end together:** with requests limited to 50 a second, results took 11.8 seconds at the median and 19.4 seconds at worst. Nothing was lost, but players will notice the wait.

**Sustained load:** the bot used about 70% of one CPU core and made 34.6 rate-limited requests a second. Peak memory was 558 MB. JavaScript memory rose from 24 to 29 MB while the 200 long matches were in progress. None finished during the 10 minutes, so the separate 1,000-match run is the check for leaks between matches.

The closing check in `tests/performance.js` then exited with an error, reporting 49 mismatches. All 200 result cards and all 200 player cards arrived, and no text fallbacks were used. The mismatches were extra images: 47 live cards, plus innings cards in two matches forfeited before the chase began. The likely cause is that matches were forfeited while those cards were already sending. The script counts messages sent, so it does not show whether the extra live cards were then removed.

### Coverage of the plan

| Area | Finding |
|---|---|
| Double taps, simultaneous picks, old buttons | No ball was scored twice or against the wrong delivery |
| Wicket on the sixth or final ball, winning run on the last ball | Correct |
| Protection at 29, 30, 44 and 45, repeat penalties, zero limits, hat-tricks, dropped catches | Match RULES.md |
| Bowling quotas and consecutive overs, 4 to 11 a side and 1 to 20 overs | No breaches and no dead ends |
| Restart at 15 different stages, including catches and failed saves | All resumed and finished |
| Everyone AFK, whole bowling attack missing, deleted channel | Pauses, forfeits and frees the slot as designed |
| Practice, season and cross-server separation | Correct |
| Scout showing unplayed numbers | Not possible in the code; existing tests cover it |
| Missing permissions, WebP to PNG fallback | Covered by the existing tests, not extended here |

### Not tested

- Real Discord delivery, rate limits, pings and mobile layout.
- A hosting provider's disk filling up or the machine losing power. Storage failures were simulated.
