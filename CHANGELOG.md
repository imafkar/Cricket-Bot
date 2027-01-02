# Unreleased

- Reuse confirmed interactions during overlapping picks, discard superseded edits and combine duplicate deletes. Under load, short clock corrections can ride on the next pick and a standalone over can reuse a tapped message in a quiet channel.
- Cache fixed live backgrounds for designs 03 and 05. Give closing cards more render slots during a rush while continuing to serve queued profiles. Added seeded traffic runs and a byte comparison across all five designs.

- Group compatible final cards during simultaneous finishes and open their analysis privately. Preserve the image files and order. Reuse an eligible tapped message for the final over, skip stale updates at the innings change and defer lower-priority cleanup.

- Enforced the match cap for starts, resumes, cups, Super Overs and restart recovery. Timed breaks keep their slot. Saved overflow retries automatically.
- Paced ordinary messages, prioritized active turns and added queue diagnostics to **-performance**. Added **-help capacity**.

- Cards are sent as lossless WebP: the same pixels in less time and smaller files. Set MW_IMAGE_FORMAT=png to go back to PNG. A card that cannot be made as WebP falls back to PNG by itself.
- Avatars are reused for 10 minutes. Old live cards are deleted in the background, and innings-break and result cards are drawn while earlier cards are being sent. The order of messages is unchanged.
- A crashed image worker is replaced automatically. Match cards are drawn before stats and leaderboards.
- Old cards are deleted through the last button tap, which doesn't use the bot's request limit. From 100 live matches (QUIET_COUNTDOWN_AT) the countdown stays on the old card, and the next card and its ping arrive when the buttons open. See [performance](PERFORMANCE.md).
- Added **-performance** for the bot's owner. The figures arrive by DM. Details shows p95 and p99 timings, cache usage, REST activity and recent issues.
- Scorecard and history interactions acknowledge before rendering. Live cards get priority for both rendering and upload. Identical scoreboard and profile requests share work. Stale queued renders can be discarded. Channels without Attach Files skip wicket, retirement and over images.
- Indexed per-server match history and added load tests for simultaneous innings changes, natural results, mixed requests and sustained play.

- Replaced outcome-based season ratings with signed, role-adjusted impact. Added batting and bowling tables, qualification, six profile pages and an additive SQLite migration. See [season rankings](RANKINGS.md).

- Added role-based protection, progressive repeat penalties, defensive zeros, hat-trick bowling, half-run drops and private catch history.
- Added bowling budgets, AFK recovery, ranked cooldowns, deputy elections and two consent-based human replacements per side.
- Rebuilt **-help** as 17 topic pages covering lineups, the toss, modes, cups, leaderboards, every command and troubleshooting. **-help <topic or command>** opens the matching page.
- Updated Discord help and the [match guide](RULES.md). SQLite creates afk_events on startup.

# Mid Wicket v3.4.0

- New broadcast graphics use blue and amber team colours, a bright chase strip and a red dismissal panel. The triangle marks the striker. The most recent batting and bowling picks appear together after the reveal.
- Names shrink or end in an ellipsis inside their own column. Figures stay aligned. The over strip shows a centred white dot for a dot ball and a red W for a wicket.
- Caught, bowled and timed-out cards are local PNGs. When rendering fails, the bot sends the dismissal with a bundled W thumbnail. If attachments fail it retries with text.
- The match engine, captain permissions, database and countdown duration are unchanged.

# Mid Wicket v3.3.0

- Wickets always show an image. The old ones were tenor.com page links, which Discord can't display. The bot now draws and attaches its own picture for caught, bowled and timed out. You can add your own GIF files in assets/gifs/.
- The live card is one bold scoreboard image with fixed columns and one short line saying what to do. The number buttons no longer disappear between balls.
- Removed the ball-by-ball commentary. The card shows the two numbers played instead.
- Removed 4s, 6s and points from every scoreboard, profile, leaderboard, record and the CSV. The database keeps its columns, so nothing saved is lost.
- Simpler innings, match, player stats and Player of the Match images. The run chart is on the Analysis page.
- No changes to the rules, timers or database.

# Mid Wicket v3.1.1

- The over now uses stitched cricket balls with dark numerals. A white W on red identifies wickets.
- The optional inline emoji use the new mw_ball_ prefix. Older emoji remain untouched. The text fallback uses circles and bold scores.
- The over still shows up to six deliveries. No gameplay, timer, toss or database changes.

# Mid Wicket v3.1.0

- Added colour-coded 1–6, wicket and dot tiles for the existing over. The card holds at most six deliveries. The bundled graphics work without access to another Discord server.
- Added pick status, a deadline and a three-second countdown between human turns. The countdown waits for catches and captain decisions, survives restarts and keeps the number buttons closed until the next turn.
- Allowed either captain to initiate the toss via command or button. Calling the coin, choosing the innings order and starting the match retain their existing permissions.
- No database or scoring rule changes.

# Mid Wicket v3.0.0

## Match integrity

- Ending an innings on a wicket no longer inserts an unused batter into the batting record.
- Super Overs update the stored winner, result text and each player's win, loss or tie together. The original game supplies career runs and wickets. History has a separate view for the last deciding over played in v3.
- A completed match, its player rows, any bracket update and the removal of its live checkpoint now commit in one SQLite transaction.
- An upgrade takes a snapshot before migrating an old schema. Where a v2 Super Over left an identifiable winner and player sides, the migration corrects the outcome.
- The bot exits on a database startup failure. A failed final transaction pauses the match so the result can be saved again.

## Reliability and interface

- The latest active ball, submitted numbers, catch, fielder, toss decision and captain tasks can be restored. Restarted turns get fresh time limits.
- Card delivery retries retain the pending turn. Pause notices distinguish inactivity, service issues and storage failures.
- Match IDs scope controls. Numbers are confirmed privately. A DM that could apply to more than one match requires a turn code.
- Live cards show partnership, current run rate, chase pressure and available actions. Scorecards have an Analysis page, colour-coded run charts and wicket markers. Text-only player pages display totals from both sides.
- The bot checks channel permissions, uses portable role emoji and offers text scorecards when image generation or attachment permissions are unavailable.

## Playing and competing

- Added 1v1 duels, standalone Super Overs, chase practice and persistent four- or eight-player single-elimination cups. Cup winners advance automatically. Entrants or the organiser start the next fixture with **-cup next**.
- Added batting plans, repeated bowling rotations, strike order and captain transfers.
- Easy and Expert join Normal and Hard. Adaptive decisions use separate batting and bowling histories from previous deliveries.
- New profiles display win streaks, badges and bowling average. Added yearly ratings, practice and ranked filters, server leaders and head-to-head results.

## Running this version

Use a fresh installation with Node 22.13+ and the bundled package lock. The .env file, dependencies and personal game database are deliberately excluded. The original ZIP remains unchanged. Read the upgrade section of README.md before moving a live server.

Older v2 controls may have expired. Use **-live**, **-pl** or **-history** to request fresh cards. A v2 checkpoint cannot restore picks it never stored. An older Super Over that saved only the winner has no ball-by-ball decider to display.
