# One million captain-led T20 matches

Run with Node 22 and UTF-8 redirection in the project root.

    node tests/million.js > samples/million.json
    node tests/million-report.js

The simulator uses ten Node workers, one per rule. The CSV is derived from totals in the JSON. Each scenario reuses the same 100,000 starting seeds from 164703088 onward to make comparisons easier. The run comprises one million simulated matches under ten policies, with correlated comparisons across policies. The two innings and catch choices have separate random streams.

## Decision criteria

Prefer mean innings of 78–96 legal balls, batting-order balance, a measurable benefit for studying opponents, limited success for predictable attacking scripts and meaningful roles. Preserve captaincy with no forced player rotation or retirement. Prefer a simple rule when a more complicated one performs similarly. No scalar fairness score is assumed.

## Design

Per rule, 40,000 games give both teams the same history-aware bot strategy. Half the games use attacking batting on both sides and half cautious batting. Another 40,000 use the same split but only one team's bowlers use opponent shot history. These 80,000 regular games determine the innings length, all-out rate, runs and penalty columns. Scores and all-outs refer to first innings to avoid abbreviated chases. Role turns and chase points are measured under equal strategies. A turn counts each batting, bowling or catch choice separately. The reader column measures the extra information in bowling alone. Both teams can study prior bowling choices when batting. Ties score half.

The remaining 20,000 per rule are stress tests. One XI always bats with the highest legal number for 10,000 matches. Another 10,000 use a personal 6,6,5 cycle capped at the legal maximum. These teams do not defend. Their opponents use ordinary attacking bots. Both sides have standard predictive bowling. The script alternates batting first and second. Lower script points indicate more effective punishment of that tactic. Scripts are deliberately extreme, not estimates of player prevalence. The edge and stress results are win shares, not percentages of skill or luck.

The captain schedules, three pick strategies for the timing of all-rounder overs, score calculations and catch selection model are described in captain-trial.md and history-t20.md. Both sides play 4 BAT, 1 WK, 2 AR and 4 BOWL. Four specialists cover up to four overs each and two all-rounders two each. No forced batter overs. Keeper receives 50% of catch chances. The history picker uses the most common valid number from the batter's previous five catch choices with random tie breaks. Catch habits rotate through random, favourite, repeat and deliberately vary. The tests do not model chat, timeouts or real player psychology.

## Ten alternatives

The progressive reference uses three-option protection until 35/30/15 runs for BAT/WK/AR respectively and two choices until 50/45/30. BOWL gets two choices until 10 runs. Limits on defensive zeros per innings are 6/6/2/1. Tailenders can select at most two sixes and three shots of four or more in an over. The default progressive rule reduces protection by one level on matched third and fourth personal consecutive positive picks and forces direct dismissal on a matched fifth or later. Positive picks must match the delivery to incur any penalty. Changing numbers, including a defensive zero, breaks the streak. See repeat-t20.md for additional details.

| Plan | Single change from progressive |
|---|---|
| progressive | Reference |
| second | One level from the second identical pick, no additional escalation |
| third | One level from the third identical pick, no additional escalation |
| none | No repetition penalty |
| highSecond | Also reduce protection on the second identical 4, 5 or 6 |
| fourth | Direct dismissal from the fourth matching repeat in a streak, meaning on selection four |
| noHistory | Uniform catch guesses instead of using catch history |
| noTail | Specialist bowlers have no batting protection |
| freeTail | Remove the two-six and three-power-shot caps |
| shortAR | All-rounder protection changes at 10 and 25 instead of 15 and 30 |

The direct overrides column counts fifth-or-later (fourth for fourth) matches that would otherwise still get a catch challenge. This is not a count of net additional wickets. At a 50% win share, approximate nominal 95% margins are ±0.49 points for 40,000 games and ±0.98 points for 10,000. Allow for many comparisons, shared seeds, and model uncertainty. Agents do not optimize specific tactics against each rule. Bot results cannot measure enjoyment or establish universal fairness.
