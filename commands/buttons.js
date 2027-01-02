const boards=require("../utils/leaderboards");
const { attachments } = require("../systems/permissions");
// Every button and menu. Ids look like "group:value", and nothing is kept in memory,
// so buttons keep working after a restart.
const { MessageFlags } = require("discord.js");
const db = require("../database/db");
const engine = require("../systems/engine");
const store = require("../systems/lobbies");
const setup = require("../systems/setup");
const flow = require("../systems/flow");
const actions = require("../systems/actions");
const discord = require("../systems/discord");
const taps = require("../systems/taps");
const views = require("../utils/views");
const { helpCard } = require("./help");
const { captainOf, sideOf, canManage } = require("../systems/players");
const { userFrom } = require("./reply");

const whisper = (i, payload) => i.reply({ ...(typeof payload === "string" ? { content: require("./prefix").examples(payload,i.guildId) } : payload), flags: MessageFlags.Ephemeral });
const NO_GAME = "That game is over. Use `-c` to open a new lobby.";

async function updateGraphic(i,build,privateCopy=false){
    const defer=typeof i.editReply==="function" && typeof i[privateCopy?"deferReply":"deferUpdate"]==="function";
    if(defer) {
        if(privateCopy) await i.deferReply({flags:MessageFlags.Ephemeral});
        else await i.deferUpdate();
    }
    const update=payload=>discord.upload(payload,data=>defer?i.editReply(data):privateCopy?whisper(i,data):i.update(data));
    const payload=await build(attachments(i));
    try { return await update(payload); }
    catch(error) {
        if (!payload.files?.length || (![50013,50035,40005].includes(error.code) && error.status!==413)) throw error;
        return update(await build(false));
    }
}
function showLeaders(i,key){
    if(!db.available()||!Object.hasOwn(boards.metrics,key))return whisper(i,"Leaderboard unavailable.");
    let rows;
    return updateGraphic(i,images=>views.leaderboardCard(key,rows??=boards.entries(i.guildId,key),images));
}

/** Say nothing if it worked (the card shows it), or explain privately if it didn't. */
async function answer(i, result) {
    if (result?.error) return whisper(i, result.error);
    return i.deferUpdate();
}
/** For slow actions: tell Discord we heard the tap, then do the work. */
async function slowly(i, work) {
    await i.deferUpdate();
    const result = await work();
    if (result?.error) await i.followUp({ content: result.error, flags: MessageFlags.Ephemeral });
}

function personal(i,summary){
    const theme=db.displayTheme(i.guildId,i.user.id);
    return theme?{...summary,theme}:summary;
}
const groups = {
    theme: (i,args,ctx)=>require("./theme").handle(i,args,ctx,updateGraphic),
    gallery(i){
        const id=require("../utils/themes").parse(i.values?.[0]);
        if(!id)return whisper(i,"Choose a design from 1 to 5.");
        return updateGraphic(i,images=>require("./theme").preview(id,images));
    },
    pref: (i,args,ctx)=>require("./preferences").handle(i,args,ctx),
    prep: (i,args,ctx)=>require("./preparation").handle(i,args,ctx),
    sub: (i,args,ctx)=>require("./team").respond(i,args,ctx),
    async lb(i, [action], { lobby, user }) {
        if (!lobby) return whisper(i, NO_GAME);
        if (lobby.mode === "duel" && !["join","leave","overs","toss","start"].includes(action)) return whisper(i,"Duels use one player per side.");
        switch (action) {
            case "jersey": return groups.pref(i,[],{lobby,user});
            case "join": {
                const result=actions.join(lobby,user);
                const p=result.player;
                if(p?.preference?.first && p.preference.first!=="any" && p.preference.first!==p.role)
                    return whisper(i,require("./preferences").status(lobby,p));
                return answer(i,result);
            }
            case "leave": return slowly(i, () => actions.leave(lobby, user));
            case "switch": return answer(i, actions.switchSide(lobby, user));
            case "fill": return answer(i, actions.fill(lobby, user));
            case "overs": return answer(i, actions.setOvers(lobby, user, Number(i.values[0])));
            case "bots": return answer(i, actions.setDifficulty(lobby, user));
            case "toss": return slowly(i, () => actions.toss(lobby, user));
            case "settings": case "captain": case "start": return require("./preparation").open(i,lobby,user,action);
        }
    },
    async ts(i, [choice], { lobby, user }) {
        if (!lobby) return whisper(i, NO_GAME);
        const result = actions.answerToss(lobby, user, choice);
        if (result.error) return whisper(i, result.error);
        // Start the work before replying to Discord, so a double tap can't answer twice.
        const work = result.run();
        await i.deferUpdate();
        return work;
    },
    async pk(i, [key, n], { lobby, user }) {
        if (!lobby) return whisper(i, NO_GAME);
        // Each button belongs to one ball, so a double tap can't spill into the catch or the next ball.
        const ball = lobby.match?.ball;
        if (ball && key !== `${ball.id}${ball.phase[0]}`) return i.deferUpdate();
        const result = flow.submit(lobby, user.id, Number(n));
        if (result.error) {
            const info=flow.options(lobby,user.id);
            const detail=info && result.error.startsWith("Pick a number")?info.text.replace(/^Pick [^\n]+/,result.error):result.error;
            if(!i.token)return whisper(i,detail);
            await i.deferUpdate();
            return taps.receipt(i,detail);
        }
        const stillWaiting = ball === lobby.match.ball && !ball.locked && key.endsWith(ball.phase[0]);
        // Straight after submit, before its card update runs, so that update can use this tap.
        if(i.message?.flags?.has?.(MessageFlags.Ephemeral))return i.update({content:"Locked · "+n,components:[]});
        await taps.remember(i, i.deferUpdate());
        await taps.receipt(i, "🔒 **" + n + "**" + (stillWaiting ? "  ·  waiting for the other pick" : "")).catch(() => {});
    },
    // The captains' dropdowns on the match card.
    async ch(i, [id, kind, auto], { lobby, user }) {
        if (!lobby) return whisper(i, NO_GAME);
        const result = flow.choose(lobby, user.id, kind, auto ? ["auto"] : i.values, Number(id));
        return result.error ? whisper(i, result.error) : taps.remember(i, i.deferUpdate());
    },
    async mt(i, [action], { lobby, user }) {
        if (!lobby?.match) return whisper(i, NO_GAME);
        if (action === "scout") return whisper(i, require("../utils/scout")(lobby));
        if(action==="ready")return require("./team").ready(lobby,user.id,txt=>whisper(i,txt));
        if(action==="history"){
            const info=flow.options(lobby,user.id);
            return whisper(i,info?.slot==="cField"?info.text:"Only the selected fielder can check previous catch picks.");
        }
        if (action === "resume") return slowly(i, () => actions.resume(lobby, user));
        if (action === "score" || action === "analysis") {
            const summary = personal(i,views.summarise(lobby));
            return updateGraphic(i, images=>views.scorecard(summary, action === "analysis" ? "sum" : String(summary.innings.length), "live", images),true);
        }
        if (action === "captain") {
            if (lobby.match.choice) return whisper(i, "Use the dropdown on the match card to choose.");
            const inn = engine.cur(lobby.match);
            if (![captainOf(lobby, inn.batting), captainOf(lobby, inn.bowling)].includes(user.id)) return whisper(i, "This is for the two captains.");
            return whisper(i, views.captainPanel(lobby, user.id));
        }
    },
    async np(i, [kind,from], { lobby, user }) {
        const side=lobby&&sideOf(lobby,user.id);
        if(!side||captainOf(lobby,side)!==user.id)return whisper(i,"Only the current captain can do that.");
        if(kind==="break"){
            await i.deferUpdate();
            const ok=await flow.reconnect(lobby,side);
            return i.followUp({content:ok?"60-second break started.":"Break used or no open turn.",flags:MessageFlags.Ephemeral});
        }
        if(kind==="subout")return i.update(views.captainPanel(lobby,user.id,i.values[0]));
        if(kind==="subin"){
            const target=require("../systems/players").findPlayer(lobby,from);
            const account=i.users?.get(i.values[0]);
            if(!target||!account||!i.members?.has(account.id))return whisper(i,"Choose a human server member.");
            return require("./team").invite(lobby,side,user,target,account,msg=>whisper(i,msg),async payload=>{
                await i.update(views.captainPanel(lobby,user.id));
                return i.followUp(payload);
            });
        }
        if (!lobby?.match) return whisper(i, NO_GAME);
        const result = actions.nominate(lobby, user, kind, i.values[0]);
        if (result.error) return whisper(i, result.error);
        const update = i.update(views.captainPanel(lobby, user.id));
        if (!result.changed || result.player.isBot) return update;
        const [,sent] = await Promise.all([update,discord.post(lobby,views.readyUp(result.player,kind))]);
        if (!sent) return i.followUp({content:"Selection saved, but I couldn't send the ready-up ping.",flags:MessageFlags.Ephemeral});
    },
    async sc(i, [key, page], { lobby }) {
        let summary = null;
        if (key.startsWith("live-")) {
            const source = [lobby, store.finished.get(i.channelId)].find(g => g?.match && key === "live-" + g.id);
            if (source) summary = views.summarise(source);
        } else summary = db.getMatch(i.guildId, Number(key));
        if (!summary) return whisper(i, "I can't find that scorecard any more. Try `-history`.");
        // Turning a page updates the scorecard. Opening one from another card shows a private copy.
        const isScorecard = i.message.embeds?.[0]?.author?.name?.includes("SCORECARD");
        if(!isScorecard||i.message.flags?.has?.(MessageFlags.Ephemeral))summary=personal(i,summary);
        return updateGraphic(i,async images=>({attachments:[],files:[],...await views.scorecard(summary,page,key,images)}),!isScorecard);
    },
    async innings(i,[id,index,page],{lobby}){
        const source=[lobby,store.finished.get(i.channelId)].find(l=>l?.id===id&&l.guildId===i.guildId);
        if(!source?.match?.innings[index])return whisper(i,"Open the saved scorecard with -history.");
        // A page change must never replace a permanent over or result.
        const grouped=i.message.embeds?.some(e=>e.author?.name?.includes("FULL TIME") ||
            e.author?.name?.includes("SUPER OVER") || e.title?.includes("End of over "));
        return updateGraphic(i,images=>views.inningsPanel(source,Number(index),page,images),!!grouped);
    },
    rm: (i, _, { user }) => slowly(i, () => actions.rematch(i.channelId, user)),
    so: (i, _, { user }) => slowly(i, () => actions.superOver(i.channelId, user)),
    async yt(i, [choice, id], { lobby, user }) {
        if (!lobby || lobby.id !== id) return i.update({ content: "That game is already gone.", components: [] });
        if (!canManage(lobby, user)) return whisper(i, "Only the host or an admin can do that.");
        if (choice === "no") return i.update({ content: "Kept. Play on!", components: [] });
        await i.update({ content: "💥 Game deleted.", components: [] });
        return setup.close(lobby);
    },
    async ff(i, [choice, id], { lobby, user }) {
        if (!lobby || lobby.id !== id) return i.update({ content: "That match is already over.", components: [] });
        const side = sideOf(lobby, user.id);
        if (!side || captainOf(lobby, side) !== user.id) return whisper(i, "Only a captain can forfeit.");
        if (choice === "no") return i.update({ content: "Play on!", components: [] });
        await i.update({ content: "🏳️ Match forfeited.", components: [] });
        return flow.forfeit(lobby, side);
    },
    perf: (i,[page]) => require("./performance").refresh(i,page),
    hp: i => i.update(helpCard(i.values[0],i.guildId)),
    ld: i => showLeaders(i,i.values[0]),
    ldsection: i => showLeaders(i,boards.groups[i.values[0]]?.keys?.[0]),
    async profile(i,[id,scope,previous]) {
        const page=i.values?.[0]||previous||"overview";
        if (!["all","ranked","practice"].includes(scope) || !db.available()) return whisper(i,"Stats are unavailable.");
        const author=i.message.embeds[0]?.author;
        if (!author) return whisper(i,"Open a new profile with `-stats`.");
        const who={id,prefix:require("./prefix").current(i.guildId),theme:db.displayTheme(i.guildId,id)||db.displayTheme(i.guildId),name:author.name,avatar:author.iconURL || author.icon_url};
        let c;
        return updateGraphic(i,images=>{
            if(c===undefined){
                c=db.career(i.guildId,id,scope);
                if(c && scope!=="practice")c.careerRank=db.careerEntry(i.guildId,id);
                if(c && page==="ranks")c.ranks=db.profileRanks(i.guildId,id);
                if(c)c.detail=db.profilePage(i.guildId,id,scope,page);
            }
            return views.statsCard(who,c,scope,images,page);
        });
    },
    async hs(i) {
        let summary;
        return updateGraphic(i,images=>{
            summary??=db.getMatch(i.guildId,Number(i.values[0]));
            return summary ? views.scorecard(personal(i,summary),"sum",i.values[0],images) : {content:"I can't find that match any more."};
        },true);
    }
};

async function handleInteraction(i) {
    if (!i.isButton() && !i.isStringSelectMenu() && !i.isModalSubmit?.() && !i.isUserSelectMenu?.()) return;
    const [raw, scope] = i.customId.split("~");
    const [group, ...rest] = raw.split(":");
    if (!Object.hasOwn(groups, group)) return;
    try {
        if (["pref","prep","lb","ts","pk","ch","mt","np","rm","so","sub"].includes(group)) {
            const l = (["rm","so"].includes(group) ? store.finished : store.lobbies).get(i.channelId);
            const suffix = group === "ts" ? "-" + l?.toss?.uid : group === "np" && l?.match ? "-" + engine.cur(l.match).number : "";
            if (!l || scope !== l.id + suffix || l.guildId !== i.guildId) return whisper(i, "This control has expired. Use the latest card.");
            if (group === "lb" && l.quick && !l.started && rest[0] !== "toss") return whisper(i, "Quick games use a fixed roster.");
        }
        await groups[group](i, rest, { lobby: store.lobbies.get(i.channelId) || null, user: userFrom(i) });
    } catch (error) {
        // 10062: the tap took too long to reach us. The player can simply press again.
        if (error?.code !== 10062) console.error("Button error:", error);
        if (i.deferred && !i.replied && i.ephemeral) await i.editReply({content:"Couldn't load this card. Please try again."}).catch(()=>{});
        if (!i.replied && !i.deferred) await whisper(i, "Something went wrong. Please try again.").catch(() => {});
    }
}

module.exports = { handleInteraction };
