// All inputs come from ranked human scorecards for one guild, optionally limited to a UTC year.
// The signed residuals are linear, so totals produce the same result as
// scoring every match against the selected period’s role rates and adding them.
const PRESSURE = 0.25;
const totals = () => ({games:0, runs:0, balls:0, net:0, bowled:0, pr:0, pb:0, pn:0, pd:0});
const metrics = Object.keys(totals());
function add(to, from) {
    for(const key of metrics) to[key]+=from[key]||0;
}
function impact(a, base) {
    const above=(value,balls)=>a[value]-a[balls]*base[value]/(base[balls]||1);
    return {
        bat:above("runs","balls")+PRESSURE*above("pr","pb"),
        bowl:above("net","bowled")+PRESSURE*above("pn","pd")
    };
}
function standardize(rows,key,dest) {
    if(!rows.length)return;
    const mean=rows.reduce((s,r)=>s+r[key],0)/rows.length;
    const sd=Math.sqrt(rows.reduce((s,r)=>s+(r[key]-mean)**2,0)/rows.length);
    for(const r of rows)r[dest]=sd>1e-10?(r[key]-mean)/sd:0;
}
function assign(rows,metric,minimum,field,rank) {
    const eligible=rows.filter(r=>r[field]>=minimum).sort((a,b)=>b[metric]-a[metric]);
    eligible.forEach((p,i)=>{
        const prev=eligible[i-1];
        p[rank]=prev && Math.abs(prev[metric]-p[metric])<1e-10?prev[rank]:i+1;
    });
}
class Season {
    players=new Map();
    roles=new Map();
    pool=totals();
    fielders=new Map();
    add(row){
        // Fielding-only appearances must not change the role baselines or overall workload.
        const f=this.fielders.get(row.uid)||{uid:row.uid,catches:0,chances:0,fieldGames:0};
        f.name=row.name;
        f.catches+=row.catches||0;
        f.chances+=(row.catches||0)+(row.drops||0);
        f.fieldGames++;
        this.fielders.set(row.uid,f);
        if(!row.balls&&!row.bowled)return;
        const {uid,role}=row;
        const p=this.players.get(uid)||{uid,roles:new Map(),...totals()};
        this.players.set(uid,p);
        p.name=row.name;
        const base=this.roles.get(role)||{...totals(),members:[]};
        this.roles.set(role,base);
        if(!p.roles.has(role)){
            const slot={role,...totals()};
            p.roles.set(role,slot);
            base.members.push(slot);
        }
        for(const target of [p,p.roles.get(role),base,this.pool]){
            add(target,row);
            target.games++;
        }
    }
    baseline(role){
        const group=this.roles.get(role);
        return group?.members.length>1?group:this.pool;
    }
    table(){
        const slots=[];
        for(const [role,group] of this.roles){
            for(const s of group.members){
                const delta=impact(s,this.baseline(role));
                s.bat=delta.bat/(s.balls+PRESSURE*s.pb+90);
                s.bowl=delta.bowl/(s.bowled+PRESSURE*s.pd+720);
                slots.push(s);
            }
        }
        standardize(slots,"bat","bz");
        standardize(slots,"bowl","wz");
        for(const s of slots){
            s.main=s.role==="bowl"?s.wz:s.role==="alr"?(s.bz+s.wz)/2:s.bz;
        }
        for(const group of this.roles.values()){
            if(group.members.length===1)group.members[0].score=group.members[0].main;
            else standardize(group.members,"main","score");
        }
        const rows=[];
        for(const p of this.players.values()){
            let bat=0,bowl=0,score=0;
            for(const s of p.roles.values()){
                const delta=impact(s,this.baseline(s.role));
                bat+=delta.bat;
                bowl+=delta.bowl;
                score+=s.score*s.games;
            }
            rows.push({uid:p.uid,name:p.name,games:p.games,balls:p.balls,bowled:p.bowled,
                batScore:bat/(p.balls+PRESSURE*p.pb+90),
                bowlScore:bowl/(p.bowled+PRESSURE*p.pd+720),
                rating:Math.round(1000+100*score/p.games)});
        }
        assign(rows,"batScore",60,"balls","batRank");
        assign(rows,"bowlScore",60,"bowled","bowlRank");
        assign(rows,"rating",10,"games","rank");
        // Put the two disciplines on comparable scales before weighting them equally.
        standardize(rows.filter(r=>r.batRank),"batScore","batZ");
        standardize(rows.filter(r=>r.bowlRank),"bowlScore","bowlZ");
        const both=rows.filter(r=>r.batRank && r.bowlRank);
        for(const r of both)r.alrScore=Math.round(1000+50*(r.batZ+r.bowlZ));
        assign(both,"alrScore",60,"balls","alrRank");

        const byId=new Map(rows.map(r=>[r.uid,r]));
        let caught=0,chances=0;
        for(const f of this.fielders.values()){
            caught+=f.catches;
            chances+=f.chances;
        }
        const conversion=chances?caught/chances:0;
        for(const f of this.fielders.values()){
            let row=byId.get(f.uid);
            if(!row){
                if(!f.chances)continue;
                row={games:0,balls:0,bowled:0};
                rows.push(row);
            }
            Object.assign(row,f,{fieldScore:100*(f.catches+5*conversion)/(f.chances+5)});
        }
        assign(rows,"fieldScore",5,"chances","fieldRank");
        return rows.sort((a,b)=>(b.rating??-Infinity)-(a.rating??-Infinity)||b.games-a.games||a.uid.localeCompare(b.uid));
    }
}
module.exports={Season,impact};
