const { setTimeout: wait } = require("node:timers/promises");
const db = require("../database/db");

// Run after recovery, one account at a time. Each lookup is independently
// checkpointed so a restart only retries unresolved accounts.
async function migrateUsernames(users, delayMs = 1000) {
    const pending = db.missingUsernames();
    const result = { updated: 0, unavailable: 0, deferred: 0 };
    for (const [index, id] of pending.entries()) {
        if (index) await wait(delayMs);
        if (!db.available()) break;
        let username = null;
        try {
            const user = await users.fetch(id, { force: true, cache: false });
            if (user.id !== id || !user.username) {
                result.deferred++;
                continue;
            }
            if (!user.bot && !user.system) username = user.username;
        } catch (error) {
            // Only Unknown User is permanent. Keep temporary failures eligible.
            if (error.code !== 10013) {
                if (error.status === 401 || error.status === 403) {
                    result.deferred += pending.length - index;
                    break;
                }
                result.deferred++;
                continue;
            }
        }
        if (!db.available()) break;
        if (db.backfillUsername(id, username)) result[username ? "updated" : "unavailable"]++;
    }
    return result;
}

module.exports = { migrateUsernames };
