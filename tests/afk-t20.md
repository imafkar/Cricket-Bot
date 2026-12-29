# AFK stress test for Discord T20

Run node tests/afk-t20.js > samples/afk-t20.json and then node tests/afk-report.js in PowerShell 7 with UTF-8 redirection. The report creates samples/afk-t20.csv. No production rules are changed.

## What the totals mean

Ten deliberately chosen disruptions times four policies times 5,000 games. Each disruption uses its own 5,000 starting seeds shared across policies. Equal weighting is a stress test, not an estimate of how often people go offline in Discord. The blackout deliberately makes 10% of trials unplayable. A played match includes tied scores, successful chases and all-outs including retired-out wickets. Forfeits are separate. Stalled means both sides entirely unavailable. A team with no legal bowling candidate after all permitted remedies forfeits. The model does not wait indefinitely.

## Conditions

One affected side alternates batting first. A specified group disappears together after 6 to 36 legal balls across both innings. In reconnect, three players on one team return together on the first applicable team pause. BothThree removes three random people on each side, with independently selected onset times. Leadership removes the designated captain and deputy (batters 0 and 1) plus two specialists. Outage removes everyone on both teams after 24 balls. All other non-reconnect losses persist. The three plans for scheduling overs, batting styles, progressive repetition and catch histories use the same offline scorer as history-t20.md with specialist batter thresholds 35/50, tail protection until 10 and progressive repetition from the third/fifth shot.

The bench varies between zero, one and two available human replacements. No bot replacements. The fourth control uses two humans but no emergency second over. The standard control with two replacements and no second over isolates the cap's effect, in place of testing a shorter wait. One of two leaders must authorize. Bench players accept immediately, stay online and inherit the entire slot, including quota, score state, streaks and history. They are assumed equally skilled. No substitute is recruited if the absent player never needs replacement. Sub priority follows the first need to bat or bowl. No reset of dismissal or bowling quota. Timeouts consume no legal balls.

## Simplifications

The experiment models timeouts as blocks, not Discord wall time. A persistent absent striker is moved to the end after one three-miss block and retired out after another. If the queue is exhausted, the last player can be recalled immediately. Missing fielders drop the catch on first discovery and are excluded from future catch selection until available or substituted. No separate catch-only batter timeout or captain decision delays are modeled. Captaincy otherwise follows the schedule and automatic choices. A missing bowler is replaced mid-over, debiting only legal balls to each slot. No player from the immediately preceding over may bowl in the next. This stricter interpretation also covers split overs. Eligible front-line bowlers are preferred before part-timers. Exhaustion or the consecutive-over rule alone cannot expand quotas.

With persistent absences each six-miss emergency is approximated by two failed three-miss checks when no eligible main bowler is found and at least one missing main bowler has quota left. The first unlocks normal one-over fallback. If no legal batter can cover, another failed check sequence permits two overs total per batter. Both checks can occur before the same delivery. The model cannot measure actual waiting time or the effect of a different timeout length. Under noExtension the second check never raises the cap.

The affected team's point share counts ties as half and forfeits as losses or wins. In symmetric cases it measures the designated first side, with alternating batting order. Per-cell sampling error near 50% is about ±1.4 percentage points before modeling uncertainty. No-AFK completion and reconnect controls and team quotas are checked automatically.
