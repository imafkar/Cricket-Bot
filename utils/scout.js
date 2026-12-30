const { EmbedBuilder } = require("discord.js");
const { cur } = require("../systems/engine");
const { findPlayer, participantSide } = require("../systems/players");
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

function timeline(rows) {
    if (!rows.length) return "No completed picks this innings yet.";
    return "**Last " + plural(rows.length,"pick") + "**\n" + rows.map(r => number(r.pick)).join(" ");
}

// The caller must reply ephemerally. Never read either player's pending pick.
module.exports = function scout(lobby) {
    const m = lobby.match;
    if (m.status !== "LIVE" || m.result || m.choice || m.backup ||
        !(m.nextAt || m.ball?.phase === "BALL")) return "Open Scout on the live delivery card.";
    const inn = cur(m);
    const ids = [inn.striker, inn.bowler];
    const embeds = ids.map(id => liveReport(lobby,inn,id)).filter(Boolean);
    return embeds.length ? {embeds,allowedMentions:{parse:[]}} : "Waiting for the next player.";
};

function liveReport(lobby,inn,id) {
    const bowling = id === inn.bowler;
    const opponent = findPlayer(lobby,id);
    if (!opponent) return null;
    const stats = inn.stats[id];
    const rows = lobby.match.scout?.[id] || [];
    const report = new EmbedBuilder()
        .setAuthor({name:"MID WICKET  •  SCOUT"})
        .setColor(bowling ? 0xe12459 : 0x399cf5)
        .setTitle((bowling ? "Bowler" : "Batter") + " · " + safe(opponent.name,24))
        .setFooter({text:"This innings · Oldest first · Timer still running"});
    const lines = [ROLE_INFO[opponent.role].name, figures(stats,!bowling), ""];
    lines.push(timeline(rows));
    if (bowling && stats.wickets) lines.push(...wicketNumbers(stats,false));
    return report.setDescription(lines.join("\n"));
}

// A player can only bat or bowl in one innings. Both views use resolved picks.
module.exports.playerReport = function playerReport(lobby, player) {
    const inn = cur(lobby.match);
    const batting = participantSide(lobby,player.id) === inn.batting;
    const rows = lobby.match.scout?.[player.id] || [];
    const stats = inn.stats[player.id];
    const lines = [figures(stats,batting), ""];
    lines.push(timeline(rows), ...wicketNumbers(stats,batting));
    const report = new EmbedBuilder()
        .setAuthor({name:"MID WICKET  •  LIVE SCOUT"})
        .setTitle((batting ? "Batting" : "Bowling") + " · " + safe(player.name,32))
        .setColor(batting ? 0x399cf5 : 0xe12459)
        .setDescription(lines.join("\n"))
        .setFooter({text:"Innings " + inn.number + " · Oldest first"});
    return {embeds:[report],allowedMentions:{parse:[]}};
};
