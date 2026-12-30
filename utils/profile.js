const {overs}=require("./format");
const topics={
    overview:"Player overview",batting:"Batting",bowling:"Bowling",
    fielding:"Fielding & keeping",pressure:"Clutch & recovery",
    records:"Milestones & records",form:"Recent form",awards:"Awards & badges",
    ranks:"Server rankings",impact:"Match impact",progress:"Career progression",
    rivals:"Head-to-head",shots:"Batting analysis",deliveries:"Bowling analysis",hall:"Hall of fame"
};
const ratio=(a,b,factor=1)=>b?(a*factor/b).toFixed(2):"—";
const pct=(a,b)=>b?ratio(a,b,100)+"%":"—";
const mark=(n,rank)=>n?"#"+rank:"Unranked";
const fastest=n=>n?n+" balls":"—";
function detail(e,page,c,scope){
    const field=(name,pairs)=>e.addFields({name,inline:true,
        value:pairs.map(([k,v])=>k+"  **"+(v??"—")+"**").join("\n")});
    const coverage=()=>e.setFooter({text:"Detailed tracking available for "+c.tracked+" of "+c.matches+" games in this filter."});
    e.setTitle(topics[page]);
    if(page==="ranks"){
        const a=c.ranks;
        e.setDescription("Ranked matches only  ·  This server");
        const p=a.entry;
        const place=(n,used,limit)=>n?"#"+n:"Provisional · "+used+"/"+limit;
        field("All-time ratings",[["Overall",place(p?.rank,p?.games||0,10)],["Rating",p?.rating],
            ["Batting",place(p?.batRank,p?.balls||0,60)],["Bowling",place(p?.bowlRank,p?.bowled||0,60)],
            ["Fielding",p?.fieldRank?"#"+p.fieldRank+" · "+p.fieldScore.toFixed(2)+"%":place(null,p?.chances||0,5)+" chances"],
            ["All-rounder",p?.alrRank?"#"+p.alrRank+" · "+p.alrScore:"Provisional · "+(p?.balls||0)+"/60 faced · "+(p?.bowled||0)+"/60 bowled"]]);

        field("Career totals by rank",[["Batting · runs",mark(a.runs,a.battingRank)],
            ["Bowling · wickets",mark(a.wickets,a.bowlingRank)],["Fielding · catches",mark(a.catches,a.fieldingRank)],
            ["Player of the Match",mark(a.potm,a.awardRank)]]);
        e.setFooter({text:"Equal totals share a place. Practice games do not affect ranks."});
        return;
    }
    e.setDescription(scope);
    if(c.detail)return require("./profile-insights")(e,page,c,scope);
    switch(page){
    case "batting":
        field("At the crease",[["Innings",c.innings],["Runs",c.runs],["Balls faced",c.balls],
            ["Not outs",c.innings-c.outs],["Average",ratio(c.runs,c.outs)],["Strike rate",ratio(c.runs,c.balls,100)]]);
        field("Scoring",[["Fours",c.fours],["Sixes",c.sixes],["Boundary runs",4*c.fours+6*c.sixes],
            ["Boundary share",pct(4*c.fours+6*c.sixes,c.runs)],["Ducks",c.ducks],["Golden ducks",c.golden]]);
        break;
    case "bowling":
        field("Spell totals",[["Innings",c.spells],["Overs",overs(c.ballsBowled)],["Balls",c.ballsBowled],
            ["Conceded",c.runsConceded],["Wickets",c.wickets]]);
        field("Effectiveness",[["Average",ratio(c.runsConceded,c.wickets)],["Economy",ratio(c.runsConceded,c.ballsBowled,6)],
            ["Strike rate",ratio(c.ballsBowled,c.wickets)],["3–4 wickets",c.threes],["5+ wickets",c.fives]]);
        break;
    case "fielding":
        field("Chances",[["Offered",c.catches+c.drops],["Caught",c.catches],["Dropped",c.drops],["Success",pct(c.catches,c.catches+c.drops)]]);
        field("Behind the stumps",[["Keeper catches",c.keeper]]);
        coverage();break;
    case "pressure":
        e.setDescription(scope+"  ·  11v11 T20  ·  "+(c.t20||0)+" tracked games");
        if(c.t20){
            field("Batting",[["Runs",c.pr],["Balls",c.pb],["Strike rate",ratio(c.pr,c.pb,100)]]);
            field("Bowling",[["Overs",overs(c.pd)],["Conceded",c.pc],["Wickets",c.pw],["Economy",ratio(c.pc,c.pd,6)]]);
            field("Across all phases",[["Batters dismissed on 30+",c.setWickets]]);
        }
        e.setFooter({text:"Tight chases and the last two overs batting first. Batting also includes recovery after a collapse."});
        break;
    case "records":
        field("Batting",[["Highest",c.best?c.best.runs+(c.best.out?"":" not out"):"—"],["50s",c.fifties],
            ["100s",c.hundreds],["Fastest 50",fastest(c.fast50)],["Fastest 100",fastest(c.fast100)]]);
        field("Bowling",[["Best figures",c.bestBowling?c.bestBowling.wickets+"–"+c.bestBowling.runs:"—"],
            ["3–4 wickets",c.threes],["5+ wickets",c.fives],["Hat-tricks",c.hats]]);
        coverage();break;
    case "form":
        e.setDescription(scope+"  ·  Latest first\n\n"+c.form.map((m,i)=>
            "**"+(i+1)+"   "+({W:"Win",T:"Tie",L:"Loss"}[m.outcome])+"**   ·   "+m.runs+" runs   ·   "+m.wickets+" wickets").join("\n"));
        field("Results",[["Win streak",c.streak],["Win rate",pct(c.wins,c.matches)]]);break;
    case "awards":
        field("Individual honours",[["Player of the Match",c.potm],["Mid Wicket MVP points",c.runs+20*c.wickets+10*c.catches]]);
        e.setFooter({text:"1 point per run · 20 per wicket · 10 per catch"});
        e.addFields({name:"Badges",value:c.badges.join("\n")||"No badges yet."});break;
    }
}
module.exports={topics,detail};
