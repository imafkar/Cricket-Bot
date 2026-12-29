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
\`-c\`  open a lobby, then use its buttons to join, add bots, set overs, toss and start
\`-c bots\`  host an 11 vs 11 bot match as a spectator

**How a ball works**
The batter and the bowler each secretly pick a number on the match card.
• **Different:** the batter scores the number they picked
• **The same:** a BAT or WK player gets a catch chance, and an ALR or BOWL player is bowled
• **Catch chance:** batter and fielder pick 1 to 3. The same number is out

BOWL players can bat with 0 to 4 only. You get 30 seconds to pick.`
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
        text: `\`-j\` \`-l\`  join, leave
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
\`-toss\` \`-start\` \`-yeet\`  toss, start, delete`
    },
    match: {
        label: "During a match", emoji: "🎯",
        text: `\`-live\`  bring the match card down, or resume a paused match
\`-sb\`  scoreboards for each innings, and every player's stats
\`-auto\`  let a bot play for you, and again to take over
\`-auto @player\`  the host can do it for someone who left

Pick when the number buttons light up.

**Captains**
Before the toss use **-order 1 2 3 4** for batting and **-rotation 7 8** for bowling. Use your side’s roster numbers. Use **auto** to reset either plan.
**-pass 2** transfers captaincy to a teammate.
Choose early with **Captain** or use the dropdowns during play.
\`-np @player\`  choose your next batter or bowler
\`-ff\`  forfeit

**If you miss a ball**
Batters move to last in the order after 3 misses, and are out after 6. Bowlers are replaced after 3.`
    },
    records: {
        label: "Stats and history", emoji: "📊",
        text: `\`-stats\` \`-stats @player\`  career figures
\`-lb\`  leaderboards, for example \`-lb wickets\`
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
    const p = PAGES[page] || PAGES.start;
    return {
        embeds: [views.embed(`${p.emoji} ${p.label}`, p.text).setAuthor({ name: "MID WICKET  •  HELP" })],
        components: [views.row(new StringSelectMenuBuilder().setCustomId("hp").setPlaceholder("Choose a topic")
            .addOptions(Object.entries(PAGES).map(([value, x]) => ({ label: x.label, emoji: x.emoji, value, default: x === p }))))]
    };
}

const handlers = {
    help: async ({ message }) => send(message, helpCard()),
    ping: async ({ message }) => send(message, `🏓 Pong! ${Math.max(0, Math.round(message.client.ws.ping))}ms`)
};
module.exports = { handlers, helpCard };
