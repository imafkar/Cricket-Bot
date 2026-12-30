const {MessageFlags,ButtonStyle}=require("discord.js");
const {randomUUID}=require("node:crypto");
const {findTarget}=require("./lobby");
const {send,notice}=require("./reply");
const {findPlayer,teamOf,captainOf,sideOf}=require("../systems/players");
const store=require("../systems/lobbies");
const subs=require("../systems/substitutions");
const engine=require("../systems/engine");
const flow=require("../systems/flow");
const views=require("../utils/views");

async function ready(l,id,answer){
    const m=l?.match,side=l&&sideOf(l,id);
    if(!side||!["LIVE","PAUSED"].includes(m?.status))return answer("Only active teammates can check in.");
    const inn=engine.cur(m);
    if(inn.unavailable)delete inn.unavailable[id];
    delete inn.fieldAway?.[id];
    delete m.absent?.[id];
    delete m.missedLeaders?.[id];
    store.save(l);
    await answer("You are available for bowling and fielding again.");
    await flow.refreshAvailability(l);
}

async function command({message,user,lobby:l,args,command}){
    const fail=t=>notice(message,t), side=sideOf(l,user.id),m=l.match;
    if(!side||findPlayer(l,user.id).isBot)return fail("Join a team first.");
    const captain=captainOf(l,side);
    const target=findTarget(l,args[0],{numbers:true});
    const teammate=target&&!target.isBot&&sideOf(l,target.id)===side;
    if(command==="vc"){
        if(captain!==user.id||!teammate||target.id===captain)return fail("Captain only · use -vc @teammate");
        (l.vice??={})[side]=target.id;
        store.save(l);
        return send(message,"Vice-captain · "+views.name(l,target.id));
    }
    if(!["LIVE","PAUSED"].includes(m?.status)||m.result)return fail("No active innings.");
    if(command==="ready")return ready(l,user.id,t=>send(message,t));
    if(command==="acting"){
        const i=engine.cur(m),vc=l.vice?.[side];
        const absent=id=>!id||sideOf(l,id)!==side||i.unavailable?.[id]||m.absent?.[id]||m.missedLeaders?.[id];
        if(!absent(captain)||!absent(vc))return fail("The captain and any deputy must both be unavailable.");
        if(!teammate||absent(target.id)||absent(user.id))return fail("Vote with -acting @activeTeammate. Use -ready to check back in.");
        const votes=m.votes??={};
        const active=teamOf(l,side).filter(p=>!p.isBot&&!absent(p.id));
        votes[user.id]={target:target.id,at:Date.now()};
        const needed=Math.floor(active.length/2)+1;
        const count=active.filter(p=>votes[p.id]?.target===target.id&&Date.now()-votes[p.id].at<60000).length;
        if(count<needed){store.save(l);return send(message,"Acting captain · "+views.name(l,target.id)+" · "+count+"/"+needed+" votes");}
        for(const p of teamOf(l,side))delete votes[p.id];
        delete l.vice?.[side];
        await require("./extra").pass(l,target);
        return send(message,"Acting captain · "+views.name(l,target.id));
    }
    if(captain!==user.id)return fail("Only the current captain can do that.");
    if(command==="break"){
        if(!await flow.reconnect(l,side))return fail("Break already used or no open turn. Each side gets one 60-second pause.");
        return;
    }
    const id=args[1]?.match(/^<@!?(\d+)>$/)?.[1];
    const account=id&&message.mentions.users.get?.(id);
    if(!teammate||!account||account.bot||!message.mentions.members?.has(id))return fail("Use -sub @outgoing @incoming with two human server members.");
    return invite(l,side,user,target,account,fail,payload=>send(message,payload));
}
function invite(l,side,user,target,account,fail,publish){
    const m=l.match,id=account.id;
    if(captainOf(l,side)!==user.id)return fail("Only the current captain can invite a substitute.");
    const error=subs.check(l,side,target.id,account);
    if(error)return fail(error);
    const offers=m.offers??={};
    if(offers[side]?.accepted)return fail("A replacement is already queued for the next delivery.");
    const token=randomUUID();
    offers[side]={token,from:target.id,invited:id,by:user.id,expires:Date.now()+60000};
    store.save(l);
    const control=(action,label,style)=>views.button("sub:"+side+":"+token+":"+action+"~"+l.id,label,style);
    return publish({content:"<@"+id+"> · replace "+views.name(l,target.id)+" as "+target.role.toUpperCase()+
        "? Remaining slot limits carry over. Accept within 60 seconds.",
        allowedMentions:{users:[id],parse:[]},components:[views.row(control("yes","Accept",ButtonStyle.Success),control("no","Decline",ButtonStyle.Danger))]});
}
async function respond(i,[side,token,action],{lobby:l,user}){
    const m=l.match,offer=m?.offers?.[side];
    const fail=content=>i.reply({content,flags:MessageFlags.Ephemeral});
    if(!offer||offer.token!==token||offer.accepted||Date.now()>offer.expires||offer.by!==captainOf(l,side))return fail("That invitation expired.");
    if(user.id!==offer.invited||i.user.bot)return fail("Only the invited player can respond.");
    let content="Substitution declined.";
    if(action==="yes"){
        const error=subs.check(l,side,offer.from,user);
        if(error)return fail(error);
        offer.accepted=true;
        offer.to={id:user.id,name:user.name,username:user.username};
        content=m.ball?"Accepted · change queued after this delivery.":subs.commit(l).join("\n");
    }else delete m.offers[side];
    store.save(l);
    await i.update({content,components:[]});
    await flow.refreshAvailability(l);
}
module.exports={command,ready,respond,invite};
