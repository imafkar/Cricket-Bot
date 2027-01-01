// Shared role definitions and role assignment logic for Mid Wicket.

const ROLE_INFO = {
    bat: { emoji: "🏏", name: "BAT" },
    wk: { emoji: "🧤", name: "WK" },
    alr: { emoji: "⚡", name: "ALR" },
    bowl: { emoji: "🎯", name: "BOWL" }
};

const ROLE_ORDER = ["bat", "wk", "alr", "bowl"];

// Role composition automatically adjusts to team size.
const ROLE_QUOTAS = {
    1:  { bat: 1, wk: 0, alr: 0, bowl: 0 },
    2:  { bat: 1, wk: 1, alr: 0, bowl: 0 },
    3:  { bat: 1, wk: 1, alr: 1, bowl: 0 },
    4:  { bat: 1, wk: 1, alr: 1, bowl: 1 },
    5:  { bat: 2, wk: 1, alr: 1, bowl: 1 },
    6:  { bat: 2, wk: 1, alr: 1, bowl: 2 },
    7:  { bat: 2, wk: 1, alr: 2, bowl: 2 },
    8:  { bat: 3, wk: 1, alr: 2, bowl: 2 },
    9:  { bat: 3, wk: 1, alr: 2, bowl: 3 },
    10: { bat: 4, wk: 1, alr: 2, bowl: 3 },
    11: { bat: 4, wk: 1, alr: 2, bowl: 4 }
};


// ------------------------------------
// AUTOMATIC ROLE ASSIGNMENT
// ------------------------------------

function autoAssignRoles(team,size=team.length) {
    const quotas = ROLE_QUOTAS[size];
    if (!quotas) return;

    const counts = {
        bat: 0,
        wk: 0,
        alr: 0,
        bowl: 0
    };

    // Preserve valid manual assignments.
    for (const player of team) {
        if (player.manualRole && player.role) {
            counts[player.role]++;
        }
    }

    // Release only surplus assignments when the squad shrinks.
    for(const player of [...team].reverse()){
        if(player.manualRole && counts[player.role]>quotas[player.role]){
            counts[player.role]--;
            player.manualRole=false;
        }
    }

    const remaining = {};

    for (const role of ROLE_ORDER) {
        remaining[role] = quotas[role] - counts[role];
    }

    // Claims belong to this team and lobby. A saved profile has no seniority.
    const free = new Set(team.filter(p=>!p.manualRole));
    const humans = [...free].filter(p=>!p.isBot);
    for(const key of ["first","second"]) {
        humans.sort((a,b)=>a[key+"Claim"]-b[key+"Claim"]);
        for(const p of humans){
            const role=p.preference?.[key];
            if(free.has(p) && remaining[role]>0){
                p.role=role;
                remaining[role]--;
                free.delete(p);
            }
        }
    }
    const rest=[...free].sort((a,b)=>Number(a.isBot)-Number(b.isBot));
    for (const player of rest) {

        player.role = null;

        for (const role of ROLE_ORDER) {
            if (remaining[role] > 0) {
                player.role = role;
                remaining[role]--;
                break;
            }
        }
    }
}

// ------------------------------------
// MANUAL ROLE ASSIGNMENT + EXCHANGE
// ------------------------------------

function assignRoles(team, targets, requestedRole,size=team.length) {
    const quotas = ROLE_QUOTAS[size];

    if (!quotas) {
        return {
            success: false,
            error: "Invalid team size."
        };
    }

    // Work on a copy first, so failed assignments
    // never leave the team partially changed.
    const planned = team.map(player => ({
        player,
        role: player.role,
        manualRole: player.manualRole
    }));

    const swaps = [];

    for (const target of targets) {
        const targetEntry = planned.find(
            entry => entry.player.id === target.id
        );

        if (!targetEntry) {
            return {
                success: false,
                error: "Player not found in this team."
            };
        }

        const oldRole = targetEntry.role;

        if (oldRole === requestedRole) {
            targetEntry.manualRole = true;
            continue;
        }

        const currentCount = planned.filter(
            entry => entry.role === requestedRole
        ).length;

        if (currentCount >= quotas[requestedRole]) {
            // Find a player who currently has the requested role.
            // Do not exchange with another target in this command.
            const replacement = planned.find(entry =>
                entry.role === requestedRole &&
                entry.player.id !== target.id &&
                !targets.some(p => p.id === entry.player.id)
            );

            if (!replacement) {
                return {
                    success: false,
                    error: `No available ${ROLE_INFO[requestedRole].name} player to exchange roles with.`
                };
            }

            // The two players trade roles.
            replacement.role = oldRole;
            replacement.manualRole = true;

            swaps.push({
                targetId: target.id,
                replacementId: replacement.player.id,
                replacementRole: oldRole
            });
        }

        targetEntry.role = requestedRole;
        targetEntry.manualRole = true;
    }

    // Validate final composition.
    const finalCounts = {
        bat: 0,
        wk: 0,
        alr: 0,
        bowl: 0
    };

    for (const entry of planned) {
        if (entry.role) finalCounts[entry.role]++;
    }

    for (const role of ROLE_ORDER) {
        if (finalCounts[role] > quotas[role]) {
            return {
                success: false,
                error: `${ROLE_INFO[role].name} limit exceeded.`
            };
        }
    }

    // Apply the validated changes.
    for (const entry of planned) {
        entry.player.role = entry.role;
        entry.player.manualRole = entry.manualRole;
    }

    return {
        success: true,
        swaps
    };
}


module.exports = {
    ROLE_INFO,
    ROLE_ORDER,
    ROLE_QUOTAS,
    autoAssignRoles,
    assignRoles
};
