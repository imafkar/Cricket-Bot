const boards=require("../utils/leaderboards");
const { attachments } = require("../systems/permissions");
// Career stats, leaderboards and match history.
const db = require("../database/db");
const views = require("../utils/views");
const { send, notice, userFrom } = require("./reply");

const OFF = "Stats are switched off because the database didn't open. Check the terminal for the reason.";
const ALIASES = { batting:"bat", bowling:"bowl", fielding:"field", allrounder:"alr", "all-rounder":"alr", avg: "average", sr: "strike", eco: "economy", econ: "economy", mvp: "impact", wkts: "wickets" };

const handlers = {
    async stats({ message, user, args }) {
        if (!db.available()) return notice(message, OFF);
        const other = message.mentions.users.first();
        const who = other ? userFrom({ user: other }) : user;
        const scope = args.map(a=>a.toLowerCase()).find(a=>["practice","ranked"].includes(a)) || "all";
        const c = db.career(message.guild.id,who.id,scope);
        if(c && scope!=="practice")c.careerRank=db.careerEntry(message.guild.id,who.id);
        who.prefix=require("./prefix").current(message.guild.id);
        who.theme=db.displayTheme(message.guild.id,who.id)||db.displayTheme(message.guild.id);
        const card = await views.statsCard(who,c,scope,attachments(message));
        try { return await send(message,card); }
        catch(error) {
            if (!card.files.length || (![50013,50035,40005].includes(error.code) && error.status!==413)) throw error;
            return send(message,await views.statsCard(who,c,scope,false));
        }
    },
    async leaderboard({ message, args }) {
        if (!db.available()) return notice(message, OFF);
        const asked = args[0]?.toLowerCase(), metric = ALIASES[asked] || asked || "impact";
        if (!Object.hasOwn(boards.metrics,metric)) return notice(message, `Choose one of: ${Object.keys(boards.metrics).join(", ")}.`);
        const rows=boards.entries(message.guild.id,metric);
        const card=await views.leaderboardCard(metric,rows,attachments(message));
        try { return await send(message,card); }
        catch(error) {
            if (!card.files.length || (![50013,50035,40005].includes(error.code) && error.status!==413)) throw error;
            return send(message,views.leaderboardCard(metric,rows,false));
        }
    },
    async history({ message }) {
        if (!db.available()) return notice(message, OFF);
        return send(message, views.historyCard(db.history(message.guild.id),require("./prefix").current(message.guild.id)));
    }
};

module.exports = { handlers };
