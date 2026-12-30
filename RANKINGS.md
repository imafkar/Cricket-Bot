# Mid Wicket rankings

**-stats → Server rankings** shows five all-time rankings and your progress toward qualification. **-lb** opens the all-time MVP board. Choose **All-time rankings** or use **-lb overall**, **-lb bat**, **-lb bowl**, **-lb field** or **-lb alr**. MVP is a cumulative award based on runs, wickets and catches. The performance rankings below compare players within this server.

**-season** uses the current UTC calendar year. **-season 2026 field** shows fielding in 2026. The same five ranking keys work for any year. Each period calculates its own baselines and qualification from individual ranked games. All-time rankings pool every year, so six December appearances and four January appearances qualify a player overall even if neither year qualifies alone. Each board shows up to ten qualified players.

| Table | Qualification | What earns a place |
|---|---|---|
| Overall | 10 ranked appearances | Performance relative to players in your role |
| Batting | 60 ranked balls faced | Runs above the expected scoring rate |
| Bowling | 60 ranked balls delivered | Wickets, runs saved and the quality of chances created |
| Fielding | 5 catch chances | Catch conversion adjusted for opportunity count |
| All-rounder | 60 balls faced and 60 bowled | Equal weight for batting and bowling performance in any role |

One overall appearance means facing or delivering at least one legal ball. A match counts once even if you do both. Until you qualify your rank is provisional. Equal scores share a place, so two players can be first and the next player third. Total runs and wickets still decide the Orange and Purple Caps. The cap leaders can differ from the highest-rated players.

## How negative impact works

Suppose your role averages 3 runs per ball. On 10 balls the expected score is 30. A score of 42 contributes +12 and a score of 18 contributes −12 before pressure weighting. A duck already costs the shortfall on the balls faced. Losing the game does not add another deduction. Missing a chance to bat or bowl contributes zero in that discipline.

The match contribution is measured against the server’s all-time role average. It can change as more matches finish. It is not a direct change in your displayed rating. The rating also depends on your workload and how everyone else performs.

## Scoring details

For each completed ranked game, use the player's actual role and personal figures. Only human ranked rows count. Practice, autopilot users and extra Super Over deliveries are excluded. Team results still determine wins and losses. A tie-break cannot add season points by changing the winner.

1. Batting value is runs scored. Bowling value starts at three per wicket minus runs conceded. Add one for dismissing a batter who already had at least 30 runs.
2. When the bowler creates a catch, split the credit evenly between the actual outcome and its expected value. With n choices, expected value is 3/n minus the rounded-up half shot times (1 − 1/n). The set-batter bonus only applies to an actual dismissal. Official runs, catches and wickets stay unchanged.
3. Calculate the server's value per legal ball for the same role and selected period. Subtract expected value for the player's workload. For a role with only one participant use the server pool. A player alone on the server has no comparison and stays neutral.
4. In 11v11 T20s add 25% of the signed residual on pressure balls, measured against the separate pressure rate for that role. Each ball counts once even if several conditions apply. A shortfall of 4 on pressure balls costs another 1. See [pressure conditions](tests/pressure-500k.md) for the pre-ball thresholds, recovery and self-created pressure checks. Other formats use the basic scoring formula without the pressure component.
5. Add the signed contributions. Divide batting by balls faced + 0.25 × pressure balls faced + 90. Divide bowling by balls bowled + 0.25 × pressure balls bowled + 720. The extra denominators dampen early outliers. Both discipline tables sort highest first.

The overall table standardizes the batting and bowling scores across player-role records. BAT and WK use batting, BOWL uses bowling, ALR averages the two standardized scores. Standardize again among peers in that role. For a lone role member keep the first standardized score. A group with no variation has standardized score zero. Standardization subtracts the group mean and divides by its population standard deviation.

Players changing roles keep their earlier contributions. Overall scores average role scores by appearances. Each discipline combines the signed contributions from all roles before applying its smoothing denominator once. Display the overall score as 1,000 plus 100 times the final standardized score, rounded to the nearest integer. This scale is relative. In a small group a single result can move the standings noticeably.

## Fielding and all-rounder ratings

**Fielding** counts keeper and outfield catches. A chance is a catch or a drop. The fielding rating is 100 × (catches + 5 × server conversion) / (chances + 5), where server conversion is total catches divided by total chances in the selected period. With a server conversion of 70%, a player taking 4 of 5 chances earns 75%. This keeps a short streak from dominating. **-lb catchrate** shows the raw 80% separately. Fielding-only games count for this board even if the player never bats or bowls.

**All-rounder** compares each player's signed batting score with qualifying batters and their signed bowling score with qualifying bowlers. Standardize each discipline separately using the method above. The rating is 1,000 plus 50 times the sum of the two standardized scores, rounded to the nearest integer. Both disciplines must qualify. Players can qualify across different roles. The two new boards leave the existing overall calculation unchanged.

## Six more profile pages

| Page | What it shows |
|---|---|
| Match impact | Signed batting and bowling contributions for up to ten recent ranked appearances across all years. A dash means no opportunity. |
| Career progression | Rating and rank at the end of each of the last ten ranked appearances across all years. Higher points indicate better results. |
| Head-to-head | Ten most frequent human opponents, with wins, losses and ties. Teammates are excluded. Use **-h2h @player** for a specific ranked comparison. |
| Batting analysis | Picks from 0 through 6, usage shares, dismissals by shot and caught versus bowled totals and the five most frequent human bowlers faced. |
| Bowling analysis | Delivery choices from 0 through 6, usage shares and wickets by number and the five most frequent human batters faced. |
| Hall of fame | The server’s three latest seasons with cap leaders and up to ten personal seasons of Orange and Purple Cap honours, including shared caps, plus personal single-match records. Current leaders can change. |

Impact, progression, server rankings and Hall of Fame always use ranked data. Opponents and pick analysis follow the profile filter. Pick counts are visible on the player's public profile after a match finishes. Catch guesses, current live choices and the order of previous picks do not appear in the analysis.

## Storage and upgrades

The bot creates player_insights when it opens SQLite. The additive migration reads saved summaries in batches of 64, recovering roles and sides when available. Earlier ranks are recalculated from existing stats. Missing roles use an unknown group. Existing player_details pressure totals are used where available. The bot cannot reconstruct missing pick sequences, past chance adjustments or missing pressure context. The two number-analysis pages use newly saved pick counts. Old game outcomes and career totals are preserved. Database backups are available through **npm run backup**.

The [250,000-match trial](tests/penalty-250k.md) compared signed penalties using simulated T20s. The role-switch, small-server, display-scale and other-format choices are implementation decisions. The trial does not establish their accuracy for real players.
