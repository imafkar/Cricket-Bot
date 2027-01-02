// Lobby state: who is in, which side, who captains. No Discord calls here.
const crypto = require("node:crypto");
const config = require("../config");
const db = require("../database/db");
const { autoAssignRoles } = require("./roleManager");
const { teamSizeError, allPlayers, participants, findPlayer, teamOf, sideOf, other } = require("./players");

const lobbies = new Map();   // channelId -> lobby being set up or played
const finished = new Map();  // channelId -> last completed lobby, for rematches

function createLobby({ guildId, channelId, hostId }) {
    const lobby = {
        id: crypto.randomBytes(4).toString("hex"),
        theme: db.displayTheme(guildId) || require("../utils/themes").DEFAULT,
        guildId, channelId, hostId, messageId: null, cardId: null,
        teamA: [], teamB: [], teamAName: "Team A", teamBName: "Team B",
        teamACode: null, teamBCode: null,
        captainA: null, captainB: null, captainASet: false, captainBSet: false,
        overs: null, difficulty: "normal", dm: false, quick: false,
        toss: null, started: false, match: null,
        expiresAt: Date.now() + config.LOBBY_TIMEOUT_MS
    };
    lobbies.set(channelId, lobby);
    return lobby;
}

// A quick toss and a short reconnect break already own a place. Ordinary
// pauses release theirs. Check and change state before the next await.
const grounds = "All the grounds are full right now. Please try again in a few minutes.";
function reserved(l) {
    if (l.waitingForSlot) return false;
    const m=l.match;
    return m ? m.status==="LIVE" || (m.status==="PAUSED" && !!m.reconnectUntil) : !!l.quick;
}
function playing() {
    let busy = 0;
    for (const l of lobbies.values()) if (reserved(l)) busy++;
    return busy;
}
const full = () => playing() >= config.MAX_LIVE_MATCHES;
const canEnter = lobby => (isCurrent(lobby) && reserved(lobby)) || !full();

// Older checkpoints may contain more active matches than today's limit.
function registerSaved(lobby) {
    // Older checkpoints kept server nicknames alongside Discord usernames.
    for (const player of lobby.teamA && lobby.teamB ? participants(lobby) : []) {
        if (!player.isBot && player.username) player.name = player.username;
    }
    for (const offer of Object.values(lobby.match?.offers || {})) {
        if (offer?.to?.username) offer.to.name = offer.to.username;
    }
    if ((reserved(lobby) || lobby.waitingForSlot) && full()) {
        lobby.waitingForSlot=true;
        if (lobby.match) {
            lobby.match.status="PAUSED";
            lobby.match.pauseReason="Waiting for a free ground. Play will resume automatically.";
        }
    }
    lobbies.set(lobby.channelId,lobby);
}

const isCurrent = lobby => lobbies.get(lobby.channelId) === lobby;

// Only the current result per channel is retained. An obsolete expiry timer
// must not keep the full scorecard and its image buffers alive for six hours.
const expiries = new Map();
function remember(lobby) {
    const { channelId, finishedAt } = lobby;
    clearTimeout(expiries.get(channelId));
    finished.set(channelId, lobby);
    const ref = new WeakRef(lobby);
    const timer = setTimeout(() => {
        if (expiries.get(channelId) !== timer) return;
        expiries.delete(channelId);
        const current = finished.get(channelId);
        if (current && current === ref.deref() && current.finishedAt === finishedAt) finished.delete(channelId);
    }, Math.max(1, config.FINISHED_TTL_MS - (Date.now() - finishedAt))).unref();
    expiries.set(channelId,timer);
}

function save(lobby) {
    if (!isCurrent(lobby)) return;
    db.saveLobby(lobby.channelId, lobby);
}

function release(lobby, committed = false) {
    if (!isCurrent(lobby)) return;
    if (!committed) db.deleteLobby(lobby.channelId);
    lobbies.delete(lobby.channelId);
}

/** After any roster change: rebuild roles, and make sure each captain plays for their own team. */
function settle(lobby) {
    lobby.readySides = {};
    lobby.rosterVersion=(lobby.rosterVersion||0)+1;
    if (lobby.mode === "duel") return;
    for (const side of ["A", "B"]) {
        const team = teamOf(lobby, side), key = `captain${side}`;
        for(const p of team){
            if(p.isBot || p.claimSide===side)continue;
            if(p.claimSide)p.manualRole=false;
            p.claimSide=side;
            p.preference=db.rolePreference(lobby.guildId,p.id)||null;
            p.firstClaim=p.secondClaim=lobby.claimSeq=(lobby.claimSeq||0)+1;
        }
        autoAssignRoles(team,lobby.teamSize||team.length);
        require("./preparation").reconcile(lobby,side);
        const current = team.find(p => p.id === lobby[key]);
        if (!current) lobby[`${key}Set`] = false;
        // A chosen captain stays. Otherwise the first human leads, or a bot if there's nobody else.
        if (!lobby[`${key}Set`]) {
            const pick = (current && !current.isBot && current) || team.find(p => !p.isBot) || team[0];
            lobby[key] = pick?.id || null;
        }
        if (!team.some(p => p.id === lobby.vice?.[side] && p.id !== lobby[key])) delete lobby.vice?.[side];
    }
    // A late join or a bot fill must not invalidate the captain's visible choice.
    const t = lobby.toss;
    if (t && !t.decision && (!lobby.captainA || !lobby.captainB ||
        t.actingCaptain !== lobby["captain" + (t.winner || t.callerTeam)])) lobby.toss = null;
}

let lastJoin = 0; // always increasing, so the longest-waiting player is never in doubt
function makePlayer({ id, name, username = name, isBot = false, filler = false }) {
    return { id, name, username, isBot, filler, auto: false, role: null, manualRole: false, joinedAt: (lastJoin = Math.max(Date.now(), lastJoin + 1)) };
}

function addPlayer(lobby, info) {
    if (findPlayer(lobby, info.id)) return { error: "You're already in this lobby." };
    const player = makePlayer(info);

    // A person takes the seat of a bot that was only filling a gap.
    if (!player.isBot && lobby.teamA.length === lobby.teamB.length) {
        const side = ["A", "B"]
            .filter(s => teamOf(lobby, s).some(p => p.filler))
            .sort((a, b) => humans(teamOf(lobby, a)) - humans(teamOf(lobby, b)))[0];
        if (side) {
            const team = teamOf(lobby, side);
            team[team.findIndex(p => p.filler)] = player;
            settle(lobby);
            return { player, side };
        }
    }
    const side = lobby.teamA.length <= lobby.teamB.length ? "A" : "B";
    if (teamOf(lobby, side).length >= (lobby.teamSize||config.MAX_TEAM)) return { error: "The lobby is full." };
    teamOf(lobby, side).push(player);
    settle(lobby);
    return { player, side };
}

const humans = team => team.filter(p => !p.isBot).length;

// Mix first and last names within each group. Keep both distinct in a match
// so even abbreviated scorecards are easy to follow.
const botNames = [
    ["Arjun Rohan Kunal Ishaan Dev", "Mehta Iyer Rao Sharma Kapoor"],
    ["Zayan Ayaan Faris Bilal Hamza", "Khan Sheikh Malik Mir Abbas"],
    ["Ethan Liam Jack Noah Max", "Brooks Walker Bell Hart Cole"],
    ["Kavindu Nuwan Dilan Kusal Isuru", "Perera Silva Fernando Jayasuriya Dias"],
    ["Tariq Naveed Rashid Azim Farid", "Rahimi Azizi Safi Nasiri Ahmadi"],
    ["Toby Finn Oscar Harry James", "Bennett Reed Ellis Clarke Hayes"],
    ["Lungi Kagiso Themba Sipho Thabo", "Nkosi Dube Mokoena Ndlovu Khumalo"],
    ["Andre Darren Kieran Jason Kyle", "Grant Lewis Thomas Powell Joseph"],
    ["Rahim Tanvir Hasan Imran Rafi", "Ahmed Hossain Islam Rahman Chowdhury"],
    ["Aarav Aditya Yash Vikram Nikhil", "Patel Batra Gill Nair Joshi"]
].flatMap(([first,last]) => first.split(" ").flatMap(a => last.split(" ").map(b => a+" "+b)));

function pickBotName(lobby) {
    const players = allPlayers(lobby);
    const used = new Set(players.flatMap(p => [p.name,p.username]).filter(Boolean).map(n => n.toLowerCase()));
    const taken = new Set(players.filter(p => p.isBot).flatMap(p => p.name.split(" ")));
    const available = botNames.filter(name => !used.has(name.toLowerCase()));
    const distinct = available.filter(name => name.split(" ").every(part => !taken.has(part)));
    const pool = distinct.length ? distinct : available;
    return pool[crypto.randomInt(pool.length)];
}

function addBot(lobby, side = null, filler = false) {
    let n = 1;
    while (findPlayer(lobby, `BOT_${n}`)) n++;
    const target = side || (lobby.teamA.length <= lobby.teamB.length ? "A" : "B");
    if (teamOf(lobby, target).length >= (lobby.teamSize||config.MAX_TEAM)) return false;
    teamOf(lobby, target).push(makePlayer({ id: `BOT_${n}`, name: pickBotName(lobby), username: `Bot ${n}`, isBot: true, filler }));
    settle(lobby);
    return true;
}

/** Top both teams up with bots, to `size` a side or the bigger team's size. */
function fill(lobby, size = 0) {
    const target = Math.min(lobby.teamSize||config.MAX_TEAM, Math.max(config.MIN_TEAM, size||lobby.teamSize||0, lobby.teamA.length, lobby.teamB.length));
    let added = 0;
    for (const side of ["A", "B"]) {
        while (teamOf(lobby, side).length < target && addBot(lobby, side, true)) added++;
    }
    return added;
}

function removePlayer(lobby, id) {
    lobby.teamA = lobby.teamA.filter(p => p.id !== id);
    lobby.teamB = lobby.teamB.filter(p => p.id !== id);
    settle(lobby);
    if (lobby.hostId === id) {
        const next = allPlayers(lobby).filter(p => !p.isBot).sort((a, b) => a.joinedAt - b.joinedAt)[0];
        lobby.hostId = next?.id || null;
    }
}

function swapPlayers(lobby, id1, id2) {
    const s1 = sideOf(lobby, id1), s2 = sideOf(lobby, id2);
    const t1 = teamOf(lobby, s1), t2 = teamOf(lobby, s2);
    const i1 = t1.findIndex(p => p.id === id1), i2 = t2.findIndex(p => p.id === id2);
    [t1[i1], t2[i2]] = [t2[i2], t1[i1]];
    // Two captains swapping sides simply trade teams.
    const c1 = lobby[`captain${s1}`], c2 = lobby[`captain${s2}`];
    if (s1 !== s2 && c1 === id1 && c2 === id2) {
        lobby[`captain${s1}`] = id2;
        lobby[`captain${s2}`] = id1;
    }
    settle(lobby);
}

/** Move to the other side. Trades places with a bot there if it can. */
function switchSide(lobby, id) {
    const from = sideOf(lobby, id), to = other(from);
    const target = teamOf(lobby, to), bot = target.find(p => p.isBot);
    if (bot) { swapPlayers(lobby, id, bot.id); return true; }
    if (target.length >= config.MAX_TEAM || target.length >= teamOf(lobby, from).length) return false;
    const team = teamOf(lobby, from);
    target.push(...team.splice(team.findIndex(p => p.id === id), 1));
    settle(lobby);
    return true;
}

function shuffleTeams(lobby) {
    const mix = list => {
        for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    };
    // Deal people out first, then bots, so both sides get a fair share of each.
    const everyone = [...mix(allPlayers(lobby).filter(p => !p.isBot)), ...mix(allPlayers(lobby).filter(p => p.isBot))];
    for (const p of everyone) { p.role = null; p.manualRole = false; }
    lobby.teamA = everyone.filter((_, i) => i % 2 === 0);
    lobby.teamB = everyone.filter((_, i) => i % 2 === 1);
    lobby.captainASet = lobby.captainBSet = false;
    settle(lobby);
}

function setCaptain(lobby, id) {
    const side = sideOf(lobby, id);
    lobby[`captain${side}`] = id;
    lobby[`captain${side}Set`] = true;
    settle(lobby);
    return side;
}

/** What still has to happen before the match can start. */
function readiness(lobby) {
    const teams = !teamSizeError(lobby);
    const overs = Number.isInteger(lobby.overs);
    const toss = Boolean(lobby.toss?.decision);
    const tossEligible=lobby.teamA.length>0 && lobby.teamA.length===lobby.teamB.length;
    const sized=!lobby.teamSize||lobby.teamA.length===lobby.teamSize;
    return { teams, overs, toss, tossEligible, sized, all: teams && sized && overs && toss };
}

/** Same people, same teams, fresh match. */
function rematchLobby(old, hostId) {
    const lobby = createLobby({ guildId: old.guildId, channelId: old.channelId, hostId });
    for (const key of ["teamAName", "teamBName", "teamACode", "teamBCode", "captainA", "captainB", "captainASet", "captainBSet", "overs", "teamSize", "difficulty", "dm", "mode", "target"]) {
        lobby[key] = old[key];
    }
    lobby.claimSeq=old.claimSeq||0;
    const copy = p => {
        const next={...p,auto:false,autoUsed:false,manualRole:false};
        if(!p.isBot && p.claimSide){
            const pref=db.rolePreference(lobby.guildId,p.id)||null;
            for(const k of ["first","second"])if(pref?.[k]!==p.preference?.[k])next[k+"Claim"]=++lobby.claimSeq;
            next.preference=pref;
        }
        return next;
    };
    lobby.teamA = old.teamA.map(copy);
    lobby.teamB = old.teamB.map(copy);
    if(lobby.mode==="duel" && lobby.captainB===hostId){
        // Duel join and leave always treat B as the challenger seat.
        for(const [a,b] of [["teamA","teamB"],["captainA","captainB"],["captainASet","captainBSet"],
            ["teamAName","teamBName"],["teamACode","teamBCode"]]){
            [lobby[a],lobby[b]]=[lobby[b],lobby[a]];
        }
    }
    lobby.plans = structuredClone(old.plans || {});
    settle(lobby);
    return lobby;
}

module.exports = {
    lobbies, finished, full, playing, grounds, canEnter, registerSaved, remember, createLobby, isCurrent, save, release, settle, addPlayer, addBot, fill, removePlayer,
    swapPlayers, switchSide, shuffleTeams, setCaptain, readiness, rematchLobby
};
