// Roster changes apply only at a delivery boundary. Keep the old stats keyed by
// the old Discord ID, and carry only the playing slot's budgets to the new ID.
const {teamOf,sideOf,findPlayer,captainOf}=require("./players");
const {blankStats,cur}=require("./engine");
const {used}=require("./rules");
const db=require("../database/db");

function check(l,s,from,to){
    if(!["LIVE","PAUSED"].includes(l.match?.status)||l.match.result||l.mode==="duel"||l.match.superOver)return "Substitutions require an active team innings.";
    if(sideOf(l,from)!==s||findPlayer(l,from)?.isBot)return "Choose an active human teammate to replace.";
    if(!to?.id||to.bot||to.isBot||findPlayer(l,to.id)||l.outgoing?.[to.id])return "Choose a new human who hasn't played on either side.";
    if((l.outCount?.[s]||0)>=2)return "Both substitutions have been used.";
    if(db.cooldown(l.guildId,to.id) && ranked(l))return "That player has a ranked AFK cooldown.";
    return null;
}
function ranked(l){
    return ["A","B"].every(s=>teamOf(l,s).some(p=>!p.isBot&&!p.autoUsed));
}
function replace(l,s,from,to){
    const error=check(l,s,from,to);
    if(error)return error;
    const m=l.match, i=cur(m), old=findPlayer(l,from),id=to.id;
    if(m.ball)return "Wait for the current delivery.";
    const roster=teamOf(l,s);
    (l.outgoing??={})[from]={...old,side:s};
    l.outCount??={A:0,B:0};l.outCount[s]++;
    roster[roster.indexOf(old)]={id,name:to.name,username:to.username,isBot:false,role:old.role,manualRole:old.manualRole,joinedAt:Date.now(),auto:false};
    if(l.hostId===from)l.hostId=id;
    if(captainOf(l,s)===from)l["captain"+s]=sideOf(l,l.vice?.[s])===s?l.vice[s]:id;
    if(l.vice?.[s]===from||l.vice?.[s]===captainOf(l,s))delete l.vice[s];
    for(const inn of m.innings)inn.stats[id]=blankStats();
    const a=i.stats[from],b=i.stats[id];
    b.priorBowled=used(i,from); b.priorRuns=a.runs+(a.priorRuns||0);
    for(const k of ["lastShot","repeat","zeros","power"])b[k]=a[k];
    const swap=list=>list?.map(x=>x===from?id:x);
    for(const k of ["striker","nonStriker","bowler","previousBowler","nextBatter","nextBowler"])if(i[k]===from)i[k]=id;
    for(const k of ["previousGroup","rotation","part"])if(i[k])i[k]=swap(i[k]);
    if(i.deferred?.[from])i.deferred[id]=true;
    if(i.over.bowlers.includes(from))i.over.bowlers.push(id);
    if(i.caps[from]!=null)i.caps[id]=i.caps[from];
    if(i.batting===s){
        // A dismissed slot keeps its original scorecard row and cannot return.
        if(!i.dismissed.includes(from)){
            i.order=swap(i.order);
            if(i.batted.includes(from)){
                if(a.balls){a.dismissal="substituted";i.batted.push(id);}
                else i.batted=swap(i.batted);
            }
        }
    }else if(i.bowlers.includes(from)){
        i.bowlers.push(id);
        (i.unavailable??={})[from]=true;
    }
    const plan=l.plans?.[s];
    for(const phase of require("./preparation").phases){
        if(plan?.[phase]===from)plan[phase]=to.id;
        if(i.preferences?.[phase]===from)i.preferences[phase]=to.id;
    }
    for(const k of ["order","rotation"])if(plan?.[k])plan[k]=swap(plan[k]);
    for(const task of m.pending||[]){
        if(task.replaces===from)task.replaces=id;
    }
    for(const task of m.choice?.tasks||[]){
        task.options=swap(task.options);
        if(task.replaces===from)task.replaces=id;
        if(task.captain===from)task.captain=captainOf(l,s);
    }
    return null;
}
function commit(l){
    const messages=[];
    for(const s of ["A","B"]){
        const sub=l.match.offers?.[s];
        if(!sub?.accepted)continue;
        delete l.match.offers[s];
        const error=replace(l,s,sub.from,sub.to);
        messages.push(error||"🔄 <@"+sub.from+"> off · <@"+sub.to.id+"> on · "+(2-l.outCount[s])+" subs left");
    }
    return messages;
}
module.exports={check,replace,commit,ranked};
