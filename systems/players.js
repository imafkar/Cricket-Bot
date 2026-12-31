const config = require("../config");
// Small lookups shared by every module.
const allPlayers = lobby => [...lobby.teamA, ...lobby.teamB];
const findPlayer = (lobby, id) => allPlayers(lobby).find(p => p.id === id) || null;
const teamOf = (lobby, side) => (side === "A" ? lobby.teamA : lobby.teamB);
const teamName = (lobby, side) => (side === "A" ? lobby.teamAName : lobby.teamBName);
const captainOf = (lobby, side) => (side === "A" ? lobby.captainA : lobby.captainB);
const other = side => (side === "A" ? "B" : "A");
const isAuto = player => Boolean(player && (player.isBot || player.auto));
const catcherName = player => player.name + (player.role === "wk" ? " (wk)" : "");

const teamWords = name => name.toUpperCase().match(/[\p{L}\p{N}]+/gu) || [];
function teamCode(name) {
    const words = teamWords(name);
    const code = words.length > 1 ? words.map(word => [...word][0]).join("") : words[0] || "XI";
    return [...code].slice(0, 3).join("");
}

function teamCodes(lobby) {
    const A = lobby.teamACode || teamCode(lobby.teamAName);
    const B = lobby.teamBCode || teamCode(lobby.teamBName);
    if (A !== B) return { A, B };
    // Preserve a manual abbreviation. Otherwise Team A keeps the initials.
    const changeA = Boolean(lobby.teamBCode);
    const words = teamWords(changeA ? lobby.teamAName : lobby.teamBName);
    const prefix = [...A].slice(0, 2).join("");
    // Try unused characters from the last word first, then work backwards.
    const extra = words.reverse().flatMap(word => [...word].slice(words.length === 1 ? 3 : 1))
        .find(letter => prefix + letter !== A);
    const alternate = extra ? prefix + extra : prefix !== A ? prefix : prefix + (changeA ? "1" : "2");
    return changeA ? { A: alternate, B } : { A, B: alternate };
}

function teamSizeError(lobby) {
    const a = lobby.teamA.length, b = lobby.teamB.length;
    if (lobby.mode === "duel") return a === 1 && b === 1 ? null : "A duel needs one player on each side.";
    if (a !== b) return "Teams must be equal (currently " + a + " vs " + b + "). Wait for more players or ask the host to use **Settings → Fill bots**.";
    if (a < config.MIN_TEAM || a > config.MAX_TEAM)
        return "Each team needs " + config.MIN_TEAM + " to " + config.MAX_TEAM + " players.";
    return null;
}

function sideOf(lobby, id) {
    if (lobby.teamA.some(p => p.id === id)) return "A";
    if (lobby.teamB.some(p => p.id === id)) return "B";
    return null;
}

/** user = { id, isAdmin } */
const canManage = (lobby, user) => user.id === lobby.hostId || user.isAdmin;

const participants=l=>[...allPlayers(l),...Object.values(l.outgoing||{})];
const participantSide=(l,id)=>sideOf(l,id)||l.outgoing?.[id]?.side;
module.exports = { participants,participantSide, teamSizeError, teamCode, teamCodes, allPlayers, findPlayer, teamOf, teamName, captainOf, other, isAuto, sideOf, canManage, catcherName };
