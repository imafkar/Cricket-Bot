const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const signature = require("../utils/signature");
const {normal,check,world} = require("./fake-discord");
const views = require("../utils/views");
const engine = require("../systems/engine");
const setup = require("../systems/setup");
const db = require("../database/db");
const {helpCard} = require("../commands/help");
const pack = signature.keys.map((key,i)=>({name:signature.emojiName(key),id:"1122334455667788"+(10+i)}));
test.before(()=>db.open(":memory:"));
test.afterEach(()=>signature.useEmojis([]));
test.after(()=>db.close());

test("application setup adds only missing icons and can safely run again",async()=>{
    const existing=pack.slice(0,4);
    const created=[];
    const manager={create:async({attachment,name})=>{
        const png=fs.readFileSync(attachment);
        assert.equal(png.readUInt32BE(16),128);
        assert.equal(png.readUInt32BE(20),128);
        assert.ok(png.length<256*1024);
        const e=pack.find(x=>x.name===name);
        created.push(e);
        return e;
    }};
    await signature.install(manager,existing);
    assert.deepEqual(created,pack.slice(4));
    await signature.install(manager,[...existing,...created]);
    assert.equal(created.length,pack.length-4);
    assert.equal(signature.icon("0").id,pack[0].id);
});

test("incomplete or denied uploads leave all seven number labels playable",async()=>{
    await assert.rejects(signature.install({create:async()=>{throw Error("denied")}},pack.slice(1)),/denied/);
    for (let n=0;n<=6;n++){
        const b=views.button("pk:4B:"+n,String(n)).toJSON();
        assert.equal(b.label,String(n));
        assert.equal(b.emoji,undefined);
    }
    assert.ok(signature.icon("heads"));
    signature.useEmojis([]);
    assert.equal(views.button("lb:join","Join",3,{emoji:"🏏"}).toJSON().emoji.name,"🏏");
});

test("mobile lobby, coin faces, live keypad, catches, help and scorecard use the installed icons",async t=>{
    const w=world();
    await w.say("1","-c");
    const l=w.lobby();
    t.after(()=>setup.close(l));
    await w.say("2","-j");
    await w.say("1","-so 2");
    await w.say("1","-fill 4");
    const rows=payload=>{
        const card=normal(payload);
        check(card);
        return card.components.map(r=>r.components.map(b=>b.emoji?.name?.replace(/^mw05_/,"")||b.label));
    };
    const plain=normal(views.lobbyCard(l,false));
    signature.useEmojis(pack);
    assert.deepEqual(rows(views.lobbyCard(l,false)),[
        ["join","switch","leave","jersey"],["cap","settings","heads"]
    ]);
    const buttons=normal(views.lobbyCard(l,false)).components.flatMap(r=>r.components);
    assert.deepEqual(buttons.map(b=>b.label),[undefined,undefined,undefined,undefined,undefined,undefined,"Toss"]);
    assert.deepEqual(buttons.map(b=>b.style),[3,2,4,1,2,2,1]);
    assert.deepEqual(plain.components[0].components.map(b=>b.label),["Join","Switch","Leave","Role"]);
    const ids=c=>normal(c).components.flatMap(r=>r.components.map(b=>b.custom_id));
    assert.deepEqual(ids(views.lobbyCard(l,false)),ids(plain));
    l.toss={stage:"CALL",uid:"123",callerTeam:"A"};
    const call=views.tossCard(l);
    assert.deepEqual(rows(call),[["heads","tails"]]);
    assert.ok(fs.existsSync(call.files[0].attachment));
    assert.equal(views.tossCard(l,false).files.length,0);
    Object.assign(l.toss,{stage:"DECIDE",call:"HEADS",result:"HEADS",winner:"A"});
    assert.deepEqual(rows(views.tossCard(l)),[["willow","bowl"]]);
    Object.assign(l.toss,{stage:"DONE",decision:"BAT"});
    assert.deepEqual(rows(views.lobbyCard(l,false))[1],["cap","settings","start"]);
    l.match=engine.createMatch(l,"A").match;
    l.match.ball={phase:"BALL",id:1,bat:null,bowl:null,deadline:Date.now()+30000};
    const card=views.matchCard(l,false);
    assert.deepEqual(rows(card),[["0","cap","score","scout"],["1","2","3"],["4","5","6"]]);
    assert.equal(normal(card).components[0].components[1].label,undefined);
    assert.deepEqual(["bat","wk","alr","bowl"].map(k=>signature.role(k).emoji.name),
        ["mw05_willow","mw05_gloves","mw05_alr","mw05_bowl"]);
    assert.ok(ids(card)[0].startsWith("pk:1B:0~"));
    assert.equal(normal(card).components[1].components[0].style,2);
    assert.deepEqual(rows(views.scorecard(views.summarise(l),"1","live",false)),[["willow"],["bowl"],["stats","score"]]);
    Object.assign(l.match.ball,{phase:"CATCH",options:2,fielderId:"2",cBat:null,cField:null});
    assert.deepEqual(rows(views.matchCard(l,false)),[["1","2"],["cap","score","gloves"]]);
    const help=normal(helpCard("match"));
    check(help);
    assert.ok(help.components[0].components[0].options.every(o=>o.emoji?.id));
});

test("Scout privately shows everyone both players’ completed picks this innings",async t=>{
    const w=world();
    await w.say("1","-c");
    const l=w.lobby();
    t.after(()=>setup.close(l));
    for(let id=2;id<=8;id++)await w.say(String(id),"-j");
    l.overs=5;
    const m=l.match=engine.createMatch(l,"A").match;
    const inn=engine.cur(m),bowler=inn.bowler,first=inn.striker;
    const open=async id=>(await w.press(id,"mt:scout")).replies[0];
    const turn=()=>{m.ball={id:10,phase:"BALL",bat:6,bowl:5,deadline:Date.now()+30000};};
    turn();
    const empty=await open(first);
    assert.equal(empty.embeds.length,2);
    for(const card of empty.embeds) assert.match(card.description,/No completed/);
    assert.equal(empty.files,undefined);
    assert.deepEqual((await open(inn.nonStriker)).embeds,empty.embeds);
    m.ball=null;
    engine.applyBall(l,m,{bat:4,bowl:4,catchResult:{caught:true,fielderId:bowler}});
    engine.applyBall(l,m,{bat:6,bowl:6,catchResult:{caught:false,fielderId:bowler}});
    engine.applyBall(l,m,{bat:2,bowl:3});
    turn();
    const deadline=m.ball.deadline;
    const plain=(await open(inn.striker)).embeds[1];
    assert.match(plain.title,/Bowler/);
    assert.ok(plain.description.includes("**Last 3 picks**\n`4` `6` `3`\n"));
    assert.doesNotMatch(plain.description,/→|↓|Caught|Most used/);
    signature.useEmojis(pack);
    const [batter,report]=(await open(inn.striker)).embeds;
    assert.match(report.description,/<:mw05_4:/);
    assert.doesNotMatch(report.description,/mw05_5/);
    for(const id of ["999", first, inn.nonStriker, bowler])
        assert.deepEqual((await open(id)).embeds,[batter,report]);
    assert.match(batter.title,/Batter/);
    assert.match(batter.description,/mw05_2/);
    assert.doesNotMatch(batter.description,/mw05_6/);
    assert.equal(m.ball.deadline,deadline);
    m.ball.phase="CATCH";
    assert.match((await open(bowler)).content,/live delivery/);
    m.ball=null;
    for(let n=0;n<3;n++)engine.applyBall(l,m,{bat:2,bowl:1});
    for(let n=0;n<6;n++)engine.applyBall(l,m,{bat:2,bowl:3});
    inn.bowler=bowler;
    engine.applyBall(l,m,{bat:2,bowl:1});
    assert.equal(m.scout[bowler].length,6);
    turn();
    const recent=(await open(inn.striker)).embeds[1].description;
    assert.doesNotMatch(recent.split("**Wickets taken on**")[0],/Caught|mw05_4/);
    assert.match(recent,/Wickets taken on\*\*\n<:mw05_4:/);
    const timeline=recent.split("**Last 6 picks**\n")[1].split("\n")[0];
    assert.equal(timeline.split(" ").length,6);
    assert.doesNotMatch(timeline,/→|↓/);
    engine.advance(l,m);
    assert.equal(m.scout,undefined);
});
