const boards=require("../utils/leaderboards");
const { attachments } = require("../systems/permissions");
const config = require("../config");
const db = require("../database/db");
const actions = require("../systems/actions");
const setup = require("../systems/setup");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const { sideOf, teamOf, captainOf, isAuto } = require("../systems/players");
const engine = require("../systems/engine");
const { findTarget } = require("./lobby");
const views = require("../utils/views");
const { safe } = require("../utils/format");
const { notice, send, settle } = require("./reply");

async function mode({ message, command, user, args, lobby }) {
    if (lobby) return notice(message,"A match or lobby is already open.");
    const ctx = { guildId:message.guild.id,channelId:message.channel.id,user };
    const difficulty = args.at(-1)?.toLowerCase();
    const options = { mode:command };
    if (config.DIFFICULTIES.includes(difficulty)) { options.difficulty = difficulty; args.pop(); }
    if (command === "duel") {
        const overs = Number(args[0] ?? 1);
        if (!Number.isInteger(overs) || overs < 1 || overs > config.MAX_OVERS || args.length > 1)
            return notice(message, "Use `-duel 1` to open a one-over duel.");
        if (store.full()) return notice(message, actions.grounds);
        const game = store.createLobby({...ctx,hostId:user.id});
        store.addPlayer(game,user);
        game.teamA[0].role = "alr";
        Object.assign(game, { mode:"duel", overs, teamAName:user.name, teamBName:"Challenger" });
        return setup.open(game);
    }
    const target = Number(args[0] ?? 24);
    const overs = command === "sprint" ? 1 : Number(args[1] ?? 2);
    if (command === "chase") {
        if (![overs,target].every(Number.isInteger) || overs < 1 || overs > config.MAX_OVERS ||
            target < 1 || target > overs*36 || args.length > 2) return notice(message,"Use `-chase 24 2` for 24 off 12 balls. Maximum 36 per over.");
        options.target = target;
    } else if (args.length) return notice(message,"Try `-sprint expert`.");
    return settle(message,await actions.quick(ctx,overs,config.MIN_TEAM,options));
}

async function plan({ user,lobby,message,args,command }) {
    const side = sideOf(lobby,user.id);
    const fail = msg => notice(message,msg);
    if (!side || captainOf(lobby,side)!==user.id) return fail("Only a captain can plan their side.");
    if (lobby.mode === "duel") return fail("Duels have one player per side.");
    if (command === "pass") {
        const player = findTarget(lobby,args.join(" "),{numbers:true});
        if (!player || sideOf(lobby,player.id)!==side || player.id===user.id) return fail("Choose another teammate by roster number.");
        return pass(lobby,player);
    }
    if (lobby.started) return fail("Set plans before the match. Use `-np` during play.");
    const plans = lobby.plans ||= {};
    const team = teamOf(lobby,side), own = plans[side] ||= {};
    if (args[0] === "auto") delete own[command];
    else {
        const picks = args.map(n => findTarget(lobby,n,{numbers:true}));
        if (!args.length || !picks.every(p => team.includes(p))) return fail("Use your team's roster numbers, separated by spaces.");
        if (command === "order" && (picks.length !== team.length || new Set(picks).size !== picks.length))
            return fail("Include each teammate once. The first player takes strike.");
        if (command === "rotation" && (!picks.every(engine.canBowl) || picks.length < 2 || picks.length > config.MAX_OVERS ||
            picks.some((p,i) => p === picks[(i+1)%picks.length]))) return fail("Choose a repeating sequence of 2–20 eligible bowlers. Adjacent overs need different bowlers, including the wrap.");
        if(command==="rotation")for(const key of require("../systems/preparation").phases)delete own[key];
        own[command] = picks.map(p => p.id);
    }
    require("../systems/setup").refresh(lobby);
    return send(message, "👑 " + (command === "rotation" ? "Bowling rotation" : "Batting order") + " · " +
        (own[command]?.map(id=>views.name(lobby,id)).join(" → ") || "automatic"));
}

async function pass(lobby,player) {
    const side = sideOf(lobby,player.id);
    delete lobby.vice?.[side];
    lobby["captain"+side] = player.id;
    lobby["captain"+side+"Set"] = true;
    if (!lobby.started) {
        const t = lobby.toss;
        if (t && !t.decision && (t.winner || t.callerTeam) === side && t.actingCaptain !== player.id) lobby.toss = null;
        return setup.refresh(lobby);
    }
    const inn = engine.cur(lobby.match);
    inn.missedChoices[side] = 0;
    const task = lobby.match.choice?.tasks.find(t => !t.done && t.side === side);
    if (task) task.captain = player.id;
    store.save(lobby);
    if (task && isAuto(player)) flow.choose(lobby,player.id,task.kind,["auto"]);
    await setup.refresh(lobby);
    await flow.showCard(lobby,{fresh:true});
}

async function records({ message, user, command, args, lobby }) {
    const guild = message.guild.id;
    if (command === "analysis") {
        const l = lobby?.match ? lobby : store.finished.get(message.channel.id);
        if (!l?.match) return notice(message,"Start a match or open a scorecard from `-history`.");
        return send(message,await views.scorecard(views.summarise(l),"sum","live",attachments(message)));
    }
    if (command === "season") {
        const year=Number(args.find(a=>/^\d+$/.test(a))??new Date().getUTCFullYear());
        const mode=args.find(a=>!/^\d+$/.test(a))?.toLowerCase()||"overall";
        if(year<2000||year>9999||!boards.groups.rankings.keys.includes(mode))
            return notice(message,"Use -season [year] [bat|bowl|field|alr].");
        const {rank:key,label:title,note:limit,score,format}=boards.metrics[mode];
        const all=db.ratings(guild,year);
        const lines=all.filter(p=>p[key]).sort((a,b)=>a[key]-b[key]).slice(0,10).map(p=>{
            const games=mode==="field"?p.fieldGames:p.games;
            return "**#"+p[key]+"**  "+safe(p.name)+"  ·  "+format(p[score])+"  ·  "+games+" played";
        });
        const text=lines.join("\n")||(all.length?"Everyone is provisional.":"No ranked appearances this year.");
        return send(message,{embeds:[views.embed(year+"  /  "+title,text).setFooter({text:"Qualification · "+limit+"   |   UTC year"})]});
    }
    if (command === "h2h") {
        const other = message.mentions.users.first();
        if (!other || other.id === user.id) return notice(message,"Use `-h2h @opponent`.");
        const {W,L,T} = db.headToHead(guild,user.id,other.id);
        return send(message,{embeds:[views.embed("Head to head · ranked",safe(user.name)+" vs "+safe(other.username)+"\n**"+ W +"** wins · **"+L+"** losses · **"+T+"** ties")]});
    }
    const lines = ["runs","wickets","wins","potm","catches"].map(metric => {
        const [p] = db.leaderboard(guild,metric), def = db.LEADERBOARDS[metric];
        return def.label + "  ·  " + (p ? "**"+safe(p.name)+"**  "+def.format(p.score) : "—");
    });
    return send(message,{embeds:[views.embed("Server records · ranked",lines.join("\n"))]});
}
module.exports = { mode, plan, pass, records };
