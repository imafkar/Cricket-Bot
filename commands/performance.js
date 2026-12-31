// -performance: private health figures for the bot owner.
const { MessageFlags } = require("discord.js");
const store = require("../systems/lobbies");
const avatars = require("../utils/avatars");
const graphics = require("../utils/graphics");
const metrics = require("../utils/metrics");
const config = require("../config");
const views = require("../utils/views");
const { notice, done } = require("./reply");

/** The app's owner. For an app owned by a team, that is the team's owner. */
async function isOwner(client, id) {
    const app = client?.application;
    if (!app) return false;
    const owner = app.owner || (await app.fetch().catch(() => null))?.owner;
    return Boolean(owner) && (owner.ownerId || owner.id) === id;
}

const NAMES = { liveImage: "Live card", wicketImage: "Wicket", inningsImage: "Innings", bowlingImage: "Bowling", resultImage: "Result",
    potmImage: "Award", statsImage: "Match stats", profileImage: "Profile", leaderboardImage: "Leaderboard", lobbyImage: "Lobby" };
const LIMIT = config.REST_BUDGET;

function card(client, page) {
    const m = metrics.snapshot(), g = graphics.status(), a = avatars.status(), lobbies = [...store.lobbies.values()];
    const live = lobbies.filter(l => l.match), t = m.totals, sum = (t.reused || 0) + (t.drawn || 0);
    const requests = m.rate("messages"), minutes = Math.floor(process.uptime() / 60);
    const images = process.env.CRICKET_TEXT_ONLY !== "1";
    const problems = [images && g.workers < config.RENDER_WORKERS && "image workers are down", requests > LIMIT * .8 && "close to Discord's request limit",
        m.lag > 200 && "the bot is responding slowly", m.rate("limited") > 0 && "Discord is slowing the bot down"].filter(Boolean);
    const field = (name, ...lines) => ({ name, value: lines.join("\n"), inline: true });
    if(page==="details") {
        const uploads=require("../systems/discord").status();
        const labels={...NAMES,messageWait:"Message wait",queue:"Render wait",uploadWait:"Upload wait",database:"Database"};
        const lines=Object.entries(m.tails).map(([key,[p95,p99]])=>
            (labels[key] || key)+"  **"+p95.toFixed(1)+" / "+p99.toFixed(1)+"**");
        const details=views.embed("Performance details", "Last 100 samples per operation · p95 / p99 in ms")
            .addFields({name:"Latency",value:lines.join("\n")||"No samples yet"},
                field("Uploads",uploads.active+" active · "+uploads.waiting+" waiting", (t.cancelled||0)+" obsolete renders skipped"),
                field("Cache",g.cached+" cards · "+(g.bytes/1048576).toFixed(1)+" MB",
                    (t.avatarHits||0)+" avatar hits · "+(t.avatarMisses||0)+" misses · "+(t.avatarShared||0)+" shared"),
                field("Message queue",require("../systems/traffic").waiting()+" waiting · "+config.MESSAGE_BUDGET+"/s budget"),
                field("REST responses",(m.rate("rest")+m.rate("webhooks")).toFixed(1)+"/s across both clients"),
                {name:"Recent issues · "+(t.errors||0)+" total",value:m.errors.map(x=>x.label+" <t:"+Math.floor(x.at/1000)+":R>").join("\n")||"None"});
        return {embeds:[details],components:[views.row(views.button("perf:details","Refresh"),views.button("perf","Overview"))]};
    }
    const drawn = Object.entries(m.times).filter(([key])=>NAMES[key]).map(([key, ms]) => `${NAMES[key] || key} **${ms.toFixed(0)} ms**`);
    const e = views.embed(problems.length ? "🟠 Needs attention" : "🟢 Healthy", problems.length ? problems.map(p => "• " + p[0].toUpperCase() + p.slice(1)).join("\n") : null)
        .setAuthor({ name: "MID WICKET  •  PERFORMANCE" })
        .addFields(
            field("Matches", `Slots **${store.playing()}** of ${config.MAX_LIVE_MATCHES}`, `Peak **${Math.max(m.peak, store.playing())}**`, `Open lobbies **${lobbies.length - live.length}**`,
                `Players **${live.reduce((n, l) => n + [...l.teamA, ...l.teamB].filter(p => !p.isBot).length, 0)}**`),
            field("Discord", `Messages **${requests.toFixed(1)}/s** of ${config.MESSAGE_BUDGET}`, `Tap edits/deletes **${m.rate("free").toFixed(1)}/s**`,
                `Rate limits **${t.limited || 0}**`, `Ping **${Math.max(0, Math.round(client.ws.ping))} ms**`),
            field("Images", `Workers **${g.workers}/${config.RENDER_WORKERS}** · restarts ${t.restarts || 0}`, `Waiting **${g.queued}**`, `Reused **${sum ? Math.round(100 * (t.reused || 0) / sum) : 0}%**`,
                `Sent as text **${t.textOnly || 0}**`),
            field("Computer", `CPU **${m.cpu.toFixed(0)}%** of one core`, `Memory **${Math.round(process.memoryUsage().rss / 1048576)} MB**`, `Delay **${m.lag.toFixed(0)} ms**`,
                `Avatars **${a.size}** · ${(a.bytes / 1048576).toFixed(1)} MB`),
            { name: "Usual drawing time", value: drawn.join("  ·  ") || "Nothing drawn yet" })
        .setFooter({ text: `Up ${Math.floor(minutes / 1440)}d ${Math.floor(minutes / 60) % 24}h ${minutes % 60}m  •  Rates cover the last minute` });
    return { embeds: [e], components: [views.row(views.button("perf", "Refresh"),views.button("perf:details","Details"))] };
}

async function command({ message, user }) {
    if (!await isOwner(message.client, user.id)) return notice(message, "Only the bot's owner can use that.");
    // Sent privately, so server figures never appear in a channel.
    try { await message.author.send(card(message.client)); }
    catch { return notice(message, "I couldn't message you. Allow direct messages from this server and try again."); }
    return done(message);
}
async function refresh(i,page) {
    if (!await isOwner(i.client, i.user.id)) return i.reply({ content: "Only the bot's owner can use that.", flags: MessageFlags.Ephemeral });
    return i.update(card(i.client,page));
}
module.exports = { command, refresh, card };
