# Mid Wicket 3.4.0 verification

Run **node --test tests/season.test.js tests/profile-pages.test.js tests/pressure.test.js** to check signed scoring, pressure, role changes, eligibility, ties, season isolation, the SQLite upgrade and all 15 dropdown categories. Use **node tests/penalty-250k.js** for the separate synthetic experiment.

## Capacity and request scheduling

Run `node --test tests/capacity.test.js` for the 201st match, concurrent Resume taps, reserved reconnect breaks, overflow recovery, rolling message budget and live priority. Repeat the short 200-match and mixed burst commands below with the production message scheduler enabled. Only the simulated transport is used. The Discord client REST guard requires a live smoke test.

## Simultaneous finishes

Use the same host and worker settings for both runs. Run `node tests/performance.js 200 25 --matches`, then `node tests/performance.js 200 --matches --burst --limited --mixed` separately from the test suite. Compare median, p95 and last delivery. Last result is measured at the simulated receiver. Cleanup includes outstanding deletes and is timed independently. The audit checks per-channel attachment order across messages, whether files travel together or separately.

On a private Discord server, temporarily set CLOSING_BURST to 1. Check the final over after a button tap, the result and award, the private analysis view and the Score and Stats controls. Check a tied finish for the Super Over button. Restore the default of 12 afterwards.

## Performance checks

Run from the project root. Use the default graphics settings and leave generated images enabled. The harness uses temporary SQLite files, simulated channels, synthetic players and local avatar data.

| Command | What it checks |
|---|---|
| `node --test tests/load.test.js tests/speed.test.js` | Worker recovery, priorities, shared renders, interaction acknowledgement, upload recovery, permissions, decoded pixel equality including all 15 portrait pages |
| `npm run performance:history` | Query plans and equal results before and after indexing 50,000 synthetic matches |
| `node tests/performance.js 200 25` | Image timings, 25 seconds of active matches and simultaneous forfeits |
| `node tests/performance.js 50 15 --matches` | Skip image timings. Repeat for 10, 50, 100, 300 and 500. The harness alone raises the match cap. |
| `node tests/performance.js 200 --matches --audit` | Force three zero-ball innings and verify all 794 expected files by match. Add `--played` for the 800-file control. |
| `npm run performance:burst` | Pre-play 119 balls each innings, then submit a wicket at 19.6, advance the innings and finish all chases on the last ball |
| `node tests/performance.js 200 --matches --burst --mixed --limited` | Repeat with 100 profiles and 100 leaderboards each phase, pacing ordinary requests at 50/s |
| `npm run performance:soak` | One hour at 200 match slots, replacing finished games and sampling memory every second |

Check the full suite again after changing timing, even if individual files pass. On the live test server open **-performance** by DM as the owner, switch to **Details**, refresh both views and check that a second account cannot see them. See [measurements and limitations](PERFORMANCE.md).

## Match rules

Run `node --test tests/rules.test.js` for role boundaries, repeat resets, drops, zero and power budgets, substitute consent, personal figures, cooldowns, reconnects and saved emergency bowling. Use `node --test tests/*.test.js` for the complete suite and `node tests/stress.js` for 10,000 seeded engine matches. Historical trial reports describe separate models.

On a private test server, try a third repeated matched six, inspect History as the fielder, invite a reserve during a ball, then restart during a reconnect break. Check that the incoming human has the remaining quota and both players keep their own figures.

Node 24.24.0 on Linux x64 passed the full automated suite using the simulated Discord channel. A fresh ZIP extraction with npm ci --include=optional reproduced all seven sample PNGs byte for byte. The three targeted checks covered long names, all dismissal graphics and a failed renderer with a local thumbnail or explicit text mode. The stress run completed 10,000 games, 415,948 deliveries and 40,365 wickets.

Live Discord delivery and mobile client behaviour still need verification on a server.

The tests check the ball silhouettes and ink at 18 pixels, ignore old emoji sets and exercise both captain entry points, rejection of ordinary players and wrong-side toss answers, the six-ball boundary, native emoji detection, colour fallbacks, wicket images, private picks, the 3–2–1 countdown, stale clicks, restart during a countdown, catch and captain ordering, attachment reuse, cancellation and the final delivery. They use real timers and a simulated Discord channel. The long-running match simulations disable the countdown to keep games fast.

To verify the presentation on a live test server, start a two-player duel and let the visiting captain use **-toss**. Confirm that the first pick stays private, the second player sees the prompt and the next turn opens only after the countdown. In a classic game check a catch, the last ball of an over and the first delivery of the following over. Check both mobile and desktop, with and without Attach Files.

## Previous v3.0 baseline

## Release checks

The tests ran on Linux x64 with real SQLite and Canvas dependencies. Discord interactions used the local simulator in tests/fake-discord.js. No real server, bot credentials or production database were used.

| Check | Observed result |
|---|---|
| Clean archive extraction, npm ci and full suite on Node 22.14.0 | 39 passed, zero failures or skips |
| Full suite on Node 24.24.0 | 39 passed, zero failures or skips |
| Deterministic game-engine stress run | 10,000 finished games, 415,948 deliveries, 40,365 wickets |
| Original v2 database module with synthetic tied result and live lobby | Snapshot created, winner and player outcomes repaired, lobby retained |
| CLI startup with no token | Clear setup error, exit code 1, no Discord login |
| CRICKET_TEXT_ONLY=1 | Both innings, player figures and analysis rendered as text |
| Sample graphics | Result, innings, player figures, award and profile PNGs generated and visually reviewed |

## What the tests check

The 39 tests include 22 original scenarios, 13 additional game and database cases, and four permission and fallback cases. The original restart expectation now checks that unfinished captain selections survive. The fixture that deliberately starts a different delivery explicitly clears any old choice. The suite uses temporary SQLite files and exits normally without forcing the test runner to quit.

- The simulated Discord suite includes 64 full automated team matches, rosters from 4 to 11 a side, matches up to 20 overs, role constraints, message limits, duplicate taps, closed DMs, timeouts, rematches, scorecard navigation and server separation.
- Additional cases cover the last-ball wicket, a catch across two database reopenings, partially answered captain choices, repeated delivery failures, concurrent DMs, stale buttons, a tie-break with rank and profile checks, persistent cup semifinals and final, chase and sprint modes, lineup plans, a failed database transaction and Expert final-ball decisions.
- Permission tests exercise thread-specific send permissions, missing attachment access, no embed permission and maximum-size player names.
- Seed 20261229 drives 4,000 classic matches, 2,000 duels, 2,000 standalone Super Overs and 2,000 chases. The simulation uses four difficulties. It checks valid picks, batting and bowling sums, wickets, deliveries, run-chart totals, innings termination and the winner. The run produced 4,911 wins for A, 4,861 wins for B and 228 ties. This workload runs directly against the engine. It does not measure Discord API throughput.

## Reproduce locally

From the extracted Cricketbot directory, use Node 22.13+ with optional dependencies enabled.

```sh
npm ci
npm test
npm run stress
npm run samples
```

The last command rewrites the sample PNGs. Keep generated graphics enabled for the image assertions in the main suite. Use the supplied npm configuration during installation.

## Live smoke test before public rollout

These checks need a real Discord test server and were not run against the user's account.

1. Run one instance with a private token. In a test channel confirm **-ping**, **-help** and **-quick** respond. Verify mobile layout and read the private pick confirmation from two accounts.
2. Use **-duel**, join from the second account, complete the toss and play to a result. Reopen the scorecard and compare both profiles and the history entry.
3. In a classic lobby turn on **-dm**, try a catch and restart during the choice. Confirm the same fielder is requested and the first pick remains locked. Check that expired controls cannot affect the next match.
4. In a channel without Attach Files verify text scorecards, then restore the permission and open the WebP and CSV, then verify the PNG override. Check actual Discord rate limits, notifications, avatar loading and optional remote animations.
5. On the intended host confirm that a restart retains the SQLite file and a snapshot can be recovered in a separate directory. Record any host-specific warnings before rolling out.

## Mobile setup checks

Run `node --test tests/preparation.test.js tests/toss.test.js tests/innings.test.js`. On mobile, complete an early toss, fill to 11, edit a role group, move an opener and select an opening bowler. Have the host open the confirmation, switch a player and verify the stale confirmation fails. Confirm a fresh review. Check the keypad with large text, the private catch history, the shared innings tabs and attachment fallback.

**npm run performance** times every graphic, then plays 200 all-human 11v11 matches against a pretend Discord and ends them together. It takes about a minute. Pass a match count and seconds to change it, for example **node tests/performance.js 50 20**. It counts Discord requests but cannot measure real delivery or rate limits.

## Multiplayer audit

`npm test` includes the isolated regression probes and a small exhaustive bowling rotation comparison. Run the other checks in [AUDIT.md](AUDIT.md) separately. Treat a nonzero exit as a failure. Check fuzz cancellation reasons separately from completed matches.

```sh
node tests/performance.js 200 --matches --overlap --limited
node tests/performance.js 200 120 --matches --turnover --limited
node tests/performance.js 200 600 --matches --limited
```

Overlap holds 47 live sends and two innings breaks across the forfeit boundary. Turnover uses one-over games with replacement lobbies and checks for a result and award per game. The ten-minute test uses regular 20-over matches. All use a temporary SQLite database and simulated Discord. Keep real Discord verification separate.

## Role and catch coverage

Run `node --test tests/preferences.test.js tests/signature.test.js tests/preparation.test.js` for claims, server isolation, automatic promotion, captain locks, role changes, jersey controls, saved event retrieval and paging. The race test in `tests/bot.test.js` checks for one recorded chance per resolved ball. The channel cleanup check allows exactly one extra alert per drop.

Run `node tests/performance.js 200 --matches --drops --limited` to put 200 active 11v11 matches at the catch choice on a matched six. The simulated striker chooses 1 and the assigned bowler as fielder chooses 2. Verify one alert, one recorded drop, one ball and three runs in every channel before simultaneous closure. This measures time until the last next-ball state, including countdown and the simulated transport. It does not measure client display latency.

For mobile, notifications, permissions and host recovery use [the private server checklist](DISCORD-CHECKLIST.md).
