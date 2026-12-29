# Repetition rules for 11v11 T20s

Reproduce with Node 22 in PowerShell 7 using UTF-8 output.

    node tests/repeat-t20.js > samples/repeat-t20.json
    node tests/repeat-t20-report.js

All 200,000 games are offline. Each of four rules receives the same 50,000 fresh starting seeds (715896204 onward). Comparing rules with the same seeds reduces variation. The simulated histories can diverge as soon as the penalty affects an outcome. These are 200,000 matches across four policies, not 200,000 independent seeds.

## Rules

Numbers count consecutive personal selections across overs and strike changes. A different number or zero breaks the streak. A drop retains it. Only a matched positive pick can lose protection. Base protection uses the score before the ball. Losing one level changes three options to two or two to a direct wicket. No rule adds protection to direct wickets.

- second applies a one-level reduction starting with selection two.
- third applies a one-level reduction starting with selection three.
- progressive uses third and forces a direct wicket on selection five onward when matched.
- none retains score-based protection without a repetition penalty.

Extra direct wickets counts matched fifth-or-later selections with three base choices. These would still have a two-choice catch under third. Some of those catches would have succeeded, so the count is not a net increase in wickets.

## Fixed assumptions

The previous catch-history test supplies both fielding predictions and batter catch selections. See history-t20.md and captain-trial.md for details. All teams see up to five previous catch picks. Matchups cycle through random, favorite, repeat and switch tendencies. The original captain schedules use four specialist bowlers and two all-rounders only. BAT protection changes at 35 and 50, WK at 30 and 45, AR at 15 and 30, BOWL has two options below 10. The keeper has 50% of challenges. No forced retirement or equal bowling rotation. Tie points are split.

For each rule, 25,000 equal-policy matches measure participation and chasing success. Another 25,000 isolate the advantage of one team using opposing batting history when bowling, alternating batting order. Both teams keep history for catch and batting decisions. Each group is evenly split between aggressive and cautious agents. They do not specifically optimize for a fifth-shot threshold. The production chooser already discourages some repeated shots independently of the rule. Humans who deliberately spam a number may trigger more penalties.

## Interpretation

The CSV uses legal balls. Divide by six for decimal overs or use quotient and remainder for cricket notation. The target is 78 through 96 balls inclusive. Mean innings length pools both innings equally. Compare the equal rows for team and role fairness. Compare edge rows for the history reader's win share, a measure of one strategic advantage. For each 25,000-game point share near 50%, nominal sampling uncertainty is about ±0.62 percentage points at 95% confidence. Small differences do not establish superiority. Role turns count balls faced, balls bowled and individual catch choices. Participation is only one aspect of role value.
