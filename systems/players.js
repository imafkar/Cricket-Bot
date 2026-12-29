// Small lookups shared by every module.
const allPlayers = lobby => [...lobby.teamA, ...lobby.teamB];
const findPlayer = (lobby, id) => allPlayers(lobby).find(p => p.id === id) || null;
const teamOf = (lobby, side) => (side === "A" ? lobby.teamA : lobby.teamB);
const teamName = (lobby, side) => (side === "A" ? lobby.teamAName : lobby.teamBName);
const captainOf = (lobby, side) => (side === "A" ? lobby.captainA : lobby.captainB);
const other = side => (side === "A" ? "B" : "A");
const isAuto = player => Boolean(player && (player.isBot || player.auto));
const catcherName = player => player.name + (player.role === "wk" ? " (wk)" : "");

function teamCode(name) {
    const words = name.toUpperCase().match(/[\p{L}\p{N}]+/gu) || [];
    const code = words.length > 1 ? words.map(word => [...word][0]).join("") : words[0] || "XI";
    return [...code].slice(0, 3).join("");
}

function teamCodes(lobby) {
    const A = lobby.teamACode || teamCode(lobby.teamAName);
    const B = lobby.teamBCode || teamCode(lobby.teamBName);
    if (A !== B) return { A, B };
    // Keep an explicit code when the other team's initials happen to match.
    const prefix = [...A].slice(0, 2).join("");
    if (lobby.teamBCode) return { A: prefix + (A === prefix+"A" ? "1" : "A"), B };
    return { A, B: prefix + (B === prefix+"B" ? "2" : "B") };
}

function sideOf(lobby, id) {
    if (lobby.teamA.some(p => p.id === id)) return "A";
    if (lobby.teamB.some(p => p.id === id)) return "B";
    return null;
}

/** user = { id, isAdmin } */
const canManage = (lobby, user) => user.id === lobby.hostId || user.isAdmin;

module.exports = { teamCode, teamCodes, allPlayers, findPlayer, teamOf, teamName, captainOf, other, isAuto, sideOf, canManage, catcherName };
