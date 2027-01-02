const test=require("node:test");
const assert=require("node:assert/strict");
const {Season,impact}=require("../systems/season");
const db=require("../database/db");
const {world}=require("./fake-discord");
const {topics}=require("../utils/profile");
const {helpCard}=require("../commands/help");
const engine=require("../systems/engine");
const year=new Date().getUTCFullYear();

test("signed performance uses full negative residuals and 25% pressure in both directions",()=>{
    const base={runs:30,balls:10,pr:12,pb:4,net:-20,bowled:10,pn:-8,pd:4};
    assert.deepEqual(impact({...base,runs:24,pr:8,net:-24,pn:-12},base),{bat:-7,bowl:-5});
    assert.deepEqual(impact({...base,runs:36,pr:16,net:-16,pn:-4},base),{bat:7,bowl:5});
    const s=new Season();
    for(let i=0;i<10;i++){
        for(const uid of ["1","2","3"]){
            const sign=uid==="3"?-2:1;
            s.add({...base,uid,role:"alr",runs:30+sign*3,pr:12+sign,net:-20+sign*3,pn:-8+sign});
        }
    }
    const [a,b,c]=s.table();
    assert.equal(a.batScore,32.5/200);
    assert.equal(a.bowlScore,32.5/830);
    assert.deepEqual([a.rank,b.rank,c.rank],[1,1,3]);
    assert.deepEqual([a.batRank,a.bowlRank,c.bowlRank],[1,1,3]);
    assert.ok(c.rating<1000);
    s.add({uid:"empty",role:"wk",balls:0,bowled:0});
    assert.equal(s.table().length,3);
});
test("role switches preserve appearances and do not reset the smoothing denominator",()=>{
    const s=new Season();
    for(const role of ["bat","wk"]){
        s.add({uid:"1",role,balls:30,runs:120});
        s.add({uid:"2",role,balls:30,runs:60});
    }
    const a=s.table()[0];
    assert.equal(a.games,2);
    assert.equal(a.batScore,60/150);
    assert.equal(a.batRank,1);
    assert.equal(a.rank,undefined);
    assert.equal(a.bowlRank,undefined);
});
test("dropped and caught chances share credit without touching actual figures",()=>{
    const team=prefix=>["bat","wk","alr","bowl"].map((role,i)=>({role,id:prefix+i,name:prefix+i}));
    for(const caught of [true,false]){
        const l={overs:2,teamA:team("a"),teamB:team("b")};
        const m=engine.createMatch(l,"A").match,i=engine.cur(m);
        const hitter=i.stats[i.striker],bow=i.stats[i.bowler];
        hitter.runs=i.score=30;
        engine.applyBall(l,m,{bat:6,bowl:6,catchResult:{caught,fielderId:"b1"}});
        assert.equal(bow.wickets,Number(caught));
        assert.equal(bow.runsConceded,caught?0:3);
        assert.equal(bow.chanceValue,caught?-1:1);
        assert.equal(bow.wicketPicks?.[6]||0,Number(caught));
        assert.equal(hitter.outPicks?.[6]||0,Number(caught));
    }
});
function save(ranked=1, username){
    const players={},stats={},rows=[],histories={bat:{},bowl:{}};
    for(const [id,runs,side] of [["101",24,"A"],["102",18,"A"],["103",6,"B"]]){
        players[id]={name:"Human"+id,role:"alr",side};
        const good=id==="101";
        rows.push({userId:id,name:players[id].name,outcome:side==="A"?"L":"W",ranked,potm:0,batted:1,out:1,runs,
            balls:6,fours:0,sixes:0,wickets:good?2:1,ballsBowled:6,runsConceded:good?6:21,maidens:0,catches:good?1:0,drops:good?0:1});
        stats[id]={out:true,dismissal:"b Test",outPicks:[0,0,1],wicketPicks:[0,0,1]};
        histories.bat[id]=[5,6,2,2,3,2];
        histories.bowl[id]=[2,3,4,1,6,5];
    }
    histories.duels={"101":{"103":{balls:5,runs:6,wickets:1}}};
    if(username) rows[0].username=rows[0].name=username;
    db.recordMatch({lobby:{guildId:"guild",channelId:"test",overs:1,teamAName:"A",teamBName:"B",match:{histories}},
        summary:{players,innings:[{stats}]},winner:"B",result:"B won",ranked,potmId:null,rows});
}
test("leaderboard backfill survives restart and leaves every original match row and rank intact",async t=>{
    const fs=require("node:fs"), path=require("node:path"), Database=require("better-sqlite3");
    const {migrateUsernames}=require("../systems/leaderboardNames");
    const boards=require("../utils/leaderboards");
    const dir=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"mw-names-"));
    const file=path.join(dir,"test.db");
    t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
    assert.ok(db.open(file));
    for(let i=0;i<10;i++)save();
    save(0);
    db.close();
    const legacy=new Database(file);
    legacy.exec("DROP TABLE leaderboard_usernames");
    const snapshot=conn=>["matches","player_matches","player_details","player_insights"]
        .map(table=>conn.prepare("SELECT * FROM "+table+" ORDER BY rowid").all());
    const original=snapshot(legacy);
    legacy.close();
    assert.ok(db.open(file));
    const all=()=>Object.keys(boards.metrics).map(key=>boards.entries("guild",key));
    const prior=all(),ratings=structuredClone(db.ratings("guild"));
    const calls=[];
    const users={async fetch(id){
        calls.push(id);
        if(id==="102")throw Object.assign(Error("unknown"),{code:10013});
        if(id==="103")throw Error("temporary");
        return {id,username:"actual_101",globalName:"Different Name"};
    }};
    assert.deepEqual(await migrateUsernames(users,0),{updated:1,unavailable:1,deferred:1});
    assert.deepEqual(calls.sort(),["101","102","103"]);
    assert.deepEqual(all(),prior.map(rows=>rows.map(r=>r.userId==="101"?{...r,name:"actual_101"}:r)));
    for(const key of boards.groups.rankings.keys)assert.equal(boards.entries("guild",key)[0].name,"actual_101");
    db.close();
    assert.ok(db.open(file));
    assert.deepEqual(db.ratings("guild"),ratings);
    assert.deepEqual(db.missingUsernames(),["103"]);
    await migrateUsernames({fetch:async id=>({id,username:"actual_103"})},0);
    assert.deepEqual(db.missingUsernames(),[]);
    assert.equal(boards.entries("guild","overall")[0].name,"actual_101");
    const check=new Database(file,{readonly:true});
    try {assert.deepEqual(snapshot(check),original);} finally {check.close();}
    save(0,"renamed_101");
    assert.equal(db.backfillUsername("101","stale"),0);
    assert.equal(boards.entries("guild","overall")[0].name,"renamed_101");
    assert.deepEqual(db.ratings("guild"),ratings);
});
test("ranked profiles, cap leaders, trends, opponents and pick breakdowns share saved data",async t=>{
    db.open(":memory:");t.after(db.close);
    save(0);
    for(let i=0;i<9;i++)save();
    assert.equal(db.seasonEntry("guild","101").rank,undefined);
    save();
    const a=db.seasonEntry("guild","101");
    assert.equal(a.rank,1);
    assert.equal(a.games,10);
    const boards=require("../utils/leaderboards");
    const overall=boards.entries("guild","overall");
    assert.equal(overall[0].rank,1);
    assert.equal(overall[0].score,a.rating);
    assert.ok(overall.every(r=>r.matches>=10));
    assert.deepEqual(boards.entries("elsewhere","bat"),[]);
    assert.equal(db.ratings("guild",year-1).length,0);
    assert.equal(db.ratings("elsewhere",year).length,0);
    const page=(key,scope="ranked")=>db.profilePage("guild","101",scope,key);
    assert.deepEqual(page("rivals").map(x=>[x.uid,x.games]),[["103",10]]);
    assert.equal(page("shots").picks[2],30);
    assert.equal(page("shots","practice").outs[2],1);
    assert.equal(page("deliveries").outs[2],10);
    assert.deepEqual(page("deliveries").opponents,[{name:"Human103",balls:50,runs:60,wickets:10}]);
    assert.equal(page("hall").recent[0][1][0].name,"Human101");
    assert.equal(page("hall").years[0].topRuns,240);
    assert.equal(page("progress").history.at(-1).rank,1);
    assert.ok(page("impact").recent.every(x=>x.bat>0&&x.bowl>0));
    const w=world();
    await w.say("101","-stats");
    const msg=w.channel.last();
    for(const key of ["rivals","impact","hall","shots","deliveries","progress","ranks"]){
        const card=await w.press("101","profile:101:all",{message:msg,values:[key]});
        assert.equal(card.updated.embeds[0].title,topics[key]);
        assert.ok(card.updated.files.length || card.updated.embeds[0].fields.length);
    }
    for(const cmd of ["-season","-season bat","-season field","-season alr","-season "+year+" bowl"]){
        await w.say("101",cmd);
        assert.match(w.channel.last().embeds[0].description,/Human101/);
    }
    assert.match(helpCard("ranking").embeds[0].data.description,/negative/);
});
test("legacy match summaries supply roles and sides without inventing picks",()=>{
    const Database=require("better-sqlite3");
    const sqlite=new Database(":memory:");
    sqlite.exec("CREATE TABLE matches(id INTEGER PRIMARY KEY,guild_id TEXT,played_at INTEGER,summary TEXT);CREATE TABLE player_matches(match_id INTEGER,user_id TEXT,PRIMARY KEY(match_id,user_id))");
    sqlite.prepare("INSERT INTO matches VALUES(1,'g',0,?)").run(JSON.stringify({players:{a:{role:"wk",side:"A"}}}));
    sqlite.exec("INSERT INTO player_matches VALUES(1,'a')");
    const migrate=require("../database/insights").migrate;
    sqlite.transaction(()=>{migrate(sqlite);migrate(sqlite)})();
    assert.deepEqual(sqlite.prepare("SELECT role,side,analysis FROM player_insights").all(),[{role:"wk",side:"A",analysis:null}]);
    sqlite.close();
});

test("career combines years while annual qualifying totals stay separate",async t=>{
    db.open(":memory:");t.after(db.close);
    const now=t.mock.method(Date,"now",()=>Date.UTC(year-1,11,31));
    for(let i=0;i<6;i++)save();
    assert.equal(db.careerEntry("guild","101").rank,undefined);
    now.mock.mockImplementation(()=>Date.UTC(year,0,1));
    for(let i=0;i<4;i++)save();
    save(0);
    now.mock.restore();
    const boards=require("../utils/leaderboards");
    const p=db.profileRanks("guild","101").entry;
    assert.deepEqual([p.games,p.chances,p.fieldRank,p.alrRank,p.rank],[10,10,1,1,1]);
    assert.equal(db.seasonEntry("guild","101").rank,undefined);
    assert.equal(db.ratings("guild",year-1)[0].games,6);
    assert.equal(db.profilePage("guild","101","all","progress").history.length,10);
    for(const mode of boards.groups.rankings.keys){
        assert.equal(boards.entries("guild",mode)[0].name,"Human101");
    }
    const w=world();
    await w.say("101","-stats");
    assert.match(w.channel.last().embeds[0].footer.text,/All-time overall #1/);
    await w.say("101","-season alr");
    assert.match(w.channel.last().embeds[0].description,/provisional/);
});
test("fielding-only players qualify independently and shared scores tie",()=>{
    const s=new Season();
    for(const [uid,catches,drops] of [["one",5,0],["two",5,0],["three",4,1],["four",4,0]]){
        s.add({uid,name:uid,catches,drops});
    }
    const rows=s.table();
    assert.deepEqual(rows.map(p=>p.fieldRank).sort(),[1,1,3,undefined]);
    assert.ok(rows.every(p=>!p.rank&&!p.alrRank));
    assert.ok(rows.find(p=>p.uid==="one").fieldScore<100);
});
