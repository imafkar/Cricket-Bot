# Performance

## Three isolated rounds with 200 matches

Each round ran 200 simultaneous 11v11 matches across all five designs, then a separate 200-match heavy scenario. The pre-change code ran first from a frozen copy. Each job used a fresh process with real rendering workers, temporary SQLite storage, 80 ms simulated transport, a 42/s ordinary scheduler and a 50/s mock ordinary request limit. No other benchmark or test suite ran concurrently. See [reproduction steps](TESTING.md#repeating-the-200-match-comparison).

### Normal play and synchronized forfeits

The 25-second sample follows launch and an eight-second warm-up. The harness then stops making picks and forces all games to close. The seeds control synthetic input streams per channel. Scheduling, game randomness and which turns fit into the sample can vary. Ordinary rates count sends, edits and deletes. They exclude interaction calls and avatar fetches. Tap edits count live board updates through interaction webhooks.

| Run | Balls | Ordinary/s | Per ball | Send / edit / delete | Tap edits | Clock edits on budget | Recaps reused | Mbps | CPU % of one core | Loop p99 ms | RSS MiB | Median / last result s | Cleanup s |
|---|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|---:|
| before 101 | 598 | 40.9 | 1.71 | 537 / 451 / 35 | 1066 | 36 | 0 | 20.5 | 47 | 25.6 | 399 | 7.06 / 9.39 | 12.83 |
| before 202 | 684 | 29.1 | 1.06 | 638 / 90 / 0 | 2938 | 52 | 0 | 23.7 | 59 | 26.8 | 381 | 6.96 / 9.28 | 11.85 |
| before 303 | 693 | 39 | 1.41 | 673 / 284 / 19 | 1891 | 100 | 0 | 25 | 56 | 27.3 | 385 | 6.94 / 9.26 | 11.97 |
| after 101 | 661 | 26.9 | 1.02 | 643 / 25 / 4 | 2881 | 16 | 28 | 25.7 | 59 | 25.7 | 388 | 7.21 / 9.52 | 12.00 |
| after 202 | 685 | 25 | 0.91 | 600 / 24 / 1 | 3026 | 24 | 35 | 25.1 | 57 | 26.1 | 437 | 6.87 / 9.19 | 11.85 |
| after 303 | 688 | 24 | 0.87 | 575 / 24 / 0 | 3100 | 24 | 26 | 23.9 | 56 | 27.2 | 406 | 6.86 / 9.17 | 11.71 |

Across the three runs, median ordinary traffic moved from 39 to 25 requests/s and from 1.41 to 0.91 per ball. Median CPU went from 56% to 57% of one core, upload from 23.7 to 25.1 Mbps and peak play RSS from 385 to 406 MiB. The median last result moved from 9.28 to 9.19 seconds. Lower ordinary traffic can coincide with more interaction edits and uploads.

### Heavy last-ball bursts

Each phase adds 100 profile and 100 leaderboard requests. The first ends the innings with a wicket, the second ends the chase. These scripted inputs bypass tap tokens. Times in seconds start again for each phase. All work includes browsing and tracked cleanup. Queue p95 is the scheduler's rolling sample in milliseconds.

| Run | Innings median / p95 / last | All work | Result median / p95 / last | All work | Queue p95 ms |
|---|---|---:|---|---:|---:|
| before 101 | 12.98 / 18.04 / 18.58 | 21.29 | 11.65 / 14.39 / 15.01 | 19.51 | 6981 |
| before 202 | 12.84 / 17.82 / 18.32 | 20.97 | 11.96 / 15.31 / 19.53 | 19.97 | 7361 |
| before 303 | 12.64 / 17.69 / 18.23 | 20.82 | 12.12 / 15.50 / 19.69 | 20.09 | 7547 |
| after 101 | 12.14 / 16.71 / 17.33 | 20.76 | 13.22 / 15.82 / 16.14 | 21.99 | 6187 |
| after 202 | 12.06 / 16.64 / 17.16 | 20.68 | 10.76 / 13.35 / 13.66 | 19.55 | 6006 |
| after 303 | 12.09 / 17.14 / 17.92 | 21.54 | 10.74 / 13.32 / 13.58 | 19.49 | 6048 |

The median last innings panel moved from 18.32 to 17.33 s. The median last result moved from 19.53 to 13.66 s. Median completion of the entire final phase moved from 19.97 to 19.55 s. The renderer gives closing jobs more turns, so some browsing requests can take longer. These local samples cannot establish production delivery times.

Across equal 75-second samples, ordinary requests fell from 2,727 to 1,896 (30.5% fewer) over 1,975 and 2,034 deliveries respectively. Ordinary edits fell from 825 to 73. Live webhook edits rose from 5,895 to 9,007. These figures measure relief on the ordinary request budget, not a reduction in total network activity. All three optimized samples used more than 55% of one core and more than 380 MiB of process RSS. The nine-second last-result target was missed in all three normal runs. One of three optimized heavy finishes exceeded 15 seconds.

All six normal runs closed 200 games with 800 expected images each, no text fallback and no leftover live images. The three optimized samples reused 89 live messages as permanent over recaps including the shutdown interval. All six heavy runs checked permanent card order per channel and delivered 200 wickets, 400 overs, 400 batting cards, 400 bowling cards, 200 results, 200 awards and 400 browsing responses per run. No heavy run reported a fallback or transport issue. All 165 automated tests passed without skips. All 40 themed fixtures and eight additional combinations of width, team color and cached design matched the pre-change encoded bytes on first and repeat renders in both lossless WebP and PNG.

## Earlier five-theme comparison at 200 simultaneous matches

The before run used the working tree immediately before the theme changes. The after run distributed 200 simulated 11v11 games evenly across the five themes, 40 each. Both used real canvas workers, lossless WebP, temporary SQLite storage and simulated Discord transport. The load jobs ran sequentially without the test suite. The benchmark bypasses production Discord and cannot guarantee a real server's throughput. Single runs include different player choices, response timing and interaction-token availability.

Run `node tests/performance.js 200 25 --matches --limited --themes` and then `node tests/performance.js 200 --matches --burst --mixed --limited --themes`. The earlier renderer used the same commands without `--themes`.

| 25 seconds after warm-up, then forced closes | Before | Five themes |
|---|---:|---:|
| Deliveries | 672 | 636 |
| Ordinary requests / second | 31.7 | 40.6 |
| Ordinary requests / delivery | 1.18 | 1.59 |
| Sends / edits / deletes | 655 / 134 / 4 | 561 / 425 / 28 |
| Live edits via interactions | 2,518 | 1,220 |
| Upload Mbps | 29.0 | 21.3 |
| CPU as % of one core | 67 | 54 |
| Peak play RSS MiB | 358 | 372 |
| Event loop p99 ms | 32.2 | 27.3 |
| Median / last result s | 7.87 / 10.18 | 6.94 / 9.27 |
| Including cleanup s | 13.03 | 12.42 |
| Closing images | 800/800 | 800/800 |
| Fallbacks / stale boards | 0 / 0 | 0 / 0 |

Ordinary live edits rose from 62 to 387 while fewer edits used interaction tokens. There are no per-ball theme lookups or extra theme messages. The measurements do not isolate a cause for the change. At 40.6/s the ordinary scheduler has little spare capacity against its 42/s budget. The earlier isolated 40.9/s observation below also illustrates variability. Eight in-flight live sends overlapped closure in the new run and all were cleaned up.

| Heavy burst, 200 browsing requests per phase | Before | Five themes |
|---|---:|---:|
| Last innings break s | 18.29 | 18.78 |
| Median result s | 16.03 | 11.75 |
| p95 result s | 22.88 | 14.53 |
| Last result s | 23.14 | 15.06 |
| Result phase including browsing s | 23.52 | 19.63 |
| Scheduler wait p95 / p99 s | 0.30 / 5.23 | 6.97 / 7.06 |

Both bursts delivered all 200 wickets, 400 over recaps, 400 batting cards, 400 bowling cards, 200 results and 200 awards. No fallback or logged issue. The result time improved, but the scheduler wait tail and innings break got longer.

### Individual rendering costs

Run `node tests/theme-benchmark.js` for the five current styles. The comparison used the previous render module on identical seeded match data. Times are median milliseconds for 15 uncached local draws per cell after one warm-up, including encoding. The live sample is a chase. The wicket uses a sample avatar and the award uses a bot trophy.

| Design | Lobby | Live | Over | Wicket | Batting | Bowling | Result | Award |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Previous | 19.74 | 10.30 | 9.13 | 6.04 | 31.79 | 23.68 | 28.19 | 16.12 |
| Premier | 19.24 | 10.31 | 9.22 | 8.55 | 24.78 | 18.63 | 20.47 | 17.80 |
| International | 15.65 | 7.60 | 6.64 | 6.43 | 22.64 | 16.81 | 16.48 | 13.04 |
| Midnight Gold | 20.40 | 11.70 | 10.68 | 10.13 | 26.36 | 19.24 | 23.17 | 21.23 |
| Elite | 15.88 | 7.42 | 6.37 | 5.89 | 22.48 | 16.17 | 16.22 | 14.03 |
| MW Signature | 19.88 | 11.44 | 10.53 | 9.00 | 25.15 | 18.59 | 22.38 | 21.15 |

The original 5% overhead target was not met on every card. The default live example took 1.14 ms longer and its result took 5.81 ms less. Elite had the lowest live cost here. Keep the 200-slot cap and monitor ordinary request waits in production.

## Isolated comparison with 200 simultaneous matches

The baseline includes the timer, reminder and mutual AFK fixes. Both runs used `node tests/performance.js 200 25 --matches --limited` on this host, without other test workloads. Each used real rendering, simulated 11v11 players, 80 ms transport delay, the bot's 42/s scheduler and a simulated 50/s ordinary request limit. Both measured 25 seconds of play after warm-up, followed by forced simultaneous closure. Picks and response delays vary between runs. These are single-run observations, not guaranteed throughput or live Discord delivery times.

| Measure | Before | After |
| --- | ---: | ---: |
| Ordinary requests per second | 41.8 | 40.9 |
| Ordinary requests per ball | 1.77 | 1.65 |
| Deliveries in 25 seconds | 592 | 621 |
| Sends / edits / deletes | 503 / 507 / 35 | 570 / 427 / 25 |
| Ordinary requests total | 1,045 | 1,022 |
| Interaction edits | 974 | 1,091 |
| Median result | 7.38 s | 6.78 s |
| Last result | 9.70 s | 9.10 s |
| Including cleanup | 13.19 s | 12.67 s |
| Closing images | 800/800 | 800/800 |
| Text fallbacks / stale live images | 0 / 0 | 0 / 0 |

The new run recorded 118 potential clock corrections, 45 ordinary clock edits and 18 interaction clock edits. Other work merged or superseded corrections, and the measurement window may cut through pending edits. The unchanged-card filter skipped zero edits in this sample. Most ordinary requests were live sends (456) and regular live edits (382). Even removing the 45 ordinary clock edits would leave about 39 requests/s at the same pace. The 30–35/s and 1.2–1.4 requests/ball targets remain unmet.

The prior overlapping test recorded 41.6/s, 1.82 requests/ball and 571 balls. Use the isolated baseline above for comparison.

The separate isolated mixed burst with 200 browsing requests per phase delivered all 200 results and awards. Median result was 11.55 s, p95 14.29 s and last 14.81 s (previous isolated run 11.44, 14.19 and 14.94 s). Last innings break was 18.15 s versus 17.71 s previously. All result-phase cards completed in 19.38 s. No fallback or reported issues. Differences at this scale can reflect run-to-run variation.

## Live board request handling

The bot stamps new delivery, catch and captain prompts after rendering and scheduling, just before sending them. Each decision still receives its full window from successful delivery. If the displayed second differs from the confirmed deadline, the bot allows up to 350 ms for another card update to include the correction. No pick or scoring step waits for this interval.

Corrections that remain necessary edit just the embed. They retain the original image, controls and message, with mentions disabled. The bot checks for an eligible interaction token before using the ordinary edit route and again if a tap arrived while queued. Superseded corrections are discarded. For routine updates the bot compares the content, components, embed and image identity with the last successful delivery. New prompts that require a ping and deliberate reposts still send a new message.

Reminders retain their dispatch-time checks and relative deadline. An already dispatched notification can still arrive while a player locks in. The bot then corrects or removes the message. The mutual AFK dismissal continues to give the wicket to the bowler without fielding credit.

## Role preferences and catch highlights across 200 matches

These short runs used simulated Discord channels and real card rendering. Times are local measurements. No live Discord service or mobile client was involved.

| Scenario | Outcome |
| --- | --- |
| Standard, 25 seconds | 682 balls, 26.1 balls/s, 800/800 closing images. Median result 6.85 s, last result 8.97 s. |
| Heavy mixed burst, rate limited, run alone | 200 results and 200 awards, plus 200 browsing requests in the result phase. Median result 11.44 s, p95 14.19 s, last result 14.94 s. All result-phase cards finished by 19.29 s. No fallback or reported issues. |
| Heavy mixed burst alongside other work | Last result 23.02 s. Allow for CPU contention when estimating capacity. |
| Simultaneous drops, rate limited | 200 alerts for 200 dropped sixes, each scored once for three runs. Last next-ball state at 21.53 s including countdown. After forced closure, 800/800 closing images, last result 9.15 s. |
| Channel reuse, 100 seconds | 398 games including replacements, 2,452 balls. No missing or duplicate results or leftover live images. |

A drop adds a message to the queue. The simultaneous drop test forces every match to drop a catch at once. Its elapsed time measures the whole batch including game timers. See [test instructions](TESTING.md) and [private server checks](DISCORD-CHECKLIST.md).

## Reliability rerun with 200 simultaneous matches

The transport simulates Discord. Timing varies with CPU contention and queue depth. The short standard run and ten-minute run overlapped other checks. The heavy burst used the 50 ordinary requests/s model and 200 extra browsing requests per phase.

| Scenario | Median | Last | Check |
|---|---:|---:|---|
| Standard 25 s, then forfeits | 6.83 s | 8.97 s | 800/800 closing images |
| Limited ten-minute play, then forfeits | 8.99 s | 11.30 s | 800/800 closing images |
| Forced overlap at shutdown | 7.31 s | 9.61 s | 796/796 closing images, zero stale live strips |
| Heavy innings break | 12.65 s | 17.85 s | p95 17.33 s |
| Heavy final results | 11.52 s | 14.78 s | p95 14.23 s, 200 results and 200 awards |

The mixed final phase including browsing and cleanup took 19.34 s. No text fallback occurred. The separate two-minute turnover run handled 400 games in 200 slots, including forced closes, with one result and award per game. See [AUDIT.md](AUDIT.md) for how the harness handles late sends and edits into permanent over cards.

## Earlier 200-match comparison

These short runs used the same two simulated Discord scenarios and request budgets as the previous verification. The standard test used 25 seconds of varied play followed by simultaneous forfeits. The heavy test synchronized the last ball of each innings and added 100 profiles and 100 leaderboards **per phase**, with a simulated ordinary request every 20 ms at most. No hour-long run was repeated.

| Delivery in seconds | Previous | Updated | Reduction |
|---|---:|---:|---:|
| Standard, last result | 12.87 | 8.22 | 36% |
| Heavy, last first-innings panel | 34.45 | 17.90 | 48% |
| Heavy, median result | 22.13 | 10.87 | 51% |
| Heavy, p95 result | 24.89 | 13.55 | 46% |
| Heavy, last result | 25.11 | 14.00 | 44% |

The standard run closed all 200 matches with 800/800 images. Median result time was 6.10 s. Outstanding cleanup finished by 11.08 s. Active play recorded 673 balls, 25.5 ordinary calls/s, 56.1 Mbps, 57% of one CPU core, 361 MiB peak process RSS and 27.7 ms event-loop p99.

The heavy run delivered every expected permanent card in order, including 200 wickets, 400 overs, 400 batting panels, 400 bowling panels, 200 results and 200 awards. Suppressing stale updates from the previous innings left one chase opening card per channel. Both sets of 200 background requests finished. All work including browsing and tracked cleanup finished by 20.38 s in the first phase and 18.72 s in the final phase, relative to each phase start. Both tests had zero rendering fallbacks. Some lower-priority requests waited several seconds. Results are individual local observations, not guaranteed Discord latencies. The mixed simulator uses direct submissions without button tokens, so the improvement does not depend on converting tapped messages.

## Previous 200-slot verification with message pacing

The 25-second simulated play sample covered 677 deliveries, 25.0 ordinary match calls per second, 58.0 Mbps upload, 355 MiB peak process RSS during play and 27.8 ms p99 event-loop delay. All 200 simultaneous forfeits delivered the four expected files each, 800/800. The last result arrived after 12.87 s. No rendering fallback occurred.

In the mixed burst with synthetic rate limiting, the first-innings panels took 29.58 s median and 34.45 s maximum. Results took 22.13 s median and 25.11 s maximum. All 200 wicket cards, 400 over cards, 400 batting and 400 bowling cards, 200 results and 200 awards arrived. The run also completed 400 browsing requests and reported no fallbacks or logged issues. Pacing trades some burst speed for headroom. The simulated channels exercise the 42-message scheduler but do not instantiate the live Discord client, trigger its global guard or predict real Discord delays. These checks did not repeat the historical hour-long run.

## Earlier measurements before message pacing

Node 22.19.0 on a 16-thread Windows host with six rendering workers and 12 upload slots. These local runs used real rendering, game logic and SQLite. Discord channels, interactions, avatars and 80 ms network delays were simulated. Some tests ran concurrently on this machine. The short windows and randomized picks make these capacity checks, not guaranteed delivery times.

### Normal play and simultaneous forfeits

All teams had 11 human-controlled slots with simulated input and a 20-over limit. Each run warmed up, sampled active play, stopped input and forfeited every game together. Transfers include image payloads but exclude transport overhead. CPU is relative to one core. Bot calls count ordinary sends, edits and deletes separately from interaction webhooks. Timing covers preparation and delivery to the simulated channel.

| Matches | Seconds | Balls | Bot calls/s | Mbps | CPU | Loop p99 ms | Last result s | Final images |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|10|15|19|1.9|3.5|5%|23.6|0.41|40/40|
|50|15|101|16.1|12.8|18%|26.5|1.45|200/200|
|100|15|201|9.4|38.4|26%|25.6|2.77|400/400|
|200|25|678|18.7|59.7|53%|25.8|6.42|800/800|
|300|15|590|30.4|70.2|103%|29.6|11.63|1200/1200|
|500|15|948|66.1|84.6|127%|30.7|12.47|1553/2000|

Keep the production cap at **200**. The drop in calls at 100 reflects the quiet countdown threshold. At 200, the sampled peak during play was 347 MB RSS, with 0.69 ordinary requests per ball. The closing render queue peaked at 782. At 500 the safety limit caused 447 render fallbacks. Text delivery is cheaper, so the last-result time at 500 understates the cost of sending every image. These runs did not pace ordinary requests.

### Synchronized last balls

For 200 games the harness pre-played the first 119 balls of each innings with the engine. It submitted both last-ball picks through match handling. Every first innings ended with a wicket and each chase finished without a forfeit. Each phase also produced 200 permanent over cards. The mixed scenario added 100 distinct profiles and 100 leaderboards per phase and spaced ordinary requests 20 ms apart. This is a synthetic constraint, not a model of every Discord rate limit. The two changes are combined, so these results cannot isolate the cost of either one.

| Scenario | Delivery | Median | p95 | Last |
|---|---|---:|---:|---:|
|Unpaced|First innings panel|7.28 s|8.48 s|8.62 s|
|Unpaced|Result|9.15 s|9.77 s|9.84 s|
|Mixed, paced|First innings panel|25.10 s|28.64 s|29.08 s|
|Mixed, paced|Result|18.47 s|20.73 s|20.95 s|

Both runs delivered 200 wicket cards, 400 each of batting and bowling, 200 results and 200 awards. Neither reported a rendering fallback. Simultaneous finishes can still take tens of seconds even if normal play is responsive.

### One-hour endurance run

200 slots, 376 natural completions replaced, 92,081 balls. Ordinary requests averaged 36.1/s, upload 61.6 Mbps, CPU 86% of one core and event-loop p99 42.1 ms. The active render queue peaked at 23. Peak RSS reached 739 MiB and held there from about minute 35. This run started before the expiry timer and retired image cleanup changes. Other checks shared the host for part of the hour.

All 200 remaining games closed in 6.74 s. The original harness counted 794 images against a fixed maximum of 800 with zero recorded render fallbacks. The original run did not save individual match states, so its exact breakdown cannot be recovered.

A short controlled replay with two new games and one chase at zero balls produced **794/794** images. All 200 results and awards arrived. The 197 innings with deliveries each produced a batting and bowling card. Empty innings intentionally skip both. A control with all 200 innings underway produced **800/800**. The benchmark now checks the ordered filenames in each channel and reports empty innings separately. A missing, duplicated, out-of-order or unexpected file fails the check, even when the total is right.

After the cleanup changes, a separate 200-slot check during the endurance run delivered 800/800 closing images and 675 balls in 25 seconds. Last delivery took 12.74 s. The mixed paced repeat delivered all expected cards, with the last result at 29.45 s.

### Image cost

Median of 15 warm renders per type, including encoding. Example data varies by run. File sizes are rounded KiB.

| Card | ms | KiB |
|---|---:|---:|
|Live|9.7|74|
|Wicket|4.6|34|
|Innings|31.8|164|
|Bowling|25.6|141|
|Result|30.7|168|
|Award|18.6|124|
|Match stats|33.7|189|
|Profile|81.8|549|

The test suite compares decoded RGBA pixels between WebP and PNG for all 15 profile categories, lobby and nine other card types. The same drawing functions are used for both formats. Static assets and GIFs retain their formats.

### History

With 50,000 synthetic matches across 100 guilds, a ten-match history lookup averaged 0.041 ms with the guild and match ID index versus 0.279 ms using the previous indexes. SQLite no longer needed a temporary sort. The seasonal lookup uses the existing season index. The index is created when the database opens.

## Capacity and delivery

The cap applies per process. Slot checks and state changes occur before awaiting delivery. Ordinary pauses release their slot. Short reconnect breaks keep theirs. A quick game reserves one slot from setup through play. Saved games exceeding capacity wait for space and retry automatically. A manual resume while full leaves the match paused and retains its existing timeout.

Ordinary channel posts, edits, deletes, command responses using the shared send helper and turn DMs share a rolling window. Live messages have priority. Every fifth dispatch takes the oldest waiting job. Tap acknowledgements and interaction webhook edits bypass this queue. A stale DM prompt is skipped when its turn has passed. Other client traffic such as reactions, user lookups and permission notices still goes through discord.js. The main client has its own guard and Discord route limits still apply. The queue measures jobs started, which can differ from HTTP requests.

A pending interaction can reuse the last acknowledged token for the same message. Failed acknowledgements leave that confirmed token available. Replaceable edits are checked again after waiting for upload capacity, a tap acknowledgement or an ordinary message slot. New notifications and timed opening cards retain their delivery path. Concurrent deletions of the same message share a single job, which checks for a late tap before ordinary deletion.

Countdown scheduling checks for a newly registered tap before choosing the delivery route. With at least 100 active games, a clock correction due to less than one second of transport delay may wait up to 2.5 seconds for a normal update to carry it. Other corrections wait at most 350 ms before queueing. Both waits are capped at a tenth of the pick window. The actual pick timer still starts on delivery.

The renderer caches only four fixed opaque background regions per worker for the curved live bands of themes 03 and 05. The maximum pixel storage is about 2.15 MiB per worker. Scores, names and badges are drawn afterwards.

## Handling simultaneous finishes

Once 12 innings endings overlap, compatible full-image panels can share a Discord post. A standalone last over can reuse a tapped live card during a rush or when no chat intervened. At 100 or more active games a mid-innings over can also reuse a tapped card in a quiet channel. A failed conversion falls back to posting the recap. The next prompt gets its own message. Wickets, milestones and AFK warnings keep their order. Incompatible cards and rejected grouped uploads use separate sends. The chart on grouped cards opens privately so it cannot overwrite a result. Rendering of the result image starts as soon as the final figures exist. Delivery waits for the database commit.

Non-webhook cleanup of retired messages can wait until the rush subsides or ten seconds elapse before entering the ordinary queue. Some old messages may remain visible during that wait. When only background requests are waiting during a rush, the scheduler leaves roughly one quarter of the rolling budget available for interactive work. It never raises the configured maximum. The background cap does not apply to interaction acknowledgements.

## Settings

| Setting | Default | Effect |
|---|---|---|
| `MW_IMAGE_FORMAT=png` in .env | WebP | Sends every card as PNG |
| `QUIET_COUNTDOWN_AT` in config.js | 100 | From this many live matches, countdowns use free edits only, and the next card and its ping arrive when the buttons open. Below it, the ping comes at the start of the countdown |
| `MAX_LIVE_MATCHES` | 200 | Active matches plus quick tosses and reconnect reservations |
| `SLOT_RETRY_MS` | 5000 | Retry interval for overflow restored from disk |
| `CLOSING_BURST` | 12 | Overlapping endings for grouped posts and cleanup deferral |
| `MESSAGE_BUDGET` | 42 | Ordinary scheduled messages per rolling second |
| `REST_BUDGET` | 45 | Main discord.js REST client global guard per second |
| `RENDER_WORKERS` | CPU threads minus 1, up to 6 | Image workers |
| `UPLOAD_CONCURRENCY` | 12 | Uploads at once |
| `IMAGE_CACHE_MAX`, `IMAGE_CACHE_BYTES` | 256, 48 MiB | Completed shared renders, evicted least recently used first |
| `AVATAR_CACHE_MS`, `AVATAR_CACHE_MAX`, `AVATAR_CACHE_BYTES` | 10 minutes, 500, 64 MB | Avatar memory |

## Watching a live bot

The owner can use **-performance**. It warns when image workers are down, scheduled messages pass 36 per second, Discord has limited the bot in the last minute, or the bot responds slowly.

Use **Details** for p95 and p99 over the latest 100 observations per operation. Queue times measure waiting before service. Database times cover instrumented synchronous entry points. REST responses across both clients include interactions and are separate from the scheduled message rate. The five recent issue labels contain no payloads. Refresh updates the current view. Restarting clears diagnostics and caches.

Both render and upload queues prioritize live cards, wicket and over cards, closing cards, requested scorecards, then browsing. Every fifth queued dispatch serves the oldest waiting request across classes. The renderer switches to every sixteenth while at least CLOSING_BURST final renders are queued. Identical reusable cards share a render, keyed by method and inputs including avatar data. Live and lobby caches follow the owning objects. Text is used if workers are unavailable or a queue reaches its safety limit. In-flight uploads continue to completion.

Run the commands in [TESTING.md](TESTING.md) to repeat these checks. Confirm mobile display, interaction delivery, permission failures and actual rate limits on a private Discord server before rollout.
