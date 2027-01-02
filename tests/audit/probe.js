// Targeted probes: node probe.js <repo> . Each prints OK / BUG with evidence. Uses :memory: only.
const path=require("node:path"),repo=path.resolve(process.argv[2]||path.join(__dirname,"../.."));
process.env.CRICKET_TEXT_ONLY="1";
const R=p=>require(path.join(repo,p));
const config=R("config.js");
Object.assign(config,{NEXT_BALL_MS:20,BOT_BALL_DELAY_MS:1,CATCH_DELAY_MS:1,RETRY_MS:10});
const {world,wait,until}=R("tests/fake-discord.js");
const db=R("database/db.js"),store=R("systems/lobbies.js"),flow=R("systems/flow.js"),setup=R("systems/setup.js"),engine=R("systems/engine.js"),subs=R("systems/substitutions.js");
const {captainOf,sideOf,findPlayer}=R("systems/players.js");
const errs=[];console.error=(...a)=>errs.push(a.map(x=>x?.stack?.split("\n").slice(0,3).join(" | ")||String(x)).join(" "));console.warn=()=>{};
db.open(":memory:");
let failed=0,ran=0;
const only=process.argv[3];
async function probe(name,fn){
  if(only&&!name.includes(only))return;
  ran++;errs.length=0;const saved={...config},save=db.saveLobby;
  try{const r=await fn();if(r.bug)failed++;console.log((r.bug?"BUG ":"OK  ")+name+" :: "+r.why);}
  catch(e){failed++;console.log("ERR  "+name+" :: "+e.stack.split("\n").slice(0,4).join(" | "));}
  if(errs.length)console.log("     logged: "+[...new Set(errs)].slice(0,3).join("\n             "));
  db.saveLobby=save;Object.assign(config,saved);
  for(const l of [...store.lobbies.values()])await setup.close(l).catch(()=>{});
}
async function classic(overs=2,n=8){
  const w=world();await w.say("10","-c");
  for(let i=2;i<=n;i++)await w.say(i+"0","-j");
  await w.say("10","-so "+overs);
  const l=w.lobby();l.toss={winner:"A",decision:"BAT",stage:"DONE"};
  await w.start("10");return {w,l,m:l.match};
}
async function firstBall(x){
  const {l,m,w}=x;
  while(m.choice){const t=m.choice.tasks.find(t=>!t.done);if(!t)break;flow.choose(l,t.captain,t.kind,["auto"]);await wait(1);}
  await until(()=>m.ball?.deadline&&!m.ball.locked,3000,"first ball");return x;
}
const inn=m=>m.innings.at(-1);
const slowSend=(w,ms)=>{const s=w.channel.send.bind(w.channel);w.channel.send=async p=>{const m=await s(p);await wait(ms);return m;};return()=>{w.channel.send=s;};};

(async()=>{
await probe("sub accepted while wicket card posts, then captain picks batter",async()=>{
  const {w,l,m}=await firstBall(await classic());const i=inn(m);
  const next=engine.availableBatters(i)[0],other=engine.availableBatters(i)[1];
  const cap=captainOf(l,i.batting);
  await w.say(cap,"-sub <@"+next+"> <@900>");
  const offer=m.offers?.[i.batting];if(!offer)return {bug:true,why:"no offer (next is "+next+", captain "+cap+")"};
  const sideOfBat=i.batting,undo=slowSend(w,60);
  findPlayer(l,i.striker).role="bowl";i.stats[i.striker].runs=20; // direct out on a match
  flow.submit(l,i.striker,3);flow.submit(l,i.bowler,3);
  await wait(5);
  const r=await w.press("900","sub:"+sideOfBat+":"+offer.token+":yes~"+l.id);
  undo();
  await until(()=>m.choice,3000,"batter choice");
  const t=m.choice.tasks.find(t=>t.kind==="batter");
  const res=flow.choose(l,t.captain,"batter",[other]);
  return {bug:!findPlayer(l,"900")||t.options.includes(next)||!!res.error,why:"replaces="+t.replaces+" at crease="+i.striker+"/"+i.nonStriker+" choose("+other+") -> "+JSON.stringify(res)+" options="+t.options};
});
for(const phase of ["BALL","CATCH"])await probe("break then Resume while the "+phase+" card is still sending",async()=>{
  config.PICK_TIMEOUT_MS=500;config.REMINDER_MS=490;config.NEXT_BALL_MS=0;
  const {w,l,m}=await firstBall(await classic());const i=inn(m);
  const e=w.channel.messages.edit;w.channel.messages.edit=async(...a)=>{const r=await e(...a);await wait(80);return r;};slowSend(w,80);
  flow.submit(l,i.striker,1);flow.submit(l,i.bowler,3);
  const old=m.ball;await until(()=>m.ball&&m.ball!==old,3000,"2nd ball");
  const ball=m.ball;const br=flow.reconnect(l,"A");await wait(1);await flow.resume(l);await br;
  if(phase==="CATCH"){
    await wait(150);findPlayer(l,i.striker).role="bat";
    flow.submit(l,i.striker,2);flow.submit(l,i.bowler,2);
    await until(()=>ball.phase==="CATCH"&&ball.deadline&&w.channel.text()&&!ball.locked,3000,"catch");
    await wait(100);
    if(findPlayer(l,ball.fielderId))flow.submit(l,ball.fielderId,1);
  }
  const promised=ball.deadline;
  await until(()=>m.ball!==ball||ball.locked,3000,"closes");
  const early=promised-Date.now();
  return {bug:early>40,why:"turn closed "+early+"ms before the deadline shown (window 500ms)"+(phase==="CATCH"?" striker out="+i.stats[i.dismissed.at(-1)]?.out+" wickets="+i.wickets:"")};
});
await probe("storage fails once at quick-match toss decision",async()=>{
  config.CATCH_DELAY_MS=500;
  const w=world();await w.say("10","-quick 1 4");const l=w.lobby(),t=l.toss;
  if(t.callerTeam==="A")await w.press("10","ts:HEADS");
  await until(()=>t.stage!=="CALL",3000,"call");
  if(t.winner!=="A"){t.winner="A";t.actingCaptain="10";await setup.restore(l);}
  const bat=w.channel.live.get(t.messageId).components[0].components[0].custom_id;
  const save=db.saveLobby;let n=0;db.saveLobby=(...a)=>{if(n++===0)throw new Error("disk I/O error");return save(...a);};
  await w.press("10",bat);db.saveLobby=save;await wait(60);
  const restored=t.stage==="DECIDE" && !t.decision;
  if(restored)await w.press("10",bat);
  return {bug:!restored||!l.started,why:"rolled back="+restored+" started on retry="+l.started};
});
await probe("duel rematch opened by the challenger, then the other player leaves",async()=>{
  const w=world();await w.say("10","-duel 1");await w.say("20","-j");let l=w.lobby();
  l.toss={winner:"A",decision:"BAT",stage:"DONE"};await w.start("10");
  await until(()=>l.match?.ball?.deadline,3000,"ball");
  await flow.forfeit(l,"A");
  await w.press("20","rm");
  l=w.lobby();const before="host="+l.hostId+" A="+l.teamA.map(p=>p.id)+" B="+l.teamB.map(p=>p.id);
  await w.say("10","-leave");
  const mid="A="+l.teamA.map(p=>p.id)+" B="+l.teamB.map(p=>p.id)+" capA="+l.captainA+" capB="+l.captainB;
  await w.say("30","-j");
  const joined=!!findPlayer(l,"30");
  return {bug:!joined,why:before+" -> after leave "+mid+" -> new player joined="+joined+" last msg="+w.channel.last()?.content};
});
await probe("cup fixture with a player on AFK cooldown",async()=>{
  const now=Date.now();db.logAbsence("guild","20","g1",now-1000);db.logAbsence("guild","20","g2",now);
  const w=world();await w.say("10","-cup create 4");for(const u of ["20","30","40"])await w.say(u,"-cup join");
  await w.say("10","-cup start");let l=w.lobby();
  if(!findPlayer(l,"20")){await setup.close(l);const c=db.cup(w.channel.id);c.queue.sort((a,b)=>(b.id==="20")-(a.id==="20"));db.cup(w.channel.id,c);await w.say("10","-cup next");l=w.lobby();}
  const seen=w.channel.all.length;
  const t=l.toss;await w.press(captainOf(l,t.callerTeam),"ts:HEADS");
  await until(()=>t.stage==="DECIDE",1000,"decide");await w.press(captainOf(l,t.winner),"ts:BAT");
  await wait(50);
  const told=w.channel.all.slice(seen).some(m=>JSON.stringify([m.content,m.embeds]).includes("cooldown"));
  const closed=!w.lobby(),queue=db.cup(w.channel.id).queue;
  const samePair=queue[0].id===l.captainA&&queue[1].id===l.captainB;
  db.logAbsence("guild","x","x",Date.now()+2*86400000);
  return {bug:!closed||!told||!samePair,why:"closed="+closed+" cooldown notice="+told+" same pairing="+samePair};
});
await probe("storage fails once as a Super Over starts",async()=>{
  const x=await firstBall(await classic());const {w,l,m}=x;
  m.result={winner:"T",text:"Match tied"};await flow.forfeit(l,"A"); // refused: result set
  m.result=null;
  // finish properly as a tie
  const i=inn(m);m.ball=null;flow.clearTimers(l);m.innings=[i];m.target=null;i.balls=12;i.score=0;
  engine.advance(l,m);inn(m).balls=12;inn(m).score=0;engine.advance(l,m);
  m.status="PAUSED";await flow.resume(l);
  const save=db.saveLobby;let n=0;db.saveLobby=(...a)=>{if(n++===0)throw new Error("disk I/O error");return save(...a);};
  await w.press("10","so");
  db.saveLobby=save;await wait(100);
  const g=w.lobby();
  const stuck=!!g&&g.match.status==="LIVE"&&!g.match.ball&&!g.match.choice&&!g.match.nextAt;
  const paused=g?.match.status==="PAUSED";
  if(paused)await flow.resume(g);
  const playable=!!(g?.match.choice||g?.match.ball||g?.match.nextAt);
  return {bug:stuck||!paused||!playable,why:"paused="+paused+" playable on resume="+playable};
});
for(const stage of ["CALL","DECIDE"])await probe("storage fails once at toss "+stage,async()=>{
  const w=world();await w.say("10","-c");for(const u of ["20","30","40","50","60","70","80"])await w.say(u,"-j");await w.say("10","-so 2");
  const l=w.lobby();await w.say("10","-toss");const t=l.toss;
  if(stage==="DECIDE"){await w.press(captainOf(l,t.callerTeam),"ts:HEADS");}
  const save=db.saveLobby;let n=0;db.saveLobby=(...a)=>{if(n++===0)throw new Error("disk I/O error");return save(...a);};

  await w.press(captainOf(l,stage==="CALL"?t.callerTeam:t.winner),stage==="CALL"?"ts:HEADS":"ts:BAT");
  db.saveLobby=save;await wait(150);
  const card=w.channel.live.get(t.messageId);
  const btn=card?.components?.flatMap(r=>r.components.map(c=>c.label));
  const restored=t.stage===stage && !t.decision;
  await w.press(captainOf(l,stage==="CALL"?t.callerTeam:t.winner),card.components[0].components[0].custom_id);
  return {bug:!restored||t.stage!==(stage==="CALL"?"DECIDE":"DONE"),why:"rolled back="+restored+" retry via "+btn+" -> "+t.stage};
});
await probe("closing innings picture throws: is the result still posted",async()=>{
  const {w,l,m}=await firstBall(await classic());const views=R("utils/views.js");
  const i=inn(m);flow.submit(l,i.striker,1);flow.submit(l,i.bowler,3);await until(()=>m.ball&&i.balls===1,2000,"b2");
  const o=views.inningsPanel;views.inningsPanel=()=>{throw new Error("boom");};
  await flow.forfeit(l,"A").catch(()=>{});views.inningsPanel=o;await wait(20);
  const got=w.channel.text().includes("forfeited");
  return {bug:!got,why:"result card posted="+got};
});
await probe("Toss tapped as the lobby is deleted",async()=>{
  const w=world();await w.say("10","-c");for(const u of ["20","30","40","50","60","70","80"])await w.say(u,"-j");await w.say("10","-so 2");
  const l=w.lobby();
  const p=w.press("10","lb:toss");await Promise.all([p,setup.close(l)]);await wait(20);
  const posted=[...w.channel.live.values()].filter(m=>JSON.stringify(m.embeds||"").includes("Heads or tails")).length;
  return {bug:posted>0,why:"toss cards posted for the deleted lobby="+posted};
});
await probe("deputy on autopilot inherits a missed captain choice",async()=>{
  config.OPENERS_CHOICE_MS=60;config.CHOICE_MS=300;
  const {w,l,m}=await classic();const cap=captainOf(l,"A"),vc=l.teamA.find(p=>p.id!==cap);
  l.vice={A:vc.id};vc.auto=true;const t0=Date.now();
  const bowl=m.choice.tasks.find(t=>t.kind==="bowler");flow.choose(l,bowl.captain,"bowler",["auto"]);
  await until(()=>m.ball,3000,"ball");
  return {bug:Date.now()-t0>250,why:"waited "+(Date.now()-t0)+"ms; human deadline 60ms, second wait 300ms for autopilot deputy"};
});
await probe("idle pause posting a card races a forfeit",async()=>{
  config.PICK_TIMEOUT_MS=30;config.REMINDER_MS=29;config.CHOICE_MS=5;
  const {w,l,m}=await firstBall(await classic());m.idle=7;const i=inn(m);i.afkBat[i.striker]=2;i.deferred={};
  await until(()=>m.ball===null||m.idle>=8,2000,"timeout");
  slowSend(w,40);
  const f=flow.forfeit(l,"A");await f;await wait(120);
  return {bug:m.status!=="DONE",why:"finished match status="+m.status+" idle="+m.idle};
});
await probe("quick timeout exposes a working Toss retry",async()=>{
  config.TOSS_TIMEOUT_MS=50;
  // Force the human side to call. A bot can otherwise call, win and start
  // the match without ever presenting a human timeout to test.
  const w=world(),random=Math.random;
  try { Math.random=()=>0.25; await w.say("10","-quick 1 4"); }
  finally { Math.random=random; }
  const l=w.lobby(),old=l.toss.uid;
  await until(()=>!l.toss,1500,"timeout");
  await setup.refresh(l);
  const retry=w.channel.live.get(l.messageId).components[0].components[0].custom_id;
  await w.press("10",retry);
  return {bug:!l.toss||old===l.toss.uid,why:"new toss="+!!l.toss};
});
console.log({ran,failed});
process.exit(failed || !ran ? 1 : 0);
})();
