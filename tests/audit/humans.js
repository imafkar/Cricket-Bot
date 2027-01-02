// Run in its own process. No token, persistent database, network or real users.
process.env.CRICKET_TEXT_ONLY="1";
const assert=require("node:assert/strict");
const config=require("../../config");
const db=require("../../database/db");
const store=require("../../systems/lobbies");
const flow=require("../../systems/flow");
const setup=require("../../systems/setup");
const {world,until,wait}=require("../fake-discord");
const count=Number(process.argv[2]||200);
assert(Number.isInteger(count)&&count>0&&count<=200);
config.NEXT_BALL_MS=0;
const active=(x)=>x.l.match.innings.at(-1);
const card=x=>x.w.channel.live.get(x.l.cardId);
const controls=(x,prefix)=>card(x)?.components?.some(r=>r.components.some(c=>c.custom_id.startsWith(prefix)));
const visible=(x,phase="BALL")=>until(()=>{
    const b=x.l.match.ball;
    return b?.phase===phase&&!b.locked&&controls(x,"pk:"+b.id+phase[0]+":");
},20000,phase+" controls");
async function make(n,lag){
    const w=world("audit"+n), ids=Array.from({length:22},(_,j)=>String(100000+n*22+j));
    const l=store.createLobby({guildId:"guild",channelId:w.channel.id,hostId:ids[0]});
    l.teamSize=11;l.overs=20;
    for(const id of ids)store.addPlayer(l,{id,name:"Player "+id});
    assert.equal(l.teamA.length,11);assert.equal(l.teamB.length,11);
    l.toss={winner:"A",decision:"BAT",stage:"DONE"};
    for(const [obj,key] of [[w.channel,"send"],[w.channel.messages,"edit"]]){
        const original=obj[key].bind(obj);
        obj[key]=async(...args)=>{await wait(lag);return original(...args);};
    }
    assert.ok((await flow.startMatch(l)).ok);
    return {w,l,ids};
}
async function captains(x){
    const c=x.l.match.choice;
    assert.ok(c);
    await Promise.all(c.tasks.flatMap(t=>[1,2].map(()=>t.kind==="openers"?x.w.press(t.captain,"ch:"+c.id+":openers:auto"):x.w.press(t.captain,"ch:"+c.id+":"+t.kind,{values:["auto"]}))));
    await visible(x);
}
async function taps(x,a,b){
    const ball=x.l.match.ball,i=active(x);
    const key="pk:"+ball.id+ball.phase[0]+":";
    const other=ball.phase==="BALL"?i.bowler:ball.fielderId;
    await Promise.all([x.w.press(i.striker,key+a),x.w.press(other,key+b),
        x.w.press(i.striker,key+a),x.w.press(other,key+b)]);
}
async function over(x){
    await captains(x);
    const i=active(x),originalPartner=i.nonStriker;
    let buried=0;
    for(let j=0;j<6;j++){
        await visible(x);
        const id=x.l.cardId;
        for(const _ of x.ids)flow.noteChatter(x.l);
        await wait(100);
        if(flow.isBuried(x.l)&&x.l.cardId===id)buried++;
        const ball=x.l.match.ball;
        await taps(x,j%2?4:2,j===5?4:3);
        if(j===5){
            await visible(x,"CATCH");
            await x.w.press(i.striker,"pk:"+ball.id+"B:1");
            assert.equal(ball.cBat,null);
            await taps(x,1,1);
        }
        assert.equal(i.balls,j+1);
    }
    await until(()=>x.l.match.choice&&controls(x,"ch:"+x.l.match.choice.id+":"),20000,"dual prompt");
    assert.deepEqual(x.l.match.choice.tasks.map(t=>t.kind).sort(),["batter","bowler"]);
    await captains(x);
    assert.equal(i.striker,originalPartner);
    assert.equal(i.score,14);assert.equal(i.wickets,1);
    assert.equal(i.chances.length,1);assert.equal(i.balls,6);
    assert.deepEqual(x.w.channel.problems,[]);
    return buried;
}
async function diagnostics(){
    const x=await make(300,1250);
    const shown=turn=>JSON.stringify(card(x).embeds).includes("<t:"+Math.floor(turn.deadline/1000)+":R>");
    assert.ok(x.l.match.choice.deadline-Date.now()>x.l.match.choice.ms-300);
    await until(()=>shown(x.l.match.choice),4000,"corrected captain timestamp");
    await captains(x);
    assert.ok(x.l.match.ball.deadline-Date.now()>config.PICK_TIMEOUT_MS-300);
    await until(()=>shown(x.l.match.ball),4000,"corrected ball timestamp");
    console.log("Corrected captain and ball timestamps match server deadlines");
    const mid=x.l.cardId;
    for(const _ of x.ids)flow.noteChatter(x.l);
    await wait(3000);
    console.log("Still buried after 3 seconds",flow.isBuried(x.l)&&mid===x.l.cardId);
    await taps(x,2,2);
    await visible(x,"CATCH");
    assert.ok(x.l.match.ball.deadline-Date.now()>config.PICK_TIMEOUT_MS-300);
    await until(()=>shown(x.l.match.ball),4000,"corrected catch timestamp");
    console.log("Corrected catch timestamp matches server deadline");
    await setup.close(x.l);

    Object.assign(config,{PICK_TIMEOUT_MS:500,REMINDER_MS:300});
    const y=await make(301,5);
    await captains(y);
    await taps(y,2,2);
    await visible(y,"CATCH");
    const field=y.l.match.ball.fielderId;
    await until(()=>active(y).balls===1,4000,"both AFK twice");
    const i=active(y);
    assert.equal(i.chances[0].miss,"both");
    assert.equal(i.chances[0].fielderId,field);
    assert.equal(i.chances[0].caught,false);
    assert.equal(i.wickets,1);
    assert.equal(i.stats[i.bowler].wickets,1);
    assert.equal(i.stats[field].catches,0);
    assert.equal(i.stats[field].drops,0);
    console.log("Both AFK twice", {wickets:i.wickets,absentFielderCatches:i.stats[field].catches});
    await setup.close(y.l);

    Object.assign(config,{PICK_TIMEOUT_MS:2500,REMINDER_MS:350});
    const z=await make(302,5);
    await captains(z);
    const first=active(z).striker;
    const isReminder=p=>p.content?.includes("Picks close");
    await until(()=>z.w.channel.all.some(isReminder),3000,"reminder");
    const reminder=z.w.channel.all.find(isReminder);
    assert.ok(flow.submit(z.l,first,3).ok);
    await until(()=>!z.w.channel.live.get(reminder.id)?.content.includes("<@"+first+">"),1000,"remove locked name");
    assert.ok(z.w.channel.live.get(reminder.id).content.includes("<@"+active(z).bowler+">"));
    await setup.close(z.l);

    const d=await make(303,5);
    await captains(d);
    const channel=d.w.channel,send=channel.send.bind(channel);
    let pending=false;
    channel.send=async p=>{
        if(isReminder(p)){
            pending=true;
            await wait(1200);
        }
        return send(p);
    };
    await until(()=>pending,2000,"outgoing reminder");
    const striker=active(d).striker;
    assert.ok(flow.submit(d.l,striker,4).ok);
    await until(()=>channel.all.some(isReminder),2000,"delayed reminder");
    const id=channel.all.find(isReminder).id;
    await until(()=>!channel.live.get(id)?.content.includes("<@"+striker+">"),500,"in-flight correction");
    assert.ok(channel.live.get(id).content.includes("<t:"+Math.floor(d.l.match.ball.deadline/1000)+":R>"));
    console.log("Visible and in-flight reminder checks passed");
    await setup.close(d.l);
}
async function main(){
    db.open(":memory:");
    try{
        const games=await Promise.all(Array.from({length:count},(_,n)=>make(n,10+n%60)));
        const buried=await Promise.all(games.map(over));
        console.log({matches:games.length,players:new Set(games.flatMap(x=>x.ids)).size,
            chatter:count*22*6,balls:count*6,buried:buried.reduce((a,b)=>a+b,0),sixthBallCatches:count});
        for(const x of games)await setup.close(x.l);
        await diagnostics();
    }finally{
        for(const l of [...store.lobbies.values()])await setup.close(l);
        db.close();
    }
}
main().catch(e=>{console.error(e);process.exitCode=1;});

