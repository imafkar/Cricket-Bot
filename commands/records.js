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
        const scope = args.find(a => ["practice","ranked"].includes(a)) || "all";
        const c = db.career(message.guild.id,who.id,scope);
        const card = views.statsCard(who,c);
        if (!c && scope !== "all") card.embeds[0].setDescription("No " + scope + " games for this player here yet.");
        if (scope !== "all") card.embeds[0].setAuthor({name:"MID WICKET  •  " + scope.toUpperCase()});
        if (c && attachments(message)) {
            const render = require("../utils/render");
            if (render.profileImage) try {
                const image = render.profileImage(who,c,scope);
                if (image) {
                    card.files = [{attachment:image,name:"profile.png"}];
                    card.embeds[0].setImage("attachment://profile.png");
                }
            } catch (e) { console.error("Profile image unavailable",e); }
        }
        return send(message,card);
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
