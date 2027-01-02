# Mid Wicket match rules

See [season rankings and profile pages](RANKINGS.md) for signed performance scoring, qualification, cap winners and the new analysis views. Use **-help ranking** in Discord.

Use **-help** in Discord. Choose a topic or open **-help protection**, **-help shots**, **-help catches**, **-help team** or **-help afk**. The examples below use the normal 11-a-side, 20-over format. Teams must start equal. The default XI has four batters, one keeper, two all-rounders and four specialist bowlers.

## Each delivery

You have 30 seconds from card delivery to pick privately on the card or by DM if enabled. Captain decisions also start on delivery. The bot corrects the countdown silently after a slow send. Reminders show the same deadline and only target players still choosing at dispatch. Invalid selections show a private reminder of your range and limits. If multiple games need your DM, include the turn code. The shared number pad is visible to everyone. The bot checks your role, turn and limits before accepting any number.

- Different numbers score the batter's pick. Zero is a defensive shot that uses a ball and scores nothing.
- Matching positive numbers use the table below. Read the batter's score **before this delivery**. A direct wicket means bowled without a catch prompt.
- A bowler normally chooses 1-6. Two successive credited wickets unlock 0 for that bowler's next delivery, even across overs. Matching 0 always means bowled. A wicketless delivery or completed hat-trick resets the streak.
- Odd runs swap ends. Six legal balls complete an over and swap ends again. The chase ends as soon as the target is reached. Otherwise the innings ends at the overs or wicket limit.

**-scout @player** shows the channel that player’s last six completed picks and wicket numbers this innings. Use **-scout** for yourself. Anyone in the channel can tap **Scout** for a private view of the last six completed picks each for the current striker and bowler this innings. The window carries across overs and excludes the current delivery. The normal timer continues. See [Scout examples](COMMANDS.md#scout).

## Roles and protection

| Role | 3 catch choices | 2 catch choices | Direct out | Batting zeros per innings / over | Standard T20 bowling |
|---|---|---|---|---|---|
| BAT, batter | 0-34 | 35-49 | 50+ | 6 / 2 | 1 over |
| WK, keeper | 0-29 | 30-44 | 45+ | 6 / 2 | Cannot bowl |
| ALR, all-rounder | 0-14 | 15-29 | 30+ | 2 / 1 | 2 overs |
| BOWL, specialist bowler | None | 0-9 | 10+ | 1 / 1 | 4 overs |

All roles can bat with 0-6 subject to limits. A specialist bowler batting can choose at most two sixes and three total shots of 4, 5 or 6 in one over. For example, 6 6 5, 6 6 4, 4 4 6 and 5 5 5 each use all three power shots. A dropped chance still uses the original shot. Allowances follow each batting slot across strike changes.

## Anti-spam in one example

**Count only your own consecutive shots. A different number resets the count immediately.** The penalty only changes what happens if the bowler matches you.

| Same positive pick in a row | If normally 3 choices | If normally 2 choices |
|---|---|---|
| First or second | 3 | 2 |
| Third or fourth | 2 | Direct out |
| Fifth or later | Direct out | Direct out |

A direct wicket stays direct. Changing ends, completing an over or surviving a drop keeps your streak. A legal zero breaks it.

- Start as BAT on 0. Two unmatched sixes take you to 12. On your third 6 the bowler picks 6. You have two choices. A drop scores 3, so you reach 15 and change ends.
- Later you are on 40. A new pick of 4 matched by the bowler gives two choices. The earlier penalty has gone. A third consecutive 4 matched on 40 would be direct out.
- Start on 30 with no streak. Two sixes get you to 42. If your third 6 is matched, you are out on 42. If it is unmatched, you reach 48.

## Catch decisions

Each resolved chance is recorded once. A dropped or missed chance leaves a permanent text highlight, including when bots field. A successful catch uses the existing wicket card. The Fielding timeline records the original shot and outcome without exposing private guesses.

When available the keeper gets a 50% chance of selection. Otherwise the bot draws from the other available fielders, including the bowler. A lone available keeper takes every chance. Both players secretly choose 1-2 or 1-3. **History** shows the assigned fielder up to five earlier catch picks by this batter in this innings.

Equal catch picks mean out. A keeper catch shows (wk). A bowler catching their own delivery gets a caught-and-bowled dismissal. A drop scores half the original shot rounded up, credited to the batter and charged to the bowler. A 1 or 2 gives 1, a 3 or 4 gives 2, a 5 or 6 gives 3.

A missing batter loses the chance and the responding fielder gets the catch. A missing fielder drops it and leaves the catching pool until **-ready**. If both miss, they get one retry. If both miss again the batter is out and the bowler gets the wicket. The assigned fielder stays in the timeline with no catch or drop. This timeout is excluded from the catch rate. With no fielders available, a chance scores as a drop.

## Captaincy and bowling

[Role preferences](COMMANDS.md#role-preferences-and-the-jersey) decide who fills existing slots before play. Captain locks override automatic claims. Preferences never grant extra slots or change a match in progress.

Captains may rely on their main bowlers. The automatic rotation prefers them. No one who delivered a ball in the previous over can bowl the next over in team play. Limits count actual legal balls, including split overs. WK never bowls.

| Scheduled overs | ALR overs | BOWL overs |
|---|---|---|
| 1 | 1 | 1 |
| 2-5 | 1 | 2 |
| 6-10 | 1 | 3 |
| 11-15 | 2 | 3 |
| 16-20 | 2 | 4 |

If the combined front-line quotas are too small, each front-line player's cap rises to at least scheduled overs divided by the number of front-line players, rounded up. The captain menu shows remaining balls.

- **-vc @teammate** appoints a human deputy. A missed captain selection gives an available deputy the prompt and leadership. A captain removed for inactivity can also be replaced by their deputy.
- **-acting @teammate** votes for a human acting captain when the captain and any deputy are unavailable. More than half the active humans on the team must vote for the same person within 60 seconds. Each person's latest vote counts.
- **-break** gives each captain one 60-second reconnect pause per side per match during an open turn. The match resumes automatically. **-ready** marks a returning player available. It does not restore spent balls, reverse a substitution or cancel a recorded incident.

## Human substitutions

A captain sends **-sub @outgoing @incoming**. The incoming server member has 60 seconds to accept or decline. Only that player can respond. An open invitation can be replaced. Accepted changes wait for the current ball, including a catch, to settle. A game ending on that delivery needs no replacement.

Each side may complete two permanent changes across the match. No bots, opponents, returning players, duels or Super Over replacements. A replacement takes the same role and slot, including prior runs for protection, repeat streak, shot allowances, bowling usage, rest and dismissal status. Replacing a dismissed player cannot create another wicket. Each human keeps their own personal figures. For example, replacing a bowler after 14 of 24 balls leaves 10 balls for the incoming player. Autopilot is separate and excludes the user from ranked figures.

## Timeouts and recovery

A missed normal turn is replayed without using a ball or scoring runs. A valid submission clears that player's consecutive misses for the duty.

1. Three consecutive batting misses move the batter to the end. With no reserve, they stay on strike. After returning, another three consecutive misses mean retired out without a bowler wicket.
2. Three consecutive bowling misses take the bowler out of rotation. The captain can choose a replacement, including mid-over. Use **-ready** to return. Eight consecutive turns missed by all required humans pause the game.
3. BAT already has one normal over. When nobody eligible remains and a front-line bowler is missing with quota left, the bot counts consecutive bowling misses and then one missed check every 15 seconds. Six misses retain the one-over allowance. At twelve, BAT may bowl up to **two overs total**, including earlier balls. There is no third extension. A successful delivery resets the miss count.
4. When no further extension is possible, the fielding side gets a final 60 seconds to return or substitute before forfeiting. A substitution cannot bypass a spent quota.

Only ranked results record AFK incidents. Moving to the back, retiring out or being replaced for inactivity counts once per player per match. Over a rolling 24 hours in one server, the first incident gives a warning, the second a 10-minute cooldown, the third 30 minutes, the fourth 2 hours and subsequent incidents 6 hours. Cooldowns apply to ranked starts and incoming replacements. Practice is available.

## Other formats and storage

Duels have one wicket, direct dismissals on matches and no over-rest requirement. Sprint uses two wickets. A regular tied game offers a Super Over with at most two wickets per side, one in a duel. Tie-break figures stay separate from career totals. A tied cup game replays.

Active match snapshots include private turn state, quotas, substitution offers and recovery deadlines. SQLite adds the afk_events table on startup. Back up the database before upgrading. Older saves receive bowling caps when restored. Picks and allowances missing from older snapshots cannot be reconstructed exactly. Finish existing games before upgrading where practical.

See [commands](COMMANDS.md), [test instructions](TESTING.md) and the [historical simulation assumptions](tests/season-million.md). The simulation modeled instant approvals and compressed timeouts. Real matches wait for participants.

## Keeping a legal bowling rotation

When selecting a bowler now or in advance, the bot checks whether the remaining quotas can cover the scheduled overs without consecutive overs. If any choice allows a complete rotation, it omits only choices that would make that impossible. Automatic choices follow the same check.

For example, with three overs left and only two eligible bowlers with two and one overs available respectively, the two-over bowler must go first, then rest, then bowl the last over. Starting with the other bowler would force consecutive overs.

This adds no overs and changes no role limits. The check skips duels, unavailable bowlers, replacements and split quotas. If no complete rotation exists it leaves the existing eligibility and recovery rules in place.
