# Mid Wicket player guide

## A delivery

Pick a number on the match card. A short private confirmation shows your pick and clears automatically. The card shows who has picked. Once the previous delivery and any captain decisions are settled, the card counts down 3, 2, 1 before the next human turn, and then the number buttons switch on. The public view shows who has picked and reveals the numbers when the delivery is settled. A different pick from the bowler scores the batter's number of runs. A matching pick bowls an all-rounder or bowler. A batter or keeper instead gets a catch chance. The batter and selected fielder each pick 1–3. Equal picks mean out. A dropped catch scores zero runs.

| Role | Batting range | Can bowl | Matching picks |
|---|---|---|---|
| BAT | 0–6 | No | Catch chance |
| WK | 0–6 | No | Catch chance |
| ALR | 0–6 | Yes | Bowled |
| BOWL | 0–4 | Yes | Bowled |

An over is six legal balls. Odd scores swap ends and the ends also swap after an over. A regular innings ends at the target, the overs limit or one remaining batter. Duellists play as all-rounders with a single wicket. A tied regular match offers a Super Over. Each side gets six balls and at most two wickets, or one for a duel. A tie-break updates the original win or loss. Its individual runs and wickets stay separate. A tied cup game replays.

A missed normal turn is rebowled. A batter moves to the end of the order on the third miss if a reserve is available. Six misses mean a timed-out dismissal. A bowler who misses three turns is replaced if possible. For a catch, a missing batter is out, otherwise a missing fielder drops it. If more than one game is waiting for your DM, copy the turn code from the prompt and add your number, or tap the card in the correct channel.

## Start a game

| Command | Use |
|---|---|
| `-help`, `-ping` | Browse help or check the connection |
| `-c`, `-create` | Open a classic lobby |
| `-quick [overs] [size] [difficulty]` | Practice against bots, default two overs and four a side |
| `-duel [overs]` | Open a two-player game, default one over |
| `-sprint [difficulty]` | One over and two wickets per side against bots |
| `-chase [target] [overs] [difficulty]` | Bat once against bots, default 24 in two overs |
| `-j`, `-l`, `-switch` | Join, leave before the start, switch sides in classic |
| `-pl`, `-hltma` | Repost the lobby or see time to expiry |
| `-rematch` | Replay the last non-cup game with fresh autopilot settings |

Difficulty levels are **easy**, **normal**, **hard** and **expert**. Easy favours low numbers. Normal samples uniformly. Hard adapts to prior picks in the same role. Expert also weighs wickets, run requirements and balls left. Expert bot captains consider specialist roles and bowling returns. Catch picks stay random. The bot decision function receives no hidden current pick.

## Classic setup

| Command | Use |
|---|---|
| `-so 5`, `-so5` | Set 1–20 overs |
| `-fill [size]`, `-ab 3` | Fill both teams or add individual bots. New players can replace fillers |
| `-c bots` | Host two full teams of 11 named bots as a spectator. Choose overs, toss and start as usual. Bots show 🤖 in the lobby and a diamond on scoreboards. Rematches keep their names. |
| `-diff expert` | Change difficulty before play |
| `-shuffle`, `-swap 3 5`, `-kick 3` | Shuffle, swap or remove by lobby number |
| `-a 3 wk` | Assign a role. The bot exchanges roles if required by team quotas |
| `-abb 1 HXI` | Set a scoreboard code of 1–3 letters or digits for side 1 or 2. Captains can use `-abb HXI`. Use `auto` in place of the code to restore initials. |
| `-ctn 1 Harbour XI` | Name side 1 or 2. Captains can use `-ctn Harbour XI`. The bot uses the initials of the first three words (HX here), or up to three letters for a single word. A custom code takes priority even after a rename. |
| `-ch @player`, `-cc @player` | Transfer host duties or choose a captain |
| `-dm` | Toggle additional DM prompts |
| `-toss`, `-start`, `-yeet` | Toss, start or confirm deletion of the game |

Both captains can start the toss by command or button. Only the calling captain calls the coin, and only the winning captain can choose to bat or bowl. The host and server administrators manage the remaining setup. Captains may change roles for their own team before play. Use the roster numbers shown on the lobby card. Team changes and role reassignment clear saved lineup plans, so set them after the roster is final.

## Captain controls and live play

| Command | Use |
|---|---|
| `-order 3 1 4 2` | Before play, list every teammate once. The first player takes strike |
| `-rotation 7 8` | Before play, set a repeating sequence of 2–20 eligible bowlers. Keep neighbours distinct including the wrap |
| `-order auto`, `-rotation auto` | Clear the corresponding plan and restore prompts |
| `-np @player` | Nominate the next batter or bowler during play, overriding one turn |
| `-pass 2` | Transfer your captaincy to a teammate. A bot captain delegates choices to the engine |
| `-live` | Repost the current card or resume after a pause |
| `-auto` | Toggle autopilot. Hosts can use `-auto @player` outside a cup |
| `-ff` | Captain confirms a forfeit |
| `-sb`, `-analysis`, `-raw` | Open scorecards, see the run chart or export CSV |

Without a plan, a captain gets dropdowns for opening selections and subsequent changes. The default timeouts are 45 seconds for opening choices and 20 seconds for later changes. Two missed prompts skip further automatic questions that innings. Use the Captain button or **-np** to take part again. Players have 30 seconds per pick by default.

## Cups

A host enters automatically with **-cup create 4** or **-cup create 8**. Players enter or withdraw with **-cup join** and **-cup leave** before the draw. **-cup start** randomly pairs entrants and begins the first fixture. Each fixture is a one-over duel in the same channel. Use **-cup** to display the bracket. The host, an administrator or either next player can use **-cup next**. The bracket records each winner and promotes them automatically. A tie leaves the pairing in place. A host or administrator may close the cup between games with **-cup cancel**.

## Results and records

| Command | Use |
|---|---|
| `-stats`, `-profile @player` | Career, recent results, current win streak and badges |
| `-profile ranked`, `-profile practice` | Filter by the player's eligibility. A mention also works |
| `-lb [metric]` | Top ten by runs, wickets, wins, catches, potm, average, strike or economy |
| `-season [year]` | Server rating table for the UTC calendar year |
| `-h2h @opponent` | Ranked head-to-head results on opposite sides |
| `-records` | Server leaders in five counting categories |
| `-history` | Ten most recent results and their saved scorecards |

Ranked play requires at least one human on each side who never used autopilot. Individual autopilot users and first-innings forfeits are excluded from ranked figures. Practice rows still contribute to all-games profiles. The bot picks the Player of the Match by weighing a wicket as 20 runs and a catch as 10. If players are level, the winning team goes first, then fewer runs conceded. This score is never shown.

Season ratings start at 1,000. Winners gain and losers lose a rounded Elo adjustment with K = 24 using the two teams' average ratings. Ties leave ratings unchanged. Rankings are recalculated from recorded eligible games, so a later tie-break is included. Batting average needs three dismissals for the leaderboard, strike rate requires 30 balls faced, and economy requires 30 balls bowled.

Profile badges reflect the selected scope. Centurion needs 100 cumulative runs, Strike bowler needs 10 wickets, Safe hands needs five catches, On fire needs a current streak of three wins, and Match star needs a Player of the Match award.
