const test = require("node:test");
const assert = require("node:assert/strict");
const { world, normal, check, until } = require("./fake-discord");
const db = require("../database/db");
const engine = require("../systems/engine");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const setup = require("../systems/setup");
const discord = require("../systems/discord");
const over = require("../utils/over");
const views = require("../utils/views");
const render = require("../utils/render");
const fs = require("node:fs");
const path = require("node:path");

const snapshot = (w,l) => w.channel.live.get(l.cardId);
const text = (w,l) => JSON.stringify(snapshot(w,l)?.embeds);
const labels = card => card.components.flatMap(r=>r.components.map(c=>c.custom_id));
const pack = over.marks.map((m,i)=>({name:over.emojiName(m),id:"11223344556677880"+i}));
db.open(":memory:");
test.afterEach(async()=>{
    over.useEmojis([]);
    for (const lobby of [...store.lobbies.values()]) await setup.close(lobby);
});
test.after(()=>db.close());

async function ready() {
    const w=world();
    await w.say("10","-c");
    for (const id of ["20","30","40","50","60","70","80"]) await w.say(id,"-j");
    await w.say("10","-so 2");
    const l=w.lobby();
    return {w,l};
}
async function start() {
    const {w,l}=await ready();
    l.toss={winner:"A",decision:"BAT",stage:"DONE"};
    await w.say("10","-start");
    const id=l.match.choice.id;
    await w.press(l.captainA,"ch:"+id+":openers:auto");
    await w.press(l.captainB,"ch:"+id+":bowler",{values:["auto"]});
    await until(()=>l.match.ball && l.cardId);
    return {w,l,inn:engine.cur(l.match)};
}
test("both captains can initiate the toss by command or button without host powers",async()=>{
    for (const [id,command] of [["30",true],["20",false]]) {
        const {w,l}=await ready();
        await w.say("10","-cc 2");
        assert.equal(l.captainA,"30");
        assert.equal(l.captainB,"20");
        assert.notEqual(l.hostId,id);
        const stranger=await w.press("40","lb:toss");
        assert.match(stranger.replies[0].content,/captain/);
        assert.equal(l.toss,null);
        if (command) await w.say(id,"-toss");
        else await w.press(id,"lb:toss");
        const toss=l.toss;
        assert.equal(toss.stage,"CALL");
        await w.press("10","lb:toss");
        assert.equal(l.toss,toss);
        const wrong=await w.press("10","ts:TAILS");
        assert.match(wrong.replies[0].content,/captain/);
        await w.press(l["captain"+toss.callerTeam],"ts:HEADS");
        assert.equal(toss.stage,"DECIDE");
        const loser=toss.winner==="A"?"B":"A";
        await w.press(l["captain"+loser],"ts:BAT");
        assert.equal(toss.decision,null);
        await w.press(l["captain"+toss.winner],"ts:BOWL");
        assert.equal(toss.decision,"BOWL");
        await w.press(id,"lb:start");
        assert.equal(l.started,false);
        await setup.close(l);
    }
});
test("an over shows one to six outcomes, then resets on the next delivery",async()=>{
    const {w,l,inn}=await start();
    flow.clearTimers(l);
    assert.equal(over.current(inn),null);
    for (const n of [1,2,4,0,6,3]) engine.applyBall(l,l.match,{bat:n,bowl:5});
    const row=over.current(inn);
    assert.deepEqual(row.balls,["1","2","4","0","6","3"]);
    assert.equal(row.title,"Last over");
    assert.equal(row.total,"16 runs");
    const card=normal(views.matchCard(l));
    check(card);
    assert.equal(card.files.length,1);
    assert.equal(card.files[0].name,"live.png");
    assert.match(card.files[0].description,/last over: 1 2 4 0 6 3/);
    assert.deepEqual(card.attachments,[]);
    const img=card.files[0].attachment;
    assert.equal(img.readUInt32BE(16),800);
    assert.equal(img,normal(views.matchCard(l)).files[0].attachment,"an unchanged board reuses its image");
    engine.applyBall(l,l.match,{bat:2,bowl:3});
    assert.deepEqual(over.current(inn).balls,["2"]);
    assert.equal(over.current(inn).title,"This over");
    assert.notEqual(normal(views.matchCard(l)).files[0].attachment,img);
    assert.deepEqual(w.channel.problems,[]);
});
test("cricket balls have transparent corners and legible ink at inline size",async()=>{
    const {createCanvas,loadImage}=require("@napi-rs/canvas");
    const g=createCanvas(18,18).getContext("2d");
    assert.equal(new Set(Object.values(over.colours)).size,8);
    for(const m of over.marks) {
        const file=path.join(__dirname,"../assets/timeline",over.emojiName(m)+".png");
        for (const source of [file,render.emojiImage(m)]) {
            g.clearRect(0,0,18,18);
            g.drawImage(await loadImage(source),0,0,18,18);
            assert.equal(g.getImageData(1,1,1,1).data[3],0);
            const pixels=g.getImageData(3,3,12,12).data;
            const light=m==="W" || m==="0";
            const rgb=over.colours[m].slice(1).match(/../g).map(x=>parseInt(x,16));
            let ink=0,fill=0;
            for(let i=0;i<pixels.length;i+=4){
                if (light ? pixels[i+1]>230 : pixels[i+1]<55) ink++;
                if (rgb.every((v,k)=>Math.abs(v-pixels[i+k])<28)) fill++;
            }
            assert.ok(ink>=8 && fill>=25,"contrast for "+m);
        }
    }
});
test("all eight inline emoji are bundled and incomplete sets fall back cleanly",async()=>{
    const {l,inn}=await start();
    for(const m of over.marks) {
        const file=fs.readFileSync(path.join(__dirname,"../assets/timeline",over.emojiName(m)+".png"));
        assert.equal(file.readUInt32BE(16),128);
        assert.equal(file.readUInt32BE(20),128);
    }
    inn.over.marks=["W","1","2","4","6","3"];
    inn.over.runs=16;
    const oldPack=pack.map(e=>({...e,name:e.name.replace("mw_ball_","mw_")}));
    assert.equal(over.useEmojis(oldPack),false);
    assert.ok(over.useEmojis(pack));
    const p=normal(views.matchCard(l,false));
    check(p);
    assert.equal(p.files,undefined);
    assert.equal(p.embeds[0].description.match(/<:mw_/g).length,6);
    assert.match(p.embeds[0].description,/<:mw_ball_wicket:/);
    assert.equal(over.useEmojis(pack.slice(0,7)),false);
    assert.ok(views.matchCard(l).files[0].attachment.length>100);
    const plain=normal(views.matchCard(l,false));
    assert.match(plain.embeds[0].description,/🔴\*\*W/);
    assert.match(plain.embeds[0].description,/🟡\*\*6/);
    assert.equal(plain.files,undefined);
});
test("pick, countdown and opening are distinct, and stale clicks cannot play the next ball",async()=>{
    const {w,l,inn}=await start();
    const m=l.match, id=m.ball.id;
    const a=await w.pick(inn.striker,4);
    assert.match(a.replies[0].content,/waiting for the other pick/);
    await flow.showCard(l);
    assert.match(text(w,l),/✅ \*\*Player10.*⏳ \*\*Player80/);
    assert.equal(m.nextAt,null);
    await w.pick(inn.bowler,2);
    await until(()=>text(w,l)?.includes("Next ball in 3"));
    const cardId=l.cardId, deadline=m.nextAt;
    assert.equal(m.ball,null);
    assert.equal(flow.isWaitingFor(l,inn.striker),false);
    const keys=()=>snapshot(w,l).components.flatMap(r=>r.components).filter(c=>c.custom_id.startsWith("pk:"));
    assert.equal(keys().length,7,"the number buttons stay in place");
    assert.ok(keys().every(c=>c.disabled));
    assert.match(flow.submit(l,inn.striker,1).error,/next ball/);
    await until(()=>text(w,l).includes("Next ball in 2"));
    await until(()=>text(w,l).includes("Next ball in 1"));
    await until(()=>m.ball && text(w,l).includes("Pick a number"));
    assert.ok(Date.now()>=deadline);
    assert.equal(l.cardId,cardId);
    assert.equal(m.ball.id,id+1);
    assert.equal(keys().filter(c=>!c.disabled).length,7);
    await w.press(inn.striker,"pk:"+id+"B:6");
    assert.equal(m.ball.bat,null);
    assert.deepEqual(w.channel.problems,[]);
});
test("catch and captain selection finish before the countdown, restart retains its deadline",async()=>{
    const {w,l,inn}=await start();
    await w.pick(inn.striker,4);
    await w.pick(inn.bowler,4);
    await until(()=>l.match.ball?.phase==="CATCH");
    assert.equal(l.match.nextAt,null);
    assert.equal(inn.balls,0);
    await w.pick(inn.striker,2);
    await w.pick(l.match.ball.fielderId,2);
    await until(()=>l.match.choice);
    assert.equal(inn.balls,1);
    assert.equal(inn.wickets,1);
    assert.equal(l.match.nextAt,null);
    await w.press(l.captainA,"ch:"+l.match.choice.id+":batter",{values:["auto"]});
    await until(()=>l.match.nextAt);
    assert.deepEqual(over.current(inn).balls,["W"]);
    flow.clearTimers(l);
    const saved=db.loadLobbies().find(r=>r.channelId===l.channelId);
    assert.equal(saved.match.nextAt,l.match.nextAt);
    store.lobbies.set(saved.channelId,saved);
    await setup.restore(saved);
    assert.equal(saved.match.ball,null);
    await until(()=>saved.match.ball);
    assert.equal(saved.match.nextAt,null);
    assert.equal(engine.cur(saved.match).balls,1);
});
test("timer edits reuse the existing image, and upload refusals still allow picks",async()=>{
    const {w,l,inn}=await start();
    inn.over.marks=["4"]; inn.over.runs=4;
    const fallback=()=>views.matchCard(l,false);
    const payload=views.matchCard(l), cache={};
    const send=w.channel.send.bind(w.channel);
    const file={name:"live.png",id:"9000",url:"https://example.org/live.png"};
    w.channel.send=async p=>({...await send(p),attachments:[file]});
    const message=await discord.liveCard(l,null,payload,cache,fallback);
    const updated=await discord.liveCard(l,message.id,views.matchCard(l),cache,fallback);
    assert.deepEqual(updated.files,[]);
    assert.deepEqual(updated.attachments,[{id:"9000"}]);
    assert.equal(updated.embeds[0].image.url,file.url);
    w.channel.send=async p=>{
        if(p.files?.length) throw Object.assign(Error("Missing attachment permissions"),{code:50013});
        return send(p);
    };
    const plain=await discord.liveCard(l,null,payload,cache,fallback);
    assert.equal(plain.files,undefined);
    assert.match(plain.embeds[0].description,/🔵/);
    assert.ok(labels(plain).some(x=>x.startsWith("pk:")));
});
test("closing during the countdown prevents a late turn and a final ball has no countdown",async()=>{
    const {w,l,inn}=await start();
    await w.pick(inn.striker,2); await w.pick(inn.bowler,3);
    await until(()=>l.match.nextAt);
    await setup.close(l);
    assert.equal(l.match.status,"CANCELLED");
    const g=await start();
    g.inn.number=2;
    g.l.match.challenge=true;
    g.l.match.target=1;
    await g.w.pick(g.inn.striker,1);
    await g.w.pick(g.inn.bowler,2);
    await until(()=>g.l.match.status==="DONE" && g.w.channel.all.some(m=>m.files?.[0]?.name==="result.png"));
    assert.equal(g.l.match.nextAt,null);
    assert.equal(g.w.lobby(),undefined);
});

test("every kind of wicket has its own attached image, and no message links to Tenor",async()=>{
    const {w,l,inn}=await start();
    const kinds={Caught:{fielderId:l.teamB[1].id,bowlerId:inn.bowler,how:/Caught by/},Bowled:{fielderId:null,bowlerId:inn.bowler,how:/Bowled by/},Timed:{fielderId:null,bowlerId:null,how:/Timed out/}};
    for (const k of Object.values(kinds)) {
        const card=views.wicketCard(l,inn,{batterId:inn.striker,score:18,wicket:1,...k});
        const p=normal(card);
        check(p);
        assert.equal(p.embeds[0].image.url,"attachment://wicket.png");
        assert.ok(p.files[0].attachment.length>5000);
        assert.match(p.files[0].description,k.how);
        assert.match(JSON.stringify(normal(card.fallback)),k.how);
    }
    // A real wicket, from the buttons to the channel
    await w.pick(inn.striker,4); await w.pick(inn.bowler,4);
    await until(()=>l.match.ball?.phase==="CATCH");
    const before=normal(views.matchCard(l));
    assert.match(before.embeds[0].description,/Catch! Pick 1, 2 or 3/);
    await w.pick(inn.striker,2); await w.pick(l.match.ball.fielderId,2);
    await until(()=>w.channel.all.some(m=>m.files?.[0]?.name==="wicket.png"));
    assert.doesNotMatch(w.channel.text(),/tenor/i);
});
test("a wicket still posts when the channel refuses images",async()=>{
    const {w,l,inn}=await start();
    const send=w.channel.send.bind(w.channel);
    w.channel.send=async p=>{ if(p.files?.length) throw Object.assign(Error("no attach"),{code:50013}); return send(p); };
    await w.pick(inn.striker,4); await w.pick(inn.bowler,4);
    await until(()=>l.match.ball?.phase==="CATCH");
    await w.pick(inn.striker,2); await w.pick(l.match.ball.fielderId,2);
    await until(()=>/OUT!/.test(w.channel.text()));
});
test("no commentary, 4s, 6s or points anywhere players look",async()=>{
    const {w,l,inn}=await start();
    await w.pick(inn.striker,6); await w.pick(inn.bowler,1);
    await until(()=>l.match.nextAt);
    assert.deepEqual(inn.played,{bat:6,bowl:1,tag:null});
    for (const cmd of ["-sb","-stats","-help","-records","-lb","-analysis"]) await w.say("10",cmd);
    const summary=views.summarise(l);
    const shown=[w.channel.text(),...["1","stats","sum"].map(p=>JSON.stringify(normal(views.scorecard(summary,p,"live",false)))),JSON.stringify(normal(views.matchCard(l,false)))].join(" ");
    assert.doesNotMatch(shown,/\b4s\b|\b6s\b|sixes|fours|\bpoints\b|\bpts\b|stands|rope|Last ball/i);
});
