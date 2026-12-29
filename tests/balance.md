# 11v11 balance trial

Offline experiment only. A side has four batters, one keeper, two all-rounders and four specialist bowlers. The keeper bats among the first five. Each group shuffles internally. Two innings, 120 legal balls each, ten wickets, no extras or super overs. No stumpings or timeouts. Catch challenges use independent uniform guesses, with 50% assigned to the keeper and the remainder shared by all ten others. Catch drops score half rounded up. The simulated keeper and batter thresholds are 30/45, all-rounders 15/30, bowlers direct out. Defensive zeros, hat-trick zeros and tail restrictions follow Draft v6 unless indicated.

## Reproduce from the project root

Run these separately. Each emits JSON on stdout and progress on stderr. The initial exploration also covered short matches.

    node tests/balance.js 1000 30521 3 draft,scaled,relaxed,rotate,spread,repeat,yorker,relay,share,read,readOnly
    node tests/balance.js 3000 310147 20 draft,share,balanced,tail,tail20,tailFree,tailRepeat,tailRead,balancedRead,yorker,repeat
    node tests/balance.js 5000 902714 20 draft,readOnly,mix,mixRead,mixTail,mixRepeat,mixSafe,draftSafe
    node tests/balance.js 5000 902714 20 warning,six,hardRepeat

The first command runs all three formats (omit the fourth argument or pass anything except 20 for all formats). The exploratory JSON predates the addition of last-over and all-out counters. Use the last two runs for the comparisons below.

## What the measurements mean

Each variant has 5,000 equal-policy games and 5,000 games with one side using prior batting picks when bowling and the other ignoring them. That side bats first exactly half the time. Ties count half. Equal games measure the chasing side's share of points. First innings measure duration without truncation by a chase. Each decision is one ball faced, ball bowled, or catch challenge pick by either participant. This measures involvement, not the value of a wicket or run. Role averages can hide variation by position.

The simulator uses the project's normal decision function with separate draft scoring, catch and zero logic. No current hidden pick is shared. The reader in mixed plans with reading enabled uses team shot history for a batter's first three balls, then individual history. Standard zero usage on eligible balls is 2.5% with protection and 8% without. The cautious trials use 22% for both, subject to caps and chase constraints. Hat-trick zero attempts use 20% when eligible. These are assumptions. Positive shot selection does not learn the new repeat penalty or model two-option protection differently from three. No human play data was used. The reader edge measures one kind of skill, not an absolute luck percentage. Sampling error near 50% is about ±1.4 percentage points for 5,000 games at 95% confidence, before model uncertainty or selection across variants.

## Final comparison

| Rules | Chaser points | Reader points | First innings balls | Reached over 20 |
|---|---:|---:|---:|---:|
| Draft, specialists and all-rounders bowl | 49.24% | 55.30% | 89.0 | 10.8% |
| Mixed rotation, cautious zeros, no penalty | 50.42% | 55.73% | 99.5 | 28.4% |
| Same, one protection level lost on repeat | 49.63% | 58.60% | 95.7 | 21.5% |
| Same, direct wicket on correctly predicted repeated six | 49.87% | 58.15% | 94.4 | 19.8% |
| Same, direct wicket on every correctly predicted repeat | 50.26% | 60.27% | 89.8 | 13.4% |

Mixed rotation schedules overs 4, 8, 11 and 15 for four different batters, 3, 7, 14 and 18 for alternating all-rounders, and the other 12 for four specialists. These are example assignments inside the existing caps. Rotate the order across games. Repeats refer to a batter's previous personal pick even across overs or strike changes. Only a matched positive repeat loses protection for this delivery. An unmatched shot scores normally. A hat-trick double zero remains directly out.

The one-level penalty is a compromise for playtesting. Full repeat dismissal produced the largest reader advantage but shorter games. Cautious defense and captaincy matter. Even with the compromise, 85.84% of first innings ended all out. Validate with humans before making the penalty standard.

## 200,000-match follow-up

Run from the project root with Node 22. On Windows use PowerShell 7 or a shell that redirects stdout to UTF-8.

    node tests/balance.js 5000 87645123 trial > samples/balance-200k.json
    node tests/balance-report.js

The report checks all 40 cells and writes samples/balance-200k.csv. Each cell contains 5,000 matches. Each of the ten plans uses the same four seed blocks for comparison. All games are 11v11 over 20 overs. The two batting styles are separate environments, with both teams playing the same style within each match.

- Attack uses the ordinary zero policy from the earlier experiments.
- Cautious uses the 22% defensive policy and redraws a repeated positive shot once. The redraw may still repeat. Neither policy sees the other player's current input.
- All readers use team shot history until a batter has faced three balls. The other bowling policy ignores shot history. Both sides use the same batting logic. Every match alternates which side fields first across seeds. The reader percentage measures the advantage from using this specific source of information. It cannot quantify all skill or luck.
- Participation and innings measures come from the 10,000 equal-policy games per plan. All 11 get 6+ is the percentage of team appearances where the least active player made at least six selections. The minimum is averaged separately for each XI. CV is the average within-team population standard deviation divided by mean selections. Lower indicates more even involvement. Each batting pick, bowling pick and individual catch choice counts once, even on a drop. The six-choice threshold is an illustrative benchmark. It does not measure influence, enjoyment or time spent waiting.
- At 10,000 games a single percentage near 50 has a nominal 95% sampling margin of roughly one percentage point. Style-specific cells have roughly 1.4 points. Paired seeds, rule selection and simplified agents mean small differences between plans should be treated cautiously. The previous trial used different seeds and policies.

### Rotation key

Original uses only the four specialists and two all-rounders. V7 uses the mixed rotation above and reduces protection one level on a matched consecutive personal repeat. Early uses the same repeat rule but moves every eligible player's first over into the first ten. Specialists take overs 1, 2, 5, 7, 11, 12, 13, 15, 16, 18, 19 and 20. All-rounders take 3, 9, 14 and 17. Batters take 4, 6, 8 and 10. The keeper has a 50% catch allocation in every variant.

All remaining plans change the early rotation rules as follows.

- noPenalty removes the repeat penalty.
- hard directly dismisses correctly predicted positive repeats.
- highOnly applies the one-level penalty to repeated 4, 5 or 6 only.
- field prioritizes outfielders with the fewest bowling and fielding turns so far for non-keeper challenges.
- tail gives specialist bowlers a two-choice catch below 10 runs.
- rest rotates a surviving batter to the back of the queue every 12 personal deliveries while a queued player has yet to face a ball. Scores, shot history and allowances persist.
- combined adds field, tail and rest together.
