const { StringSelectMenuBuilder } = require("discord.js");
const signature = require("../utils/signature");
const views = require("../utils/views");
const { send } = require("./reply");

const prefix=require("./prefix");
const PAGES = {
    start: {
        label: "Getting started", emoji: "🏏", hint: "How to play in one minute",
        text: `Mid Wicket is hand cricket for Discord. Every channel hosts its own game.

**Play right now**
\`-quick\`  you and bots, 2 overs, 4 a side
\`-quick 5 6\`  5 overs, 6 a side

**Play with friends**
1. \`-c\` opens a lobby. Friends tap the green door to join
2. **Settings** sets the overs. \`-fill\` adds bots if you're short
3. Tap **Toss**. After the decision, tap **Start** and confirm

**How a ball works**
The batter and bowler each secretly tap a number on the match card. You have 30 seconds from card delivery. Reminders show the deadline and ping players still choosing.
• **Different numbers:** the batter scores their own number
• **Same number:** a catch chance or a direct wicket, depending on role, score and repeats
• **0** is a defensive shot. It uses the ball and scores nothing

**Winning**
Each side bats once. Score more than the other side. The chase ends as soon as the target is passed.

Pick a topic from the menu below, or type **-help commands** for every command.`
    },
    scoring: {
        label: "Balls, overs and results", emoji: "📋", hint: "Runs, strike, ties and time limits",
        text: `**Runs** · An unmatched pick scores that many runs. Odd runs change ends. Six balls make an over, then ends change again.

**Innings ends** when the overs run out, the last wicket falls, or the chasing side reaches the target.

**Choosing numbers** · The keypad is shared and visible to everyone, but picks stay secret. An invalid tap shows your legal range privately. If the host turns on \`-dm\`, you can also reply in DMs. Include the turn code if you're in more than one match.

**Between balls** · A 3 second countdown shows the last result before the next pick.

**Missed a ball?** It is replayed. No ball is used and no runs score. Repeated misses have consequences, see **AFK and recovery**.

**Ties** · Teams get the option of a **Super Over**, up to two wickets a side (one in a duel). Super Over runs don't count in career stats. A tied cup game is replayed.

**Ranked or practice?** A match is ranked when both sides have at least one human who never used autopilot. Anything else is practice.`
    },
    protection: {
        label: "Protection and anti-spam", emoji: "🛡️", hint: "When a matched number gets you out",
        text: `**What a match gives, by your score BEFORE the ball**
Role · 3 choices / 2 choices / direct out
**BAT** · 0–34 / 35–49 / 50+
**WK** · 0–29 / 30–44 / 45+
**ALR** · 0–14 / 15–29 / 30+
**BOWL** · 0–9 gives 2 choices, 10+ direct out

"Choices" means you get a catch chance. "Direct out" means bowled, no catch.

**Repeating the same positive number**
1st and 2nd time · normal protection
3rd and 4th · one level lower (3 → 2, 2 → out)
5th onward · direct out if matched

Only **your own** picks count. Picking a different number, including 0, resets the streak. Drops, over changes and changing ends do not.

**Example** · BAT on 30 hits two 6s to reach 42. A third 6 matched by the bowler is out. Switching to 4 gives two choices again.

In a **duel**, any matched number is out.`
    },
    shots: {
        label: "Shot limits and hat-tricks", emoji: "🔥", hint: "Zeros, power shots and the bowler's 0",
        text: `**Defence (the grey 0 button)** scores nothing and counts as a ball.
Zeros per innings / per over:
BAT and WK · 6 / 2
ALR · 2 / 1
BOWL · 1 / 1

**Specialist bowlers (BOWL) batting**, per over:
• At most two 6s
• At most three shots of 4, 5 or 6 in total
6 6 5 is legal. After that, only 1–3 or a remaining 0.
Drops count towards these limits.

**Bowling** · Normally 1–6. Take wickets on two balls in a row and you unlock **0** for your next ball, even in a later over. A matched 0 is always out. A ball without a wicket resets the streak.

If you tap something you can't use, the bot shows your legal range privately.`
    },
    catches: {
        label: "Catches and drops", emoji: "🧤", hint: "Who fields and how a catch works",
        text: `**Who takes it** · The keeper gets half the chances when available. The rest go to another available fielder, including the bowler.

**The catch** · Batter and fielder secretly pick from the choices shown (1–2 or 1–3).
• Same number → caught
• Different → dropped

Drops and AFK misses stay in chat. **Score → Analysis → Fielding** shows each chance and runs from drops, including saved games via **-history**.

The fielder can tap **History** to see the batter's last five catch picks this innings.

**A drop** scores half the shot, rounded up: 1–2 gives one run, 3–4 gives two, 5–6 gives three. Odd runs change ends.

**If someone misses**
• Batter misses → out
• Fielder misses → dropped, and they're skipped until they use \`-ready\`
• Both miss → one retry. If both miss again, the batter is out. The bowler gets the wicket. No catch or drop is credited.
• No fielder available → counts as a drop`
    },
    prefix: {
        label:"Server prefix",emoji:"⚙️",hint:"Change how commands start",
        text:`**Everyone** · Use \`-prefix\` to see this server’s prefix. If you forget it, mention the bot followed by **prefix** or **help**.

**Server owner or administrator** · Use \`-prefix !\` to switch to !. Then use \`!help\` or \`!prefix reset\` to restore the default dash. Choose 1–5 punctuation marks. Other servers and DM picks stay unchanged.`
    },
    host: {
        label: "Lobby and hosting", emoji: "🔑", hint: "Set up a classic match",
        text: `**Top row** · Green door joins, arrows switch sides, red door leaves. ◆ marks a bot. Humans can take filler seats.
**Bottom row** · Cap for captain controls, gear for host/admin settings, then **Toss** or **Start**.
**Settings** · Choose overs, size and difficulty. **Teams** edits names and abbreviations. **Fill bots** balances the squads.

**To start** you need overs set, the toss done, and equal teams of 4–11. Only the host can confirm. Changing the roster means reviewing again.

\`-c\` open a lobby · \`-c bots\` host an 11v11 bot match and watch
\`-c 11\` open 11v11 with 20 overs · change overs in Settings or with \`-so 10\`
\`-j\` \`-l\` \`-switch\`  join, leave, change side
\`-so 5\` overs, 1 to 20
\`-fill\` or \`-fill 6\`  even the teams with bots
\`-ab 3\`  add three bots
\`-diff hard\`  easy, normal, hard or expert
\`-shuffle\` · \`-swap 3 5\`  host, using lobby numbers
\`-kick 3\`  host: anyone. Captains: own team only
\`-a @player bowl\`  captains only, own team: bat, wk, alr or bowl
\`-cc @player\`  choose a captain
\`-ch @player\`  hand over hosting
\`-ctn 1 Harbour XI\`  name team 1 (or 2)
\`-abb 1 HXI\`  1–3 characters, or \`auto\`
\`-dm\`  turn DM prompts on or off
\`-pl\`  repost the lobby card
\`-hltma\`  time left before the lobby closes (15 minutes)
\`-toss\` \`-start\`  toss, review and confirm
\`-yeet\`  delete the game`
    },
    captain: {
        label: "Toss and lineups", emoji: "🧢", hint: "Roles, batting order, bowling plans",
        text: `**Jersey** · Save a primary and optional backup for this server. Use **-role alr bat**, **-role** to check, **-role any** for flexible or **-role reset**. Choose bat, wk, alr or bowl.\nClaims start on joining. Primary before backup, earliest first. A full role puts you on its waitlist. Switching teams or rejoining resets priority.\n**Cap → Roles → Locks** protects captain picks. **Fill remaining** previews unlocked assignments. Captain swaps lock both roles.\n\n**Toss** · Needs overs set and equal teams. A captain, host or admin can start it. Call **Heads** (MW logo) or **Tails** (T). The winner picks **Bat first** or **Bowl first**. Each choice has two minutes. Joining or filling seats keeps the choice open while the acting captain stays in place and both teams have captains. If saving fails, tap the same choice again when prompted. After a timeout, tap **Toss** to retry. After the toss, **Start** replaces **Toss**. You can still join.

**Tap the cap** to manage your side. Player menus show BAT (bat), WK (gloves), ALR (bat and ball) and BOWL (ball).
• **Roles** · choose each role group, then **Save**
• **Batting** · pick a player and a position, then **Save order**. The first two open
• **Bowling** · opening bowler plus Powerplay (first 30% of overs), Middle (next 45%) and Death (last 25%). Saves instantly
• **Auto lineup** restores automatic roles and order. **Reset** also clears bowling plans. **Ready** is optional

**Typed versions** (before play, using lobby numbers)
\`-order 3 1 4 2\`  every teammate once
\`-rotation 7 8\`  a repeating bowler sequence, no back-to-back overs
Use \`auto\` with either to clear it.

**Overs each bowler can send down**
Match overs · BAT / ALR / BOWL
1 · 1 / 1 / 1
2–5 · 1 / 1 / 2
6–10 · 1 / 1 / 3
11–15 · 1 / 2 / 3
16–20 · 1 / 2 / 4
The keeper never bowls. Nobody bowls two overs in a row in team games. Short squads get bigger limits if needed. When possible, the bot keeps a legal bowling rotation available for the remaining overs.`
    },
    match: {
        label: "During a match", emoji: "🎯", hint: "Buttons, live card and captain calls",
        text: `**Match card** · Tap **0** to defend or **1–6** to play or bowl. **4** is cyan and **6** is gold. Plain digits work the same if icons are unavailable.

**Top row** · The **cap** opens private nominations, subs and the break. **Score** (stumps) opens a private scorecard. **Scout** shows everyone the last six picks for both striker and bowler. See \`-help scout\`. After each innings, batting and bowling are shown together. **Analysis** opens the run chart. During busy finishes, several cards may share a message. Analysis then opens privately to keep the highlights in chat.

**Wickets** · The card shows the batter’s Discord photo, runs, balls, strike rate and dismissal. Bots and missing photos use the team crest.

**Commands**
\`-live\`  bring the card down, or resume a paused match
\`-sb\`  scorecards and player stats
\`-analysis\`  run chart
\`-raw\`  stats with a CSV file
\`-auto\`  let a bot play for you, and again to take back
\`-auto @player\`  host or admin, practice games only

**Captains**
\`-next @player\`  queue your next batter or bowler. You can also tap **the cap** or use \`-np\`.
\`-pass 2\`  give captaincy to a teammate
\`-break\`  one 60 second pause
\`-ff\`  forfeit

**Ready-up pings** · A new advance pick gets one heads-up in the channel and another ping when it’s their turn. Picking the same player again is silent. If a choice is already open, only the turn ping applies.

Captains get a ping when a choice is needed (45 seconds for openers, 20 seconds later). Batters get pinged when they return to strike. After two missed prompts the bot stops asking for that innings. Use **the cap** or \`-np\` to take part again.`
    },
    scout: {
        label: "Scout", emoji: "🔎", hint: "See the striker’s and bowler’s picks",
        text: `**Public report** · Use \`-scout\` for yourself or \`-scout @player\` for someone else. The channel sees their last six completed picks this innings. Batters show runs, balls and strike rate. Bowlers show wickets, runs conceded, overs and economy. Wicket numbers cover the whole innings. It resets when the teams switch sides.

**Tap Scout on the live keypad.** Anyone in the channel can see the last six completed picks each for the current striker and bowler this innings. Only you see your reply.

Each row shows only the numbers that player chose, oldest first. A bowler who chose 2 when the batter scored 4 shows 2. Wicket numbers appear separately below.

Current picks stay hidden. Scout does not pause the timer. Tap again for a fresh report. During a catch the selected fielder has a separate **History** button.`
    },
    team: {
        label: "Subs and deputies", emoji: "🔄", hint: "Replace players or a missing captain",
        text: `**Deputy** · \`-vc @teammate\`. If the captain misses a choice, the deputy takes over.

**Acting captain** · \`-acting @teammate\`. Only when the captain and any deputy are unavailable. More than half the active humans must vote for the same person within 60 seconds.

**Substitution** · \`-sub @outgoing @incoming\`, or use the **cap** button.
• The new player must accept within 60 seconds
• Two permanent changes per side per match
• No bots, opponents or returning players
• Not in duels or Super Overs
• A ball in progress finishes first

The new player takes over the role and slot, including protection score, repeat streak, shot limits, overs already bowled and dismissal status. Personal stats stay separate.

**Break** · \`-break\` gives each side one 60 second reconnect pause per match.`
    },
    afk: {
        label: "AFK and recovery", emoji: "⏳", hint: "Missed balls, pauses and cooldowns",
        text: `A missed ball is replayed. A valid pick clears your miss count.

**Batting** · 3 misses in a row moves you to the end. 3 more after returning is retired out.
**Bowling** · 3 misses in a row takes you off. The captain picks a replacement, even mid-over.
**Back again?** Use \`-ready\` to return to bowling and fielding.

**No bowler left** · The bot checks every 15 seconds. After 12 misses a batter may bowl up to two overs in total. If there's still nobody, the side gets a final 60 seconds to return or substitute, or forfeits.

**Pauses** · 8 missed turns in a row by all required players pauses the match. \`-live\` resumes it. It closes after 30 minutes paused.

**Ranked AFK** · one incident per match. Within 24 hours:
1st warning · 2nd 10 min · 3rd 30 min · 4th 2 hours · 5th+ 6 hours
A cooldown blocks ranked starts and joining as a sub. Practice stays open.`
    },
    modes: {
        label: "Game modes and bots", emoji: "🎮", hint: "Quick, duel, sprint, chase",
        text: `\`-quick [overs] [size] [difficulty]\`
You and bots. Default 2 overs, 4 a side, normal.

\`-sprint [difficulty]\`
Six balls and two wickets each, against bots.

\`-chase [target] [overs] [difficulty]\`
Bat once against bots. Default 24 in 2 overs.

\`-duel [overs]\`
One wicket, one against one. Your friend uses \`-j\`, then toss and start. Any matched number is out.

\`-c\`
Classic team match. See **Lobby and hosting**.

\`-rematch\`
Same teams again (not for cup games).

**Bot difficulty**
**easy** · favours low numbers
**normal** · considers target, balls, wickets and your recent picks
**hard** · leans more on your patterns
**expert** · also learns repeating sequences

Bots never see your current pick. Their catch guesses are random.`
    },
    cups: {
        label: "Knockout cups", emoji: "🏆", hint: "4 or 8 player tournaments",
        text: `Single elimination. Every fixture is a one over duel in this channel.

\`-cup create 4\` or \`-cup create 8\`
Open a cup. The host is entered automatically.

\`-cup join\` / \`-cup leave\`
Enter or withdraw before the draw.

\`-cup start\`
Draw the bracket and start the first duel.

\`-cup next\`
Start the next pairing, or replay a tie. The host, an admin or either player can use it.

\`-cup\`
Show the bracket. Winners advance automatically.

\`-cup cancel\`
Host or admin closes the cup between games.`
    },
    records: {
        label: "Stats and history", emoji: "📊", hint: "Profiles, head-to-head, old matches",
        text: `**Profile** · \`-stats\` or \`-stats @player\` (also \`-profile\`)
Add \`ranked\` or \`practice\` to filter, or use the buttons.
15 cards: overview, batting, bowling, fielding, clutch, milestones, recent form, awards, server rankings, match impact, career progression, head-to-head, batting analysis, bowling analysis and hall of fame.

**Comparing**
\`-h2h @player\`  ranked record against someone
\`-records\`  server leaders

**Matches**
\`-history\`  last ten results with scorecards
\`-sb\` \`-analysis\` \`-raw\`  scorecard, run chart, CSV

**Player of the Match** weighs a wicket as 20 runs and a catch as 10.

**Badges** · Centurion 100 runs · Strike bowler 10 wickets · Safe hands 5 catches · On fire 3 wins in a row · Match star 1 Player of the Match.`
    },
    leaderboards: {
        label: "Leaderboards", emoji: "🥇", hint: "Every -lb option",
        text: `\`-lb\` opens the MVP top ten. Use the menus to switch, or type a key, like \`-lb wickets\`. All boards are all-time, ranked matches, this server.

**MVP and awards** · impact (MVP), potm, wins
**Batting** · runs, high, average, strike, boundaries, fours, sixes, fifties, hundreds, fast50, fast100
**Bowling** · wickets, figures, bowlavg, economy, bowlsr, threes, fives, hats
**Fielding** · catches, keeper, catchrate
**Pressure** · pressure, pressurewkts, setwickets
**Ratings** · overall, bat, bowl, field, alr

**MVP points** · 1 per run, 20 per wicket, 10 per catch.

**Minimums** · average needs 3 dismissals, strike rate 30 balls faced, economy 30 balls bowled, bowling average and strike rate 3 wickets, catch rate 5 chances.

How the ratings work is in **Ratings and seasons**.`
    },
    ranking: {
        label: "Ratings and seasons", emoji: "📈", hint: "How ratings and qualification work",
        text: `**Impact** · You earn positive or negative impact by playing above or below your role's usual scoring or bowling rate. A poor game costs its actual shortfall. There's no extra penalty for losing, a duck or not getting a turn. In 11v11 T20s, pressure balls count 25% extra both ways.

**Who is rated on what** · BAT and WK on batting, BOWL on bowling, ALR on both. Overall centres on 1,000.

**To qualify**
Overall · 10 ranked appearances
Batting · 60 balls faced
Bowling · 60 balls bowled
Fielding · 5 catch chances (small samples are pulled towards the server average)
All-rounder · 60 faced and 60 bowled

Practice and autopilot don't count.

**Seasons** run by UTC calendar year.
\`-season\`  this year's overall table
\`-season bat\` · \`-season 2026 field\`
Options: overall, bat, bowl, field, alr.

See your own place with **-stats → Server rankings**.`
    },
    theme: {
        label:"Graphics themes", emoji:"🎨", hint:"Preview all five designs",
        text:`**01 Premier · 02 International · 03 Midnight Gold**
**04 Elite · 05 MW Signature** (default)

**Everyone** · \`-themes\` opens eight cards for the current design. Use the dropdown to browse all five designs or \`-themes 3\` to jump to Midnight Gold. \`-theme preview\` opens a private preview menu. Browsing never changes a match.

**Bot owners only**
• \`-theme 2\`, \`-theme random\` or \`-theme reset\` changes an open lobby. Quick games and started matches are locked.
• \`-theme server 4\` sets future games. \`-theme server reset\` restores 05.
• \`-theme me 1\` sets personal cards. \`-theme me reset\` restores inherited styles.

Graphics only. The choice never changes roles, scoring or rankings.`
    },
    commands: {
        label: "All commands", emoji: "📜", hint: "Every command in one place",
        text: `**Start** · \`-c\` \`-quick\` \`-duel\` \`-sprint\` \`-chase\` \`-cup\` \`-rematch\`
**Lobby** · \`-themes\` \`-theme\` \`-j\` \`-l\` \`-switch\` \`-pl\` \`-so\` \`-fill\` \`-ab\` \`-diff\` \`-shuffle\` \`-swap\` \`-kick\` \`-a\` \`-cc\` \`-ch\` \`-ctn\` \`-abb\` \`-dm\` \`-hltma\` \`-toss\` \`-start\` \`-yeet\`
**Match** · \`-live\` \`-sb\` \`-analysis\` \`-raw\` \`-auto\` \`-ready\` \`-ff\`
**Captain** · \`-order\` \`-rotation\` \`-next\` \`-pass\` \`-vc\` \`-acting\` \`-sub\` \`-break\`
**Stats** · \`-stats\` \`-scout\` \`-lb\` \`-season\` \`-h2h\` \`-records\` \`-history\`
**Other** · \`-prefix\` \`-help\` \`-ping\` · \`-performance\` (bot owner)

**Long forms** · \`-create\` \`-q\` \`-join\` \`-leave\` \`-lobby\` \`-overs\` \`-difficulty\` \`-captain\` \`-t\` \`-s\` \`-scoreboard\` \`-forfeit\` \`-profile\` \`-leaderboard\` \`-h\`

Type **-help** followed by a topic or command, for example \`-help cup\` or \`-help toss\`.`
    },
    trouble: {
        label: "Something not working?", emoji: "🔧", hint: "Stuck cards, permissions, expired buttons",
        text: `**Card buried or stuck** · \`-live\` reposts it, or resumes a paused match.

**Cup cooldown** · Retry the same pairing with **-cup next** once the cooldown ends. For a storage pause, use **-live** after recovery.

**"This control has expired"** · Use the newest card. \`-live\` for a match, \`-pl\` for a lobby.

**"There's no lobby here"** · Open one with \`-c\`, or play bots with \`-quick\`.

**Already a game in this channel** · Finish it, or the host can use \`-yeet\`.

**Buttons missing in quick or duel** · Those modes use fixed rosters. Use \`-c\` for custom teams.

**Bot says it's missing permissions** · It needs View Channel, Send Messages and Embed Links (plus Send Messages in Threads for threads). Attach Files is needed for images and CSVs. Without it you get text.

**No DM turn prompts** · The host turns them on with \`-dm\`, and your DMs must be open. The card buttons always work.

**All grounds full?** · Quick games and 60-second reconnect breaks keep a slot. Other pauses release it. If Resume says the grounds are full, try **-live** again when a slot opens. Saved matches waiting after a restart retry automatically.

**Slow images** · The score stays visible while the image loads. Cards use lossless WebP with PNG fallback. Use the newest card if an old one is still visible.

**Bot owner** · **-performance** sends a private health report. **Details** shows slow requests, image queues, cache use and recent errors. **Refresh** updates the figures.

**Is the bot alive?** · \`-ping\``
    }
};

// Words people are likely to type after -help, including command names.
const TOPICS = {
    start: "basics play quick howto",
    scoring: "rules runs overs superover tie ranked practice results",
    protection: "spam antispam repeat repeats",
    shots: "zero defence defense hattrick hattricks limits",
    catches: "catch drop drops keeper fielding",
    theme: "theme themes graphics design",
    host: "lobby c create j join l leave switch so overs fill ab diff shuffle swap kick a cc ch ctn abb dm pl hltma start yeet settings",
    captain: "jersey role roles preferences toss t order rotation lineup lineups quota quotas bowling captaincy",
    scout: "scouting picks report opponent",
    match: "live sb scoreboard analysis raw auto next np pass ff forfeit",
    team: "sub subs vc acting break deputy",
    afk: "ready cooldown cooldowns pause",
    modes: "duel sprint chase rematch bots difficulty mode",
    cups: "cup tournament knockout",
    records: "stats profile h2h history badges potm",
    leaderboards: "lb leaderboard mvp",
    ranking: "rankings season seasons rating ratings",
    commands: "command all list",
    trouble: "troubleshooting error errors permissions stuck ping help h performance capacity full grounds"
};
const ALIASES = new Map(Object.entries(TOPICS).flatMap(([page, words]) => words.split(" ").map(word => [word, page])));

function helpCard(page = "start",guild) {
    const mark=prefix.current(guild);
    const input=String(page).toLowerCase();
    const asked=input.startsWith(mark)?input.slice(mark.length):input.replace(/^-/,"");
    const keys = Object.keys(PAGES);
    const key = Object.hasOwn(PAGES, asked) ? asked : ALIASES.get(asked) || "start";
    const p = PAGES[key];
    return {
        embeds: [views.embed(`${p.emoji} ${p.label}`, prefix.examples(p.text,guild)).setAuthor({ name: "MID WICKET  •  HELP" })
            .setFooter({ text: `Page ${keys.indexOf(key) + 1} of ${keys.length}  •  ${mark}help ${key}` })],
        components: [views.row(new StringSelectMenuBuilder().setCustomId("hp").setPlaceholder("Choose a topic")
            .addOptions(Object.entries(PAGES).map(([value, x]) => ({ label: x.label, description: x.hint, ...signature.topic(value,x.emoji), value, default: value === key }))))]
    };
}

const handlers = {
    help: async ({ message,args }) => send(message, helpCard(args?.[0],message.guildId||message.guild?.id)),
    ping: async ({ message }) => send(message, `🏓 Pong! ${Math.max(0, Math.round(message.client.ws.ping))}ms`)
};
module.exports = { handlers, helpCard };
