// Setting up a match.
const config = require("../config");
const store = require("../systems/lobbies");
const setup = require("../systems/setup");
const actions = require("../systems/actions");
const views = require("../utils/views");
const { ROLE_INFO, assignRoles } = require("../systems/roleManager");
const { allPlayers, findPlayer, teamOf, teamName, captainOf, sideOf, canManage } = require("../systems/players");
const { safe, plural, relative } = require("../utils/format");
const { send, notice, done, settle } = require("./reply");

const NEED_HOST = "Only the host or an admin can do that.";
const STARTED = "The match has already started.";

/** Find a player from a mention, a roster number, or a name. */
function findTarget(lobby, text, { numbers = false } = {}) {
    const query = String(text || "").trim();
    const mention = query.match(/^<@!?(\d+)>$/);
    if (mention) return findPlayer(lobby, mention[1]);
    if (numbers && /^\d{1,2}$/.test(query)) return allPlayers(lobby)[Number(query) - 1] || null;
    const wanted = query.replace(/^@/, "").toLowerCase().replace(/^bot\s*(\d+)$/, "bot $1");
    if (!wanted) return null;
    const matches = allPlayers(lobby).filter(p => [p.name, p.username].some(n => n?.toLowerCase() === wanted));
    return matches.length === 1 ? matches[0] : null;
}
const NOT_FOUND = "I couldn't find that player. Try a mention, or their number on the lobby card.";

function readOvers(command, args) {
    const compact = command.match(/^so(\d{1,2})$/);
    return Number(compact ? compact[1] : args[0]);
}

const handlers = {
    async create({ message, user, args = [] }) {
        const botsOnly = args.length === 1 && args[0].toLowerCase() === "bots";
        const fullSide = args.length === 1 && args[0] === "11";
        const result = await actions.create({ guildId: message.guild.id, channelId: message.channel.id, user, botsOnly, fullSide });
        if (result.error) await notice(message, result.error);
    },

    // -quick [overs] [players a side]
    async quick({ message, user, args }) {
        const overs = args[0] === undefined ? 2 : Number(args[0]);
        const size = args[1] === undefined ? config.MIN_TEAM : Number(args[1]);
        if (!Number.isInteger(overs) || overs < 1 || overs > config.MAX_OVERS || !Number.isInteger(size) || size < config.MIN_TEAM || size > config.MAX_TEAM) {
            return notice(message, "Use `-quick`, or `-quick 5 6` for 5 overs with 6 players a side.");
        }
        const difficulty = args[2]?.toLowerCase() || "normal";
        if (!config.DIFFICULTIES.includes(difficulty)) return notice(message,"Try -quick 2 4 expert.");
        const result = await actions.quick({ guildId: message.guild.id, channelId: message.channel.id, user }, overs, size, {difficulty});
        if (result.error) await notice(message, result.error);
    },

    join: async ({ message, user, lobby }) => settle(message, actions.join(lobby, user)),
    async leave({ message, user, lobby }) {
        const result = await actions.leave(lobby, user);
        if (result.closed) return send(message, "Everyone has left, so I closed the lobby.");
        return settle(message, result);
    },
    switch: async ({ message, user, lobby }) => settle(message, actions.switchSide(lobby, user)),
    show: async ({ lobby }) => setup.refresh(lobby, { repost: true }),
    overs: async ({ message, user, lobby, command, args }) => settle(message, actions.setOvers(lobby, user, readOvers(command, args))),
    toss: async ({ message, user, lobby }) => { const r = await actions.toss(lobby, user); if (r.error) await notice(message, r.error); },
    start: async ({ message, user, lobby }) => { const r=actions.startError(lobby,user); if(r)return notice(message,r.error); return send(message,require("./preparation").confirmation(lobby)); },
    difficulty: async ({ message, user, lobby, args }) => settle(message, actions.setDifficulty(lobby, user, args[0]?.toLowerCase())),
    fill: async ({ message, user, lobby, args }) => {
        const n = Number(args[0] ?? 0);
        if (args.length && (!Number.isInteger(n) || n < config.MIN_TEAM || n > config.MAX_TEAM)) return notice(message,"Choose 4 to 11 players a side.");
        return settle(message, actions.fill(lobby, user, n));
    },

    async addBots({ message, user, lobby, args }) {
        if (!canManage(lobby, user)) return notice(message, NEED_HOST);
        if (lobby.started) return notice(message, STARTED);
        const count = args[0] === undefined ? 1 : Number(args[0]);
        if (!Number.isInteger(count) || count < 1 || count > config.MAX_PLAYERS) return notice(message, "Use `-ab` for one bot, or `-ab 5` for five.");
        let added = 0;
        while (added < count && store.addBot(lobby)) added++;
        if (!added) return notice(message, "The lobby is full.");
        await setup.refresh(lobby);
        return done(message);
    },

    async dm({ message, user, lobby }) {
        if (!canManage(lobby, user)) return notice(message, NEED_HOST);
        lobby.dm = !lobby.dm;
        store.save(lobby);
        return send(message, lobby.dm
            ? "📩 I'll also DM players when it's their turn. They can reply there or use the buttons."
            : "📩 DM prompts are off. Everyone plays with the buttons.");
    },

    async timeLeft({ message, lobby }) {
        return lobby.started ? notice(message, STARTED) : send(message, `⏱️ This lobby closes ${relative(lobby.expiresAt)}.`);
    },

    async host({ message, user, lobby, args }) {
        if (!canManage(lobby, user)) return notice(message, NEED_HOST);
        const target = findTarget(lobby, args.join(" "), { numbers: true });
        if (!target) return notice(message, NOT_FOUND);
        if (target.isBot) return notice(message, "A bot can't host.");
        lobby.hostId = target.id;
        await setup.refresh(lobby);
        return send(message, `🔑 <@${target.id}> is now the host.`);
    },

    // -cc @player   (an old-style team number at the end still works)
    async captain({ message, user, lobby, args }) {
        if (!canManage(lobby, user)) return notice(message, NEED_HOST);
        if (lobby.mode === "duel") return notice(message,"Each duellist leads their side.");
        let target = findTarget(lobby, args.join(" "), { numbers: true }), side = null;
        if (!target && ["1", "2"].includes(args.at(-1)) && args.length > 1) {
            side = args.at(-1) === "1" ? "A" : "B";
            target = findTarget(lobby, args.slice(0, -1).join(" "), { numbers: true });
        }
        if (!target) return notice(message, args.length ? NOT_FOUND : "Use `-cc @player` to choose a captain.");
        if (side && sideOf(lobby, target.id) !== side) return notice(message, "That player is on the other team.");
        if (lobby.started) {
            await require("./extra").pass(lobby,target);
            return send(message,"👑 " + views.tag(target) + " takes over as captain.");
        }
        const at = store.setCaptain(lobby, target.id);
        await setup.refresh(lobby);
        return send(message, `👑 ${views.tag(target)} is captain of **${safe(teamName(lobby, at), 30)}**.`);
    },

    // Host: -ctn 1 India.  Captain: -ctn India
    async rename({ message, user, lobby, args, command }) {
        if (lobby.started) return notice(message, STARTED);
        const own = sideOf(lobby, user.id);
        const captain = own && captainOf(lobby, own) === user.id;
        let side = null, name = "";
        if (canManage(lobby, user) && ["1", "2"].includes(args[0]) && args.length > 1) {
            side = args[0] === "1" ? "A" : "B";
            name = args.slice(1).join(" ");
        } else if (captain) {
            side = own;
            name = args.join(" ");
        } else if (command === "abb") {
            return notice(message, canManage(lobby,user) ? "Use `-abb 1 ABC` or `-abb 2 XYZ`." : "Only a host, admin or captain can set team abbreviations.");
        } else return notice(message, canManage(lobby, user) ? "Use `-ctn 1 India` or `-ctn 2 Australia`." : "Only the host or a team captain can rename a team.");
        name = name.trim();
        if (command === "abb") {
            const code = name.toUpperCase();
            if (code !== "AUTO" && !/^[A-Z0-9]{1,3}$/.test(code))
                return notice(message, "Use 1 to 3 letters or digits, or `auto` to reset.");
            if (code === lobby[side === "A" ? "teamBCode" : "teamACode"])
                return notice(message, "The other team already uses that abbreviation.");
            lobby["team" + side + "Code"] = code === "AUTO" ? null : code;
        } else {
            if (!name || [...name].length > 30) return notice(message, "Team names can be 1 to 30 characters.");
            lobby["team" + side + "Name"] = name;
        }
        await setup.refresh(lobby);
        return done(message);
    },

    // -a @Parker bowl   or   -a @Parker @Alex bat
    async role({ message, user, lobby, args }) {
        if (lobby.started) return notice(message, STARTED);
        const role = args.at(-1)?.toLowerCase();
        if (args.length < 2 || !Object.hasOwn(ROLE_INFO,role)) return notice(message, "Use `-a @player bat`. Roles are `bat`, `wk`, `alr` and `bowl`.");

        const words = args.slice(0, -1), targets = [];
        const whole = findTarget(lobby, words.join(" "), { numbers: true }); // names with spaces, like "bot 7"
        if (whole) targets.push(whole);
        else for (const word of words) {
            const target = findTarget(lobby, word, { numbers: true });
            if (!target) return notice(message, `I couldn't find **${safe(word)}**. Use a mention.`);
            if (!targets.includes(target)) targets.push(target);
        }
        for (const t of targets) {
            // Hosting gives no say over roles. A host who captains a side can still set that side's.
            if (captainOf(lobby, sideOf(lobby, t.id)) !== user.id) return notice(message, "Only that player's team captain can change their role.");
        }
        // Either every change works, or none of them happen.
        const before = allPlayers(lobby).map(p => [p, p.role, p.manualRole]);
        const swaps = [];
        for (const side of ["A", "B"]) {
            const mine = targets.filter(t => sideOf(lobby, t.id) === side);
            if (!mine.length) continue;
            const result = assignRoles(teamOf(lobby, side), mine, role,lobby.teamSize||undefined);
            if (!result.success) {
                for (const [p, r, manual] of before) { p.role = r; p.manualRole = manual; }
                return notice(message, result.error);
            }
            swaps.push(...result.swaps);
        }
        for(const side of ["A","B"])require("../systems/preparation").reconcile(lobby,side);
        await setup.refresh(lobby,{silentRoles:true});
        const show = r => `${ROLE_INFO[r].emoji} **${ROLE_INFO[r].name}**`;
        return send(message, targets.map(t => {
            const swap = swaps.find(s => s.targetId === t.id);
            return `${views.tag(t)} is now ${show(role)}${swap ? `, and ${views.tag(findPlayer(lobby, swap.replacementId))} moves to ${show(swap.replacementRole)}` : ""}.`;
        }).join("\n"));
    },

    async swap({ message, user, lobby, args }) {
        if (!canManage(lobby, user)) return notice(message, NEED_HOST);
        if (lobby.started) return notice(message, STARTED);
        const [a, b] = args.map(x => findTarget(lobby, x, { numbers: true }));
        if (args.length !== 2 || !a || !b || a === b) return notice(message, "Use `-swap 3 5`. The numbers are on the lobby card.");
        store.swapPlayers(lobby, a.id, b.id);
        await setup.refresh(lobby);
        return done(message);
    },

    async shuffle({ message, user, lobby }) {
        if (!canManage(lobby, user)) return notice(message, NEED_HOST);
        if (lobby.started) return notice(message, STARTED);
        store.shuffleTeams(lobby);
        await setup.refresh(lobby);
        return done(message);
    },

    // The host can remove anyone. Captains can only remove players from their own team.
    async kick({ message, user, lobby, args }) {
        const manager = canManage(lobby, user), own = sideOf(lobby, user.id);
        if (!manager && !(own && captainOf(lobby, own) === user.id)) return notice(message, "Only the host, an admin or a team captain can kick players.");
        if (lobby.started) return notice(message, "The match has started. Use `-auto @player` to let a bot play for them.");
        const target = findTarget(lobby, args.join(" "), { numbers: true });
        if (!target) return notice(message, args.length ? NOT_FOUND : "Use `-kick @player` or `-kick 3`.");
        if (!manager && sideOf(lobby, target.id) !== own) return notice(message, "Captains can only kick players from their own team.");
        if (target.id === lobby.hostId) return notice(message, "The host can't be kicked. Use `-ch @player` to change host first.");
        store.removePlayer(lobby, target.id);
        await setup.refresh(lobby);
        return send(message, `👢 ${views.tag(target)} was removed from the lobby.`);
    },

    async yeet({ message, user, lobby }) {
        if (!canManage(lobby, user)) return notice(message, NEED_HOST);
        // The lobby id is in the button, so an old confirmation can't delete a newer game.
        return send(message, {
            content: lobby.started ? "Delete this match? The score so far will be lost." : "Delete this lobby?",
            components: [views.row(views.button(`yt:yes:${lobby.id}`, "Delete", 4), views.button(`yt:no:${lobby.id}`, "Keep it"))]
        });
    }
};

module.exports = { handlers, findTarget };
