// Small lookups shared by every module.
const allPlayers = lobby => [...lobby.teamA, ...lobby.teamB];
const findPlayer = (lobby, id) => allPlayers(lobby).find(p => p.id === id) || null;
const teamOf = (lobby, side) => (side === "A" ? lobby.teamA : lobby.teamB);
const teamName = (lobby, side) => (side === "A" ? lobby.teamAName : lobby.teamBName);
const captainOf = (lobby, side) => (side === "A" ? lobby.captainA : lobby.captainB);
const other = side => (side === "A" ? "B" : "A");
const isAuto = player => Boolean(player && (player.isBot || player.auto));

function sideOf(lobby, id) {
    if (lobby.teamA.some(p => p.id === id)) return "A";
    if (lobby.teamB.some(p => p.id === id)) return "B";
    return null;
}

/** user = { id, isAdmin } */
const canManage = (lobby, user) => user.id === lobby.hostId || user.isAdmin;

module.exports = { allPlayers, findPlayer, teamOf, teamName, captainOf, other, isAuto, sideOf, canManage };
