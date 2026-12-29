# Signed match performance trial

Run **node tests/penalty-250k.js** from the project root. [Results](../samples/penalty-report.json) contain mean Spearman correlations across 250 independent servers. The simulator reuses the [pressure trial](pressure-500k.md) with fresh seeds 861720–861969. Each server played 1,000 11v11 T20s. Total 250,000 games, 45,311,357 deliveries and 1,024 ties. The decisions were simulated. No Discord or real player records were used.

For each server the first 500 games produce player rankings and the last 500 measure later output. The first half of all servers produced 2,537,097 batting appearances with at least one ball and 1,844,129 bowling appearances. Of those, 1,408,985 batting and 928,946 bowling contributions were below their role baselines. Each player may contribute in both disciplines. The all-ball measure includes pressure balls. The second figure isolates later pressure performance. These are correlations, not win rates. No separate final data set was reserved after comparing policies.

The baseline is estimated from the first half by role. Subtract expected runs from actual runs for the balls faced. For bowling, subtract expected net impact from actual net impact using three per wicket minus runs conceded, partial credit for chance creation and one extra point for dismissing a set batter. Add 25% of the corresponding role-relative pressure contribution to each discipline. Apply the policy once per player per match per discipline. Keep the same weighted balls and smoothing offsets in every denominator. A zero opportunity contributes zero. Overall scores use primary role, with equal standardized batting and bowling scores for all-rounders. There is no extra penalty for a team defeat. The simulation never modifies saved ranks. The bot now uses the symmetric policy described in [the season guide](../RANKINGS.md).

| Treatment of a negative score x | Future batting | Future bowling | Future overall | Future overall under pressure |
|---|---:|---:|---:|---:|
| Ignore it | .6620 | .1599 | .5043 | .1621 |
| Half | .7458 | .2156 | .5688 | .1847 |
| As earned | .7619 | .2341 | .5813 | .1880 |
| Double | .7619 | .2211 | .5822 | .1906 |
| Floor at −10 | .7517 | .2211 | .5723 | .1855 |
| Subtract another 5 | .6978 | .2113 | .5721 | .1870 |

Recommendation — preserve the signed contribution. Doubling negatives gained .00087 in overall correlation but lost .01301 in bowling correlation. These small differences do not establish a universal optimum. A rank is relative to other players and can move independently of a single performance. Official scorecard totals remain unchanged.
