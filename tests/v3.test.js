const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const config = require("../config");
const db = require("../database/db");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const setup = require("../systems/setup");
const engine = require("../systems/engine");
const {world,until,check,normal,wait} = require("./fake-discord");
const views = require("../utils/views");
const render = require("../utils/render");
const handleDM = require("../systems/dm");
const {simulate,seed} = require("./simulate");
const {choose} = require("../systems/bots");
const {allPlayers} = require("../systems/players");
const Database = require("better-sqlite3");
const tmp = fs.mkdtempSync(path.join(__dirname,"tmp-"));
const file = path.join(tmp,"fixture.db");
const open = () => assert.ok(db.open(file));
Object.assign(config, {NEXT_BALL_MS:0,CHOICE_MS:3,OPENERS_CHOICE_MS:3,RETRY_MS:4,BOT_BALL_DELAY_MS:1,CATCH_DELAY_MS:2,NOTICE_MS:1,PICK_TIMEOUT_MS:15000});
seed(250);
open();
test.afterEach(async () => {
    for (const game of [...store.lobbies.values()]) await setup.close(game);
});
test.after(()=> { db.close(); fs.rmSync(tmp,{recursive:true,force:true}); });

async function classic() {
    const w = world();
    await w.say("10","-c"); await w.say("20","-j"); await w.say("10","-fill 4"); await w.say("10","-so 2");
    const l = w.lobby();
    l.toss = {stage:"DONE",winner:"A",decision:"BAT"};
    return {w,l};
}
async function startPair() {
    const {w,l} = await classic();
    await w.start("10");
    await until(()=>l.match?.ball);
    flow.clearTimers(l);
    const inn = engine.cur(l.match);
    inn.bowler = "20";
    l.match.ball=null; l.match.status="PAUSED";
    await flow.resume(l);
    return {w,l};
}
async function restart(l) {
    flow.clearTimers(l);
    store.lobbies.delete(l.channelId);
    db.close(); open();
    const copy = db.loadLobbies().find(x=>x.channelId===l.channelId);
    store.lobbies.set(copy.channelId,copy);
    await setup.restore(copy);
    return copy;
}
async function toss(w) {
    const l = w.lobby();
    if (!l.toss) await w.say(l.hostId,"-toss");
    await until(()=>{
        const t=l.toss;
        if (t?.stage==="CALL") {
            const id=l["captain"+t.callerTeam];
            if (!id.startsWith("BOT_")) w.press(id,"ts:HEADS");
        } else if(t?.stage==="DECIDE") {
            const id=l["captain"+t.winner];
            if (!id.startsWith("BOT_")) w.press(id,"ts:BAT");
        }
        return l.quick ? l.match : t?.decision;
    });
    if (!l.quick) await w.start(l.hostId);
    await until(()=>l.match?.ball);
}
async function playDuel(w, tie=false) {
    const l=w.lobby();
    const deadline = Date.now()+5000;
    while (l.match.status==="LIVE") {
        assert.ok(Date.now()<deadline,"duel took too long");
        const m=l.match,inn=engine.cur(m);
        if (m.ball && !m.ball.locked) {
            await w.pick(inn.striker, tie || inn.number===1 ? 2 : 3);
            await w.pick(inn.bowler,2);
        }
        await wait(1);
        assert.ok(inn.balls<=6);
    }
    assert.equal(l.match.status,"DONE");
    await until(()=>w.channel.last()?.components?.some(r=>r.components.some(c=>c.label==="Score")) ||
        w.channel.all.some(p=>p.embeds?.[0]?.author?.name?.includes("FULL TIME")));
    assert.deepEqual(w.channel.problems,[]);
    return l;
}
test("last-ball wicket never creates a phantom innings", async()=>{
    const {l}=await classic();
    const m=engine.createMatch(l,"A",{overs:1}).match, inn=engine.cur(m);
    for(let n=0;n<5;n++) engine.applyBall(l,m,{bat:0,bowl:1});
    const ev=engine.applyBall(l,m,{bat:3,bowl:3,catchResult:{caught:true,fielderId:"20"}});
    assert.ok(ev.inningsEnd); assert.equal(ev.incoming,null); assert.equal(inn.batted.length,2);
});
test("locked picks, fielder and catch survive consecutive database reopenings",async()=>{
    const {w,l}=await startPair();
    const ack=await w.pick("10",4);
    assert.match(ack.replies[0].content,/🔒 \*\*4\*\*/);
    const saved=await restart(l);
    assert.equal(saved.match.ball.bat,4);
    await w.pick("20",4);
    await until(()=>saved.match.ball.phase==="CATCH");
    await wait(5);
    const old=structuredClone(saved.match.ball);
    const restored=await restart(saved);
    const b=restored.match.ball;
    assert.equal(b.phase,"CATCH"); assert.equal(b.fielderId,old.fielderId); assert.equal(b.cField,old.cField);
    if(b.cField===null)await w.pick(b.fielderId,1);
    await w.pick("10",b.cField);
    await until(()=>engine.cur(restored.match).wickets===1);
    assert.equal(engine.cur(restored.match).balls,1);
});
test("one captain already selected openers, restart waits for the other", async()=>{
    const {w,l}=await classic();
    const prior=config.OPENERS_CHOICE_MS; config.OPENERS_CHOICE_MS=10000;
    try {
        await w.start("10");
        const inn=engine.cur(l.match), pair=inn.order.slice(0,2).reverse();
        const id=l.match.choice.id;
        await w.press("10","ch:"+id+":openers",{values:pair});
        const r=await restart(l);
        assert.equal(r.match.choice.tasks[0].done,true);
        assert.equal(engine.cur(r.match).striker,pair[0]);
        await w.press("20","ch:"+id+":bowler",{values:["auto"]});
        assert.ok(r.match.ball);
    } finally { config.OPENERS_CHOICE_MS=prior; }
});
test("repeated card failures pause with exact catch, then resume once",async()=>{
    const {w,l}=await startPair();
    const original=w.channel.send.bind(w.channel);
    const oldError=console.error;
    const failures=[];
    console.error=(...args)=>failures.push(args.join(" "));
    try {
        w.channel.send=async()=>{ throw Error("Offline fixture"); };
        const b=l.match.ball;
        Object.assign(b,{bat:1,bowl:1,phase:"CATCH",fielderId:"20",cBat:3,cField:null});
        l.match.status="PAUSED";
        await flow.resume(l);
        await until(()=>l.match.status==="PAUSED");
        await wait(10);
        assert.equal(failures.length,5);
        assert.ok(failures.every(x=>x.includes("Offline fixture")));
        assert.equal(l.match.ball,b);
        w.channel.send=original;
        await flow.resume(l);
        await w.pick("20",3);
        await until(()=>engine.cur(l.match).balls===1);
        assert.equal(engine.cur(l.match).wickets,1);
    } finally {console.error=oldError; w.channel.send=original;}
});
test("two simultaneous games require a DM selector and reject stale controls",async()=>{
    const a=await startPair(), b=await startPair();
    const replies=[];
    const dm=content=>handleDM({author:{id:"10"},content,reply:x=>replies.push(x),react:x=>replies.push(x)});
    await dm("3");
    assert.match(replies[0],/Choose a match/);
    assert.equal(a.l.match.ball.bat,null);
    await dm(flow.pickCode(b.l)+" 5");
    assert.equal(b.l.match.ball.bat,5);
    assert.equal(a.l.match.ball.bat,null);
    const old=b.w.channel.live.get(b.l.cardId).components[0].components[0].custom_id;
    assert.match((await a.w.press("10",old)).replies[0].content,/expired/);
    assert.equal(a.l.match.ball.bat,null);
    const aId=a.l.id;
    await setup.close(a.l);
    await a.w.say("10","-c");
    await a.w.press("20","lb:join~"+aId);
    assert.equal(allPlayers(a.w.lobby()).length,1);
});
test("duel invite, rank, tie-break, player records and summary agree",async()=>{
    const w=world();
    await w.say("311","-duel"); await w.say("312","-j"); await w.say("313","-j");
    assert.equal(allPlayers(w.lobby()).length,2);
    await toss(w);
    const l=await playDuel(w,true), id=l.matchId;
    assert.equal(db.getMatch("guild",id).winner,"T");
    await w.press("311","so");
    assert.ok(l.match.superOver);
    await until(()=>l.match.ball);
    await playDuel(w);
    const saved=db.getMatch("guild",id);
    assert.equal(saved.winner,l.match.result.winner);
    assert.equal(saved.deciders.length,1);
    const win=l["captain"+saved.winner], lose=win==="311"?"312":"311";
    const c=db.career("guild",win,"ranked");
    assert.equal(c.matches,1); assert.equal(c.wins,1); assert.equal(c.runs,0); assert.equal(c.streak,1);
    assert.equal(db.career("guild",lose).losses,1);
    assert.deepEqual(db.headToHead("guild",win,lose),{W:1,L:0,T:0});
    assert.equal(db.career("guild",win,"practice"),null);
    const table=db.ratings("guild",new Date().getUTCFullYear());
    // A Super Over changes the outcome only. It cannot grant win-based rating points.
    assert.ok(table.every(p=>p.rank===undefined && p.games===1));
    assert.equal(table.find(p=>p.uid===win).rating,1000);
    assert.deepEqual(db.ratings("elsewhere",new Date().getUTCFullYear()),[]);
    check(normal(views.scorecard(saved,"so",String(id))));
    for (const cmd of ["-stats ranked","-season","-records","-h2h @other","-analysis"]) await w.say(win,cmd,{mention:cmd.startsWith("-h2h")?lose:null});
    await wait(10);
});
test("v2 migration backs up and repairs inaccurate legacy tie-break outcomes",()=>{
    const row=db.history("guild").find(x=>x.result.includes("(Super Over)"));
    assert.ok(row);
    const saved=db.getMatch("guild",row.id);
    db.close();
    const old=new Database(file);
    old.pragma("user_version=0");
    old.prepare("UPDATE matches SET summary=? WHERE id=?").run(JSON.stringify({...saved,winner:"T"}),row.id);
    old.prepare("UPDATE player_matches SET outcome='T' WHERE match_id=?").run(row.id);
    old.exec("DROP TABLE cups; DROP TABLE last_games;");
    old.close();
    open();
    const dest=fs.readdirSync(tmp).find(n=>n.includes("backup-"));
    assert.ok(dest);
    const backup=new Database(path.join(tmp,dest),{readonly:true});
    assert.equal(backup.pragma("integrity_check",{simple:true}),"ok");
    assert.equal(backup.pragma("user_version",{simple:true}),0);
    backup.close();
    assert.equal(db.getMatch("guild",row.id).winner,row.winner);
    assert.equal(db.career("guild","311").ties,0);
    assert.ok(fs.existsSync(db.backup()));
});
test("cup draw persists and both semifinals feed the final",async()=>{
    const w=world();
    await w.say("80","-cup create 4");
    for (const id of ["81","82","83","83"]) await w.say(id,"-cup join");
    await w.say("81","-cup start"); assert.equal(w.lobby(),undefined);
    for (let n=0;n<3;n++) {
        await w.say("80",n?"-cup next":"-cup start");
        const lobby=w.lobby();
        await toss(w);
        await playDuel(w);
        const cup=db.cup(w.channel.id);
        assert.equal(cup.results.length,n+1);
        assert.equal(cup.results[n].winner.id,lobby["captain"+lobby.match.result.winner]);
        await wait(10); db.close(); open();
    }
    const cup=db.cup(w.channel.id);
    assert.equal(cup.results[2].round,"Final");
    assert.equal(cup.champion.id,cup.results[2].winner.id);
    assert.equal(cup.queue.length,0);
});
test("target chases and standalone Super Overs complete as practice games",async()=>{
    for (const cmd of ["-chase 12 1 expert","-sprint easy"]) {
        const w=world(); await w.say("961",cmd);
        const l=w.lobby();
        if (l.mode==="sprint") await toss(w);
        flow.setAuto(l,l.teamA[0],true);
        await until(()=>l.match.status==="DONE");
        assert.equal(l.match.innings.length,l.mode==="sprint"?2:1);
        if (l.mode==="sprint") assert.equal(l.match.maxWickets,2);
        else assert.equal(l.match.target,12);
        assert.ok(db.getMatch("guild",l.matchId).practice);
        await until(()=>w.channel.all.some(p=>p.files?.[0]?.name==="result.webp"));
        assert.deepEqual(w.channel.problems,[]);
    }
});
test("team plans control strike and rotation, captain transfers mid-match",async()=>{
    const {w,l}=await classic();
    await w.say("10","-order 3 1 4 2"); await w.say("20","-rotation 7 8");
    await w.start("10");
    const inn=engine.cur(l.match);
    assert.equal(inn.striker,l.teamA[2].id); assert.equal(inn.nonStriker,"10");
    assert.equal(inn.bowler,l.teamB[2].id);
    flow.clearTimers(l);
    for (let i=0;i<6;i++) engine.applyBall(l,l.match,{bat:0,bowl:1});
    assert.equal(inn.bowler,l.teamB[3].id);
    await w.say("10","-pass 2");
    assert.equal(l.captainA,l.teamA[1].id);
    await w.say("10","-cc 1");
    assert.equal(l.captainA,"10");
});
test("22 bots have distinct names and keep their aliases and identities on rematch",async()=>{
    const {findTarget}=require("../commands/lobby");
    const w=world();
    await w.say("123","-c bots");
    const lobby=w.lobby();
    assert.equal(lobby.teamA.length,11);
    assert.equal(lobby.teamB.length,11);
    const bots=allPlayers(lobby);
    assert.ok(bots.every(p=>p.isBot));
    const names=bots.map(p=>p.name);
    assert.equal(new Set(names).size,22);
    assert.equal(new Set(names.map(n=>n.split(" ")[0])).size,22);
    assert.equal(new Set(names.map(n=>n.split(" ")[1])).size,22);
    assert.equal(findTarget(lobby,"bot 7").id,"BOT_7");
    assert.equal(findTarget(lobby,names[0]).id,bots[0].id);
    const card=normal(views.lobbyCard(lobby));
    check(card);
    assert.equal(card.files[0].name,"lobby.webp");
    assert.equal(card.files[0].description.match(/ bot\b/g).length,22);
    const text=normal(views.lobbyCard(lobby,false));
    check(text);
    assert.equal(JSON.stringify(text.embeds).match(/🤖/gu).length,22);
    await w.say("123","-so 1");
    await w.say("123","-toss");
    await until(()=>lobby.toss?.decision);
    await w.start("123");
    await until(()=>w.channel.all.some(m=>m.files?.[0]?.name==="result.webp"),10000);
    await w.say("123","-rematch");
    assert.deepEqual(allPlayers(w.lobby()).map(p=>p.name),names);
    assert.deepEqual(w.channel.problems,[]);
});

test("bowling pages omit dot counts even for older saved games",()=>{
    const s=views.summarise(simulate(11,20));
    for (const [i,inn] of s.innings.entries()) {
        for (const st of Object.values(inn.stats)) assert.equal(st.dots,undefined);
        const open=()=>normal(views.scorecard(s,"b"+(i+1),"123"));
        const card=open();
        check(card);
        assert.doesNotMatch(card.files[0].description,/dots/i);
        for (const ball of inn.worm) delete ball.bowlerId;
        for (const st of Object.values(inn.stats)) st.dots=3;
        delete s.codes;
        const old=open();
        check(old);
        assert.doesNotMatch(old.files[0].description,/dots/);
    }
});
test("scorecard groups sides when B bats first and both names share initials",()=>{
    const s=views.summarise(simulate(11,20));
    if (s.innings[0].batting==="A") s.innings.reverse();
    s.teams={A:"River Riders",B:"Royal Rangers"};
    delete s.codes;
    const rows=()=>normal(views.scorecard(s,"b1","123",false)).components.map(r=>r.components);
    const full=rows();
    assert.deepEqual(full.map(r=>r.map(b=>b.label)),[
        ["RR batting","RR bowling"],["RRA batting","RRA bowling"],["Analysis","Player stats"]
    ]);
    assert.deepEqual(full.slice(0,2).map(r=>r.map(b=>b.custom_id)),[
        ["sc:123:2","sc:123:b1"],["sc:123:1","sc:123:b2"]
    ]);
    assert.equal(full[0][1].disabled,true);
    s.innings.pop();
    assert.deepEqual(rows().slice(0,2).map(r=>r.map(b=>b.label)),[["RR bowling"],["RRA batting"]]);
});
test("scorecard fallback distinguishes player totals, analysis and innings",()=>{
    const s=views.summarise(simulate(11,20)), orig={...render};
    try {
        render.statsImage=render.resultImage=render.inningsImage=()=>null;
        for (const page of ["1","2","sum","stats"]) {
            const p=normal(views.scorecard(s,page,"123"));
            check(p); assert.equal(p.files,undefined);
            if (page==="stats") assert.equal(p.embeds[0].title,"Player stats");
            if (page==="sum") assert.match(p.embeds[0].description,/Last/);
        }
    } finally {Object.assign(render,orig);}
});
test("expert final-ball strategy respects the target and batting limits",()=>{
    for (let n=0;n<50;n++) {
        const ctx={difficulty:"expert",left:1,need:4,batterMax:4};
        assert.equal(choose("bat",{min:0,max:4},ctx),4);
        assert.equal(choose("bowl",{min:0,max:6},ctx),4);
    }
});
test("a failed commit rolls back all writes and retains the checkpoint",async()=>{
    const {l}=await startPair();
    assert.throws(()=>db.commitGame(l,()=>{
        db.cup(l.channelId,{started:true});
        throw Error("simulated disk failure");
    }),/disk failure/);
    assert.equal(db.cup(l.channelId),null);
    assert.ok(db.loadLobbies().some(row=>row.channelId===l.channelId));
});
