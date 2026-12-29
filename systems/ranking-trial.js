// Offline candidate. Supply one row per human in a single server/season,
// with the same role for the period, ranked T20 games only.
function standard(values) {
    const avg = values.reduce((a,b)=>a+b,0)/values.length;
    const sd = Math.sqrt(values.reduce((s,v)=>s+(v-avg)**2,0)/values.length);
    return values.map(v=>sd ? (v-avg)/sd : 0);
}

function rankSeason(players) {
    const rows=players.map(p=>({...p}));
    const groups=Map.groupBy(rows,p=>p.role);
    for(const [role,group] of groups){
        if(!["bat","wk","alr","bowl"].includes(role))throw Error("Unknown role");
        const sum=key=>group.reduce((n,p)=>n+p[key],0);
        const runRate=sum("runs")/(sum("balls")||1);
        const netCost=(sum("conceded")-3*sum("wickets"))/(sum("bowled")||1);
        for(const p of group){
            p.batScore=(p.runs-runRate*p.balls)/(p.balls+90);
            p.bowlScore=(netCost*p.bowled-p.conceded+3*p.wickets)/(p.bowled+720);
        }
    }
    const bat=standard(rows.map(p=>p.batScore)),bowl=standard(rows.map(p=>p.bowlScore));
    rows.forEach((p,i)=>{
        p.primary=p.role==="alr"?(bat[i]+bowl[i])/2:p.role==="bowl"?bowl[i]:bat[i];
    });
    for(const group of groups.values()){
        const scores=standard(group.map(p=>p.primary));
        group.forEach((p,i)=>p.overallScore=scores[i]);
    }
    function assign(key,eligible){
        const ranked=rows.filter(eligible).sort((a,b)=>b[key+"Score"]-a[key+"Score"]);
        let rank=0;
        ranked.forEach((p,i)=>{
            if(!i||p[key+"Score"]!==ranked[i-1][key+"Score"])rank=i+1;
            p[key+"Rank"]=rank;
        });
    }
    assign("bat",p=>p.balls>=60);
    assign("bowl",p=>p.bowled>=60);
    assign("overall",p=>p.games>=10);
    return rows;
}
module.exports={rankSeason};
