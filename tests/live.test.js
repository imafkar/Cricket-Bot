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
const { size } = require("./image-size");
const avatars = require("../utils/avatars");

const snapshot = (w,l) => w.channel.live.get(l.cardId);
const text = (w,l) => JSON.stringify(snapshot(w,l)?.embeds);
const labels = card => card.components.flatMap(r=>r.components.map(c=>c.custom_id));
const pack = over.marks.map((m,i)=>({name:over.emojiName(m),id:"11223344556677880"+i}));
db.open(":memory:");
test.afterEach(async()=>{
    over.useEmojis([]);
    avatars.clear();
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
test("uneven teams cannot toss or start, including after a completed toss",async()=>{
    const {w,l}=await ready();
    assert.equal(store.switchSide(l,"10"),false);
    await w.say("90","-j");
    assert.equal(store.readiness(l).teams,false);
    assert.match(engine.createMatch(l,"A").error,/equal/);
    await w.say("10","-toss");
    assert.ok(!l.toss);
    assert.match(w.channel.text(),/Teams must be equal/);
    await w.say("10","-fill");
    assert.deepEqual([l.teamA.length,l.teamB.length],[5,5]);
    l.toss={winner:"A",decision:"BAT",stage:"DONE"};
    await w.say("90","-leave");
    assert.equal(store.readiness(l).all,false);
    await w.press("10","lb:start");
    assert.ok(!l.started);
    await w.say("90","-j");
    assert.equal(store.readiness(l).all,true);
    await w.start("10");
    assert.ok(l.started);
});
test("only equal classic sides of four to eleven can play",()=>{
    for(let a=1;a<=11;a++) for(let b=1;b<=11;b++){
        const l={teamA:Array(a),teamB:Array(b),overs:2,toss:{decision:"BAT"}};
        assert.equal(store.readiness(l).all,a===b && a>=4);
        assert.equal(store.readiness({...l,mode:"duel"}).all,a===1 && b===1);
    }
});
async function start() {
    const {w,l}=await ready();
    l.toss={winner:"A",decision:"BAT",stage:"DONE"};
    await w.start("10");
    const id=l.match.choice.id;
    await w.press(l.captainA,"ch:"+id+":openers:auto");
    await w.press(l.captainB,"ch:"+id+":bowler",{values:["auto"]});
    await until(()=>l.match.ball && l.cardId);
    return {w,l,inn:engine.cur(l.match)};
}
test("restored players use usernames and named bots keep their names",()=>{
    const lobby={channelId:"names",teamA:[{name:"Nick",username:"alex_01"}],
        teamB:[{name:"Ayaan Khan",username:"Bot 1",isBot:true}],outgoing:{1:{name:"Old",username:"sky"}},
        match:{offers:{A:{to:{name:"New",username:"river"}}}}};
    store.registerSaved(lobby);
    assert.equal(lobby.teamA[0].name,"alex_01");
    assert.equal(lobby.teamB[0].name,"Ayaan Khan");
    assert.equal(lobby.outgoing[1].name,"sky");
    assert.equal(lobby.match.offers.A.to.name,"river");
});
test("lobby edits replace the roster and recover from a refused attachment",async()=>{
    const w=world();
    await w.say("10","-c",{name:"Server nickname"});
    const lobby=w.lobby(), id=lobby.messageId;
    const card=()=>w.channel.live.get(id);
    assert.equal(card().files[0].name,"lobby.webp");
    assert.match(card().files[0].description,/user10 BAT captain/);
    assert.doesNotMatch(card().files[0].description,/Server nickname/);
    await w.press("20","lb:join");
    await until(()=>card().files[0].description.includes("user20"));
    await w.press("10","lb:fill");
    await until(()=>card().files[0].description.includes(" bot"));
    await w.press("20","lb:switch");
    await until(()=>card().files[0].description.split("Team B")[0].includes("user20"));
    const edit=w.channel.messages.edit;
    w.channel.messages.edit=async(mid,p)=>{
        if(p.files?.length) throw Object.assign(Error("no files"),{code:50013});
        return edit(mid,p);
    };
    await w.press("10","lb:overs",{values:["5"]});
    await until(()=>card().files.length===0);
    assert.deepEqual(card().attachments,[]);
    assert.match(card().embeds[0].fields.at(-1).value,/Overs \*\*5/);
    assert.equal(lobby.messageId,id);
    assert.deepEqual(w.channel.problems,[]);
});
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
test("a sixth-ball wicket leaves both cards in chat and opens a clean over",async()=>{
    const {w,l,inn}=await start();
    const bowler=l.teamB.find(p=>p.id===inn.bowler);
    for (const bat of [2,4,0,6,2]) engine.applyBall(l,l.match,{bat,bowl:5});
    const batter=l.teamA.find(p=>p.id===inn.striker);
    batter.role="bowl";
    await w.pick(batter.id,2);
    await w.pick(bowler.id,2);
    await until(()=>l.match.choice && snapshot(w,l)?.components?.[0]?.components[0]?.custom_id.startsWith("ch:"));
    assert.deepEqual(new Set(w.channel.last().allowedMentions.users),new Set([l.captainA,l.captainB]));
    await w.say(l.captainA,"-next <@"+l.match.choice.tasks.find(t=>t.kind==="batter").options[0]+">");
    await flow.showCard(l);
    assert.deepEqual(snapshot(w,l).allowedMentions.users,[]);
    assert.equal(snapshot(w,l).content,"<@"+l.captainB+">");
    const messages=[...w.channel.live.values()];
    const recaps=messages.filter(m=>m.files?.[0]?.name==="over.webp");
    assert.equal(recaps.length,1);
    assert.ok(messages.some(m=>m.files?.[0]?.name==="wicket.webp"));
    const recap=recaps[0];
    assert.equal(recap.components?.length || 0,0);
    assert.ok(recap.files[0].description.includes(bowler.name+" 1-14"));
    assert.ok(recap.files[0].description.includes(batter.name+" 14 off 6"));
    assert.match(recap.files[0].description,/last over: 2 4 0 6 2 W/);
    assert.doesNotMatch(snapshot(w,l).files[0].description,/last over/i);
    assert.notEqual(l.cardId,recap.id);
});
test("an ordinary over change pings only the bowling captain, including on text fallback",async()=>{
    const {w,l,inn}=await start();
    await flow.showCard(l);
    for(let i=0;i<5;i++) engine.applyBall(l,l.match,{bat:2,bowl:5});
    const send=w.channel.send.bind(w.channel);
    let rejected=false;
    w.channel.send=async payload=>{
        if(payload.files?.[0]?.name==="live.webp"){
            rejected=true;
            throw Object.assign(Error("no attach"),{code:50013});
        }
        return send(payload);
    };
    await w.pick(inn.striker,2);
    await w.pick(inn.bowler,5);
    await until(()=>snapshot(w,l)?.components?.[0]?.components[0]?.custom_id.startsWith("ch:") && l.match.choice);
    assert.ok(rejected);
    assert.equal(snapshot(w,l).content,"<@"+l.captainB+">");
    // Check the original ping. A silent deadline correction can already have edited the card.
    assert.deepEqual(w.channel.all.find(m=>m.id===l.cardId).allowedMentions.users,[l.captainB]);
    const chosen=l.match.choice.tasks[0].options.at(-1);
    await w.say(l.captainB,"-next <@"+chosen+">");
    assert.equal(inn.bowler,chosen);
    assert.ok(!l.match.choice);
    const confirmation=w.channel.all.find(m=>m.content?.includes("will bowl this over"));
    assert.deepEqual(confirmation.allowedMentions,{parse:[]});
});
test("returning strikers get a new ping without pinging the unchanged bowler",async()=>{
    const {w,l,inn}=await start();
    const {striker,nonStriker}=inn;
    await flow.showCard(l);
    const old=l.cardId;
    for (const id of [nonStriker,striker]) {
        engine.applyBall(l,l.match,{bat:1,bowl:2});
        await flow.showCard(l);
        assert.equal(inn.striker,id);
        assert.deepEqual(w.channel.last().allowedMentions.users,[id]);
        const posted=l.cardId;
        assert.notEqual(posted,old);
        const edits=w.channel.edits;
        await flow.showCard(l);
        assert.equal(l.cardId,posted);
        assert.equal(w.channel.edits,edits,"identical card requires no edit");
        assert.equal(w.channel.last().id,posted);
    }
});

test("cap and command share ready-up pings and preserve the actual turn ping",async()=>{
    const {w,l,inn}=await start();
    const [first,second]=engine.availableBatters(inn);
    const bowler=engine.availableBowlers(inn)[0];
    const pick=(captain,kind,id)=>w.press(captain,"np:"+kind,{values:[id]});
    const alerts=()=>w.channel.all.filter(m=>m.content?.includes("Get ready!"));
    await Promise.all([pick(l.captainA,"bat",first),pick(l.captainA,"bat",first)]);
    await w.say(l.captainA,"-next <@"+first+">");
    assert.equal(alerts().length,1);
    assert.match(alerts()[0].content,/batting next/);
    await pick(l.captainB,"bowl",bowler);
    await pick(l.captainB,"bowl",bowler);
    assert.match(alerts()[1].content,/bowling the next over/);
    await w.say(l.captainA,"-np <@"+second+">");
    await pick(l.captainA,"bat",second);
    assert.deepEqual(alerts().map(m=>m.allowedMentions),[first,bowler,second].map(id=>({parse:[],users:[id]})));
    const before=w.channel.all.length;
    await w.pick(inn.striker,2);
    await w.pick(inn.bowler,2);
    await until(()=>l.match.ball?.phase==="CATCH");
    await w.pick(inn.striker,1);
    await w.pick(l.match.ball.fielderId,1);
    await until(()=>inn.balls===1);
    const turns=()=>w.channel.all.slice(before).filter(m=>m.allowedMentions?.users?.includes(second));
    await until(()=>turns().length);
    assert.equal(inn.striker,second);
    assert.deepEqual(turns().map(m=>m.allowedMentions.users),[[second]]);
    assert.equal(alerts().length,3);
});

test("both captains can use -next in advance and skip the sixth-ball wicket menus",async()=>{
    const {w,l,inn}=await start();
    const nextBat=engine.availableBatters(inn).at(-1);
    const nextBowl=engine.availableBowlers(inn).at(-1);
    await w.say(nextBat,"-next <@"+nextBat+">");
    assert.equal(inn.nextBatter,null);
    await w.say(l.captainA,"-next <@"+nextBat+">");
    await w.say(l.captainB,"-next <@"+nextBowl+">");
    assert.equal(inn.nextBatter,nextBat);
    assert.equal(inn.nextBowler,nextBowl);
    for(let i=0;i<5;i++) engine.applyBall(l,l.match,{bat:2,bowl:5});
    l.teamA.find(p=>p.id===inn.striker).role="bowl";
    await w.pick(inn.striker,2);
    await w.pick(inn.bowler,2);
    await until(()=>l.match.nextAt);
    assert.equal(inn.nonStriker,nextBat);
    assert.equal(inn.bowler,nextBowl);
    assert.equal(inn.nextBatter,null);
    assert.equal(inn.nextBowler,null);
    assert.ok(!l.match.choice);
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
    const recap=normal(views.overCard(l,inn.lastOver,[inn.striker,inn.nonStriker]));
    check(recap);
    assert.equal(recap.files[0].name,"over.webp");
    assert.match(recap.files[0].description,/last over: 1 2 4 0 6 3/);
    const card=normal(views.matchCard(l));
    check(card);
    assert.equal(card.files.length,1);
    assert.equal(card.files[0].name,"live.webp");
    assert.doesNotMatch(card.files[0].description,/last over/i);
    assert.deepEqual(card.attachments,[]);
    const img=card.files[0].attachment;
    assert.equal(size(img)[0],880);
    assert.equal(img,normal(views.matchCard(l)).files[0].attachment,"an unchanged board reuses its image");
    assert.match(card.files[0].description,/Run rate 16\.0/);
    inn.played = {bat:3,bowl:1,tag:null};
    assert.equal(normal(views.matchCard(l)).files[0].attachment,img,"picks are not part of the displayed score");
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
    assert.match(text(w,l),/✅ \*\*user10.*⏳ \*\*user80/);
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
    assert.ok([...w.channel.live.values()].some(m=>m.files?.[0]?.name==="wicket.webp"));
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
    const file={name:"live.webp",id:"9000",url:"https://example.org/live.webp"};
    w.channel.send=async p=>({...await send(p),attachments:[file]});
    const message=await discord.liveCard(l,null,payload,cache,fallback);
    // Change the pick indicator while retaining exactly the same strip.
    l.match.ball.bat=2;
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
    await until(()=>g.l.match.status==="DONE" && g.w.channel.all.some(m=>m.files?.[0]?.name==="result.webp"));
    assert.equal(g.l.match.nextAt,null);
    assert.equal(g.w.lobby(),undefined);
});

test("only keeper catches show (wk) in the dismissal and wicket card",async()=>{
    const {l,inn}=await start();
    flow.clearTimers(l);
    const fielder=l.teamB.find(p=>p.id!==inn.bowler);
    const batterId=inn.striker, bowlerId=inn.bowler;
    const card=()=>normal(views.wicketCard(l,inn,{batterId,bowlerId,fielderId:fielder.id,score:0,wicket:1}));
    fielder.role="bat";
    const regular=card();
    assert.doesNotMatch(regular.files[0].description,/\(wk\)/);
    fielder.role="wk";
    const keeper=card();
    assert.ok(keeper.files[0].description.includes(fielder.name+" (wk)"));
    assert.notDeepEqual(keeper.files[0].attachment,regular.files[0].attachment);
    engine.applyBall(l,l.match,{bat:4,bowl:4,catchResult:{caught:true,fielderId:fielder.id}});
    assert.ok(inn.stats[batterId].dismissal.includes(fielder.name+" (wk) b "));
});

test("wicket portraits survive worker transfer and fall back to the crest",async t=>{
    const graphics=require("../utils/graphics");
    const avatar=require("./sample-avatar")();
    const facts={name:"Maximilian Alexander Williamson",side:"B",code:"NTH",runs:102,balls:62,
        catchCredit:{fielder:"Christopher James Richardson",keeper:true,bowler:"Nathaniel Benjamin Thompson"}};
    const crest=render.wicketImage(facts);
    const photo=await render.wicketImage(facts,avatar);
    assert.notDeepEqual(photo,crest);
    assert.deepEqual(await render.wicketImage(facts,Buffer.from("invalid")),crest);
    const bot={...facts,isBot:true};
    assert.deepEqual(await render.wicketImage(bot,avatar),render.wicketImage(bot));
    await graphics.start(1);
    t.after(()=>graphics.stop());
    assert.deepEqual(await graphics.draw("wicketImage",[facts,avatar]),photo);
});
test("every kind of wicket has its own attached image, and no message links to Tenor",async t=>{
    const {w,l,inn}=await start();
    const kinds={Caught:{fielderId:l.teamB[1].id,bowlerId:inn.bowler,how:/Caught by/},Bowled:{fielderId:null,bowlerId:inn.bowler,how:/Bowled by/},Timed:{fielderId:null,bowlerId:null,how:/Timed out/}};
    for (const k of Object.values(kinds)) {
        const card=views.wicketCard(l,inn,{batterId:inn.striker,score:18,wicket:1,...k});
        const p=normal(card);
        check(p);
        assert.equal(p.embeds[0].image.url,"attachment://wicket.webp");
        assert.ok(p.files[0].attachment.length>5000);
        assert.match(p.files[0].description,k.how);
        assert.match(JSON.stringify(normal(card.fallback)),k.how);
        if (k.fielderId) {
            const credit = "Bowled by " + l.teamB.find(player => player.id === k.bowlerId).name;
            assert.ok(p.files[0].description.includes(credit));
            assert.ok(normal(card.fallback).embeds[0].description.includes(credit));
        }
    }
    // A real wicket, from the buttons to the channel
    const dismissed=inn.striker, avatar=require("./sample-avatar")();
    t.mock.method(discord.getClient().users,"fetch",async id=>({displayAvatarURL:()=>"https://cdn.discordapp.com/avatars/"+id+"/test.png"}));
    const get=t.mock.method(globalThis,"fetch",async()=>new Response(avatar));
    const renderSpy=t.mock.method(render,"wicketImage");
    await w.pick(inn.striker,4); await w.pick(inn.bowler,4);
    await until(()=>l.match.ball?.phase==="CATCH");
    const before=normal(views.matchCard(l));
    assert.match(before.embeds[0].description,/Catch! Pick 1 to 3/);
    await w.pick(inn.striker,2); await w.pick(l.match.ball.fielderId,2);
    await until(()=>w.channel.all.some(m=>m.files?.[0]?.name==="wicket.webp"));
    await until(()=>l.match.choice && snapshot(w,l)?.components?.[0]?.components[0]?.custom_id.startsWith("ch:"));
    assert.deepEqual(w.channel.all.find(m=>m.id===l.cardId).allowedMentions.users,[l.captainA]);
    assert.equal(snapshot(w,l).content,"<@"+l.captainA+">");
    assert.equal(get.mock.calls[0].arguments[0],"https://cdn.discordapp.com/avatars/"+dismissed+"/test.png");
    assert.deepEqual(renderSpy.mock.calls[0].arguments[1],avatar);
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
    await until(()=>l.match.choice);
    assert.ok([...w.channel.live.values()].some(m=>m.embeds?.[0]?.title?.includes("OUT!")));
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

test("renderer unavailable uses a bundled wicket, text-only mode skips it",async t=>{
    const {l,inn}=await start();
    t.mock.method(render,"wicketImage",()=>null);
    const out=()=>views.wicketCard(l,inn,{batterId:inn.striker,score:9,wicket:1,bowlerId:inn.bowler});
    const card=out();
    assert.equal(card.embeds[0].data.thumbnail.url,"attachment://out.png");
    assert.ok(fs.existsSync(card.files[0].attachment));
    assert.equal(card.fallback.embeds[0].data.thumbnail,undefined);
    const old=process.env.CRICKET_TEXT_ONLY;
    try {
        process.env.CRICKET_TEXT_ONLY="1";
        assert.equal(out().files,undefined);
    } finally {
        if(old===undefined) delete process.env.CRICKET_TEXT_ONLY;
        else process.env.CRICKET_TEXT_ONLY=old;
    }
});

test("profile renders the selected Discord avatar and survives broken images",async t=>{
    const {createCanvas,loadImage}=require("@napi-rs/canvas");
    const cv=createCanvas(128,128), g=cv.getContext("2d");
    g.fillStyle="#ff00ff";
    g.fillRect(0,0,128,128);
    const user={id:"200",name:"Alexander Maxwell Williamson",avatar:"https://cdn.discordapp.com/avatars/200/example.png"};
    const c={matches:1,wins:1,losses:0,ties:0,form:[{outcome:"W"}],ranked:1,badges:[],
        innings:1,balls:3,runs:12,outs:0,fifties:0,hundreds:0,ballsBowled:0,wickets:0,
        fives:0,maidens:0,catches:0,drops:0,streak:1,potm:0};
    const fetchMock=t.mock.method(globalThis,"fetch",async()=>new Response(cv.toBuffer("image/png")));
    const card=await views.statsCard(user,c);
    assert.equal(fetchMock.mock.calls[0].arguments[0],user.avatar);
    const profile=await loadImage(card.files[0].attachment);
    g.clearRect(0,0,128,128);
    assert.equal(profile.width,1200);
    assert.equal(profile.height,1980);
    g.drawImage(profile,-934,-308);
    assert.deepEqual([...g.getImageData(0,0,1,1).data],[255,0,255,255]);
    avatars.clear();
    fetchMock.mock.mockImplementation(async()=>new Response("broken"));
    const fallback=await views.statsCard(user,c);
    assert.ok(fallback.files[0].attachment.equals(await render.profileImage(user,c)));
});

test("award graphic handles avatars, mixed contributions and fielding alone",async()=>{
    const {createCanvas}=require("@napi-rs/canvas");
    const cv=createCanvas(100,80);
    cv.getContext("2d").fillRect(0,0,100,80);
    const avatar=cv.toBuffer("image/png");
    const summary={teams:{B:"Southern Stars"},players:{p:{name:"Maximilian Alexander Williamson",side:"B"}},
        innings:[],potm:{id:"p",stats:{catches:2}}};
    const fielding=await render.potmImage(summary);
    assert.deepEqual(await render.potmImage(summary,Buffer.from("invalid")),fielding);
    assert.notDeepEqual(await render.potmImage(summary,avatar),fielding);
    summary.potm.stats={runs:51,balls:20,ballsBowled:12,wickets:3,runsConceded:16,catches:1};
    const both=await render.potmImage(summary,avatar);
    assert.ok(size(both)[1]>size(fielding)[1]);
    summary.players.p.isBot=true;
    assert.deepEqual(await render.potmImage(summary,avatar),await render.potmImage(summary));
});
test("graphics abbreviate long names but keep short names and keeper credit",()=>{
    const live = name => render.liveImage({side:"A",team:"North",score:"120/1",overs:"12.3",of:20,
        rows:[{name,big:"42",small:"off 22"},{name:"Sam Walker",big:"1-21",small:"2.3 ov"}],
        over:{marks:[]}}, {});
    assert.deepEqual(live("Maximilian Alexander Williamson"),live("M A Williamson"));
    assert.deepEqual(live("Abhishek_Venkatesh_Official"),live("A Venkatesh"));
    assert.notDeepEqual(live("Sam Walker"),live("S Walker"));
    const caught = (fielder,bowler) => render.wicketImage({name:"Sam Walker",team:"North",side:"A",
        runs:59,balls:37,catchCredit:{fielder,bowler,keeper:true}});
    assert.deepEqual(caught("Christopher James Richardson","Nathaniel Benjamin Thompson"),
        caught("C J Richardson","N B Thompson"));
});

test("long player names cannot move or overwrite the live figures",async()=>{
    const {loadImage,createCanvas}=require("@napi-rs/canvas");
    async function figures(name){
        const buf=render.liveImage({side:"A",team:"North",label:"1ST INNINGS",score:"321/10",overs:"19.5",of:20,
            rows:[{tag:"BAT",on:true,name,big:"123",small:"off 100"},{tag:"BOWL",name,big:"10-123",small:"19.5 ov"}],
            over:{marks:["0","W","1","2","6"],title:"THIS OVER",total:"9 runs"}},{});
        const img=await loadImage(buf);
        const g=createCanvas(img.width,img.height).getContext("2d");
        g.drawImage(img,0,0);
        return [
            g.getImageData(680,68,187,160).data,
            g.getImageData(455,228,294,61).data
        ];
    }
    assert.deepEqual(await figures("A"),await figures("Maximilian_Williamson_The_Third"));
});
