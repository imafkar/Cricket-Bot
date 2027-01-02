# Mid Wicket 3.4.0

Planning ahead? See the [multi-server tournament roadmap](ROADMAP.md) for proposed features, rollout stages and testing requirements.

See [career rankings, seasons and profile pages](RANKINGS.md) for signed performance scoring, qualification, cap winners and the new analysis views. Use **-help ranking** in Discord.

See the [match rules and examples](RULES.md) and [command list](COMMANDS.md). In Discord, use **-help protection** for repeat penalties and **-help afk** for recovery.

Hand cricket for Discord. Each channel hosts its own game. Players pick privately on one live card, captains can plan the innings, and spectators can open the scorecards.

## Graphics themes

**05 MW Signature** is the default. Use **-themes** to compare all five designs. Only the two bot owners listed in `commands/theme.js` can change themes through **-theme**. Lobby Settings no longer includes a theme selector. See the [command guide](COMMANDS.md#graphics-themes) and [rendered examples](samples/theme-cards.png).

Each lobby stores a numeric theme ID. New matches inherit the server setting. Match summaries retain the ID for history and restored matches. Older records without a theme use 05. SQLite creates the separate `display_themes` preference table on startup. No historical stats or results need conversion.

The renderer uses the local MW mark, Barlow fonts, role icons and lossless WebP with PNG fallback. Keep the assets directory with the bot. The fixed lobby badges reserve space for future team logos. All designs use the same Discord buttons and the same rules.

## Install

Use Node.js 22.13 or newer. Node 24 is recommended. You need a Discord bot application, its token and a persistent, writable project directory. Run one process for this database.

1. Extract the archive. Open a terminal inside the **Cricketbot** directory containing **package.json**.
2. Enable **Message Content Intent** on your application's Bot page. Invite the bot to a test server. Grant View Channel, Send Messages and Embed Links. For threads also grant Send Messages in Threads. Attach Files enables image cards and CSVs. Add Reactions and Read Message History support acknowledgements and message management.
3. Copy **.env.example** to **.env** and replace the placeholder with your bot token. Keep this file private. A hosting service can supply the DISCORD_TOKEN environment variable instead.
4. Run the commands below. The first installation needs access to the npm registry. Keep optional dependencies installed for graphics.

```sh
npm ci --include=optional
npm test
npm start
```

In a private test channel try **-help**, then **-quick 2 4 normal**. The bot uses text commands with a hyphen prefix. No slash command registration is necessary.

## The live card

![MW Signature live scoreboard](samples/theme-live.webp)

The phone layout stacks the score and batters above the bowler and delivery timeline. The arrow marks the striker. Set **WIDE_SCORE_STRIP** to true in config.js for a single horizontal strip. Above it is one line saying what to do now. The number buttons stay in place between balls and switch off during the three-second countdown. To change the countdown, set **NEXT_BALL_MS** in config.js. Zero skips it.

**Design 05 mobile controls** · [Mobile preview](samples/mobile-layout.png) · [Lobby guide](COMMANDS.md#mobile-lobby) · [Role icons](samples/scout-roles.png). The classic lobby has two rows. The green door joins, the arrows switch sides and the red door leaves. The jersey opens [server role preferences](COMMANDS.md#role-preferences-and-the-jersey). Try `-role alr bat`. The cap opens captain controls. The gear opens Settings including Fill bots. Toss becomes Start after the decision. The jersey uses `mw05_jersey` with a Role text fallback. Other application emojis are `mw05_join`, `mw05_leave` and `mw05_start`. Bat first uses the existing bat-only `mw05_willow`. Missing door icons fall back to text. On startup the bot fetches its own Discord application emojis. It creates missing `mw05_` entries from **assets/signature/** in the background. It never edits existing entries or uses server emoji slots. The number icons switch together when all seven numbers are available. New cards and edits pick up icons automatically. If an upload fails, the next startup retries missing files.

Set `MW_EMOJI_UPLOAD=0` to use existing icons without creating any. With `CRICKET_TEXT_ONLY=1` the bot skips the emoji setup. To regenerate the artwork locally with canvas installed, run `node tests/signature-sample.js`. The toss buttons and `node tests/toss-sample.js` animation share the same coin drawing.

Without graphics or Attach Files, the same facts appear as text. For that text version you can add the eight PNGs in **assets/timeline/** to your Discord application's emoji collection, named without .png. Coloured circles are used otherwise.

Wicket cards show the dismissed player’s Discord avatar, score and dismissal. Bots and unavailable photos use the team badge.

**-scout** and **-scout @player** show the player’s last six completed picks in the current innings publicly in the match channel. Both Scout views include batting figures (runs, balls, strike rate) or bowling figures (wickets, runs conceded, overs, economy). Each timeline shows only that player’s picks. Dismissal and wicket numbers appear separately. The history resets each innings and the command stops at full time.

Anyone in the match channel can tap **Scout** for a private view of the last six completed picks each for the current striker and bowler this innings. See **-help scout** or the [mobile guide](COMMANDS.md#scout).

Open **-sb** for separate batting and bowling pages. Vertical bars show runs per over. Red markers indicate wickets, with a count for multiple wickets. The bowling page highlights the leading bowler and the fall of wickets. The match summary pairs each batting side with the opposing bowlers.

[Compare the five designs](samples/theme-cards.png)

Both captains can use the **cap button** or **-next @player** (alias **-np**) to queue a batter or bowler. The bot pings a newly queued human player to get ready, then again when it’s their turn. Repeating the same pick across the menu and commands sends no extra bot ping. Each captain gets a ping when a selection is needed, and a batter gets a new ping on returning to strike.

Wicket banners stay in chat. Each completed over gets one permanent scoreboard with all six deliveries and the finishing bowler. The next live card starts with empty delivery boxes. The bot draws a wicket card locally. If the renderer fails, it attaches a bundled W thumbnail beside the dismissal. With CRICKET_TEXT_ONLY=1 or no attachment permission, it uses text. To add your own GIFs underneath, save them in **assets/gifs/** as **caught.gif**, **keeper.gif** (caught by the keeper) or **bowled.gif**, then restart. They must be files. A tenor.com link opens a web page, so Discord can't show it as an image.

Both captains can use **-toss** or the Toss button. The randomly selected calling captain chooses heads or tails. The winning captain chooses whether to bat or bowl. The toss can finish before the lobby fills. Captains use private panels for roles, batting order and bowling preferences. Only the host can confirm the start of a classic match. See the [mobile lobby guide](COMMANDS.md#mobile-lobby).

## Upgrade from v2 or an earlier v3 release

1. Stop the previous bot completely. Keep the original folder and a separate copy of its entire database directory, including any matching WAL and SHM files.
2. Extract v3 into a **new folder**. Copy your private .env file and the existing cricketbot.db file with its matching sidecars into the corresponding locations in v3. Keep the new database/db.js and database/backup.js source files.
3. Run the install commands above. Tests use separate temporary databases. On first startup the bot makes a SQLite snapshot beside an existing pre-v3 database, then upgrades its tables and repairs identifiable Super Over outcomes. A v3.0 database uses the same schema as v3.1.
4. Check **-history**, **-stats** and any ongoing matches. Players may need to use the newest card. The bot can only recover what the old version saved. A turn missing from the v2 checkpoint cannot be reconstructed.

To take another snapshot, run **npm run backup** from the installed project. Copy the resulting file to separate storage. To roll back, stop v3 and restart the previous version with its original untouched database. For a snapshot restore use a clean database directory with no stale WAL or SHM, alongside the appropriate source files. Never share your database, backups or token publicly.

## Play

- **-quick** starts a short practice game. **-quick 5 6 expert** gives each team five overs and six players.
- **-c** opens a classic lobby. Have friends use **-j**, then **-fill**, **-so 2**, **-toss** and **-start**. Review the details and press **Confirm start**. The lobby buttons do the same jobs.
- **-duel** opens a one-wicket duel. Another player joins using **-j**. The host tosses and starts the match.
- **-sprint expert** starts a six-ball, two-wicket game against bots. **-chase 24 2 hard** sets a target of 24 in two overs.
- **-cup create 4** starts a four-person knockout. Others enter with **-cup join**. Use **-cup start** for the draw and first duel. The bracket advances automatically. Use **-cup next** when the next pair is ready.
- **-analysis**, **-profile**, **-season** and **-history** show the match and career views.

Read [COMMANDS.md](COMMANDS.md) for rules, eligibility, settings and the full command guide. [TESTING.md](TESTING.md) covers offline verification and a live smoke test. See [CHANGELOG.md](CHANGELOG.md) for the release notes. Generated example graphics are in **samples/**.

## Operations

The SQLite file defaults to **database/cricketbot.db**. Store this directory on persistent storage across redeployments. The database contains Discord IDs, names, career records, match summaries, cup entries and live game state including pending picks. Restrict access to the bot operator.

- A database startup failure stops the bot. Check write access, free space, your Node version and native dependencies. Reinstall on the host using **npm ci**. Avoid copying node_modules across platforms.
- Match checkpoints include the active phase. The bot gives a restored turn a fresh countdown. If a card cannot be sent, it retries and then pauses. Fix channel permissions and use **-live**. If saving the final result fails, resuming retries the save.
- Lobby expiry defaults to 15 minutes. An idle match pauses after eight fully missed turns and normally closes after 30 paused minutes. A pending final save is held for retry. Rematch controls expire after six hours. Saved scorecards stay in history.
- Set **CRICKET_TEXT_ONLY=1** to disable generated graphics. CSV exports still require Attach Files.
- The bot owner can use **-performance** → **Details** to check slow operations and upload queues privately. Use **-help performance** for troubleshooting. Cards use lossless WebP by default. Set `MW_IMAGE_FORMAT=png` and restart for PNG. See [PERFORMANCE.md](PERFORMANCE.md) for the three-round 200-match comparison, queue behavior and settings. [TESTING.md](TESTING.md) covers repeatable load runs and graphic comparisons.
- Adjust timers, bot pace, colours, AFK limits and channel repost thresholds in **config.js**. Restart after changing them. Keep team sizes within the supplied 4–11 role tables.

## Player cards and leaderboards

On startup after match recovery, Mid Wicket looks up Discord usernames for existing ranked accounts missing from the local `leaderboard_usernames` table. This background migration runs once per account across servers, with one second between lookups. It needs no command. The terminal reports counts under `Leaderboard usernames`. If interrupted, the next startup resumes missing entries. Unavailable accounts retain their recorded names and temporary failures retry on restart.

The mapping only changes the labels shown by `-lb`. It is applied after selecting and ranking the server's top ten. Completing another match refreshes the username captured for that player, including in practice games. This does not make practice results count. Historical scorecards, player statistics, rankings and ties keep their original data.

Use **-stats** for 15 portrait views and **-lb** for the all-time server MVP and 32 other leaderboards. **-lb overall**, **-lb bat**, **-lb bowl**, **-lb field** and **-lb alr** show career ratings. **-season** keeps yearly results separate. See the [menu guide](COMMANDS.md#leaderboard-menu). Run `node tests/portrait-samples.js` and open [the local gallery](samples/portraits/index.html) to explore both menus with synthetic data.

## Busy servers

Run one bot process per database. The default 200 slots include quick games awaiting their toss and reconnect breaks. An ordinary paused game needs an available slot to resume. Use **-help capacity** or see [request budgets and measurements](PERFORMANCE.md). The server prioritizes live cards and checks queued DM prompts again before sending them. During simultaneous finishes it can send the last over, innings and result in one message. The original images and buttons stay in order. On a grouped message, Analysis opens privately.

**Catch highlights** · Drops stay in chat. Open Score → Analysis → Fielding for the saved timeline, catch rate and runs from drops.

## Multiplayer reliability

See [AUDIT.md](AUDIT.md) for the ten fixes, the image delivery investigation, the bowling rotation safeguard and the limits of the simulated Discord tests.
