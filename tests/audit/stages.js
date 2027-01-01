const path=require("node:path"),repo=path.resolve(process.argv[2]||path.join(__dirname,"../.."));process.env.CRICKET_TEXT_ONLY="1";const R=p=>require(path.join(repo,p));
const config=R("config.js");Object.assign(config,{NEXT_BALL_MS:40,BOT_BALL_DELAY_MS:1,CATCH_DELAY_MS:1,RETRY_MS:5});
const {world,wait,until}=R("tests/fake-discord.js"),db=R("database/db.js"),store=R("systems/lobbies.js"),flow=R("systems/flow.js"),setup=R("systems/setup.js"),engine=R("systems/engine.js"),{captainOf,findPlayer}=R("systems/players.js");
const errs=[];console.error=(...a)=>errs.push(a.map(x=>x?.message||x).join(" ").slice(0,160));db.open(":memory:");
const cur=m=>m.innings.at(-1);
async function lobby(){const w=world();await w.say("10","-c");for(let i=2;i<=8;i++)await w.say(i+"0","-j");await w.say("10","-so 1");return {w,l:w.lobby()};}
async function live(){const {w,l}=await lobby();l.toss={winner:"A",decision:"BAT",stage:"DONE"};await w.start("10");return {w,l,m:l.match};}
async function ball(x){while(x.m.choice){const t=x.m.choice.tasks.find(t=>!t.done);if(!t)break;flow.choose(x.l,t.captain,t.kind,["auto"]);await wait(1);}await until(()=>x.m.ball?.deadline&&!x.m.ball.locked,3000,"ball");return x;}
async function restart(w,l){const row=db.loadLobbies().find(r=>r.channelId===w.channel.id);if(!row)return null;flow.clearTimers(l);store.registerSaved(row);await setup.restore(row);return row;}
async function finish(w,l){ // play on with everything automatic; must reach a result
  for(let k=0;k<4000;k++){const g=w.lobby();if(!g)return store.finished.get(w.channel.id)?.match.result?.text;const m=g.match;
    if(m?.status==="PAUSED")await flow.resume(g);
    if(m?.choice)for(const t of [...m.choice.tasks])if(!t.done)flow.choose(g,t.captain,t.kind,["auto"]);
    if(m?.backup)await w.press(cur(m).bowlers[0],"mt:ready");
    const b=m?.ball;if(b&&!b.locked){const i=cur(m);for(const id of b.phase==="CATCH"?[i.striker,b.fielderId]:[i.striker,i.bowler]){const o=flow.options(g,id);if(o)flow.submit(g,id,o.range.min+Math.floor(Math.random()*(o.range.max-o.range.min+1)));}}
    await wait(1);}return null;}
const S={
 "toss: waiting for the call":async()=>{const x=await lobby();await x.w.say("10","-toss");return x;},
 "toss: waiting for bat or bowl":async()=>{const x=await lobby();await x.w.say("10","-toss");await x.w.press(captainOf(x.l,x.l.toss.callerTeam),"ts:HEADS");return x;},
 "toss done, not started":async()=>{const x=await lobby();x.l.toss={winner:"A",decision:"BAT",stage:"DONE"};store.save(x.l);return x;},
 "openers and bowler menus":live,
 "one captain has chosen":async()=>{const x=await live();const t=x.m.choice.tasks[0];await x.w.press(t.captain,"ch:"+x.m.choice.id+":"+t.kind,{values:t.kind==="openers"?t.options.slice(2,4):["auto"]});return x;},
 "ball open":async()=>ball(await live()),
 "one number locked in":async()=>{const x=await ball(await live());flow.submit(x.l,cur(x.m).striker,3);return x;},
 "countdown":async()=>{const x=await ball(await live());const i=cur(x.m);flow.submit(x.l,i.striker,1);flow.submit(x.l,i.bowler,3);await until(()=>x.m.nextAt,500,"countdown");return x;},
 "catch, one pick in":async()=>{const x=await ball(await live());const i=cur(x.m);findPlayer(x.l,i.striker).role="bat";flow.submit(x.l,i.striker,2);flow.submit(x.l,i.bowler,2);await until(()=>x.m.ball?.phase==="CATCH"&&x.m.ball.deadline,1000,"catch");flow.submit(x.l,i.striker,1);return x;},
 "wicket, next batter menu":async()=>{const x=await ball(await live());const i=cur(x.m);findPlayer(x.l,i.striker).role="bowl";i.stats[i.striker].runs=20;flow.submit(x.l,i.striker,2);flow.submit(x.l,i.bowler,2);await until(()=>x.m.choice,1000,"menu");return x;},
 "innings break":async()=>{const x=await ball(await live());const i=cur(x.m);i.balls=5;const s=i.stats[i.striker],b=i.stats[i.bowler];flow.submit(x.l,i.striker,1);flow.submit(x.l,i.bowler,3);await until(()=>x.m.innings.length===2,1000,"chase");return x;},
 "bowler availability check":async()=>{const x=await ball(await live());const i=cur(x.m);x.m.ball=null;flow.clearTimers(x.l);i.unavailable=Object.fromEntries(i.bowlers.map(id=>[id,true]));i.blocked=true;x.m.status="PAUSED";await flow.resume(x.l);if(!x.m.backup)throw Error("no backup");return x;},
 "reconnect break":async()=>{config.RECONNECT_MS=120;const x=await ball(await live());await flow.reconnect(x.l,"A");return x;},
 "paused":async()=>{const x=await ball(await live());x.m.status="PAUSED";x.m.pausedAt=Date.now();store.save(x.l);return x;},
 "result reached but could not be saved":async()=>{const x=await ball(await live());const o=db.commitGame;db.commitGame=()=>{throw Error("disk full");};await flow.forfeit(x.l,"A");db.commitGame=o;return x;}
};
(async()=>{let fails=0;
 for(const [name,make] of Object.entries(S)){try{
   const {w,l}=await make();const before=JSON.parse(JSON.stringify(l));const row=await restart(w,l);
   if(!row){console.log("BUG  restart during "+name+": no saved game");fails++;continue;}
   const b=before.match?.ball,a=row.match?.ball;const kept=!before.match||(before.match.innings.at(-1).balls===cur(row.match).balls&&(!b||!a||["bat","bowl","cBat","cField","fielderId","phase"].every(k=>b[k]===null||a[k]===b[k])));
   const g=w.lobby();if(g&&!g.started){if(g.toss&&!g.toss.decision){if(g.toss.stage==="CALL")await w.press(captainOf(g,g.toss.callerTeam),"ts:HEADS");await until(()=>g.toss.stage==="DECIDE",500,"decide");await w.press(captainOf(g,g.toss.winner),"ts:BAT");}await w.start("10");}
   const res=await finish(w,l);const n=db.history("guild",500).length;
   console.log((kept&&res?"OK   ":(fails++,"BUG  "))+"restart during "+name+": state kept="+kept+" result="+res);
 }catch(e){fails++;console.log("ERR  "+name+": "+e.message);}}
 // deleted channel
 {const x=await ball(await live());config.PAUSED_TIMEOUT_MS=1200;const gone=async()=>{throw Object.assign(Error("Unknown Channel"),{code:10003});};x.w.channel.send=gone;x.w.channel.messages.edit=gone;const i=cur(x.m);flow.submit(x.l,i.striker,1);flow.submit(x.l,i.bowler,3);await until(()=>x.m.status==="PAUSED",2000,"pause").catch(()=>{});const st=x.m.status;await until(()=>!x.w.lobby(),4000,"release").catch(()=>{});console.log((st==="PAUSED"&&!x.w.lobby()?"OK   ":(fails++,"BUG  "))+"deleted channel: "+st+", ground freed="+!x.w.lobby());}
 // nobody ever plays
 {Object.assign(config,{PICK_TIMEOUT_MS:4,REMINDER_MS:3,CHOICE_MS:4,OPENERS_CHOICE_MS:4,NEXT_BALL_MS:1,PAUSED_TIMEOUT_MS:1e6});const x=await live();await until(()=>x.m.status!=="LIVE",5000,"idle pause").catch(()=>{});console.log((x.m.status==="PAUSED"?"OK   ":(fails++,"BUG  "))+"both captains and all players AFK: "+x.m.status+" idle="+x.m.idle);await setup.close(x.l);}
 // batters play, whole attack never returns
 {Object.assign(config,{AVAILABILITY_MS:4,RESCUE_MS:20});const x=await live();const t=setInterval(()=>{const m=x.l.match,b=m?.ball;if(b&&!b.locked&&b.phase==="BALL")flow.submit(x.l,cur(m).striker,flow.options(x.l,cur(m).striker)?.range.max);},1);await until(()=>!x.w.lobby(),8000,"forfeit").catch(()=>{});clearInterval(t);const r=store.finished.get(x.w.channel.id)?.match.result;console.log((r?.forfeit?"OK   ":(fails++,"BUG  "))+"entire bowling attack unavailable: "+(r?.text||"status "+x.m.status));}
 console.log("problems",fails,"logged",JSON.stringify([...new Set(errs)].slice(0,6)));process.exit(fails?1:0);
})();
