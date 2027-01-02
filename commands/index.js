// Every text command, in one table.
const store = require("../systems/lobbies");
const { notice, userFrom } = require("./reply");
const lobby = require("./lobby").handlers;
const match = require("./match").handlers;
const records = require("./records").handlers;
const help = require("./help").handlers;

// [names, handler, needs an open lobby?]
const extra = require("./extra");
const TABLE = [
    [["prefix"],require("./prefix").command],
    [["themes"],require("./theme").gallery],
    [["theme"],require("./theme").command],
    [["vc","acting","sub","ready","break"],require("./team").command,true],
    [["duel","sprint","chase"],extra.mode], [["cup"],require("../systems/cup").command],
    [["pass","order","rotation"],extra.plan,true], [["season","h2h","analysis","records"],extra.records],
    [["help", "h"], help.help], [["ping"], help.ping], [["performance"], require("./performance").command],
    [["c", "create"], lobby.create], [["quick", "q"], lobby.quick],
    [["j", "join"], lobby.join, true], [["l", "leave"], lobby.leave, true], [["switch"], lobby.switch, true],
    [["pl", "lobby"], lobby.show, true], [["so", "setover", "setovers", "overs"], lobby.overs, true],
    [["ab"], lobby.addBots, true], [["fill"], lobby.fill, true], [["diff", "difficulty"], lobby.difficulty, true],
    [["shuffle"], lobby.shuffle, true], [["swap"], lobby.swap, true], [["kick"], lobby.kick, true],
    [["a"], lobby.role, true], [["role"], require("./preferences").command], [["cc", "captain"], lobby.captain, true], [["ctn","abb"], lobby.rename, true],
    [["ch"], lobby.host, true], [["dm"], lobby.dm, true], [["hltma"], lobby.timeLeft, true],
    [["t", "toss"], lobby.toss, true], [["s", "start"], lobby.start, true], [["yeet"], lobby.yeet, true],
    [["scout"], match.scout], [["live"], match.live, true], [["sb", "scoreboard"], match.scorecard], [["next","np"], match.next, true],
    [["auto"], match.auto, true], [["ff", "forfeit"], match.forfeit, true], [["rematch"], match.rematch], [["raw"], match.raw],
    [["stats","profile"], records.stats], [["lb", "leaderboard"], records.leaderboard], [["history"], records.history]
];
const commands = new Map();
for (const [names, run, needsLobby = false] of TABLE) for (const n of names) commands.set(n, { run, needsLobby });

/** Unknown commands stay silent, so other bots can share the "-" prefix. */
async function handleCommand(message, text) {
    const args = text.trim().split(/\s+/);
    const command = args.shift().toLowerCase();
    const found = commands.get(/^so\d{1,2}$/.test(command) ? "so" : command);
    if (!found) return false;
    const { missing } = require("../systems/permissions").inspect(message.channel);
    if (missing.length) {
        const reason = "Missing channel permissions · " + missing.join(", ");
        if (missing.some(flag => flag.startsWith("Send") || flag === "ViewChannel")) console.error(message.channel.id,reason);
        else await notice(message,reason);
        return true;
    }
    const current = store.lobbies.get(message.channel.id) || null;
    if (found.needsLobby && !current) {
        await notice(message, "There's no lobby here yet. Use `-c` to open one, or `-quick` to play bots.");
        return true;
    }
    if (current && !current.started && (current.quick || current.mode === "duel")) {
        const allowed = [lobby.timeLeft,lobby.toss,lobby.start,lobby.show,lobby.yeet,lobby.dm,lobby.difficulty];
        if (current.mode === "duel" && !current.quick) allowed.push(lobby.join,lobby.leave,lobby.overs);
        if (Object.values(lobby).includes(found.run) && !allowed.includes(found.run)) {
            await notice(message,"This mode uses a fixed roster. Use a classic lobby for custom teams.");
            return true;
        }
    }
    await found.run({ message, command, args, lobby: current, user: userFrom(message) });
    return true;
}

module.exports = { handleCommand, commands };
