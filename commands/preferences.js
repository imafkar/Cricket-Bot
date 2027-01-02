const {StringSelectMenuBuilder,MessageFlags,ButtonStyle}=require("discord.js");
const {ROLE_ORDER,ROLE_QUOTAS}=require("../systems/roleManager");
const {teamOf,sideOf,findPlayer}=require("../systems/players");
const db=require("../database/db"),store=require("../systems/lobbies"),setup=require("../systems/setup");
const {button,row,embed}=require("../utils/views");
const signature=require("../utils/signature");
const {notice,send}=require("./reply");
const names={bat:"Batter",wk:"Wicket-keeper",alr:"All-rounder",bowl:"Bowler",any:"Flexible",none:"None"};
const eligible=l=>l&&!l.started&&!l.quick&&l.mode!=="duel";
const privateReply=(i,p)=>i.reply({...(typeof p==="string"?{content:p}:p),flags:MessageFlags.Ephemeral});
function status(l,p){
    const first=p.preference?.first;
    let line="Assigned **"+names[p.role]+"**";
    if(p.manualRole)return line+" · Captain locked";
    if(!first||first==="any"||first===p.role)return line;
    const ahead=teamOf(l,sideOf(l,p.id)).filter(q=>!q.manualRole && q.preference?.first===first &&
        q.role!==first && q.firstClaim<p.firstClaim).length;
    return line+" · "+names[first]+" waitlist **#"+(ahead+1)+"**";
}
function save(l,guild,id,first,second){
    if(![...ROLE_ORDER,"any","reset"].includes(first) ||
        (second && (!ROLE_ORDER.includes(second)||second===first||!ROLE_ORDER.includes(first))))
        return "Use `-role alr bat`, one role, `any` or `reset`. Pick two different roles.";
    const pref=first==="reset"?null:{first,second:second||null};
    db.savePreference(guild,id,pref?.first,pref?.second);
    const p=eligible(l)&&findPlayer(l,id);
    if(p){
        if(!p.claimSide)store.settle(l);
        if((p.preference?.first||null)===(pref?.first||null) && (p.preference?.second||null)===(pref?.second||null))return;
        for(const k of ["first","second"])if((p.preference?.[k]||null)!==(pref?.[k]||null))
            p[k+"Claim"]=l.claimSeq=(l.claimSeq||0)+1;
        p.preference=pref;
        store.settle(l);
        setup.refresh(l);
    }
}
function panel(l,p,first=p.preference?.first||"any",second=p.preference?.second||"none",note=""){
    const team=teamOf(l,sideOf(l,p.id)),caps=ROLE_QUOTAS[l.teamSize||team.length];
    const id=a=>"pref:"+p.id+":"+p.firstClaim+":"+p.secondClaim+":"+a+":"+first+":"+second+"~"+l.id;
    const menu=(key,selected,choices)=>row(new StringSelectMenuBuilder().setCustomId(id(key))
        .setPlaceholder(key==="first"?"Primary role":"Secondary role").addOptions(choices.map(r=>{
            const used=team.filter(q=>q.role===r&&(q.manualRole||q.preference?.first===r)).length;
            const open=caps[r]-used;
            return {value:r,label:(key==="first"?"Primary":"Backup")+" · "+names[r],default:r===selected,
                description:!caps[r]?(r==="any"?"Take an open role":r==="none"?"No backup preference":"Waiting for a larger squad"):
                used+"/"+caps[r]+" priority slots · "+(open?open+" open":"Full"),
                ...(ROLE_ORDER.includes(r)?signature.role(r):signature.option("jersey"))};
        })));
    return {embeds:[embed("My role",status(l,p)+"\n"+(note||"Save for this server. Your captain has the final say."))],
        components:[menu("first",first,[...ROLE_ORDER,"any"]),
        ...(first==="any"?[]:[menu("second",second,["none",...ROLE_ORDER.filter(r=>r!==first)])]),
        row(button(id("save"),"Save",ButtonStyle.Success),button(id("reset"),"Reset"))]};
}
async function handle(i,[id,a,b,key,f,s],{lobby:l,user}){
    const p=eligible(l)&&findPlayer(l,user.id);
    if(!p)return privateReply(i,"Join an open classic lobby to choose your role.");
    if(!db.available())return privateReply(i,"Role storage is unavailable.");
    if(!id)return privateReply(i,panel(l,p));
    if(id!==p.id||a!==String(p.firstClaim)||b!==String(p.secondClaim))return privateReply(i,"Reopen My role for your latest choices.");
    if(key==="first"){
        f=i.values[0];
        if(f===s||f==="any")s="none";
    }else if(key==="second")s=i.values[0];
    else {
        const error=save(l,l.guildId,id,key==="reset"?"reset":f,key==="reset"||s==="none"?null:s);
        if(error)return privateReply(i,error);
        return i.update(panel(l,p,undefined,undefined,key==="reset"?"Preference cleared.":"Saved for this server."));
    }
    return i.update(panel(l,p,f,s,"Unsaved · Tap Save to confirm."));
}
async function command(ctx){
    const {message,args,lobby:l,user}=ctx;
    if(args.length>1 && ![...ROLE_ORDER,"any","reset"].includes(args[0].toLowerCase()) && eligible(l))
        return require("./lobby").handlers.role(ctx);
    const guild=message.guild.id;
    if(!db.available())return notice(message,"Role storage is unavailable.");
    if(args.length>2)return notice(message,"Use -role alr bat.");
    if(args.length){
        const error=save(l,guild,user.id,...args.map(x=>x.toLowerCase()));
        if(error)return notice(message,error);
    }
    const pref=db.rolePreference(guild,user.id),p=eligible(l)&&findPlayer(l,user.id);
    return send(message,{embeds:[embed(args.length?"Role preference saved":"My role",
        (pref?names[pref.first]+(pref.second?" → "+names[pref.second]:""):"Flexible · No saved preference")+
        "\n"+(p?status(l,p):require("./prefix").examples("Applies when you join a new team. You can use -role alr bat.",message.guild.id)))]});
}
module.exports={handle,command,status};
