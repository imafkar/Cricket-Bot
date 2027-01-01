# Performance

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

## Handling simultaneous finishes

Once 12 innings endings overlap, compatible full-image panels can share a Discord post. The last over can also reuse an eligible tapped live card when it is the only highlight. Wickets, milestones and AFK warnings keep their order. Incompatible cards and rejected grouped uploads use separate sends. The chart on grouped cards opens privately so it cannot overwrite a result. Rendering of the result image starts as soon as the final figures exist. Delivery waits for the database commit.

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

Both render and upload queues prioritize live cards, wicket and over cards, closing cards, requested scorecards, then browsing. Every fifth queued dispatch serves the oldest waiting request across classes. The renderer switches to every tenth while at least CLOSING_BURST final renders are queued. Identical reusable cards share a render, keyed by method and inputs including avatar data. Live and lobby caches follow the owning objects. Text is used if workers are unavailable or a queue reaches its safety limit. In-flight uploads continue to completion.

Run the commands in [TESTING.md](TESTING.md) to repeat these checks. Confirm mobile display, interaction delivery, permission failures and actual rate limits on a private Discord server before rollout.
