const {Season,impact}=require("../systems/season");
const YEAR=()=>new Date().getUTCFullYear();

function insights(db){
    const put=db.prepare(`INSERT OR IGNORE INTO player_insights
        (match_id,user_id,role,side,adjustment,pressure_adjustment,analysis)
        VALUES(?,?,?,?,?,?,?)`);
    return (match,id,summary,histories)=>{
        const player=summary.players?.[id];
        const innings=summary.innings||[];
        const stats=innings.map(i=>i.stats?.[id]).filter(Boolean);
        const sum=k=>stats.reduce((n,s)=>n+(s[k]||0),0);
        let analysis=null;
        if(histories){
            const picks=key=>{
                const counts=Array(7).fill(0);
                for(const n of histories[key]?.[id]||[])counts[n]++;
                return counts;
            };
            const marks=key=>Array.from({length:7},(_,n)=>stats.reduce((a,s)=>a+(s[key]?.[n]||0),0));
            const opponents={bat:[],bowl:[]};
            for(const [bowler,batters] of Object.entries(histories.duels||{})){
                for(const [batter,data] of Object.entries(batters)){
                    if(bowler!==id && batter!==id)continue;
                    const other=bowler===id?batter:bowler;
                    opponents[bowler===id?"bowl":"bat"].push({...data,id:other,name:summary.players[other]?.name||"Player"});
                }
            }
            analysis=JSON.stringify({opponents,bat:picks("bat"),bowl:picks("bowl"),out:marks("outPicks"),wickets:marks("wicketPicks"),
                caught:stats.filter(s=>s.out&&s.dismissal?.startsWith("c ")).length,
                bowled:stats.filter(s=>s.out&&s.dismissal?.startsWith("b ")).length});
        }
        put.run(match,id,player?.role||"unknown",player?.side||null,sum("chanceValue"),sum("pressureValue"),analysis);
    };
}

function migrate(db){
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='player_insights'").get())return;
    db.exec(`CREATE TABLE player_insights(
        match_id INTEGER NOT NULL,user_id TEXT NOT NULL,role TEXT NOT NULL,side TEXT,
        adjustment REAL NOT NULL,pressure_adjustment REAL NOT NULL,analysis TEXT,
        PRIMARY KEY(match_id,user_id),
        FOREIGN KEY(match_id,user_id) REFERENCES player_matches(match_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS season_games ON matches(guild_id,played_at);`);
    const save=insights(db);
    const users=db.prepare("SELECT user_id FROM player_matches WHERE match_id=?");
    // A live better-sqlite3 iterator prevents writes on this connection.
    // Read bounded batches before inserting any derived records.
    const page=db.prepare("SELECT id,summary FROM matches WHERE id>? ORDER BY id LIMIT 64");
    let last=0;
    while(true){
        const games=page.all(last);
        if(!games.length)break;
        for(const game of games){
            let summary;
            try{summary=JSON.parse(game.summary);}catch{summary=null;}
            for(const {user_id} of users.all(game.id))save(game.id,user_id,summary||{});
            last=game.id;
        }
    }
}

function season(db,guild,year=null,uid=null,page=null){
    const games=db.prepare(`SELECT p.match_id id,p.user_id uid,p.name,i.role,p.runs,p.balls,p.catches,p.drops,
        p.balls_bowled bowled,3*p.wickets-p.runs_conceded+i.adjustment net,
        COALESCE(d.pressure_balls,0) pb,COALESCE(d.pressure_runs,0) pr,
        COALESCE(d.pressure_bowled,0) pd,
        COALESCE(3*d.pressure_wickets-d.pressure_cost,0)+i.pressure_adjustment pn
        FROM matches m JOIN player_matches p ON p.match_id=m.id
        JOIN player_insights i ON i.match_id=m.id AND i.user_id=p.user_id
        LEFT JOIN player_details d ON d.match_id=m.id AND d.user_id=p.user_id
        WHERE m.guild_id=? AND p.ranked=1 ${year==null?"":"AND m.played_at>=? AND m.played_at<?"} ORDER BY m.id`)
        .all(guild,...(year==null?[]:[Date.UTC(year,0,1),Date.UTC(year+1,0,1)]));
    const mine=uid?games.filter(r=>r.uid===uid&&(r.balls||r.bowled)).slice(-10):[];
    const checkpoints=new Set(page==="progress"?mine.map(r=>r.id):[]);
    const current=new Season(),history=[];
    for(let j=0;j<games.length;j++){
        const row=games[j];
        current.add(row);
        if(checkpoints.has(row.id)&&games[j+1]?.id!==row.id){
            const p=current.table().find(p=>p.uid===uid);
            history.push({id:row.id,rating:p.rating,rank:p.rank});
        }
    }
    const rows=current.table();
    if(!uid)return rows;
    const entry=rows.find(p=>p.uid===uid && p.games);
    const recent=mine.map(r=>({id:r.id,role:r.role,balls:r.balls,bowled:r.bowled,
        ...impact(r,current.baseline(r.role))}));
    return {year,entry,history,recent};
}

function pageData(db,guild,id,scope,page){
    if(page==="progress"||page==="impact")return season(db,guild,null,id,page);
    const filter=scope==="ranked"?" AND p.ranked=1":scope==="practice"?" AND p.ranked=0":"";
    if(page==="rivals"){
        return db.prepare(`SELECT o.user_id uid,o.name,COUNT(*) games,SUM(p.outcome='W') wins,
            SUM(p.outcome='L') losses,SUM(p.outcome='T') ties,MAX(p.match_id) last
            FROM player_matches p JOIN player_insights a USING(match_id,user_id)
            JOIN player_matches o ON o.match_id=p.match_id
            JOIN player_insights b ON b.match_id=o.match_id AND b.user_id=o.user_id
            WHERE p.guild_id=? AND p.user_id=? AND a.side<>b.side ${filter}
            GROUP BY o.user_id ORDER BY games DESC,last DESC,o.user_id LIMIT 10`).all(guild,id);
    }
    if(page==="hall"){
        const leaders=db.prepare(`WITH totals AS (
            SELECT strftime('%Y',m.played_at/1000,'unixepoch') year,p.user_id uid,p.name,MAX(p.match_id) last,
            SUM(runs) runs,SUM(wickets) wickets
            FROM player_matches p JOIN matches m ON m.id=p.match_id
            WHERE p.guild_id=? AND p.ranked=1 GROUP BY year,p.user_id
        ), standings AS (
            SELECT *, MAX(runs) OVER(PARTITION BY year) topRuns,MAX(wickets) OVER(PARTITION BY year) topWickets
            FROM totals
        ) SELECT * FROM standings WHERE (runs=topRuns AND runs>0 OR wickets=topWickets AND wickets>0)
          ORDER BY year DESC,uid`).all(guild);
        const years=leaders.filter(r=>r.uid===id).slice(0,10);
        const recent=Array.from(Map.groupBy(leaders,r=>r.year)).slice(0,3);
        const records=db.prepare(`SELECT MAX(runs) runs,MAX(wickets) wickets,MAX(catches) catches,
            MAX(sixes) sixes FROM player_matches WHERE guild_id=? AND ranked=1 AND user_id=?`).get(guild,id);
        return {years,recent,records,year:YEAR()};
    }
    if(page==="shots"||page==="deliveries"){
        const batting=page==="shots";
        const opponents=new Map();
        const result={picks:Array(7).fill(0),outs:Array(7).fill(0),caught:0,bowled:0,tracked:0};
        for(const row of db.prepare(`SELECT analysis FROM player_matches p JOIN player_insights USING(match_id,user_id)
            WHERE p.guild_id=? AND p.user_id=? AND analysis IS NOT NULL ${filter}`).iterate(guild,id)){
            const a=JSON.parse(row.analysis);
            for(const pair of a.opponents?.[batting?"bat":"bowl"]||[]){
                const rival=opponents.get(pair.id)||{balls:0,runs:0,wickets:0};
                rival.name=pair.name;
                for(const key of ["balls","runs","wickets"])rival[key]+=pair[key];
                opponents.set(pair.id,rival);
            }
            result.tracked++;
            for(let i=0;i<7;i++){
                result.picks[i]+=a[batting?"bat":"bowl"][i];
                result.outs[i]+=a[batting?"out":"wickets"][i];
            }
            result.caught+=a.caught;
            result.bowled+=a.bowled;
        }
        result.opponents=[...opponents.values()].sort((a,b)=>b.balls-a.balls).slice(0,5);
        return result;
    }
}
module.exports={insights,migrate,season,pageData};
