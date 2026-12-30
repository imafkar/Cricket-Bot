const test=require("node:test");
const assert=require("node:assert/strict");
const config=require("../config");
Object.assign(config,{NEXT_BALL_MS:0,OPENERS_CHOICE_MS:1,CHOICE_MS:1,AVAILABILITY_MS:5,RECONNECT_MS:100});
const engine=require("../systems/engine"),rules=require("../systems/rules");
const subs=require("../systems/substitutions"),flow=require("../systems/flow");
const store=require("../systems/lobbies"),db=require("../database/db");
const {world,until}=require("./fake-discord");
db.open(":memory:");
test.after(()=>db.close());

function game(){
    const team=prefix=>["bat","wk","alr","bowl"].map((role,n)=>({id:prefix+n,name:prefix+n,role}));
    const l={id:"game",guildId:"guild",teamA:team("a"),teamB:team("b"),overs:4,captainA:"a0",captainB:"b0"};
    const m=l.match=engine.createMatch(l,"A").match;
    return {l,m,i:engine.cur(m)};
}
test("score bands, third and fifth repeat, and reset after switching",()=>{
    const {l,i}=game();
    for(const [n,a,b] of [[0,35,50],[1,30,45],[2,15,30],[3,0,10]]){
        const p=l.teamA[n],st=i.stats[p.id];
        for(const runs of [0,a-1,a,b-1,b].filter(x=>x>=0)){
            st.runs=runs;
            assert.equal(rules.protection(p,i),runs<a?3:runs<b?2:1);
        }
    }
    const p=l.teamA[0],s=i.stats[p.id];
    s.runs=20;
    for(const expected of [3,3,2,2,1]){
        assert.equal(rules.protection(p,i,6),expected);
        rules.consume(s,0,6);
    }
    s.runs=40;
    assert.equal(rules.protection(p,i,4),2);
    rules.consume(s,1,0);
    assert.equal(rules.protection(p,i,6),2);
});
test("drop scores half rounded up, swaps ends, and a hat-trick double zero is out",()=>{
    const {l,m,i}=game(),bowler=l.teamB.find(p=>p.id===i.bowler);
    const event=engine.applyBall(l,m,{bat:5,bowl:5,catchResult:{caught:false,fielderId:"b1"}});
    assert.equal(event.runs,3);
    assert.equal(i.nonStriker,event.batterId);
    assert.equal(rules.rangeFor(bowler,"bowl",i).min,1);
    i.stats[i.bowler].streak=2;
    assert.equal(rules.rangeFor(bowler,"bowl",i).min,0);
    assert.ok(engine.applyBall(l,m,{bat:0,bowl:0}).wicket);
    assert.equal(rules.rangeFor(bowler,"bowl",i).min,1);
});
test("power and zero budgets reset only at the right boundary",()=>{
    const {l,i}=game(),p=l.teamA[3],s=i.stats[p.id];
    for(const shot of [0,6,6])rules.consume(s,0,shot);
    assert.deepEqual(rules.rangeFor(p,"bat",i),{min:1,max:5});
    rules.consume(s,3,5);
    assert.equal(rules.rangeFor(p,"bat",i).max,3);
    i.balls=6;
    assert.deepEqual(rules.rangeFor(p,"bat",i),{min:1,max:6});
    assert.equal(engine.pickFielder(l,i,()=>0).role,"wk");
    i.fieldAway={b1:true};
    assert.notEqual(engine.pickFielder(l,i,()=>0).role,"wk");
});
test("human substitutions share budgets but keep individual figures and cannot return",()=>{
    const {l,i}=game();
    i.stats.a0.runs=42;
    i.stats.a0.balls=10;
    assert.ok(subs.check(l,"A","a0",{id:"r",bot:true}));
    assert.equal(subs.replace(l,"A","a0",{id:"r",name:"Reserve"}),null);
    assert.equal(i.striker,"r");
    assert.equal(i.stats.r.runs,0);
    assert.equal(i.stats.a0.runs,42);
    assert.equal(rules.protection(l.teamA[0],i),2);
    assert.ok(subs.check(l,"A","r",{id:"a0"}));
    assert.equal(subs.replace(l,"A","a1",{id:"s",name:"Reserve 2"}),null);
    assert.ok(subs.check(l,"A","r",{id:"t"}));
    i.stats.b3.ballsBowled=5;
    assert.equal(subs.replace(l,"B","b3",{id:"t",name:"Reserve 3"}),null);
    assert.equal(rules.remaining(i,"t"),7);
});
test("cooldowns are per server, idempotent and expire",()=>{
    const now=Date.now();
    for(const [n,mins] of [0,10,30,120,360].entries()){
        for(let j=0;j<2;j++)db.logAbsence("g","p",String(n),now);
        assert.equal(db.cooldown("g","p",now),mins?now+mins*60000:0);
    }
    assert.equal(db.cooldown("other","p",now),0);
    assert.equal(db.cooldown("g","p",now+86400000),0);
});
test("Discord checks invite identity, queues changes, and resumes a reconnect break",async t=>{
    const w=world();
    await w.say("100","-c");
    await w.say("200","-j");
    await w.say("100","-fill 4");
    await w.say("100","-so2");
    const l=w.lobby();
    t.after(()=>{flow.clearTimers(l);store.lobbies.delete(l.channelId);});
    l.toss={stage:"DONE",winner:"A",decision:"BAT",callerTeam:"A",call:"HEADS",result:"HEADS"};
    await w.start("100");
    await until(()=>l.match?.ball);
    const i=engine.cur(l.match);
    assert.ok(!JSON.stringify(w.channel.last().components).includes("mt:picks"));
    await w.say("100","-sub <@100> <@300>");
    const key=w.channel.last().components[0].components[0].custom_id;
    assert.match((await w.press("200",key)).replies[0].content,/invited/);
    assert.match((await w.press("300",key)).updated.content,/queued/);
    assert.equal(l.captainA,"100");
    await w.say("100","-break");
    assert.equal(l.match.status,"PAUSED");
    await until(()=>l.match.status==="LIVE" && l.match.ball?.deadline);
    await w.pick("100",0);
    if(i.bowler==="200")await w.pick("200",1);
    await until(()=>l.captainA==="300");
    assert.equal(l.outCount.A,1);
    assert.ok((await w.press("300",key)).replies.length);
});

test("saved bowling emergency counts real deadlines, extends BAT only once and respects rest",async t=>{
    const w=world(),{l,m,i}=game();
    Object.assign(l,{channelId:w.channel.id,teamAName:"One",teamBName:"Two",started:true});
    store.lobbies.set(l.channelId,l);
    t.after(()=>{flow.clearTimers(l);store.lobbies.delete(l.channelId);});
    i.unavailable={b2:true,b3:true};
    i.stats.b0.ballsBowled=6;
    i.blocked=true;
    m.backup={misses:6};
    await flow.restore(l);
    assert.equal(i.caps.b0,6);
    await until(()=>m.ball);
    assert.equal(i.caps.b0,12);
    assert.equal(i.bowler,"b0");
    assert.equal(rules.remaining(i,"b0"),6);
    assert.ok(i.extended);
    i.previousGroup=["b0"];
    assert.deepEqual(engine.bowlerOptions(i),[]);
});
test("a player taken off can still receive the match award and keep a scorecard row",async()=>{
    const {l,m,i}=game(),views=require("../utils/views");
    l.teamAName="North";l.teamBName="South";
    i.stats.a0.runs=i.score=51;
    i.stats.a0.balls=15;
    assert.equal(subs.replace(l,"A","a0",{id:"reserve",name:"Reserve"}),null);
    m.result={winner:"A",text:"North won"};
    const summary=views.summarise(l);
    assert.equal(summary.potm.id,"a0");
    const result=await views.resultCard(l,summary,{images:false});
    assert.match(result.content,/a0/);
    assert.ok(i.batted.includes("a0"));
    assert.ok(i.batted.includes("reserve"));
});
test("T20 gives four specialists and two all-rounders all twenty overs without forcing BAT",()=>{
    const team=["bat","bat","bat","bat","wk","alr","alr","bowl","bowl","bowl","bowl"].map((role,id)=>({role,id}));
    const caps=rules.quotas(team,20);
    assert.deepEqual(Object.values(caps),[6,6,6,6,0,12,12,24,24,24,24]);
    assert.equal(Object.values(caps).slice(5).reduce((a,b)=>a+b),120);
});
test("acting leadership requires both leaders absent and an active majority",async t=>{
    const w=world(),{l,m}=game();
    Object.assign(l,{channelId:w.channel.id,started:true,teamAName:"North",teamBName:"South"});
    store.lobbies.set(l.channelId,l);
    t.after(()=>{flow.clearTimers(l);store.lobbies.delete(l.channelId);});
    await w.say("a0","-vc 2");
    assert.equal(l.vice.A,"a1");
    m.absent={a0:true};
    await w.say("a2","-acting 3");
    assert.equal(l.captainA,"a0");
    m.absent.a1=true;
    await w.say("a2","-acting 3");
    assert.equal(l.captainA,"a0");
    await w.say("a3","-acting 3");
    assert.equal(l.captainA,"a2");
    await w.say("a0","-ready");
    assert.ok(!m.absent.a0);
});
