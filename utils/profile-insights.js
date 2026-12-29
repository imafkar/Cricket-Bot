const {safe}=require("./format");
const signed=n=>(n>0?"+":"")+n.toFixed(2);
const rank=n=>n?"#"+n:"Provisional";
function graph(values){
    const low=Math.min(...values),high=Math.max(...values);
    return values.map(n=>"▁▂▃▄▅▆▇█"[high===low?3:Math.round(7*(n-low)/(high-low))]).join(" ");
}
function insights(e,page,c,scope){
    const d=c.detail;
    const field=(name,value)=>e.addFields({name,value});
    if(page==="impact"||page==="progress"){
        e.setDescription(d.year+"  ·  Ranked games  ·  Oldest to newest");
        if(!d.entry){
            field("No rated appearances yet","Face or bowl a ball in a ranked match this season.");
        }else if(page==="impact"){
            field("Match   /   batting   /   bowling",d.recent.map(m=>
                "**#"+m.id+"**   ·   "+(m.balls?signed(m.bat):"—")+"   /   "+(m.bowled?signed(m.bowl):"—")+"   ·   "+m.role.toUpperCase()).join("\n"));
            e.setFooter({text:"Above or below the current role baseline. Includes pressure weight. These are contributions, not rating changes."});
        }else{
            const h=d.history;
            field("Season rating   ·   "+d.entry.rating,graph(h.map(m=>m.rating)));
            field("Overall rank   ·   "+rank(d.entry.rank),graph(h.filter(m=>m.rank).map(m=>-m.rank))||"Qualifies after 10 appearances.");
            field("Match   /   rating   /   rank",h.map((m,i)=>
                "**#"+m.id+"**   ·   "+m.rating+"   ·   "+rank(m.rank)+(i?"   ("+(m.rating>h[i-1].rating?"+":"")+(m.rating-h[i-1].rating)+")":"")).join("\n"));
            e.setFooter({text:"Last 10 appearances. Higher bars mean a better rating or place. Rank bars start after qualification."});
        }
    }
    if(page==="rivals"){
        field("Opponent   /   won – lost – tied",d.map(p=>
            "**"+safe(p.name,28)+"**   ·   "+p.wins+" – "+p.losses+" – "+p.ties+"   ·   "+p.games+" played").join("\n")||"No human opponents recorded in this filter.");
        e.setFooter({text:"Ten most frequent opponents. Use -h2h @player for a ranked comparison."});
    }
    if(page==="shots"||page==="deliveries"){
        const bat=page==="shots",total=d.picks.reduce((a,b)=>a+b,0);
        if(!total){
            field("No picks recorded","Complete a new game in this filter to see your "+(bat?"shot":"bowling")+" patterns.");
            return;
        }
        const most=d.picks.indexOf(Math.max(...d.picks));
        e.setDescription(scope+"  ·  "+total+" picks  ·  Most used **"+most+"**");
        const lines=d.picks.map((n,i)=>{
            const share=(100*n/total).toFixed(1)+"%";
            return [i,String(n).padStart(6),share.padStart(7),String(d.outs[i]).padStart(6)].join("  ");
        });
        field(bat?"Dismissals by shot":"Wickets by bowling pick",
            "```\n#   PICKS    SHARE    "+(bat?"OUT":"WKT")+"\n"+lines.join("\n")+"\n```");
        if(bat)field("Dismissals","Caught **"+d.caught+"**   ·   Bowled **"+d.bowled+"**");
        if(d.opponents.length)field(bat?"Against bowlers · runs / balls / outs":"Against batters · runs / balls / wickets",
            d.opponents.map(p=>"**"+safe(p.name,28)+"**   ·   "+p.runs+" / "+p.balls+" / "+p.wickets).join("\n"));
        e.setFooter({text:d.tracked+" tracked games. Only completed deliveries count."});
    }
    if(page==="hall"){
        e.setDescription("Ranked career  ·  This server");
        for(const [year,leaders] of d.recent){
            const top=(key,best,icon)=>{
                const ties=leaders.filter(p=>p[key]>0 && p[key]===p[best]);
                if(!ties.length)return "";
                const names=ties.slice(0,3).map(p=>safe(p.name,24)).join(", ");
                return icon+" "+names+(ties.length>3?" +"+(ties.length-3):"")+" · **"+ties[0][key]+" "+key+"**";
            };
            field(year+(Number(year)===d.year?" · current leaders":" · cap winners"),
                [top("runs","topRuns","🟠"),top("wickets","topWickets","🟣")].filter(Boolean).join("\n"));
        }
        const caps=d.years.map(y=>[
            y.runs===y.topRuns&&y.runs>0?"🟠 Orange Cap · "+y.runs+" runs":"",
            y.wickets===y.topWickets&&y.wickets>0?"🟣 Purple Cap · "+y.wickets+" wickets":""
        ].filter(Boolean).map(label=>"**"+y.year+"**"+(Number(y.year)===d.year?" (current)":"")+"   "+label).join("\n"));
        field("Personal season honours",caps.join("\n")||"No cap finishes yet.");
        const r=d.records;
        if(r.runs!=null)field("Personal bests in one match","Runs **"+r.runs+"**   ·   Sixes **"+r.sixes+"**\nWickets **"+r.wickets+"**   ·   Catches **"+r.catches+"**");
        e.setFooter({text:"Current-year leaders can change. Equal totals share a cap."});
    }
}
module.exports=insights;
