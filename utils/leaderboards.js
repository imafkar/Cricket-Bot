const db=require("../database/db");
const groups={
    awards:{label:"MVP & awards",keys:["impact","potm","wins"]},
    batting:{label:"Batting",keys:["runs","high","average","strike","boundaries","fours","sixes","fifties","hundreds","fast50","fast100"]},
    bowling:{label:"Bowling",keys:["wickets","figures","bowlavg","economy","bowlsr","threes","fives","hats"]},
    fielding:{label:"Fielding",keys:["catches","keeper","catchrate"]},
    clutch:{label:"Pressure & breakthroughs",keys:["pressure","pressurewkts","setwickets"]},
    rankings:{label:"All-time rankings",keys:["overall","bat","bowl","field","alr"]}
};
const metrics={
    ...db.LEADERBOARDS,
    overall:{label:"Overall rating",rank:"rank",score:"rating",format:String,note:"Minimum 10 ranked games"},
    bat:{label:"Batting rating",rank:"batRank",score:"batScore",format:v=>v.toFixed(4),note:"Minimum 60 balls faced"},
    bowl:{label:"Bowling rating",rank:"bowlRank",score:"bowlScore",format:v=>v.toFixed(4),note:"Minimum 60 balls bowled"},
    field:{label:"Fielding rating",rank:"fieldRank",score:"fieldScore",format:v=>v.toFixed(2)+"%",note:"Adjusted catch rate · Minimum 5 chances"},
    alr:{label:"All-rounder rating",rank:"alrRank",score:"alrScore",format:String,note:"Minimum 60 balls faced and 60 bowled"}
};
function entries(guild,key){
    const def=metrics[key];
    if(!def.rank)return db.leaderboardNames(db.leaderboard(guild,key));
    const ranked=db.ratings(guild).filter(p=>p[def.rank])
        .sort((a,b)=>a[def.rank]-b[def.rank]).slice(0,10)
        .map(p=>({userId:p.uid,name:p.name,matches:key==="field"?p.fieldGames:p.games,rank:p[def.rank],score:p[def.score]}));
    return db.leaderboardNames(ranked);
}
function display(key,results){
    const def=metrics[key],section=Object.values(groups).find(g=>g.keys.includes(key)).label;
    const rows=results.map(r=>({
        rank:r.rank??(results.findIndex(other=>other.score===r.score)+1),
        name:r.name,matches:r.matches,value:def.format(r.score)
    }));
    return {title:def.label,section,rows,note:def.note,period:"ALL TIME"};
}
module.exports={groups,metrics,entries,display};
