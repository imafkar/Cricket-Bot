const { EmbedBuilder } = require("discord.js");
const { cur } = require("../systems/engine");
const { findPlayer, isAuto, participantSide } = require("../systems/players");
const { ROLE_INFO } = require("../systems/roleManager");
const { icon } = require("./signature");
const { safe, overs, plural } = require("./format");

function number(value) {
    const e = icon(String(value));
    return e ? `<:${e.name}:${e.id}>` : `\`${value}\``;
}

function figures(stats, batting) {
    if (batting) {
        const rate = stats.balls ? (stats.runs * 100 / stats.balls).toFixed(2) : "—";
        return `**${plural(stats.runs,"run")} off ${plural(stats.balls,"ball")}** · SR ${rate}`;
    }
    const econ = stats.ballsBowled ? (stats.runsConceded * 6 / stats.ballsBowled).toFixed(2) : "—";
    return `**${plural(stats.wickets,"wicket")} for ${plural(stats.runsConceded,"run")}**\n${overs(stats.ballsBowled)} ov · Econ ${econ}`;
}

function wicketNumbers(stats, batting) {
    const counts = (batting ? stats.outPicks : stats.wicketPicks) || [];
    const marks = counts.flatMap((n,i) => n ? [number(i) + (n > 1 ? " ×" + n : "")] : []);
    const lines = ["", batting ? "**Dismissed on**" : "**Wickets taken on**"];
    if (!marks.length) lines.push(stats.out && batting ? "No numbered shot" : "None this innings");
    for (let i=0; i<marks.length; i+=4) lines.push(marks.slice(i,i+4).join("   "));
    return lines;
}

function frequent(rows) {
    const counts = Array(7).fill(0);
    for (const {pick} of rows) counts[pick]++;
    const max = Math.max(...counts);
    if (max < 2) return "No repeats";
    const picks = counts.flatMap((n,i) => n === max ? [number(i)] : []);
    return picks.join(" ") + " · " + max + "×" + (picks.length > 1 ? " each" : "");
}

// The caller must reply ephemerally. Never read either player's pending pick.
module.exports = function scout(lobby, userId) {
    const m = lobby.match;
    if (m.status !== "LIVE" || m.result || m.choice || m.backup ||
        !(m.nextAt || m.ball?.phase === "BALL")) return "Open Scout on the live delivery card.";
    const inn = cur(m);
    const batting = userId === inn.striker;
    const player = findPlayer(lobby,userId);
    if ((!batting && userId !== inn.bowler) || !player || isAuto(player))
        return "Scout is available to the current batter and bowler while playing manually.";
    const id = batting ? inn.bowler : inn.striker;
    const opponent = findPlayer(lobby,id);
    if (!opponent) return "Waiting for the next player.";
    const stats = inn.stats[id];
    const rows = m.scout?.[id] || [];
    const report = new EmbedBuilder()
        .setAuthor({name:"MID WICKET  •  SCOUT"})
        .setColor(batting ? 0xe12459 : 0x399cf5)
        .setTitle((batting ? "Bowler" : "Batter") + " · " + safe(opponent.name,24))
        .setFooter({text:"This innings · Oldest first · Timer still running"});
    const lines = [ROLE_INFO[opponent.role].name, figures(stats,!batting), ""];
    if (!rows.length) lines.push("No completed deliveries recorded yet.");
    else {
        lines.push("**Last " + plural(rows.length,"pick") + " → runs " + (batting ? "conceded" : "scored") + "**");
        const pairs = rows.map(r => number(r.pick) + " → **" + (r.wicket ? "W" : r.runs + (r.drop ? "↓" : "")) + "**");
        for (let i=0; i<pairs.length; i+=3) lines.push(pairs.slice(i,i+3).join("　 "));
        const drops = rows.filter(r=>r.drop).length;
        if (drops) lines.push("↓ Dropped " + plural(drops,"chance"));
        const wickets = rows.filter(r=>r.wicket);
        if (wickets.length) {
            lines.push("", "**Wickets in these balls**");
            for (const {pick,wicket:w} of wickets) {
                const out = findPlayer(lobby,w.batterId) || lobby.outgoing?.[w.batterId];
                lines.push(number(pick) + " " + safe(out?.name || "Batter",16) + " (" + w.runs + ") · " + w.how);
            }
        }
        lines.push("", "**Most used** · " + frequent(rows));
    }
    if (batting && stats.wickets) lines.push(...wicketNumbers(stats,false));
    return {embeds:[report.setDescription(lines.join("\n"))],allowedMentions:{parse:[]}};
};

// A player can only bat or bowl in one innings. Both views use resolved picks.
module.exports.playerReport = function playerReport(lobby, player) {
    const inn = cur(lobby.match);
    const batting = participantSide(lobby,player.id) === inn.batting;
    const rows = lobby.match.scout?.[player.id] || [];
    const stats = inn.stats[player.id];
    const lines = [figures(stats,batting), ""];
    if (rows.length) {
        lines.push("**Last " + plural(rows.length,"pick") + "**");
        const picks = rows.map(r => number(r.pick) + (r.wicket ? (batting ? "**OUT**" : "**W**") : ""));
        for (let i=0; i<picks.length; i+=3) lines.push(picks.slice(i,i+3).join("　 "));
    } else lines.push("No completed picks this innings yet.");
    lines.push(...wicketNumbers(stats,batting));
    const report = new EmbedBuilder()
        .setAuthor({name:"MID WICKET  •  LIVE SCOUT"})
        .setTitle((batting ? "Batting" : "Bowling") + " · " + safe(player.name,32))
        .setColor(batting ? 0x399cf5 : 0xe12459)
        .setDescription(lines.join("\n"))
        .setFooter({text:"Innings " + inn.number + " · Oldest first · " + (batting ? "OUT = dismissed" : "W = wicket taken")});
    return {embeds:[report],allowedMentions:{parse:[]}};
};
