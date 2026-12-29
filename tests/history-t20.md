# T20 catch-history experiment

Reproduce under Node 22 in PowerShell 7 using UTF-8 redirection.

    node tests/history-t20.js > samples/history-t20.json
    node tests/history-t20-report.js

Seed 32816654. Sixteen cells of 12,500 matches each, with different seeds per match. Two batting styles, four catch-selection habits and two fielding comparisons receive equal weight. This is a stress test of plausible behaviors, not a measured distribution of human play.

11v11 and 20 overs maximum. Uses the previous captain trial's schedules and tactics (see captain-trial.md), four specialist bowlers and two all-rounders covering all 20 overs. BAT thresholds 35/50, WK 30/45, AR 15/30, BOWL two choices until 10. Matched repeated positive shots lose one protection level. No additional bowling or retirement mandates. All teams can read previous batting and bowling picks. Aggressive batters defend infrequently. Cautious batters defend more often and reroll a repeated positive shot once.

The two catch participants each independently select one of the two or three options. The model does not derive catch choices from the current batting shot. The predictor uses the most frequent valid number from the last five catch selections made by this batter this innings, with random tie breaks. It ignores previous 3s during a two-choice challenge. New batters start with empty history. The simulated fielder has no access to the incoming choice. Catch picks have their own random streams. A successful catch ends the innings for that player, so prior catch choices are always from drops.

Random selects uniformly. Favorite forces a player's preferred valid option on 40% of challenges, otherwise uniform. Repeat forces the previous choice 40% of the time if still legal. Vary forces a different choice 40% of the time if the previous one is still legal. Both use uniform picks otherwise. Within a match both sides use the same habit. This predictor does not adapt its strategy to detect deliberate switching.

Equal means both sides use catch history. Points measure chasing success. Edge means one side consults the history while the other guesses uniformly. Points measure history-reader success, alternating batting order. Ties count half. Margin of sampling error near 50% is approximately 0.62 percentage points per 25,000-game habit comparison. No universal skill percentage can be derived.

The target is inclusive from 78 through 96 legal balls. All innings count, including successful chases and dismissals. Means use balls, with cricket notation only after rounding to the nearest ball. The CSV reports match counts, mean balls and percentages. The JSON retains raw totals. The 20-over ceiling stays in effect. No match timer or player engagement data is simulated.
