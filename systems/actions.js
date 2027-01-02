// Things that can be done with a command OR a button. Each returns { error } or { ok }.
const config = require("../config");
const store = require("./lobbies");
const setup = require("./setup");
const flow = require("./flow");
const { clip } = require("../utils/format");
const { teamSizeError, findPlayer, canManage, captainOf, sideOf } = require("./players");

const needHost = "Only the host or an admin can do that.";
const running = "The match has already started.";
const { grounds } = store;

async function create({ guildId, channelId, user, botsOnly = false, fullSide = false }) {
    if (store.lobbies.has(channelId)) return { error: "There's already a lobby in this channel. Use `-pl` to bring it down here, or `-yeet` to delete it." };
    if (store.full()) return { error: grounds };
    const lobby = store.createLobby({ guildId, channelId, hostId: user.id });
    if (fullSide) {
        lobby.teamSize = 11;
        lobby.overs = 20;
    }
    if (botsOnly) {
        while (store.addBot(lobby)) { /* fill both sides without reserving a host seat */ }
    } else store.addPlayer(lobby, user);
    await setup.open(lobby);
    return { ok: true, lobby };
}

async function quick({ guildId, channelId, user }, overs, size, options = {}) {
    if (store.lobbies.has(channelId)) return { error: "There's already a lobby in this channel. Finish it, or use `-yeet` to delete it." };
    if (store.full()) return { error: grounds };
    const lobby = store.createLobby({ guildId, channelId, hostId: user.id });
    Object.assign(lobby, options);
    lobby.quick = true;
    lobby.overs = overs;
    store.addPlayer(lobby, user);
    store.fill(lobby, size);
    lobby.teamAName = `${clip(user.name, 20)}'s side`;
    lobby.teamBName = "The Bots";
    await setup.open(lobby);
    if (lobby.mode === "chase") {
        lobby.toss = { winner: "A", decision: "BAT", stage: "DONE" };
        await setup.begin(lobby);
    } else await setup.startToss(lobby);
    return { ok: true, lobby };
}

function join(lobby, user) {
    if (lobby.started) return { error: running };
    if (lobby.quick) return { error:"This game has a fixed roster." };
    if (lobby.mode === "duel") {
        if (lobby.teamB.length || lobby.hostId === user.id) return { error:"A duel needs two different players." };
        lobby.teamB.push({ ...user, isBot:false, role:"alr", auto:false, joinedAt:Date.now() });
        lobby.teamBName = user.name;
        lobby.captainB = user.id;
        setup.refresh(lobby);
        return { ok:true };
    }
    const result = store.addPlayer(lobby, user);
    if (!result.error) setup.refresh(lobby);
    return result;
}

async function leave(lobby, user) {
    if (lobby.started) return { error: "Ask your captain for a human replacement with `-sub`, or use `-auto` to give up ranked stats." };
    if (!findPlayer(lobby, user.id)) return { error: "You're not in this lobby." };
    if (lobby.mode === "duel") {
        if (lobby.hostId === user.id) { await setup.close(lobby); return { ok:true, closed:true }; }
        lobby.captainB = lobby.toss = null;
        lobby.teamBName = "Challenger";
    }
    store.removePlayer(lobby, user.id);
    if (!lobby.hostId) { await setup.close(lobby); return { ok: true, closed: true }; }
    setup.refresh(lobby);
    return { ok: true };
}

function switchSide(lobby, user) {
    if (lobby.started) return { error: running };
    if (!findPlayer(lobby, user.id)) return { error: "Join the lobby first." };
    if (!store.switchSide(lobby, user.id)) return { error: "That would leave the teams uneven. Ask the host to `-swap` you." };
    setup.refresh(lobby);
    return { ok: true };
}

function fill(lobby, user, size = 0) {
    if (!canManage(lobby, user)) return { error: needHost };
    if (lobby.started) return { error: running };
    const added = store.fill(lobby, size);
    if (!added) return { error: "Both teams are already full enough. Use `-ab 2` to add more bots." };
    setup.refresh(lobby);
    return { ok: true, added };
}

function setOvers(lobby, user, overs) {
    if (!canManage(lobby, user)) return { error: needHost };
    if (lobby.started) return { error: running };
    if (!Number.isInteger(overs) || overs < 1 || overs > config.MAX_OVERS) return { error: `Choose 1 to ${config.MAX_OVERS} overs, like \`-so 5\`.` };
    lobby.overs = overs;
    setup.refresh(lobby);
    return { ok: true };
}

function setDifficulty(lobby, user, level = config.DIFFICULTIES[(config.DIFFICULTIES.indexOf(lobby.difficulty) + 1) % config.DIFFICULTIES.length]) {
    if (!canManage(lobby, user)) return { error: needHost };
    if (lobby.started) return { error: running };
    if (!config.DIFFICULTIES.includes(level)) return { error: "Choose easy, normal, hard or expert." };
    lobby.difficulty = level;
    setup.refresh(lobby);
    return { ok: true };
}

async function toss(lobby, user) {
    if(!store.isCurrent(lobby))return {error:"That lobby is closed."};
    const side = sideOf(lobby, user.id);
    if (!canManage(lobby, user) && !(side && captainOf(lobby,side) === user.id))
        return { error: "Only a captain, host or admin can start the toss." };
    if (lobby.started) return { error: running };
    const ready = store.readiness(lobby);
    if (!ready.tossEligible) return { error: teamSizeError(lobby)||"Both teams need a captain." };
    if (lobby.toss) return { error: lobby.toss.decision ? "The toss is done. Press **Start**." : "The toss is already happening." };
    if (!ready.overs) return { error: "Choose the number of overs first." };
    await setup.startToss(lobby);
    return { ok: true };
}

function answerToss(lobby, user, answer) {
    const t = lobby.toss;
    if (!["HEADS","TAILS","BAT","BOWL"].includes(answer)) return { error:"Invalid toss choice." };
    const calling = ["HEADS", "TAILS"].includes(answer);
    if (!t || t.stage !== (calling ? "CALL" : "DECIDE")) return { error: "That toss is over." };
    if (user.id !== captainOf(lobby, calling ? t.callerTeam : t.winner)) return { error: `Only the captain who ${calling ? "is calling" : "won the toss"} can choose.` };
    return { ok: true, run: () => (calling ? setup.callToss(lobby, answer) : setup.decideToss(lobby, answer)) };
}

function startError(lobby,user){
    if(lobby.hostId!==user.id)return {error:"Only the host can confirm the start."};
    if (lobby.started) return { error: running };
    const ready = store.readiness(lobby);
    if (!ready.teams) return { error: teamSizeError(lobby) };
    if (!ready.overs) return { error: "Choose the number of overs first." };
    if (!ready.toss) return { error: "Do the toss first." };
    if (!store.canEnter(lobby)) return { error: grounds };
    if(!ready.sized)return {error:"Fill both squads to "+lobby.teamSize+" players first."};
    if(!require("./preparation").validRoles(lobby))return {error:"Check both teams’ role assignments."};
    return null;
}
async function start(lobby,user){
    return startError(lobby,user)||setup.begin(lobby);
}

/** The last finished match in this channel can be replayed or taken to a super over. */
function lastMatch(channelId, user) {
    if (store.lobbies.has(channelId)) return { error: "Another game is already on in this channel." };
    if (store.full()) return { error: grounds };
    const lobby = store.finished.get(channelId);
    if (!lobby) return { error: "I no longer have that match loaded. Start a new one with `-c`." };
    if (!findPlayer(lobby, user.id) && !canManage(lobby,user)) return { error: "Only players or the host from that match can do this." };
    return { lobby };
}

async function rematch(channelId, user) {
    const last = lastMatch(channelId, user);
    if (last.error) return last;
    if (last.lobby.cupId) return {error:"Use -cup next for the next pairing."};
    const lobby = store.rematchLobby(last.lobby, findPlayer(last.lobby,user.id) ? user.id : last.lobby.hostId);
    if (lobby.mode === "chase" || lobby.mode === "sprint") {
        lobby.quick = true;
        await setup.open(lobby);
        if (lobby.mode === "chase") {
            lobby.toss = {winner:"A",decision:"BAT",stage:"DONE"};
            return setup.begin(lobby);
        }
        await setup.startToss(lobby);
        return {ok:true};
    }
    await setup.open(lobby);
    return { ok: true };
}

async function superOver(channelId, user) {
    const last = lastMatch(channelId, user);
    if (last.error) return last;
    if (last.lobby.match.result?.winner !== "T" || last.lobby.match.result.forfeit) return { error: "Super overs are only for tied matches." };
    if (last.lobby.cupId) return { error: "Tied fixtures replay with -cup next." };
    return flow.startSuperOver(last.lobby);
}

async function resume(lobby, user) {
    if (!findPlayer(lobby, user.id) && !canManage(lobby, user)) return { error: "Only players in this match can resume it." };
    if (lobby.match?.status==="PAUSED" && !store.canEnter(lobby)) return { error: grounds };
    return (await flow.resume(lobby)) ? { ok: true } : { error: "The match isn't paused." };
}

function nominate(lobby, user, kind, id) {
    const engine = require("./engine");
    if (lobby.match?.status !== "LIVE" && lobby.match?.status !== "PAUSED") return { error: "There's no match on." };
    // If the card is asking for this right now, answer it instead of queueing for later.
    const slot = kind === "bat" ? "batter" : "bowler";
    if (lobby.match.choice?.tasks.some(t => t.kind === slot && !t.done)) {
        const result = flow.choose(lobby, user.id, slot, [id]);
        return result.error ? result : { ok: true, selectedNow: true, player: findPlayer(lobby, id) };
    }
    const inn = engine.cur(lobby.match);
    const side = kind === "bat" ? inn.batting : inn.bowling;
    if (captainOf(lobby, side) !== user.id) return { error: `Only the ${kind === "bat" ? "batting" : "bowling"} captain can choose that.` };
    if (sideOf(lobby, id) !== side) return { error: "Choose a player from your own team." };
    const previous = kind === "bat" ? inn.nextBatter : inn.nextBowler;
    if (kind === "bat") {
        if (inn.dismissed.includes(id)) return { error: "That player is already out." };
        if (!engine.availableBatters(inn).includes(id)) return { error: inn.deferred?.[id] ? "That player must wait until the end of the order." : "That player is already batting." };
        inn.nextBatter = id;
    } else {
        if (!engine.availableBowlers(inn).includes(id)) return { error: "Choose an available bowler with quota remaining who did not bowl this over and leaves a legal rotation." };
        if (id === inn.bowler) return { error: "They're bowling this over, so they can't bowl the next one." };
        inn.nextBowler = id;
    }
    inn.missedChoices[side] = 0; // they're back, so ask them again
    store.save(lobby);
    return { ok: true, changed: previous !== id, player: findPlayer(lobby, id) };
}

module.exports = { startError,
    create, quick, join, leave, switchSide, fill, setOvers, setDifficulty, toss, answerToss, start,
    rematch, superOver, resume, nominate, grounds
};
