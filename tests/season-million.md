# One million 11v11 T20 matches under the proposed rules

Run in PowerShell 7 or another UTF-8 shell with Node 22 from the project root.

    node tests/season-million.js > samples/season-million.json
    node tests/season-million-report.js

The raw JSON contains aggregate counters for 100 blocks of 10,000 games. Starting seeds run from 471208131 through 472208130 without reuse across scenarios. The CSV aggregates blocks by scenario. The report checks counts, seed spacing, outcome totals, legal-ball totals, substitution limits and the clean control. The engine also checks bowling quotas, scores and wicket accounting.

## Design

200,000 matches have no missing players. Each of the following eight stress tests has 100,000 matches. Each affected side alternates batting first. The disruptions begin after 6–36 legal deliveries and persist across innings unless the scenario specifies reconnection.

| Key | Players missing |
|---|---|
| batter | One specialist batter |
| reconnect | Three random players return together during the first applicable grace period |
| twoQuick | Two specialist bowlers |
| threeRandom | Three players drawn from the whole side |
| bothThree | Three random players on each side |
| fourQuick | All four specialist bowlers |
| allSix | All specialist bowlers and both all-rounders |
| leadership | Captain and deputy (both specialist batters) plus two specialist bowlers |

The combined rate weights these deliberately severe cases heavily. It is not a forecast of live Discord completion. No complete-server blackout is included. The all-online group is the pace benchmark. The 13–16 overs band is 78–96 legal deliveries inclusive. Ball and run averages include only matches that finish through play. A tie is a played match. Win shares count ties as half, and the affected team's point share includes losses by forfeit. In symmetric cases it is the arbitrarily designated side A. Roles count decisions per playing slot, including a replacement's actions, rather than per human.

## Assumptions

The simulator reuses the scheduled overs and player policies described in captain-trial.md, history-t20.md and afk-t20.md. Captaincy covers three different timings for two all-rounders and four specialists. Ordinary play has no forced batter overs. Use the progressive rule from repeat-t20.md. The model includes batter thresholds 35/50, keeper 30/45, all-rounder 15/30 and specialist bowler two-choice protection below 10. A matched third or fourth consecutive positive selection reduces protection by one level. A matched fifth or later is directly out. Catch history tracks up to five previous personal choices from the innings. Each scenario has equal parts aggressive and cautious play.

Two ready human substitutes per side are assumed. They accept immediately, remain available and inherit the outgoing slot's state and limits. No bot replacements. A leader is always available for authorization if any teammate is online because the model assumes an acting captain is immediately approved when both officers are missing. No election delays, cooldowns, Discord API failures or real-time waiting are modeled. Substitutions occur when needed for batting or bowling. The grace period is modeled as a recovery opportunity, not elapsed seconds.

Persistent absences use blocks of timeouts. An absent batter without a replacement goes to the back of the queue, then retires out if still absent at the next turn. The bowler can be replaced within an over. Checks for absent main bowlers are compressed into six-miss windows. When no eligible main bowler remains, batters can bowl one over each and then up to two after a second qualifying check. Both checks can occur before the next ball. An unavailable fielder drops the first chance and is then excluded. The simulator does not model a separate disconnection between the batting pick and catch prompt. If no eligible bowling replacement is available after all remedies, play ends by forfeit. Full details are in tests/afk-t20.js.

This trial tests the proposed package together. It has no untreated comparison group for estimating the causal effect of a particular rule and does not measure enjoyment, Discord latency or real player dropout rates.
