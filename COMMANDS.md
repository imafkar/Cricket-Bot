# Mid Wicket player guide

Player cards use Discord usernames. Discord may still display server nicknames in clickable mentions. Saved scorecards keep the names recorded when the match was played.

## Graphics themes

Anyone can run `-themes` or `-theme all` to compare all five live scoreboards in one message, even outside a lobby. Without attachment permission the bot lists their names. Use `-theme preview 3` for one public sample or `-theme preview` for a menu that returns a private preview.

**Only the two bot owners can change themes**, including personal preferences. The gear menu no longer includes a theme selector. In an open lobby, `-theme` shows the owners a selection menu and everyone else a preview menu. Only the person who opened a menu can use it.

| Design | Appearance | Team badge |
| --- | --- | --- |
| 01 Premier | Bright team colours, diagonal stripes and square delivery tiles | Circle |
| 02 International | Violet, mint and light tables with the score on the right | Rounded square |
| 03 Midnight Gold | Navy with gold highlights and a right-side wicket portrait | Circle |
| 04 Elite | White panels, blue headings and team accents | Rounded square |
| 05 MW Signature | Navy, team gradients, curved lines and gold accents | Circle |

| Bot owner command | Effect |
| --- | --- |
| `-theme 2` or `-theme International` | Apply to this lobby. The toss, lineup and readiness stay intact. |
| `-theme random` | Choose one design now. It stays the same throughout the game. |
| `-theme reset` | Copy the current server default to the lobby. |
| `-theme server 4` | Set the default for new lobbies, quick games and rematches. Existing matches keep their selection. |
| `-theme server reset` | Restore 05 MW Signature for future games. |
| `-theme me 1` | Set your profile header colours and your private scorecards in this server. |
| `-theme me reset` | Inherit the server colours on your profile and the match design on private scorecards. |

Try `-help theme` in Discord. Quick games and started matches are locked. Public scorecards use the match design, even if the viewer has a personal preference. Your profile colours follow your account when someone looks up your stats. The toss coin, buttons and gameplay are shared across designs. Team badges show abbreviations. Custom logo uploads are not available yet.

## A delivery

Tap one number on the shared keypad. Invalid picks show your legal range privately. During a catch the selected fielder can tap **History**. Different numbers score the shot. Matching numbers give a catch or direct wicket according to your role, pre-ball score and consecutive picks. A dropped catch scores half rounded up. See [full rules and examples](RULES.md).

Use **-help protection**, **-help shots**, **-help catches**, **-help team** and **-help afk** in Discord.

## Start a game

| Command | Use |
|---|---|
| `-help`, `-ping` | Browse help or check the connection |
| `-c`, `-create` | Open a classic lobby |
| `-c 11`, `-create 11` | Open an 11v11 lobby with 20 overs per side. The host joins and the other spots stay open. Change overs in Settings or with `-so 10`. |
| `-quick [overs] [size] [difficulty]` | Practice against bots, default two overs and four a side |
| `-duel [overs]` | Open a two-player game, default one over |
| `-sprint [difficulty]` | One over and two wickets per side against bots |
| `-chase [target] [overs] [difficulty]` | Bat once against bots, default 24 in two overs |
| `-j`, `-l`, `-switch` | Join, leave before the start, switch sides in classic |
| `-pl`, `-hltma` | Repost the lobby or see time to expiry |
| `-rematch` | Replay the last non-cup game with fresh autopilot settings |

Difficulty levels are **easy**, **normal**, **hard** and **expert**. Easy favours low numbers. Normal considers the target, balls left, wickets and recent opponent picks. Hard relies more on those patterns. Expert also learns repeating sequences. Bowlers respect the striker's scoring limit. Expert bot captains consider specialist roles and bowling returns. Catch picks stay random. The bot decision function receives no hidden current pick.

## Role preferences and the jersey

Tap the jersey in the classic lobby. Choose a primary role, optionally choose a backup and tap **Save**. The panel is private. The captain can see preferences. **Reset** clears the saved choice. Typed commands and their replies are visible in the channel.

| Command | Effect |
|---|---|
| `-role` | Show this server's preference and your assignment in the current open classic lobby |
| `-role wk` | Prefer wicket-keeper with no backup |
| `-role alr bat` | Prefer all-rounder and take batter as a backup |
| `-role any` | Accept any position |
| `-role reset` | Remove the saved preference |
| `-a @player bowl` | Captain assignment for this game only |

Choose from **bat**, **wk**, **alr** and **bowl**. Saving in a match applies to later teams. A substitute takes the outgoing slot. Duels keep their own rules. Use `-help role` in Discord.

**How the queue works**

1. Captain locks take precedence. Then humans get their primary choices in claim order, followed by backups in backup claim order. Flexible assignments fill gaps before bots.
2. The bot claims your saved choice when you join. Earlier profile creation gives no advantage. Changing only your backup keeps your primary place. Leaving and rejoining or switching teams starts a fresh claim.
3. If two players already hold the two ALR slots in an XI, the next ALR player waits at #1 and can play BAT in the meantime. A primary BAT claimant can displace that backup. When ALR opens, the first eligible waiting player moves up. The lobby updates and mentions promoted players.
4. Fixed lobbies use the selected size's quotas immediately. Flexible teams use the current roster size, so a position can open as the squad grows. Availability shows priority claims, including captain locks. Temporary fillers do not reserve a role.
5. **Cap → Roles** shows matches and requested roles. Select complete groups and **Save**. A swap locks changed assignments. **Locks** lets the captain toggle individual locks. **Fill remaining** previews assignments before applying. **Auto lineup** also clears manual roles. Rematches keep returning players' claim order for unchanged choices and clear captain locks.

## Catch highlights and fielding

The live catch prompt stays on the match card. A successful catch uses the existing wicket banner. A drop leaves a compact orange message with the ball, fielder, batter, original shot, awarded runs, team score and bowler. A diamond identifies a bot. An absent fielder or empty fielding pool is labelled separately.

Open **Score → Analysis → Fielding**, `-analysis`, or a saved game via `-history` → **Fielding**. Choose an innings and page through five chances at a time. The total includes caught and missed opportunities. Catch rate is catches divided by opportunities. Runs from drops are the actual runs awarded. Direct wickets are excluded. Older games without event data cannot show a reconstructed timeline.

The public timeline never includes secret catch guesses. The live **History** button remains specific to the chosen fielder.

## Classic setup

| Command | Use |
|---|---|
| `-so 5`, `-so5` | Set 1–20 overs |
| `-fill [size]`, `-ab 3` | Fill both teams or add individual bots. New players can replace fillers |
| `-c bots` | Host two full teams of 11 named bots as a spectator. Choose overs, toss and start as usual. Bots show 🤖 in the lobby and a diamond on scoreboards. Rematches keep their names. |
| `-diff expert` | Change difficulty before play |
| `-shuffle`, `-swap 3 5` | Host only. Shuffle the teams or swap two players by lobby number |
| `-kick 3` | Remove a player. The host can remove anyone, captains only their own team. The host cannot be kicked |
| `-a 3 wk` | Captains only, for their own team. Assign a role. The bot exchanges roles if required by team quotas |
| `-abb 1 HXI` | Set a scoreboard abbreviation of 1–3 letters or digits for side 1 or 2. Captains can use `-abb HXI`. Use `auto` in place of the abbreviation to restore initials. Manual abbreviations take priority. If initials clash, the bot tries another letter from the last word first. River Riders and Royal Rangers become RR and RRA. If no extra letter fits, it shortens the abbreviation or adds a digit. |
| `-ctn 1 Harbour XI` | Name side 1 or 2. Captains can use `-ctn Harbour XI`. The bot uses the initials of the first three words (HX here), or up to three letters for a single word. A custom code takes priority even after a rename. |
| `-ch @player`, `-cc @player` | Transfer host duties or choose a captain |
| `-dm` | Toggle additional DM prompts |
| `-toss`, `-start`, `-yeet` | Toss, review the start or confirm deletion of the game |

### Mobile lobby

- **Top row** — Green door to join, opposing arrows to switch sides, red door to leave and jersey for role preferences. If icons are unavailable use **Join**, **Switch** and **Leave**. A diamond marks a bot. Humans can take a filler seat.
- **Bottom row** — Captain cap, Settings gear and **Toss**. After the innings choice, **Start** replaces **Toss** in the same position.
- **Settings** opens a private host or admin panel for overs, team size and difficulty. Use **Teams** for names and abbreviations. Flexible size allows equal squads of 4–11. A fixed size limits new seats and requires that many players on each side. **Fill bots** fills to the selected size or balances flexible teams to at least four.
- **Toss** works once overs are selected and both sides have the same nonzero player count. Either captain, the host or an admin can initiate it. A captain calls the coin and the winner chooses the innings. The call and the **Bat first** or **Bowl first** decision each have a two-minute window for humans. Joins and bot fills keep the pending choice open unless the acting captain changes or a team loses its captain. If the toss resets, use **-toss** again. A completed toss stays with the winning side through roster changes. Continue joining or preparing teams after the toss.
- Tap the **MW cap** to manage your own squad. Player menus use a bat for BAT, gloves for WK, bat and ball for ALR and a ball for BOWL. **Roles** lets you select the full group for each role. The bot swaps players while keeping the required counts. Tap **Save**. In **Batting**, select a player and a position, repeat as needed, then **Save order**. The first two open. Remaining players keep their relative order when someone leaves. Newcomers join the end of a saved order.
- **Bowling** saves an opening bowler and preferences for the first 30%, middle 45% and final 25% of overs. In a T20 these are overs 1–6, 7–15 and 16–20. The opening choice takes priority on the first ball. Preferences replace a fixed rotation. Captains can override them live. If the preferred player is unavailable or out of quota the bot picks another eligible player.
- **Auto lineup** restores automatic roles and batting order. **Reset** also clears bowling plans. **Ready** is an optional signal. A new captain inherits the side’s plans. Reopen private menus after squad changes.
- **Start** opens a private review. The **-start** command posts a review in chat. Only the host can confirm or cancel. Teams, roles, overs, size and toss are checked again. Changing the roster invalidates the review. Duels use one player per side. Quick games still start automatically.

### Mobile match controls

The gold toss coin shows **MW** for Heads and **T** for Tails. A bat marks batting. The white seamed ball marks bowling. During play the MW cap opens captain controls and the stumps open **Score**. The numbered balls use cyan for **4** and gold for **6**. Plain digits work exactly the same when custom emojis are unavailable.

The first row holds **0** (defence), the **cap**, **Score** and **Scout**. The next two rows hold **1–3** and **4–6**. The **cap** opens private nominations, substitution invites and a 60-second reconnect break. A star marks the default bowler. **Score** opens a private scorecard. Completed overs and wickets remain in chat. The end-of-innings message shows the batting and bowling cards together. **Analysis** switches a standalone panel to the run chart, and **Scorecard** switches back. When the panel shares a message with the last over or result, **Analysis** opens privately so it cannot replace the highlights. The full scorecard groups batting and bowling by team, with Team A first, Team B second and analysis, player stats and any Super Over last. Use **-history** for older scorecards.

### Wicket cards

The banner shows the dismissed batter’s Discord avatar with a small team badge, their name, runs, balls faced, strike rate and dismissal. Catches credit the fielder and bowler. The team crest replaces the photo for bots or if the photo cannot load within 800 ms. A text summary is available when attachments are blocked.

### Scout

**Public report** · Use `-scout` for yourself or `-scout @player` with a Discord mention. The channel sees the player’s last six completed picks this innings, oldest first. Batters show runs, balls faced and strike rate. Bowlers show wickets, runs conceded, overs and economy. Dismissal and wicket numbers appear separately below the picks. The breakdown counts wickets by number for this innings, even outside the last six. The command resets each innings and stops when the match ends.

Tap **Scout** during a normal delivery or the countdown. Anyone in the channel, including spectators, can see the last six completed picks each for the current striker and bowler this innings. Each reply is private to whoever tapped. Tap again to refresh. The timer keeps running.

Read each row from left to right, oldest first. Each emoji shows the number that player chose. If the bowler picks 2 and the batter scores 4, the bowling row shows 2. Plain digits replace unavailable emojis.

The window follows each player across overs. It starts fresh for substitutes and each new innings. Unfinished balls, AFK replays and secret catch picks never appear. During catches the designated fielder uses **History** instead. See **-help scout** in Discord.

## Captain controls and live play

| Command | Use |
|---|---|
| `-order 3 1 4 2` | Before play, list every teammate once. The first player takes strike |
| `-rotation 7 8` | Before play, set a repeating sequence of 2–20 eligible bowlers. Keep neighbours distinct including the wrap |
| `-order auto`, `-rotation auto` | Clear the corresponding plan and restore prompts |
| `-next @player` or `-np @player` | Queue one eligible teammate for the next batting vacancy or the next over. The bot detects your side. Repeat to replace your pick. |
| `-pass 2` | Transfer your captaincy to a teammate. A bot captain delegates choices to the engine |
| `-live` | Repost the current card or resume after a pause |
| `-auto` | Toggle autopilot. Hosts can use `-auto @player` in practice outside a cup |
| `-vc @player` | Captain names a deputy |
| `-acting @player` | Vote for an acting captain when both leaders are unavailable |
| `-sub @outgoing @incoming` | Captain offers a human replacement, two per side per match |
| `-break` | Captain uses the side’s one 60-second reconnect break |
| `-ready` | Return to bowling and fielding duty |
| `-ff` | Captain confirms a forfeit |
| `-sb`, `-analysis`, `-raw` | Open scorecards, see the run chart or export CSV |

Both captains can use the **cap**, `-next` or `-np` independently. A valid advance pick skips that side’s next dropdown. A saved order or rotation still applies afterwards.

The cap menu stays private. A new advance selection sends the human player a **Get ready!** mention in the match channel. Repeating the same selection through any of the three controls sends no further bot ping. Switching players alerts only the replacement. The live card still pings the player when they need to pick. Answering an open selection prompt skips the advance alert.

The bot pings the relevant captain whenever a dropdown needs an answer, including both captains if a wicket falls on the last ball of an over and both choices are open. A batter gets a fresh ping on returning to strike. Card edits and countdown refreshes do not repeat the ping. The default timeouts are 45 seconds for opening choices and 20 seconds for later changes. Two missed prompts skip further automatic questions that innings. Use the Captain button or **-np** to take part again. Players have 30 seconds per pick by default.

## Cups

A host enters automatically with **-cup create 4** or **-cup create 8**. Players enter or withdraw with **-cup join** and **-cup leave** before the draw. **-cup start** randomly pairs entrants and begins the first fixture. Each fixture is a one-over duel in the same channel. Use **-cup** to display the bracket. The host, an administrator or either next player can use **-cup next**. The bracket records each winner and promotes them automatically. A tie leaves the pairing in place. A host or administrator may close the cup between games with **-cup cancel**.

## Results and records

| Command | Use |
|---|---|
| `-scout`, `-scout @player` | Public [Scout report](#scout) with live picks and wicket numbers for this innings only. |
| `-stats`, `-profile @player` | Career, recent results, streak and badges. Switch between All matches, Ranked and Practice using the buttons, or open a filter directly with `-stats ranked` or `-stats practice`. |
| `-profile ranked`, `-profile practice` | Filter by the player's eligibility. A mention also works |
| `-lb [metric]` | Server top ten. Starts on MVP. Choose a section, then a leaderboard. |
| `-season [year] [discipline]` | Separate UTC calendar-year standings. Choose overall, bat, bowl, field or alr. Try `-season bat` or `-season 2026 bowl`. |
| `-h2h @opponent` | Ranked head-to-head results on opposite sides |
| `-records` | Server leaders in five counting categories |
| `-history` | Ten most recent results and their saved scorecards |

Ranked play requires at least one human on each side who never used autopilot. Individual autopilot users and first-innings forfeits are excluded from ranked figures. Practice rows still contribute to all-games profiles. The bot picks the Player of the Match by weighing a wicket as 20 runs and a catch as 10. If players are level, the winning team goes first, then fewer runs conceded. This score is never shown.

All-time and yearly rankings count above- and below-par contributions equally. Use **-help ranking** or read the [ranking guide](RANKINGS.md). Overall needs 10 ranked appearances. Batting and bowling each need 60 balls in that discipline. Fielding requires five catch chances. All-rounder requires 60 balls faced and 60 bowled. Batting average needs three dismissals for the leaderboard, strike rate requires 30 balls faced, and economy requires 30 balls bowled.

Profile badges reflect the selected scope. Centurion needs 100 cumulative runs, Strike bowler needs 10 wickets, Safe hands needs five catches, On fire needs a current streak of three wins, and Match star needs a Player of the Match award.
## Player profile menu

Use **-stats** or **-stats @player**. Switch between all, ranked and practice matches with the buttons. Choose one of 15 portrait cards from the menu. Each uses the player’s Discord avatar or initials. Open the [sample gallery](samples/portraits/index.html) locally to preview every card. If Discord blocks attachments, the bot keeps the menus and shows text. The selected category stays open when changing filters if the filter contains games.

| Category | What it shows |
|---|---|
| Player overview | Current card with wins, form and career highlights |
| Batting | Innings, runs, balls, not outs, average, strike rate, boundary counts and share, ducks and golden ducks |
| Bowling | Overs, balls, innings, runs conceded, wickets, economy, average, strike rate and hauls |
| Fielding & keeping | Catches, chances, drops, success rate and keeper catches |
| Clutch & recovery | Batting, bowling and set-batter dismissals in tracked 11v11 T20s |
| Milestones & records | Best score, fastest 50 and 100 in balls, milestone counts, best figures, hauls and hat-tricks |
| Recent form | Last five results with runs and wickets, current streak and win rate |
| Awards & badges | Player of the Match, badges and Mid Wicket MVP points |
| Server rankings | All-time overall, batting, bowling, fielding and all-rounder ranks, qualification and career totals |
| Match impact | Signed contributions by role for recent ranked games |
| Career progression | Graphs of rating and place over the last ten ranked appearances across years |
| Head-to-head | Frequent human opponents and results |
| Batting analysis | Shot distribution and dismissals by number |
| Bowling analysis | Pick distribution and wickets by number |
| Hall of fame | Seasonal Orange and Purple Caps plus personal records |

Equal all-time totals share a place. Server rankings always exclude practice. MVP points are runs plus 20 per wicket and 10 per catch. A 3–4 wicket haul and a 5+ haul are separate buckets. A duck is a dismissal for zero with at least one ball faced. A golden duck uses one ball. These summary-based counts can include AFK retirement after facing balls. Detailed tracking begins with the new player_details table. Existing matches still count for totals, but detailed milestones, keeper catches, hat-tricks and pressure figures are not backfilled. See [pressure rules](tests/pressure-500k.md) for thresholds.

## Leaderboard menu

Leaderboards use Discord usernames. If a lookup is still pending or the account is unavailable, the saved name appears instead. Reopen `-lb` or switch categories to refresh the display. Past match scorecards keep their original names.

**-lb** and **-lb mvp** open the all-time MVP leaderboard for this server. The first dropdown changes section and opens its first leaderboard. The second switches metrics within that section. Both update the same message. Type a key directly, for example **-lb fast50**. Equal scores share a rank.

| Section | Keys |
|---|---|
| MVP & awards | impact (MVP), potm (Player of the Match awards), wins |
| Batting | runs, high, average, strike, boundaries, fours, sixes, fifties, hundreds, fast50, fast100 |
| Bowling | wickets, figures, bowlavg, economy, bowlsr, threes, fives, hats |
| Fielding | catches, keeper, catchrate |
| Pressure & breakthroughs | pressure, pressurewkts, setwickets |
| All-time rankings | overall, bat, bowl, field, alr |

All six sections use all-time ranked matches on this server. Catch conversion needs five chances. Bowling average and strike rate need three wickets. Pressure covers tracked 11v11 T20s. Set wickets count batters dismissed on 30 or more. Use **-lb field** for adjusted fielding performance or **-lb catchrate** for raw conversion. **-lb alr** weighs batting and bowling equally across roles. Use **-season** separately for annual rankings. Practice games never count towards the leaderboards.

This game has no run-outs, stumpings or adjudicated team fair-play award. Dot balls and maidens stay off the profile. See the [signed performance trial](tests/penalty-250k.md) for the comparison behind the scoring rules.

## Bot owner

**-performance** sends the bot's owner a private card with live matches, Discord requests, image workers, drawing times, CPU and memory. For an app owned by a team, only the team's owner can use it. Press **Details** for render and upload queues, database and image timings, avatar reuse, REST traffic and the five most recent issues. **Refresh** stays on the current page. Use **-help performance** for troubleshooting.

## When all grounds are full

Use **-help capacity**. The default limit is 200 slots per bot process. Quick tosses and 60-second reconnect breaks reserve their places. An ordinary pause frees the place. If the limit has been reached, **Resume** and **-live** leave the current turn paused. Retry when a game finishes, within the existing pause timeout. Overflow from a restart retries automatically. **-performance** shows occupied slots, including reservations. Its **Details** page reports message queue depth and wait times.

## Match recovery

- If a quick toss times out, use **Toss** or `-toss` again. If the bot reports a failed toss save, tap your choice again on the current card.
- A cooldown can close a cup lobby before play begins. Once eligible, use `-cup next` to retry the pairing.
- If a match or Super Over pauses because saving failed, restore storage and use `-live`.
- The bowler menu and `-next` check whether a legal rotation can cover the remaining overs. See [RULES.md](RULES.md).
