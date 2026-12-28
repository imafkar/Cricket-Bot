const { relative } = require("../utils/format");
const { attachments } = require("../systems/permissions");
// Every button and menu. Ids look like "group:value", and nothing is kept in memory,
// so buttons keep working after a restart.
const { MessageFlags } = require("discord.js");
const db = require("../database/db");
const engine = require("../systems/engine");
const store = require("../systems/lobbies");
const setup = require("../systems/setup");
const flow = require("../systems/flow");
const actions = require("../systems/actions");
const views = require("../utils/views");
const { helpCard } = require("./help");
const { captainOf, sideOf, canManage } = require("../systems/players");
const { userFrom } = require("./reply");

const whisper = (i, payload) => i.reply({ ...(typeof payload === "string" ? { content: payload } : payload), flags: MessageFlags.Ephemeral });
const NO_GAME = "That game is over. Use `-c` to open a new lobby.";

/** Say nothing if it worked (the card shows it), or explain privately if it didn't. */
async function answer(i, result) {
    if (result?.error) return whisper(i, result.error);
    return i.deferUpdate();
}
/** For slow actions: tell Discord we heard the tap, then do the work. */
async function slowly(i, work) {
    await i.deferUpdate();
    const result = await work();
    if (result?.error) await i.followUp({ content: result.error, flags: MessageFlags.Ephemeral });
}

const groups = {
    async lb(i, [action], { lobby, user }) {
        if (!lobby) return whisper(i, NO_GAME);
        if (lobby.mode === "duel" && !["join","leave","overs","toss","start"].includes(action)) return whisper(i,"Duels use one player per side.");
        switch (action) {
            case "join": return answer(i, actions.join(lobby, user));
            case "leave": return slowly(i, () => actions.leave(lobby, user));
            case "switch": return answer(i, actions.switchSide(lobby, user));
            case "fill": return answer(i, actions.fill(lobby, user));
            case "overs": return answer(i, actions.setOvers(lobby, user, Number(i.values[0])));
            case "bots": return answer(i, actions.setDifficulty(lobby, user));
            case "toss": return slowly(i, () => actions.toss(lobby, user));
            case "start": return slowly(i, () => actions.start(lobby, user));
        }
    },
    async ts(i, [choice], { lobby, user }) {
        if (!lobby) return whisper(i, NO_GAME);
        const result = actions.answerToss(lobby, user, choice);
        if (result.error) return whisper(i, result.error);
        // Start the work before replying to Discord, so a double tap can't answer twice.
        const work = result.run();
        await i.deferUpdate();
        return work;
    },
    async pk(i, [key, n], { lobby, user }) {
        if (!lobby) return whisper(i, NO_GAME);
        // Each button belongs to one ball, so a double tap can't spill into the catch or the next ball.
        const ball = lobby.match?.ball;
        if (ball && key !== `${ball.id}${ball.phase[0]}`) return i.deferUpdate();
        const result = flow.submit(lobby, user.id, Number(n));
        if (result.error) return whisper(i, result.error);
        const match = lobby.match;
        const stillWaiting = ball === match.ball && !ball.locked && key.endsWith(ball.phase[0]);
        const note = stillWaiting ? "Waiting for the other pick · closes " + relative(ball.deadline)
            : match.result ? "Match complete." : match.ball?.phase === "CATCH" ? "Catch chance! Check the live card."
            : "Watch the live card for the next turn.";
        await whisper(i, "🔒 Locked in **" + n + "**. " + note);
        // Keep ephemeral receipts from covering the next set of buttons.
        if (i.deleteReply) setTimeout(()=>i.deleteReply().catch(()=>{}),2200).unref();
    },
    // The captains' dropdowns on the match card.
    async ch(i, [id, kind, auto], { lobby, user }) {
        if (!lobby) return whisper(i, NO_GAME);
        return answer(i, flow.choose(lobby, user.id, kind, auto ? ["auto"] : i.values, Number(id)));
    },
    async mt(i, [action], { lobby, user }) {
        if (!lobby?.match) return whisper(i, NO_GAME);
        if (action === "resume") return slowly(i, () => actions.resume(lobby, user));
        if (action === "score" || action === "analysis") {
            const summary = views.summarise(lobby);
            return whisper(i, views.scorecard(summary, action === "analysis" ? "sum" : String(summary.innings.length), "live", attachments(i)));
        }
        if (action === "captain") {
            if (lobby.match.choice) return whisper(i, "Use the dropdown on the match card to choose.");
            const inn = engine.cur(lobby.match);
            if (![captainOf(lobby, inn.batting), captainOf(lobby, inn.bowling)].includes(user.id)) return whisper(i, "This is for the two captains.");
            return whisper(i, views.captainPanel(lobby, user.id));
        }
    },
    async np(i, [kind], { lobby, user }) {
        if (!lobby?.match) return whisper(i, NO_GAME);
        const result = actions.nominate(lobby, user, kind, i.values[0]);
        if (result.error) return whisper(i, result.error);
        return i.update(views.captainPanel(lobby, user.id));
    },
    async sc(i, [key, page], { lobby }) {
        let summary = null;
        if (key.startsWith("live-")) {
            const source = [lobby, store.finished.get(i.channelId)].find(g => g?.match && key === "live-" + g.id);
            if (source) summary = views.summarise(source);
        } else summary = db.getMatch(i.guildId, Number(key));
        if (!summary) return whisper(i, "I can't find that scorecard any more. Try `-history`.");
        const payload = views.scorecard(summary, page, key, attachments(i));
        // Turning a page updates the scorecard. Opening one from another card shows a private copy.
        const isScorecard = i.message.embeds?.[0]?.author?.name?.includes("SCORECARD");
        return isScorecard ? i.update({ attachments: [], files: [], ...payload }) : whisper(i, payload);
    },
    rm: (i, _, { user }) => slowly(i, () => actions.rematch(i.channelId, user)),
    so: (i, _, { user }) => slowly(i, () => actions.superOver(i.channelId, user)),
    async yt(i, [choice, id], { lobby, user }) {
        if (!lobby || lobby.id !== id) return i.update({ content: "That game is already gone.", components: [] });
        if (!canManage(lobby, user)) return whisper(i, "Only the host or an admin can do that.");
        if (choice === "no") return i.update({ content: "Kept. Play on!", components: [] });
        await i.update({ content: "💥 Game deleted.", components: [] });
        return setup.close(lobby);
    },
    async ff(i, [choice, id], { lobby, user }) {
        if (!lobby || lobby.id !== id) return i.update({ content: "That match is already over.", components: [] });
        const side = sideOf(lobby, user.id);
        if (!side || captainOf(lobby, side) !== user.id) return whisper(i, "Only a captain can forfeit.");
        if (choice === "no") return i.update({ content: "Play on!", components: [] });
        await i.update({ content: "🏳️ Match forfeited.", components: [] });
        return flow.forfeit(lobby, side);
    },
    hp: i => i.update(helpCard(i.values[0])),
    ld: i => i.update(views.leaderboardCard(i.values[0], db.leaderboard(i.guildId, i.values[0]))),
    async hs(i) {
        const summary = db.getMatch(i.guildId, Number(i.values[0]));
        return whisper(i, summary ? views.scorecard(summary, "sum", i.values[0], attachments(i)) : "I can't find that match any more.");
    }
};

async function handleInteraction(i) {
    if (!i.isButton() && !i.isStringSelectMenu()) return;
    const [raw, scope] = i.customId.split("~");
    const [group, ...rest] = raw.split(":");
    if (!Object.hasOwn(groups, group)) return;
    try {
        if (["lb","ts","pk","ch","mt","np","rm","so"].includes(group)) {
            const l = (["rm","so"].includes(group) ? store.finished : store.lobbies).get(i.channelId);
            const suffix = group === "ts" ? "-" + l?.toss?.uid : group === "np" && l?.match ? "-" + engine.cur(l.match).number : "";
            if (!l || scope !== l.id + suffix || l.guildId !== i.guildId) return whisper(i, "This control has expired. Use the latest card.");
            if (group === "lb" && l.quick && !l.started) return whisper(i, "Quick games use a fixed roster.");
        }
        await groups[group](i, rest, { lobby: store.lobbies.get(i.channelId) || null, user: userFrom(i) });
    } catch (error) {
        // 10062: the tap took too long to reach us. The player can simply press again.
        if (error?.code !== 10062) console.error("Button error:", error);
        if (!i.replied && !i.deferred) await whisper(i, "Something went wrong. Please try again.").catch(() => {});
    }
}

module.exports = { handleInteraction };
