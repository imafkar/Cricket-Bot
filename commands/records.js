const { attachments } = require("../systems/permissions");
// Career stats, leaderboards and match history.
const db = require("../database/db");
const views = require("../utils/views");
const { send, notice, userFrom } = require("./reply");

const OFF = "Stats are switched off because the database didn't open. Check the terminal for the reason.";
const ALIASES = { avg: "average", sr: "strike", eco: "economy", econ: "economy", mvp: "potm", wkts: "wickets" };

const handlers = {
    async stats({ message, user, args }) {
        if (!db.available()) return notice(message, OFF);
        const other = message.mentions.users.first();
        const who = other ? userFrom({ user: other, member: message.mentions.members?.get?.(other.id) }) : user;
        const scope = args.map(a=>a.toLowerCase()).find(a=>["practice","ranked"].includes(a)) || "all";
        const c = db.career(message.guild.id,who.id,scope);
        if(c && scope!=="practice")c.season=db.seasonEntry(message.guild.id,who.id);
        const card = await views.statsCard(who,c,scope,attachments(message));
        try { return await send(message,card); }
        catch(error) {
            if (!card.files.length || (![50013,50035,40005].includes(error.code) && error.status!==413)) throw error;
            return send(message,await views.statsCard(who,c,scope,false));
        }
    },
    async leaderboard({ message, args }) {
        if (!db.available()) return notice(message, OFF);
        const asked = args[0]?.toLowerCase(), metric = ALIASES[asked] || asked || "runs";
        if (!Object.hasOwn(db.LEADERBOARDS,metric)) return notice(message, `Choose one of: ${Object.keys(db.LEADERBOARDS).join(", ")}.`);
        return send(message, views.leaderboardCard(metric, db.leaderboard(message.guild.id, metric)));
    },
    async history({ message }) {
        if (!db.available()) return notice(message, OFF);
        return send(message, views.historyCard(db.history(message.guild.id)));
    }
};

module.exports = { handlers };
