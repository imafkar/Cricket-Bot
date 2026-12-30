const { StringSelectMenuBuilder } = require("discord.js");
const views = require("../utils/views");
const { send } = require("./reply");

const PAGES = {
    start: {
        label: "Getting started", emoji: "🏏",
        text: `**Fastest way to play**
\`-quick\`  you and some bots, 2 overs
\`-quick 5 6\`  5 overs, 6 players a side

**With friends**
\`-c\`  open a lobby. Choose Settings for overs, then Toss. The host reviews and confirms Start match.
\`-c bots\`  host an 11 vs 11 bot match as a spectator

**How a ball works**
The batter and the bowler each secretly pick a number on the match card.
• **Different:** the batter scores the number they picked
• **Matching picks** give a catch or a direct wicket based on role, score and repeats.
Tap a number once. Invalid picks show your limits privately. You have 30 seconds. See Protection, Catches and AFK in this menu.`
    },
    protection: {
        label:"Protection and anti-spam",emoji:"🛡️",
        text:`**Use your score BEFORE the ball.** A match gives 3 choices, 2 choices or a direct wicket.
**BAT** 0–34 / 35–49 / 50+
**WK** 0–29 / 30–44 / 45+
**ALR** 0–14 / 15–29 / 30+
**BOWL** 2 choices below 10, then direct out.

**Repeating a positive number**
1st and 2nd · normal protection
3rd and 4th · lose one level (3 → 2, 2 → out)
5th onward · direct out if matched

Start on 30 as BAT. Two sixes take you to 42. A third 6 matched by the bowler is out. Change to 4 and you have two choices again.

Only your own picks count. Changing numbers, including playing 0, resets the streak. Drops, over changes and changing ends do not. A duel always ends the wicket on a match.`
    },
    shots: {
        label:"Shots and hat-tricks",emoji:"🔥",
        text:`**Defend with zero** for no runs. It counts as a ball. Limits per innings / per over
BAT & WK · 6 / 2
ALR · 2 / 1
BOWL · 1 / 1

**BOWL batting** · two sixes and three total selections of 4, 5 or 6 per over. 6 6 5 is legal. After that only 1–3 or an available zero remain. Drops count towards these limits.

**Bowling** · 1–6. Two consecutive credited wickets unlock 0 on that bowler’s next delivery, even across overs. A double zero is always out. A wicketless ball resets the streak.

Defence has its own grey 0 button. An invalid pick shows your legal range privately.`
    },
    catches: {
        label:"Catches and drops",emoji:"🧤",
        text:`The keeper gets half the chances when available. Other chances go to eligible fielders, including the bowler.

Batter and fielder secretly pick from the displayed choices. Match to complete the catch. Fielders can tap **History** for the batter’s last five catch choices this innings.

A drop scores half the shot rounded up. 1 or 2 gives one run, 3 or 4 gives two, 5 or 6 gives three. Odd runs change ends.

An absent batter is out. A missing fielder drops the catch and must use **-ready**. If both miss they get one retry.`
    },
    team: {
        label:"Subs and captaincy",emoji:"🔄",
        text:`**-vc @player** · name a deputy. A missed captain prompt hands control to the deputy.
**-acting @player** · if leadership is unavailable, a majority of active human teammates can elect an acting captain within 60 seconds.
**-sub @outgoing @incoming** · captain invites a human server member. Accept within 60 seconds. Two permanent changes per side across the match. No bots, returns or opponents. A pending delivery settles first. The incoming player inherits the slot’s role, protection, allowances and dismissal status. Personal stats stay separate.

**T20 quotas** · BAT 1, WK 0, ALR 2, BOWL 4. No consecutive overs in team games. Smaller teams may need larger front-line quotas. See the captain menu for balls remaining.`
    },
    afk: {
        label:"AFK and recovery",emoji:"⏳",
        text:`**-break** · captain calls one 60-second reconnect pause per side.
**-ready** · rejoin bowling and fielding duty.

A missed delivery is replayed. Three consecutive batting misses move you to last. Another three after returning mean retired out. Three bowling misses trigger replacement. Completed balls count towards the original bowler’s quota.

When no bowler is available the bot checks for returns. Six misses keep BAT at one over. Twelve unlock two total if front-line bowlers are still absent. Each unanswered availability check counts once. Respond or substitute before the final forfeit deadline.

**Ranked AFK** · one incident per match. In a rolling day the first is a warning, then 10 minutes, 30 minutes, 2 hours and 6 hours for five or more.`
    },
    modes: {
        label: "Modes and cups", emoji: "🏆",
        text: [
            "**Play now**",
            "-quick 2 4 expert  ·  two overs, four per side",
            "-sprint hard  ·  six balls and two wickets each against bots",
            "-chase 24 2  ·  score 24 in two overs",
            "-duel 1  ·  open a one-wicket duel. Your opponent uses -j. Toss and start from the lobby.",
            "",
            "**Knockout cup**",
            "-cup create 4  ·  the host enters first. Choose 4 or 8 players.",
            "-cup join / -cup leave  ·  enter or withdraw before the draw",
            "-cup start  ·  draw the bracket and start the first duel",
            "-cup  ·  see the bracket",
            "-cup next  ·  launch the next pairing or replay a tie",
            "-cup cancel  ·  close between fixtures"
        ].join("\n")
    },
    host: {
        label: "Host and lobby", emoji: "🔑",
        text: `**Settings** · Host or admin sets overs, team size, difficulty, team names and abbreviations. Fill bots tops up both sides.
**Toss** · Choose overs and have equal, nonempty teams. Keep filling after the decision.
**Captain** · Select role groups and save. In Batting, choose a player and destination, then save. Bowling preferences save immediately. Ready is optional.
**Start match** · Host only. Review and confirm when both squads have 4–11 each and meet the selected size. Changes require a fresh review.

\`-j\` \`-l\`  join, leave
\`-switch\`  move to the other side
\`-so 5\`  set overs (1 to 20)
\`-fill\` \`-fill 6\`  even up the teams with bots
\`-ab 3\`  add three bots
\`-diff hard\`  choose easy, normal, hard or expert
\`-shuffle\`  random teams
\`-swap 3 5\`  swap two players
\`-kick 3\`  remove a player
\`-a @player bowl\`  set a role: bat, wk, alr, bowl
\`-cc @player\`  choose a captain. Both captains can start the toss
\`-ctn 1 Harbour XI\`  name a team (auto initials HX)
\`-abb 1 HXI\`  override initials (1–3 characters)
\`-ch @player\`  hand over hosting
\`-dm\`  turn DM prompts on or off
\`-pl\`  bring the lobby card down
\`-hltma\`  time left before the lobby closes
\`-toss\` \`-start\` \`-yeet\`  toss, review start, delete`
    },
    match: {
        label: "During a match", emoji: "🎯",
        text: `\`-live\`  bring the match card down, or resume a paused match
\`-sb\`  scoreboards for each innings, and every player's stats
\`-auto\`  let a bot play for you, and again to take over
\`-auto @player\`  host control in practice only

Tap 1–3 or 4–6. Grey 0 is defence. During catches the fielder can tap History. Score opens a private scorecard. At innings breaks tap Batting, Bowling or Analysis to change the shared page.

**Captains**
Before play use **-order 1 2 3 4** for batting and **-rotation 7 8** for bowling. Use your side’s roster numbers. Use **auto** to reset either plan.
**-pass 2** transfers captaincy to a teammate.
Choose early with **Captain**, invite a human substitute or request a 60s break. The star marks the suggested bowler.
\`-np @player\`  choose your next batter or bowler
\`-ff\`  forfeit

**If you miss a ball**
Batters move to last in the order after 3 misses, and are out after another 3. Bowlers are replaced after 3. See AFK and recovery.`
    },
    ranking: {
        label:"Player rankings",emoji:"🏆",
        text:`**-stats → Server rankings** shows your all-time ranks and qualification.
**-lb → All-time rankings** lists the top ten. Try **-lb overall**, **-lb bat**, **-lb bowl**, **-lb field** or **-lb alr**.
**-season** uses the current UTC year. Add a year or discipline, e.g. **-season 2026 field**.

Earn positive or negative impact by playing above or below your role’s scoring or bowling rate. A poor performance costs its actual shortfall. There is no extra deduction for losing, a duck or missing a batting opportunity.

In 11v11 T20s, pressure contributions count 25% extra in either direction. Bowling credits chances created and dismissing set batters.

BAT and WK use batting, BOWL uses bowling, ALR combines both. Overall ratings centre on 1,000. Qualify with 10 ranked appearances, 60 balls faced for batting or 60 delivered for bowling. Practice and autopilot are excluded.

**Fielding** needs 5 chances. Catches help, drops hurt and small samples are adjusted towards the server catch rate.
**All-rounder** needs 60 balls faced and 60 bowled in any role. Batting and bowling ratings carry equal weight.

**-stats → Match impact** shows the latest contributions. **Career progression** graphs your rating and rank. **Hall of fame** shows cap honours and personal bests.`
    },
    records: {
        label: "Stats and history", emoji: "📊",
        text: `\`-stats\` \`-stats @player\`  browse 15 portrait cards and filter by all, ranked or practice
**Server rankings** shows all five all-time ranks and career totals. See **-help ranking** for scoring.
**Batting analysis** and **Bowling analysis** show completed picks, wickets by number and opponent matchups. **Head-to-head** lists your most frequent human opponents.
**Clutch & recovery** covers tracked 11v11 T20s.
\`-lb\`  opens MVP. Choose a section, then a leaderboard. Try **-lb wickets**, **-lb potm** or **-lb overall**.
MVP gives 1 point per run, 20 per wicket and 10 per catch.
\`-history\`  recent matches and their scorecards
\`-rematch\`  same teams again
\`-raw\`  every player's stats, with a CSV file

**-profile ranked** or **-profile practice** filters your results.
**-season** shows yearly ratings. **-h2h @player** compares opponents.
**-records** lists server leaders. **-analysis** shows the run chart.

Leaderboards only count matches with a real player on both sides. If you use autopilot, that match doesn't count for you.`
    }
};

function helpCard(page = "start") {
    const p = Object.hasOwn(PAGES,page) ? PAGES[page] : PAGES.start;
    return {
        embeds: [views.embed(`${p.emoji} ${p.label}`, p.text).setAuthor({ name: "MID WICKET  •  HELP" })],
        components: [views.row(new StringSelectMenuBuilder().setCustomId("hp").setPlaceholder("Choose a topic")
            .addOptions(Object.entries(PAGES).map(([value, x]) => ({ label: x.label, emoji: x.emoji, value, default: x === p }))))]
    };
}

const handlers = {
    help: async ({ message,args }) => send(message, helpCard(args?.[0]?.toLowerCase())),
    ping: async ({ message }) => send(message, `🏓 Pong! ${Math.max(0, Math.round(message.client.ws.ping))}ms`)
};
module.exports = { handlers, helpCard };
