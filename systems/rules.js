// Personal figures stay separate from slot budgets when a substitute comes in.
const limits = {bat:[35,50,6,2],wk:[30,45,6,2],alr:[15,30,2,1],bowl:[0,10,1,1]};
function protection(player,inn,shot){
    const [three,two]=limits[player.role];
    const id=player.id, st=inn?.stats[id];
    const score=(st?.runs||0)+(st?.priorRuns||0);
    const base=score<three?3:score<two?2:1;
    const count=shot && st?.lastShot===shot ? st.repeat+1 : 1;
    return count>=5?1:count>=3?Math.max(1,base-1):base;
}
function usage(st,balls){
    return st.power?.over===Math.floor(balls/6)?st.power:{over:Math.floor(balls/6),zeros:0,sixes:0,high:0};
}
function consume(st,balls,shot){
    const q=st.power=usage(st,balls);
    if(!shot){q.zeros++;st.zeros=(st.zeros||0)+1;}
    if(shot>=4)q.high++;
    if(shot===6)q.sixes++;
    st.repeat=shot && shot===st.lastShot?st.repeat+1:1;
    st.lastShot=shot;
}
function rangeFor(player,slot,inn,ball){
    if(slot==="cBat"||slot==="cField")return {min:1,max:ball?.options||3};
    const st=inn?.stats[player.id]||{};
    if(slot==="bowl")return {min:st.streak===2?0:1,max:6};
    const q=usage(st,inn?.balls||0), [, ,total,over]=limits[player.role];
    return {min:(st.zeros||0)>=total||q.zeros>=over?1:0,
        max:player.role!=="bowl"?6:q.high>=3?3:q.sixes>=2?5:6};
}
function detail(player,slot,inn,ball){
    const {min,max}=rangeFor(player,slot,inn,ball);
    const lines=["Pick **"+min+"–"+max+"**"];
    if(slot==="cField")lines.push("Previous catch picks · "+(inn.catchLog?.[inn.striker]?.join(" ")||"None yet"));
    if(slot==="bat" && !inn.solo){
        const st=inn.stats[player.id],q=usage(st,inn.balls),[,,z,o]=limits[player.role];
        const label=k=>k===1?"direct out":k+" choices";
        lines.push("If matched · "+label(protection(player,inn)),
            "Zeros left · "+(z-(st.zeros||0))+" innings / "+(o-q.zeros)+" over");
        if(player.role==="bowl")lines.push("Sixes left · "+(2-q.sixes)+" · Power shots left · "+(3-q.high));
        if(st.lastShot && st.repeat>=2)lines.push("Repeat "+st.lastShot+" again · "+label(protection(player,inn,st.lastShot)));
    }
    if(slot==="bat" && inn.solo)lines.push("Matching picks are always out in a duel.");
    return lines.join("\n");
}
function quotas(team,overs){
    const main=team.filter(p=>["alr","bowl"].includes(p.role));
    const caps={};
    for(const p of team){
        const base={wk:0,bat:1,alr:overs<=10?1:2,bowl:overs<=1?1:overs<=5?2:overs<=15?3:4};
        caps[p.id]=base[p.role]*6;
    }
    // Short-handed teams need enough front-line capacity for the whole innings.
    if(main.reduce((a,p)=>a+caps[p.id],0)<overs*6){
        for(const p of main)caps[p.id]=Math.max(caps[p.id],6*Math.ceil(overs/main.length));
    }
    return caps;
}
const used=(inn,id)=>(inn.stats[id]?.ballsBowled||0)+(inn.stats[id]?.priorBowled||0);
const remaining=(inn,id)=>(inn.caps?.[id]??Infinity)-used(inn,id);
function eligible(inn,exclude=[]){
    return inn.bowlers.filter(id=>!exclude.includes(id)&&!inn.unavailable?.[id]&&remaining(inn,id)>0);
}
module.exports={limits,protection,rangeFor,consume,detail,quotas,used,remaining,eligible};
