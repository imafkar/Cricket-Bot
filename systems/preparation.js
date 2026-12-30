const {createHash}=require("node:crypto");
const {teamOf,captainOf}=require("./players");
const {ROLE_ORDER,ROLE_QUOTAS}=require("./roleManager");
const phases=["opening","powerplay","middle","death"];

function battingOrder(team,plan){
    const ids=team.map(p=>p.id);
    if(!plan?.order)return [...team].sort((a,b)=>ROLE_ORDER.indexOf(a.role)-ROLE_ORDER.indexOf(b.role)).map(p=>p.id);
    return [...new Set([...plan.order.filter(id=>ids.includes(id)),...ids])];
}
function reconcile(lobby,side){
    const plan=lobby.plans?.[side],team=teamOf(lobby,side);
    if(!plan)return;
    const eligible=id=>team.some(p=>p.id===id && p.role!=="wk");
    if(plan.order)plan.order=battingOrder(team,plan);
    if(plan.rotation?.some(id=>!eligible(id)))delete plan.rotation;
    for(const phase of phases)if(!eligible(plan[phase]))delete plan[phase];
}
function validTeam(team){
    return ROLE_ORDER.every(k=>team.filter(p=>p.role===k).length===ROLE_QUOTAS[team.length]?.[k]);
}
function validRoles(l){
    return l.mode==="duel"||["A","B"].every(side=>validTeam(teamOf(l,side)));
}
// Bind an approval to exactly the reviewed settings, leadership, plans and seats.
function version(l,side){
    const sides=side?[side]:["A","B"];
    const state=[l.id,l.rosterVersion,l.overs,l.teamSize,l.difficulty,l.mode,l.hostId,l.toss?.winner,l.toss?.decision,
        ...sides.map(s=>[captainOf(l,s),l["team"+s+"Name"],l["team"+s+"Code"],l.plans?.[s],
            teamOf(l,s).map(p=>[p.id,p.joinedAt,p.role,p.manualRole,p.autoUsed])])];
    return createHash("sha256").update(JSON.stringify(state)).digest("hex").slice(0,16);
}
const ready=(l,s)=>l.readySides?.[s]===version(l,s);
module.exports={validTeam,phases,battingOrder,reconcile,validRoles,version,ready};
