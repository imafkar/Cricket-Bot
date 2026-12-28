# Mid Wicket 3.1.1

Hand cricket for Discord. Each channel hosts its own game. Players pick privately on one live card, captains can plan the innings, and spectators can open the scorecards.

![Example result from a simulated match](samples/result.png)

## Install

Use Node.js 22.13 or newer. Node 24 is recommended. You need a Discord bot application, its token and a persistent, writable project directory. Run one process for this database.

1. Extract the archive. Open a terminal inside the **Cricketbot** directory containing **package.json**.
2. Enable **Message Content Intent** on your application's Bot page. Invite the bot to a test server. Grant View Channel, Send Messages and Embed Links. For threads also grant Send Messages in Threads. Attach Files enables PNGs and CSVs. Add Reactions and Read Message History support acknowledgements and message management.
3. Copy **.env.example** to **.env** and replace the placeholder with your bot token. Keep this file private. A hosting service can supply the DISCORD_TOKEN environment variable instead.
4. Run the commands below. The first installation needs access to the npm registry. Keep optional dependencies installed for graphics.

```sh
npm ci
npm test
npm start
```

In a private test channel try **-help**, then **-quick 2 4 normal**. The bot uses text commands with a hyphen prefix. No slash command registration is necessary.

## Live card update

![One over of colour-coded results](samples/over.png)

The card shows only the current over. At the boundary it holds the completed over until the next delivery is scored. Each score appears on a stitched cricket ball. The colours are mint (1), lavender (2), orange (3), cyan (4), pink (5) and gold (6). A white W on red marks a wicket and a white dot on slate marks a scoreless delivery.

The coloured strip works with the included Canvas dependency and Attach Files. No emoji installation is needed. For the smaller inline style, add the eight PNGs in **assets/timeline/** to your Discord application's emoji collection. Use the filenames without .png as their names, then restart the bot. The new names start with **mw_ball_**. If you used the older emoji, the bot displays the new strip until all eight new emoji are available. It reads the set on startup and never uploads emoji automatically. Without graphics or Attach Files, the bot uses the closest available Unicode circles with bold scores. The 5 uses white in this mode.

After a pick, the card shows who is still deciding and the pick deadline. When both picks, any catch and any captain selections have resolved, a three-second countdown precedes the next player-controlled delivery. The number buttons appear with **Pick now**. To adjust the pause, change **NEXT_BALL_MS** in config.js. Zero skips the countdown. The pick timer remains separate.

Both captains can use **-toss** or the Toss button. The randomly selected calling captain chooses heads or tails. The winning captain chooses whether to bat or bowl. The host or an administrator still starts the match.

## Upgrade from v2 or an earlier v3 release

1. Stop the previous bot completely. Keep the original folder and a separate copy of its entire database directory, including any matching WAL and SHM files.
2. Extract v3 into a **new folder**. Copy your private .env file and the existing cricketbot.db file with its matching sidecars into the corresponding locations in v3. Keep the new database/db.js and database/backup.js source files.
3. Run the install commands above. Tests use separate temporary databases. On first startup the bot makes a SQLite snapshot beside an existing pre-v3 database, then upgrades its tables and repairs identifiable Super Over outcomes. A v3.0 database uses the same schema as v3.1.
4. Check **-history**, **-stats** and any ongoing matches. Players may need to use the newest card. The bot can only recover what the old version saved. A turn missing from the v2 checkpoint cannot be reconstructed.

To take another snapshot, run **npm run backup** from the installed project. Copy the resulting file to separate storage. To roll back, stop v3 and restart the previous version with its original untouched database. For a snapshot restore use a clean database directory with no stale WAL or SHM, alongside the appropriate source files. Never share your database, backups or token publicly.

## Play

- **-quick** starts a short practice game. **-quick 5 6 expert** gives each team five overs and six players.
- **-c** opens a classic lobby. Have friends use **-j**, then **-fill**, **-so 2**, **-toss** and **-start**. The lobby buttons do the same jobs.
- **-duel** opens a one-wicket duel. Another player joins using **-j**. The host tosses and starts the match.
- **-sprint expert** starts a six-ball, two-wicket game against bots. **-chase 24 2 hard** sets a target of 24 in two overs.
- **-cup create 4** starts a four-person knockout. Others enter with **-cup join**. Use **-cup start** for the draw and first duel. The bracket advances automatically. Use **-cup next** when the next pair is ready.
- **-analysis**, **-profile**, **-season** and **-history** show the match and career views.

Read [COMMANDS.md](COMMANDS.md) for rules, eligibility, settings and the full command guide. [TESTING.md](TESTING.md) covers offline verification and a live smoke test. See [CHANGELOG.md](CHANGELOG.md) for the release notes. Six generated example graphics are in **samples/**.

## Operations

The SQLite file defaults to **database/cricketbot.db**. Store this directory on persistent storage across redeployments. The database contains Discord IDs, names, career records, match summaries, cup entries and live game state including pending picks. Restrict access to the bot operator.

- A database startup failure stops the bot. Check write access, free space, your Node version and native dependencies. Reinstall on the host using **npm ci**. Avoid copying node_modules across platforms.
- Match checkpoints include the active phase. The bot gives a restored turn a fresh countdown. If a card cannot be sent, it retries and then pauses. Fix channel permissions and use **-live**. If saving the final result fails, resuming retries the save.
- Lobby expiry defaults to 15 minutes. An idle match pauses after eight fully missed turns and normally closes after 30 paused minutes. A pending final save is held for retry. Rematch controls expire after six hours. Saved scorecards stay in history.
- Set **CRICKET_TEXT_ONLY=1** to disable generated graphics. CSV exports still require Attach Files. Optional external catch animations depend on the configured Tenor URLs.
- Adjust timers, bot pace, colours, AFK limits and channel repost thresholds in **config.js**. Restart after changing them. Keep team sizes within the supplied 4–11 role tables.
