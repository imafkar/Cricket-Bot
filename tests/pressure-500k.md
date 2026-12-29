# Clutch ranking trial

Run from the project root on Node 22 with these commands.

    node tests/pressure-500k.js
    node tests/pressure-report.js
    node --test tests/pressure.test.js

The first command creates a local scratch file tests/pressure-data.log. The report is in samples/pressure-report.json. No Discord or database writes. The previous ranking-million simulator exposes an optional trial hook. It remains usable with its original command.

## Population and validation

500 independent servers with 132 simulated players each played 1,000 11v11 T20 matches per server, seeds 841720 through 842219. Total 500,000 completed games, 90,571,914 legal balls and 1,903 ties. Team scores, balls and wickets reconcile for each half of every server. The batting and bowling decisions are synthetic. The simulator reuses the bot's shot ranges, repeat penalties and protection rules. No AFK, substitutes, captain skill or real human match logs. See ranking-million.md for rotations, attendance and player policies. Half the servers add a fixed player-specific change between -0.4 and +0.4 to batting and bowling decision skill during pressure, clipped to 0–1. The other half have no such change. This models stable differences in composure, not fatigue or learning.

For each server, rank on the first 500 games and predict the second 500. Choose formulas on servers 1–250 using 70% all-ball and 30% pressure-only Spearman rank correlation. Report the other 250 servers. A score is a correlation, not a percentage of wins or skill. The measure of later batting output is role-relative runs minus three per dismissal per ball. Bowling uses role-relative runs saved plus three per wicket per ball. The future overall target standardizes those two across players, uses the primary discipline for specialists and keepers, averages both for all-rounders, adds 5% difficulty-adjusted fielding and standardizes within role. This definition favours role-based formulas. Minimum 60 past balls per discipline, 10 games overall. Pressure-only evaluation also needs 10 later pressure balls in that discipline or 10 combined for overall. There are 12 batting, 12 bowling and 72 overall variants. The held-out comparisons below include a post-selection inspection of individual components.

## Situations

The context uses only pre-delivery data. A tight chase uses effective balls = min(remaining balls, 10 times remaining wickets). At most 36 effective balls may remain, with 1.8–4.6 runs needed per effective ball and no more than six per actual ball. A batter cannot claim this bonus if replacing their below-par scoring with 3.2 per ball would remove the pressure. Similarly, excess concessions are added back to the target gap for the bowler check. This limits rather than eliminates gaming.

A recovery requires at least three wickets lost and fewer than 22 runs per wicket lost after correcting for the striker's own slow scoring. A chase must also be feasible by the six-run bound and need more than 1.8 per effective ball. Only the batter gets recovery weighting. Both disciplines qualify in the last 12 balls of the first innings. Flags never stack. Unreachable targets due to role limits can still pass the simple six-run bound.

2,765,980 close-chase balls, 3,089,758 recovery balls and 1,382,542 first-innings finishing balls. Categories overlap. 54,481 close-chase balls received no batting boost and 121,495 no bowling boost after the safeguards. Three deterministic tests cover the thresholds and safeguards.

## Formula

Use the same season and role for expectations. Each ball contributes a signed result, so poor play under pressure hurts too. For batting use runs. For bowling use 3 times wicket minus runs conceded. For a catch chance blend 50% of the actual bowling value with 50% of the expected value at 1/n catch probability for n options, using rounded-up half runs on a drop. Add one point for dismissing a batter already on 30 or more. This generated 3,786,252 set-batter wickets and 7,119,686 drops. The trial tested the two bowling changes together. It cannot separate their individual effects.

Calculate A as total value minus the role mean per ball times balls. Calculate P the same way using only qualifying balls and their own role mean. For extra weight x, rate = (A + x times P) / (balls + x times pressure balls + offset). Offset is 90 for batting and 720 for bowling, carried over from the earlier trial. Tested x of 0, .25, .5, 1, 2 and 4. Batting also tested a three-point dismissal cost. Overall tested 0%, 5% or 10% fielding and 0% or 10% season rating. Fielding uses catches above 1/n expectation with a 1.5 weight in pressure situations and 30 prior opportunities. The test cannot establish the best measure of fielding skill.

## Held-out correlations

| Model | All future balls | Future pressure |
|---|---:|---:|
| Previous batting | .7600 | .3652 |
| Batting +25% | .7593 | .3681 |
| Previous bowling | .2336 | .0582 |
| Adjusted bowling only | .2414 | .0623 |
| Adjusted bowling +50% selected on training | .2411 | .0615 |
| Previous overall | .5814 | .1835 |
| Adjusted overall, no pressure | .5852 | .1866 |
| Adjusted overall +25% | .5851 | .1872 |
| Adjusted overall +25% with 5% fielding | .5841 | .1868 |
| Adjusted overall with 5x pressure | .5565 | .1854 |

Interpretation: pressure is a small trade-off for batting and overall. In servers with no persistent nerves, the batting pressure correlation changed from .3657 to .3652. With nerves it went from .3647 to .3710. Bowling under pressure remains noisy. Prefer the simpler adjusted bowling formula without a separate pressure multiplier. The 25% overall model uses the primary role formula with 25% extra weight in both disciplines, including bowling. It is separate from standalone bowling rank. Neither the fielding nor the team rating add-on won. Treat clutch highlights as recognition rather than stacking points for winning, crossing a milestone or hitting the last ball. Historical summary totals alone cannot recover all context. Record the inputs per ball for future ranked seasons before deploying.
