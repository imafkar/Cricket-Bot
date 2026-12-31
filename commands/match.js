const { attachments } = require("../systems/permissions");
// During and after a match.
const { AttachmentBuilder } = require("discord.js");
const engine = require("../systems/engine");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const actions = require("../systems/actions");
const views = require("../utils/views");
const { findTarget } = require("./lobby");
const { participants, findPlayer, captainOf, sideOf, canManage, teamName } = require("../systems/players");
const { overs, plain, safe } = require("../utils/format");
const { send, notice, settle, done } = require("./reply");

const playing = lobby => ["LIVE", "PAUSED"].includes(lobby?.match?.status);
const NO_MATCH = "There's no match on yet.";

const handlers = {
    async scout({ message, user, args, lobby }) {
        if (lobby?.match?.status !== "LIVE" || lobby.match.result)
            return notice(message,"Use `-scout` in a channel with a live match.");
        const id = args.length ? args[0].match(/^<@!?(\d+)>$/)?.[1] : user.id;
        if (!id || args.length > 1)
            return notice(message,"Use `-scout` for yourself or `-scout @player` for one player.");
        const player = findPlayer(lobby,id) || lobby.outgoing?.[id];
        if (!player) return notice(message,"That player isn't in this match.");
        return send(message,require("../utils/scout").playerReport(lobby,player));
    },

    // Brings the card back to the bottom, and restarts a paused match.
    async live({ message, user, lobby }) {
        if (!playing(lobby)) return notice(message, NO_MATCH);
        if (lobby.match.status === "PAUSED") { const r = await actions.resume(lobby, user); if (r.error) await notice(message, r.error); return; }
        await flow.showCard(lobby, { fresh: true });
    },

    async scorecard({ message, lobby }) {
        const source = playing(lobby) ? lobby : store.finished.get(message.channel.id);
        if (!source?.match) return notice(message, "There's no scorecard to show yet. Use `-history` for older matches.");
        const summary = views.summarise(source);
        return send(message, await views.scorecard(summary, summary.innings.length, "live", attachments(message)));
    },

    async next({ message, user, lobby, args }) {
        if (!playing(lobby)) return notice(message, NO_MATCH);
        const inn = engine.cur(lobby.match);
        const kind = captainOf(lobby, inn.batting) === user.id ? "bat" : captainOf(lobby, inn.bowling) === user.id ? "bowl" : null;
        if (!kind) return notice(message, "Only the two captains can choose who's next.");
        const target = findTarget(lobby, args.join(" "), { numbers: true });
        if (!target) return notice(message, `Use \`-next @player\` to choose your next ${kind === "bat" ? "batter" : "bowler"}, or tap the cap on the match card.`);
        const result = actions.nominate(lobby, user, kind, target.id);
        if (result.error) return notice(message, result.error);
        if (result.selectedNow) {
            // The live card handles the notification when this player is needed.
            return send(message, {
                content: `👑 ${views.tag(target)} ${kind === "bat" ? "comes in to bat" : "will bowl this over"}.`,
                allowedMentions: {parse:[]}
            });
        }
        if (!result.changed) return done(message);
        if (!target.isBot) return send(message, views.readyUp(target,kind));
        return send(message, `👑 ${views.tag(target)} will ${kind === "bat" ? "bat next" : "bowl the next over"}.`);
    },

    // -auto: a bot plays for you. -auto @player: the host does it for somebody who has gone.
    async auto({ message, user, lobby, args }) {
        if (!playing(lobby)) return notice(message, NO_MATCH);
        const target = args.length ? findTarget(lobby, args.join(" "), { numbers: true }) : findPlayer(lobby, user.id);
        if (!target || target.isBot) return notice(message, args.length ? "I couldn't find that player." : "You're not in this match.");
        if (lobby.cupId && target.id !== user.id) return notice(message,"Cup entrants control their own autopilot.");
        if (target.id !== user.id && !canManage(lobby, user)) return notice(message, "Only the host or an admin can do that for someone else.");
        if (target.id !== user.id && require("../systems/substitutions").ranked(lobby)) return notice(message,"Players control their own autopilot here. Captains can use -sub.");
        flow.setAuto(lobby, target, !target.auto);
        return send(message, target.auto
            ? `🤖 Autopilot is on for ${views.tag(target)}. Use \`-auto\` to take back over.`
            : `🎮 ${views.tag(target)} is back in control.`);
    },

    async forfeit({ message, user, lobby }) {
        if (!playing(lobby)) return notice(message, NO_MATCH);
        const side = sideOf(lobby, user.id);
        if (!side || captainOf(lobby, side) !== user.id) return notice(message, "Only a captain can forfeit.");
        return send(message, {
            content: `Forfeit the match for **${safe(teamName(lobby, side), 30)}**? The other side wins.`,
            components: [views.row(views.button(`ff:yes:${lobby.id}`, "Forfeit", 4), views.button(`ff:no:${lobby.id}`, "Play on"))]
        });
    },

    rematch: async ({ message, user }) => { const r = await actions.rematch(message.channel.id, user); if (r.error) await notice(message, r.error); },

    // Every player's figures as an image, with the raw numbers attached as a spreadsheet.
    async raw({ message, lobby }) {
        if (!attachments(message)) return notice(message,"Enable Attach Files for CSV exports. Use -sb for scores.");
        const source = playing(lobby) ? lobby : store.finished.get(message.channel.id);
        if (!source?.match) return notice(message, "There's no match to export yet.");
        const quote = v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
        const header = "DiscordUserID,Name,Runs,BallsFaced,StrikeRate,BowlingOvers,LegalBallsBowled,RunsConceded,Wickets,Economy,Catches,DroppedCatches";
        const lines = participants(source).map(p => {
            const st = engine.totalsFor(source.match.innings, p.id);
            // A leading = + - or @ would be read as a formula by spreadsheet apps.
            const name = plain(p.name, 40).replace(/^([=+\-@])/, "'$1");
            return [p.id, quote(name), st.runs, st.balls, st.balls ? (st.runs * 100 / st.balls).toFixed(2) : 0,
                overs(st.ballsBowled), st.ballsBowled, st.runsConceded, st.wickets,
                st.ballsBowled ? (st.runsConceded * 6 / st.ballsBowled).toFixed(2) : 0, st.catches, st.drops].join(",");
        });
        const csv = new AttachmentBuilder(Buffer.from([header, ...lines].join("\r\n")), { name: "match-stats.csv" });
        const card = await views.scorecard(views.summarise(source), "stats", "live");
        return send(message, { ...card, files: [...(card.files || []), csv] });
    }
};

module.exports = { handlers };
