# T20 protection and catch test

Reproduce with Node 22 from the project root in PowerShell 7 or another UTF-8 shell.

    node tests/upgrade-trial.js > samples/upgrades-200k.json
    node tests/upgrade-report.js

The four scenarios share seed blocks for comparison, starting at 806510902. Each has 50,000 completed matches including replays. See captain-trial.md for lineup, three captaincy plans, full bowling allocations, role limits, repeat penalties, batting styles and defensive zeros. No production code runs apart from the number chooser. Each side has four specialist batters, one keeper, two all-rounders and four specialist bowlers. Only the last two roles bowl.

- baseline uses the previous captain-led rules. Each catch challenge uses independent uniform guesses.
- bat extends three-option protection through 34 and two-option protection through 49 for specialist batters only. The keeper retains 30/45 thresholds.
- catch tests a new fielding choice. The batter's unrevealed positive pick sets the correct group. Three options group 1/4, 2/5, 3/6. Two options group odds and evens. Fielders see protection level and the last six personal batting selections, never the current pick. There is no additional catch decision for the batter. On unchanged protection, the simulated predictor excludes the previous number and adds one vote per legal number plus its frequency in recent history, then picks the highest group with uniform tie breaks. On reduced protection, the repeat penalty reveals the exact previous number. The predictor exploits that information. A human bowler knowing their own pick also knows the answer on a match, so private choices and communication matter. No communication is modeled.
- both combines bat and catch.

For each plan, 20,000 equal-policy matches include 10,000 pairs with identical starting conditions and different catch RNG streams. Subsequent events may diverge. Flips use decisive pairs only. The new rule only rerolls tied guesses when both teams predict. Lower sensitivity is expected when guesses are deterministic, and does not by itself indicate skill. All-six is the share of team appearances with at least six decisions for each player. The new catch rule removes one batting decision on every challenge. Catch conversion is successful catches divided by all challenges.

A further 10,000 matches per plan test full history use versus ignoring opponent history in batting and bowling, with random catch guesses for the latter team. Another 10,000 isolate predictive fielding versus random fielding with the same adaptive batting and bowling on both sides. This is a placebo comparison for the two plans without the new catch mechanism. The last 10,000 test replacing one opposing specialist batter's positive picks with uniform draws. Shares count ties as half and each comparison splits evenly across attacking and cautious styles. The captain trial role-replacement test is described in captain-trial.md.

Near 50%, a 10,000-match win share has a nominal sampling margin of roughly one percentage point at 95% confidence. Tiny differences are inconclusive. The batting agents do not learn to game the new groups. The experiment measures these specific strategies and cannot estimate a universal skill or luck percentage.
