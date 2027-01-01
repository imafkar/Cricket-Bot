# Mid Wicket · Private Discord launch checklist

Build / commit ______  Host ______  Date ______  Test lead ______  Devices ______

Tick only observed passes. Mark anything else FAIL, BLOCKED or N/A with a reason. A simulated pass does not count as a Discord pass. Record the channel, message link, UTC time, device, role, steps, expected and actual outcome for any failure. Keep tokens, private picks and database files out of shared reports.

## 1 · Prepare a safe rehearsal

- [ ] Use a test bot and separate persistent test database on the intended host. Run one instance. Check the deployed commit includes the audit fixes and scripts. Restart once and confirm the bot reconnects without duplicate replies.
- [ ] Create two private match channels, a read-only-for-spectators test area where they can still interact, and a channel where the bot cannot attach files. Give the bot normal production permissions in the match channels. Avoid Administrator so permission tests mean something.
- [ ] Recruit two humans for the duel, four for a cup, and preferably eight for controlled 4v4 plus two reserves and a spectator. Fill bots for routine play. Use humans in the roles that must make scripted picks. Use volunteers with test accounts for AFK penalties.
- [ ] Cover desktop and a phone. Ideally include iOS and Android, narrow screens, larger text, one member with DMs closed and another with DMs open. Enable mentions on test devices. Check channel mentions separately from push notifications.
- [ ] Record original configuration, back up test data and open host logs. As owner check `-performance` → Details privately. An ordinary member must not get operator details.
- [ ] Run `-ping`, `-help`, `-help protection`, `-help scout`, `-help team`, `-help afk` and `-help ranking`. Expect one response per command, working menus and no missing icons or errors.

## 2 · First smoke test with two people

- [ ] A sends `-duel 1`, B sends `-j`. Settle the toss and confirm Start. Label whoever bats first X and the other Y. One match starts, both people see the correct role and only the intended captain can answer each toss stage.
- [ ] On ball one X picks 4. Before Y answers, check both screens. Only X sees the chosen number. Try a second pick from X. It cannot replace the first. Y picks 1. Expect 4/0 after 0.1 overs.
- [ ] Use this script. The first digit in each pair is the batter's choice. Avoid autopilot and timeouts.

| Innings | Batter / bowler pairs | Expected |
|---|---|---|
| X bats | 4/1, 2/3, 6/1, 1/2, 3/4, 2/5 | Running totals 4, 6, 12, 13, 16, 18. X finishes 18/0 from 1.0. Target 19. |
| Y bats | 6/2, 4/1, 6/3, 4/2 | Totals 6, 10, 16, 20. Y wins by one wicket after 0.4. No fifth ball. |

- [ ] Check final summary, award, Score, Stats, `-history` and both profiles. X has 18 off 6 and Y has 20 off 4. Each bowler conceded the other player's total. Exactly one result is saved. The winning boundary counts in full.
- [ ] Tap a previous delivery and an old toss button. They cannot affect the next match. Expired is fine on obsolete controls, never on a current valid winner's decision.
- [ ] **Audit 3** — Have the original challenger host a rematch. Original host leaves. A third person joins. The new host stays on A and the challenger seat can be filled.

## 3 · Lobby, toss and captain setup

- [ ] Save `-role alr bat` for two humans on a fixed 4v4 side. The first gets ALR. The second sees waitlist #1. Change the first preference. Verify one promotion alert. Repeat with a locked role, unlock and check the preview. Restart and check the saved queue.
- [ ] Use the jersey with and without application emoji. Check private primary and backup menus, Reset and a separate server preference. Verify no change to a match already underway.

- [ ] Open `-c`. Check door Join, Switch, door Leave, cap, gear and Toss in two rows. Join twice, switch and leave. Each user occupies at most one seat. Repost with `-pl`. No duplicate lobby.
- [ ] Set overs with Settings and `-so 2`. Try 0 and 21. Invalid values cannot overwrite a legal choice. Test fixed size 4 and flexible size. Reject 3v3, 3v4, 4v5 and an underfilled fixed lobby at start. Equal 4v4 and 11v11 can start.
- [ ] Try `-fill 4` then replace a filler by joining. Check both team counts, bot markers and human captain assignments. Try `-c bots` separately. Expect 22 distinct bot names, spectator host and automatic decisions.
- [ ] Name teams River Riders and Royal Rangers with `-ctn 1 River Riders` and `-ctn 2 Royal Rangers`. Expect RR and RRA. Try `-abb 1 HXI`, rename, then `-abb 1 auto`. Manual choice survives renaming, auto recomputes, both sides stay distinct and at most three characters.
- [ ] As an ordinary player try host settings, shuffle, kick, role edits and Start confirmation. Unauthorized changes fail. Transfer host and captain with `-ch @player` and `-cc @player`. Old permissions should no longer apply.
- [ ] In the cap panel set roles, save batting order and opening bowler. Check BAT bat, WK gloves, ALR bat and ball, BOWL ball. Save, reopen and verify. A keeper cannot bowl. Check saved openers and bowling preferences in play. Reset returns automatic selections.
- [ ] Set overs and toss at 1v1 in a classic lobby. Have more people join or fill while the caller decides and again while the winner decides. Keep acting captains unchanged. The original buttons still work. A completed decision survives filling. Start remains a separate step.
- [ ] Repeat with each team winning, both Bat first and Bowl first, fast taps while graphics load, double taps and a non-winner tapping first. MW is Heads, T is Tails. One call, one winner, one decision. Verify the actual batting team on ball one.
- [ ] Change the acting captain mid-toss or remove a team's captain. Old authority must not decide. If reset, a fresh toss works. Reposting the lobby alone must not invalidate a legitimate choice.
- [ ] **Audit 7** — One tester starts Toss while the host confirms deletion with `-yeet`. No actionable orphan toss survives. A new lobby works in that channel.
- [ ] **Audit 9** — In `-quick 1 4` let the human call or innings decision expire, normally two minutes. Tap Toss again. A new toss works, fixed squads remain locked and a completed decision starts automatically. Repeat via `-toss`.
- [ ] Tap Start, cancel, review again and change the roster before confirming. Stale review fails. Fresh host confirmation starts exactly once even on double tap. Repeat via `-start`. A non-host cannot confirm.
- [ ] Leave a spare lobby unused until its displayed expiry. It closes, old buttons stop working and the channel can host another match.

## 4 · Mobile, privacy, notifications and Scout

- [ ] Check the first row is 0, cap, Score, Scout. Next rows are 1–3 and 4–6. Test one-handed on a narrow phone with larger text. No clipped numbers, confusing wraps or controls hidden by large media. Check cyan 4 and gold 6, and plain-label fallbacks if custom emojis are unavailable.
- [ ] Spectator tries a pick, captain action and catch. No state changes. Test rapid simultaneous picks and slow mobile data. Exactly one delivery resolves. During countdown old taps never become the next pick. The next valid player gets a usable turn.
- [ ] Toggle `-dm` before a match. Try closed DMs, open DMs, responding by DM and tapping the card for the same delivery. One pick counts, no secret leaks and channel play continues. In two games try the wrong DM turn code. Neither game changes.
- [ ] Leave openers and rotation unset and give both captains several eligible humans. Check opening prompts, wicket replacement, next over and a wicket on ball six. Both captains get mentions when both decisions are open. No redundant prompt for a valid saved choice.
- [ ] Use `-next @player`, `-np @player` and the cap to queue the same person. One advance alert only. Change the pick and only the replacement gets a new alert. At their turn the chosen player gets a fresh play mention. Test batting and bowling independently.
- [ ] Score odd runs twice and check the original striker is mentioned again when back on strike. Repeated edits should not ping them again for the same turn. Check with notifications enabled and the app in the background.
- [ ] Have a spectator tap Scout while a pick is locked. Both current players' last six completed picks appear privately, oldest first. For batter 4 vs bowler 2 the bowling row shows 2. No current choices, secret catch picks or AFK replays. Timer continues.
- [ ] Run `-scout @player` in the channel after a wicket. Expect public batting runs/balls, bowling wickets/runs/overs and relevant wicket numbers. Check rollover on the seventh pick, persistence across overs, reset for a new innings or substitute, and no historical data after the game.

## 5 · Scoring and catches in classic team play

Use separate innings for destructive cases. Arrange human players in the needed roles. For a fresh positive matched pick, use the score before that ball and avoid repeating the previous pick.

| Role | Three choices | Two choices | Direct wicket | Batting zeros per innings / over |
|---|---|---|---|---|
| BAT | 0–34 | 35–49 | 50+ | 6 / 2 |
| WK | 0–29 | 30–44 | 45+ | 6 / 2 |
| ALR | 0–14 | 15–29 | 30+ | 2 / 1 |
| BOWL | None | 0–9 | 10+ | 1 / 1 |

- [ ] Test the scores immediately below and at each threshold above. Equal positive picks give the listed catch range or a direct wicket. A legal different pick scores the batter's number.
- [ ] BAT picks 6, 6, 6 against 1, 2, 6. Expect two catch choices on the third. Choose different catch numbers. Score moves from 12 to 15, striker changes and bowler concedes 3 on the drop.
- [ ] Repeat a positive number five times with the first four unmatched, then match the fifth. Direct out. In the two-choice band match the third repeat for direct out. Changing the number resets the streak. An over break or changing ends alone does not.
- [ ] Play 0 against 2. One legal ball, no run. Exceed each zero allowance and check for private rejection with no consumed ball. Bowling 0 is rejected until two credited wickets in succession. On the hat-trick delivery try 0 vs 0 with a batter who has a zero left. Direct out. Next normal delivery locks bowling 0 again.
- [ ] As a specialist bowler batting, hit 6 and 6 then try another 6. Rejected. Play 4 then try 5. Rejected because the three high shots are used. Low numbers remain legal and the over limit resets next over.
- [ ] Match a fresh 5 then deliberately drop. Expect 3 runs. Repeat with matching catch choices for a wicket. Only the selected fielder can view History during the catch. Check ordinary catch, keeper (wk) and caught-and-bowled when those fielders are selected. Do not judge random selection from one game.
- [ ] Let the fielder alone time out for a drop, then use `-ready`. Batter alone missing loses the chance. Both missing get one retry, then out on another double miss.
- [ ] Check odd-run strike rotation and an odd run on ball six. The two end changes cancel. Six legal balls create one permanent over recap. A wicket on the last ball still appears once. A successful chase stops immediately even mid-over.
- [ ] In a full XI dismiss ten batters. Innings ends at ten wickets, no eleventh dismissal or extra selection. Check all ten falls of wicket, bowler credits and score totals.
- [ ] Standard XI T20 limits are BAT 1 over, WK 0, ALR 2 and BOWL 4. Try adjacent overs by the same bowler and a spent quota. Reject both. Short-handed front-line caps may rise. With three overs left and remaining eligible quotas of two and one, the two-over player must go first if that is the only feasible rotation. Check `-next` and the menu.

## 6 · Pauses, AFK and substitutes

- [ ] **Audit 1** — On a slow connection use `-break` as a new card uploads and immediately `-live`. Repeat during a catch. Measure from visible controls. No early timeout or second resolution. Separately let a 60-second break auto-resume. A second break by that side is refused.
- [ ] Miss a normal pick. No score or ball is consumed. A valid pick resets consecutive misses. With a reserve, three batting misses move the batter to last. After returning, three more cause retired out without a bowler wicket.
- [ ] Miss three bowling turns mid-over. Captain gets a replacement, remaining balls are preserved and neither contributor can bowl the next over. `-ready` restores eligibility subject to rest and quota.
- [ ] Make all required humans idle for eight consecutive turns. Expect pause. With batters still responding and the entire eligible attack absent, check recovery reminders. Six bowling misses keep BAT at one over, twelve can raise it to two total. No third increase. Test return during rescue and separately a forfeit after the final 60-second window.
- [ ] Appoint a deputy with `-vc @teammate`. Miss a captain choice. Deputy inherits it. **Audit 8** — Repeat with an autopilot deputy in practice. No extra human countdown. With both leaders unavailable, test `-acting @teammate`. A majority of active humans is required, duplicate votes do not stack.
- [ ] Invite with `-sub @outgoing @incoming`. Wrong player cannot accept. Test decline, replacement invitation and 60-second expiry. No slot spent without acceptance. Accept during a catch. Current delivery settles once before the change.
- [ ] **Audit 6** — Substitute the incoming batter as the wicket graphic posts. Captain menu must reflect the updated squad and accept a different eligible batter. Replaced player cannot pick.
- [ ] Substitute a bowler who has used 14 of 24 balls. Replacement has 10 left. Verify inherited role, batting protection, streak, shot limits and dismissed status. Personal figures stay separate. Reject a third completed substitution on the same side, bots, opponents, returning players, duel and Super Over replacements.
- [ ] In isolated ranked test games check one incident per player per match. First warning, second 10-minute cooldown within 24 hours. Practice stays available. A player on cooldown cannot enter a ranked match or join as a ranked replacement.

## 7 · Results, records and formats

- [ ] Force a keeper drop, bot chance and AFK miss. Each resolved drop has one orange alert with the correct original number and award. A take has one wicket banner. Compare Score → Analysis → Fielding and the saved game in history after restart. No secret guesses appear.

- [ ] Inspect a human wicket card on mobile. Correct avatar or crest fallback, name, runs, balls, strike rate, dismissal and bowler. Try a long display name and a bot. Important text stays readable, including near Discord's ALT badge.
- [ ] Check final over, innings batting and bowling, match summary and Player of the Match. Each appears once. No empty panel for an unplayed chase. Totals agree across cards, `-sb`, `-analysis`, `-raw` CSV and `-history`. Score tabs group A batting/bowling, B batting/bowling, then remaining actions. Private navigation cannot overwrite shared highlights.
- [ ] Tie a one-over duel by having both batters play six 2s against six 1s. Both make 12. Start Super Over once, double-tap and play to a result. One wicket per duel side, up to two in team play. Tie-break figures stay separate from careers.
- [ ] Cancel then confirm `-ff` as captain in separate attempts. Only confirmation ends play. First-innings forfeit is excluded from ranked figures. Old buttons cannot change the saved outcome.
- [ ] Play `-quick 1 4`, `-sprint` and `-chase 12 1`. Check automatic practice setup, Sprint's two wickets, and a single chase with the requested target. Try easy, normal, hard and expert. No bot should make illegal picks.
- [ ] Compare `-stats`, `-stats ranked`, `-stats practice` and `-stats @player` before and after a human duel and a bot-only-opposition practice game. All-time is default. Practice must not move ranked totals. Autopilot users do not receive ranked figures.
- [ ] Open all 15 portrait categories, switch filters, check avatars and a new user with no data. Try `-lb` MVP, batting, bowling, fielding and all-rounder sections, `-season`, `-h2h @opponent` and `-records`. Verify current server only. Check ranking eligibility before treating an empty board as a defect. Overall needs 10 ranked games, batting or bowling 60 respective balls, fielding five chances and all-rounder 60 balls each way.
- [ ] Four humans run `-cup create 4`, `-cup join`, `-cup leave`, rejoin and `-cup start`. Check bracket with `-cup`. Tie one game, retry with `-cup next`, then finish the bracket. Tie retains pairing, wins advance once. Test cancel between games and unauthorized attempts.
- [ ] **Audit 2** — Use a ranked cooldown participant in a cup fixture. No stuck Starting screen. Expect a reason and released lobby. After eligibility returns, `-cup next` retries the same pairing.

## 8 · Real Discord delivery and host recovery

- [ ] Deny Attach Files in the test channel. Play through a wicket and result. Text fallback stays usable. Restore permission and start another match. Download an original WebP, open it and confirm CSV works. If supporting PNG override, restart the test instance with `MW_IMAGE_FORMAT=png`, verify PNG and revert.
- [ ] Delete the active live message. Use `-live` and check the same score, striker and pending delivery. Remove Send Messages in a spare channel, restore it and recover. No endless errors, double score or duplicate final result.
- [ ] On the test host restart separately during toss call, toss decision, a locked first pick, a catch, a captain menu and a reconnect break. Expect saved stage, same winner or fielder, preserved locked picks and one usable current prompt. Check no hidden picks leak. Complete a game and restart again. History and figures persist exactly once.
- [ ] Restore a backup in a separate directory with the original test process stopped. Check one saved result and one active game. Never connect two instances with the same token or database.
- [ ] Temporarily change `CLOSING_BURST` from 12 to 1 in the staging copy of `config.js` and restart. Finish a game from a button tap and another tied. Inspect grouped final cards, private Analysis, Score, Stats and Super Over. Restore the original setting and restart.
- [ ] Start two games in different channels with overlapping players. Repeat in a second private server if available. Commands, cards, captain rights, Scout and statistics stay isolated. Same player in two games can distinguish prompts.
- [ ] Increase gradually to 5–10 parallel private channels using volunteers and bot-filled matches. Finish several together while others use Stats and Score. Watch owner performance details and logs. Record last-result latency, delayed controls, upload failures, queue recovery and memory after cleanup. Back off if errors persist. Do not replay the 200-match simulator against Discord.
- [ ] Inspect actual channel history after cleanup. Wickets and completed over recaps remain, obsolete live strips disappear. Count one saved result and one award per completed match. A live strip edited into a permanent over recap is expected.

## 9 · Controlled failures outside Discord

Run `node tests/audit/probe.js` on the release checkout with dependencies installed. Expect 14 checks, zero failures. Do not fill a real disk, damage SQLite or deliberately break production rendering. These cases need simulated failure injection unless you have an isolated staging fault harness.

- [ ] **Audit 4** — Fail saving a toss call and then an innings decision. Previous stage remains usable, retry succeeds and a quick match starts once.
- [ ] **Audit 5** — Fail the Super Over startup save. Game pauses, then `-live` resumes after recovery without a duplicate result.
- [ ] **Audit 10** — Force the final innings panel builder to throw. The error is logged. Result and award still post once even though that panel cannot be built.

## Sign-off

- [ ] Block launch for leaked choices, wrong scores, lost or duplicate results, broken permissions, frozen matches, expired current controls, cross-server data leaks or unrecoverable restarts.
- [ ] Retest each fixed defect on the exact release build. Document any untested device, format or hosting condition. Keep untested optional features out of the initial rollout where practical.
- [ ] Restore test settings, check backup and rollback availability, and start with a small group. Monitor the first real games before widening access. Private rehearsal cannot certify 200 simultaneous live Discord matches.

Passed ____  Failed ____  Blocked ____  N/A ____  Decision ____  Reviewer ____

References — [Commands](COMMANDS.md) · [Rules](RULES.md) · [Audit](AUDIT.md) · [Test instructions](TESTING.md) · [Performance](PERFORMANCE.md)
