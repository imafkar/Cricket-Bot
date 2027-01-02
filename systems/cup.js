// One persistent, single-elimination bracket per channel. Pairings advance
// in the same transaction as the game result, including after a restart.
const db = require("../database/db");
const discord = require("./discord");
const store = require("./lobbies");
const setup = require("./setup");
const views = require("../utils/views");
const { safe } = require("../utils/format");
const { send, notice } = require("../commands/reply");
const { randomUUID, randomInt } = require("node:crypto");

function bracket(c,guild) {
    const prefix=require("../commands/prefix").current(guild);
    const names = team => team.map(p => safe(p.name,20)).join("  vs  ");
    const label = c.champion ? "🏆 " + safe(c.champion.name) + " wins the cup!" : "🏆 Knockout cup";
    const lines = c.results.map(r => r.round + "  ·  " + names(r.pair) + " → **" + safe(r.winner.name) + "**");
    if (!c.started) lines.push(c.queue.map(p => safe(p.name)).join(", "), c.queue.length + "/" + c.size + " entered · `"+prefix+"cup join`");
    else if (!c.champion) {
        for (let i=0;i<c.queue.length;i+=2) lines.push((i ? "Then" : "Next") + "  ·  " + names(c.queue.slice(i,i+2)));
        if (c.through.length) lines.push("Through  ·  " + c.through.map(p => safe(p.name)).join(", "));
        lines.push("Use `"+prefix+"cup next` to start the fixture. Ties replay.");
    }
    return { embeds: [views.embed(label, lines.join("\n"))] };
}

function settle(lobby) {
    const cup = db.cup(lobby.channelId);
    if (cup?.id !== lobby.cupId || cup.queue[0]?.id !== lobby.captainA || cup.queue[1]?.id !== lobby.captainB)
        throw new Error("Bracket does not match this fixture");
    const side = lobby.match.result.winner;
    if (side === "T") return;
    const round = ({ 8:"Quarter-final", 4:"Semi-final", 2:"Final" })[cup.queue.length + 2*cup.through.length];
    const pair = cup.queue.splice(0,2), winner = pair[side === "A" ? 0 : 1];
    cup.results.push({ pair,winner,round });
    cup.through.push(winner);
    if (!cup.queue.length) {
        if (cup.through.length === 1) cup.champion = winner;
        else { cup.queue = cup.through; cup.through = []; }
    }
    db.cup(lobby.channelId,cup);
}

async function announce(lobby) {
    const c = db.cup(lobby.channelId);
    if (c?.id === lobby.cupId) await discord.post(lobby, bracket(c,lobby.guildId));
}

async function command({ user, message, lobby, args }) {
    const channel = message.channel.id;
    const [op = "show", size = "4"] = args;
    let c = db.cup(channel);
    const fail = msg => notice(message,msg);
    if (op === "create") {
        if (c && !c.champion) return fail("A cup is already open here.");
        if (lobby || !["4","8"].includes(size)) return fail("Use `-cup create 4` or `-cup create 8` in an idle channel.");
        c = { id: randomUUID(), host:user.id, size:Number(size), queue:[user], through:[], results:[] };
    } else if (!c) return fail("Start a bracket with `-cup create 4`.");
    else if (op === "show") return send(message,bracket(c,message.guild.id));
    else if (op === "join") {
        if (c.started || c.queue.length >= c.size || c.queue.some(p => p.id === user.id)) return fail("Already entered or entries closed.");
        c.queue.push(user);
    } else if (op === "leave") {
        if (c.started || c.host === user.id) return fail("Only guests can withdraw before the draw.");
        c.queue = c.queue.filter(p => p.id !== user.id);
    } else {
        if (lobby) return fail("Finish the current game first.");
        const manager = user.id === c.host || user.isAdmin;
        if (!manager && !(op === "next" && c.queue.slice(0,2).some(p => p.id === user.id))) return fail("The cup host controls the draw.");
        if (op === "cancel") {
            db.cup(channel,null);
            return send(message,"Cup closed. Completed matches stay in history.");
        }
        if (store.full()) return fail(require("./actions").grounds);
        if (op === "start" && !c.started && c.queue.length === c.size) {
            for (let i=c.queue.length-1;i>0;i--) {
                const j = randomInt(i+1);
                [c.queue[i],c.queue[j]] = [c.queue[j],c.queue[i]];
            }
            c.started = true;
        } else if (op !== "next" || !c.started || c.champion) return fail("Fill the bracket, use `-cup start`, then `-cup next` for each pairing.");
        db.cup(channel,c);
        await send(message,bracket(c,message.guild.id));
        if (store.lobbies.has(channel) || db.cup(channel)?.id !== c.id) return;
        if (store.full()) return fail(require("./actions").grounds);
        const game = store.createLobby({ guildId:message.guild.id, channelId:channel, hostId:c.host });
        for (const p of c.queue.slice(0,2)) store.addPlayer(game,p);
        Object.assign(game, { mode:"duel", cupId:c.id, overs:1, quick:true });
        for (const side of ["A","B"]) {
            const player = game["team"+side][0];
            player.role = "alr";
            game["team"+side+"Name"] = player.name;
        }
        await setup.open(game);
        return setup.startToss(game);
    }
    db.cup(channel,c);
    return send(message,bracket(c,message.guild.id));
}
module.exports = { command, settle, announce };
