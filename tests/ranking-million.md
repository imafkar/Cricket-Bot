# Mid Wicket ranking experiment

Run from the project root on Node 22.19. The first command writes a large ignored scratch file tests/ranking-data.log. The second writes samples/ranking-trial.json. The third verifies the standalone ranking candidate.

    node tests/ranking-million.js
    node tests/ranking-report.js
    node tests/ranking-check.js

## Design

1,000 independent simulated servers each played 1,000 completed 11v11 T20s, totalling 181,172,363 legal balls and 3,782 ties. Seeds 831720 through 832719. Each server has 132 players with fixed roles. Each side has four batters, one keeper, two all-rounders and four bowlers. Four equally sized scenarios cross equal or uneven selection probabilities with specialist rotations or four part-time overs. Top five, all-rounders and tail rotate within their bands. The second innings stops on reaching the target.

The offline simulator uses systems/rules.js for shot limits, repeat penalties and score protection. Synthetic players vary in attacking, guessing from recent picks and catch behaviour. Each has a 30% shared ability component in batting and bowling and an independent fielding parameter. Players cannot see opponents' current picks. No AFK, substitutions, changing roles or Discord activity. This is a model of play, not observed human behaviour.

The first 500 matches per league determine rankings. The last 500 check forward performance. Candidate selection uses the first 500 leagues and evaluation uses the remaining 500. Expanded smoothing and qualification checks were exploratory follow-ups after inspecting initial results, so the final figures are not a blind validation. The primary score is mean within-league Spearman correlation to the input skill, not percent accuracy. The secondary check measures correlation to future role-relative runs per ball minus six per dismissal, or runs saved per ball plus six per wicket. Overall future impact weights those two by actual workload and includes 10% fielding. These proxy values are assumptions.

## Candidate for ranked T20s

For each role in the same server and season, compute R = total runs / balls faced, C = (runs conceded - 3 times wickets) / balls bowled. Use totals across players. Rank highest first with equal scores sharing a place.

- Batting = (runs - R times balls faced) / (balls faced + 90).
- Bowling = (C times balls bowled - runs conceded + 3 times wickets) / (balls bowled + 720).
- Overall = standardize the batting and bowling scores separately across the server. Use batting for BAT and WK, bowling for BOWL and the mean of both for ALR. Standardize the result within each role before ranking everyone together. Standardizing means subtract the mean and divide by the population standard deviation. Use zero when there is no variation.

The denominator offsets pull small samples toward average. 720 was the largest tested offset, not a proven optimum. A wicket counts relative to the usual number for that role. A negative score means below the role baseline. Require 60 balls for each discipline separately and 10 games for overall. Show unqualified players as provisional. Small servers with few peers per role and players changing roles need further testing before deployment.

| Metric | Existing baseline | Candidate | Baseline future | Candidate future |
|---|---:|---:|---:|---:|
| Batting vs runs | .124 | .878 | .113 | .716 |
| Bowling vs wickets | .089 | .475 | .047 | .236 |
| Overall vs season rating | .155 | .724 | .110 | .545 |

In the evaluation leagues 47,889 of 48,000 bowlers qualified at 60 balls. Raising this to 480 balls left 33,769 and gave .523 skill correlation. The populations differ. Keep the lower threshold for access. A 5% fielding alternative produced .723 overall, close to .724. The benchmark defines overall skill as 90% primary ability plus 10% fielding, so the role-based method has a built-in advantage. Team ratings measure a different goal. Batting positions were rotated within bands, not separately evaluated.

## Reading the JSON

Each vector holds skill correlation, future correlation, correlation with games played, then the fraction of predicted top-decile players in the simulated skill top decile. The first two categories each test three baselines plus 30 cost@offset combinations. Overall tests four baselines and 117 blends. Blend names list workload scheme, fielding weight, team rating weight, batting dismissal cost, bowling wicket credit and optional bowling offset. The default offset is 90. Scenarios are equal then uneven attendance without part-time overs, followed by the same pair with part-time overs.
