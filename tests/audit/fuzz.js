// Seeded full-flow fuzz: node fuzz.js <repo> <seed> <seconds> <parallel> <mode: play|chaos|restart|fault>
const path=require("node:path"),fs=require("node:fs"),repo=path.resolve(process.argv[2]||path.join(__dirname,"../.."));
process.env.CRICKET_TEXT_ONLY="1";
const [,, ,seedArg,secs,par,MODE]=process.argv;const SEED=Number(seedArg);
if(!["play","chaos","restart","fault"].includes(MODE)||!Number.isFinite(SEED)||!(Number(secs)>0)||!(Number(par)>0))throw Error("Expected repo seed seconds parallel mode");
let s=SEED>>>0;const rnd=()=>{s=(s+0x6D2B79F5)>>>0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=a=>a[Math.floor(rnd()*a.length)];
const R=p=>require(path.join(repo,p));
const config=R("config.js");
Object.assign(config,{NEXT_BALL_MS:1,BOT_BALL_DELAY_MS:0,CATCH_DELAY_MS:0,RETRY_MS:2,PICK_TIMEOUT_MS:60,REMINDER_MS:40,CHOICE_MS:30,OPENERS_CHOICE_MS:40,
  TOSS_TIMEOUT_MS:80,RECONNECT_MS:25,AVAILABILITY_MS:4,RESCUE_MS:25,PAUSED_TIMEOUT_MS:1500,MAX_LIVE_MATCHES:1e9,NOTICE_MS:1});
const {world,wait}=R("tests/fake-discord.js");
const db=R("database/db.js"),store=R("systems/lobbies.js"),flow=R("systems/flow.js"),setup=R("systems/setup.js"),engine=R("systems/engine.js"),rules=R("systems/rules.js");
const P=R("systems/players.js");
const issues=new Map(),C={matches:0,actions:0,balls:0,restarts:0,faults:0,cancelled:0,super:0,subs:0,rows:0};
const note=(k,d)=>{const e=issues.get(k)||{n:0,d};e.n++;issues.set(k,e);};
const injected=/injected|Missing Access|Unknown Message|Could not (send|edit|delete)/;
const real=console.error;console.warn=()=>{};
console.error=(...a)=>{const t=a.map(x=>x?.stack?x.stack.split("\n").slice(0,4).join(" | "):String(x)).join(" ");if(!injected.test(t))note("logged: "+t.replaceAll(repo,"").slice(0,330),"");};
process.on("unhandledRejection",e=>{if(!injected.test(String(e?.message)))note("unhandled: "+String(e?.stack).split("\n").slice(0,4).join(" | "),"");});
db.open(":memory:");
let faultRate=MODE==="fault"?0.04:0;const inject=()=>faultRate&&rnd()<faultRate&&(C.faults++,true);
if(MODE==="fault"){for(const k of ["saveLobby","commitGame"]){const o=db[k];db[k]=(...a)=>{if(inject())throw new Error("injected storage failure");return o(...a);};}}
// ---- engine oracle, wrapped where the live flow calls it
const applied=new Map(),apply=engine.applyBall;
engine.applyBall=(l,m,b)=>{
  const i=engine.cur(m),bat=i.striker,bowl=i.bowler,where=l.channelId+" seed "+SEED;
  if(m.status!=="LIVE")note("ball scored while "+m.status,where);
  if(i.dismissed.includes(bat))note("dismissed batter faced a ball",where);
  if(bat===i.nonStriker)note("same player both ends",where);
  if(!P.teamOf(l,i.batting).some(p=>p.id===bat))note("batter not in XI",where);
  if(!P.teamOf(l,i.bowling).some(p=>p.id===bowl))note("bowler not in XI",where);
  if(rules.remaining(i,bowl)<=0)note("bowler over quota",where);
  if(!i.solo&&i.previousGroup?.includes(bowl))note("bowled consecutive overs",where);
  const rb=rules.rangeFor(P.findPlayer(l,bat),"bat",i),rw=rules.rangeFor(P.findPlayer(l,bowl),"bowl",i);
  if(b.bat<rb.min||b.bat>rb.max)note("illegal bat pick scored",where+" "+b.bat);if(b.bowl<rw.min||b.bowl>rw.max)note("illegal bowl pick scored",where);
  const before=[i.balls,i.score,i.wickets],e=apply(l,m,b);C.balls++;
  if(i.balls!==before[0]+1)note("ball count jump",where);
  const sum=k=>Object.values(i.stats).reduce((n,s)=>n+s[k],0);
  if(sum("runs")!==i.score||sum("runsConceded")!==i.score)note("runs do not add up",where);
  if(sum("balls")!==i.balls||sum("ballsBowled")!==i.balls)note("balls do not add up",where);
  if(new Set(i.dismissed).size!==i.dismissed.length||i.dismissed.length!==i.wickets)note("wickets do not add up",where);
  applied.set(l.channelId,{uid:l.id,balls:m.innings.map(x=>x.balls).join(),score:m.innings.map(x=>x.score+"/"+x.wickets).join()});
  return e;
};
// A deliberately short pause timeout can abandon games in fault mode.
// Count only observed timeout releases as such. Any other disappearance fails.
const expired=new Set(),release=store.release;
store.release=(l,committed)=>{
  const m=l.match;
  if(!committed && store.isCurrent(l) && m?.status==="CANCELLED" && m.pausedAt && !m.result &&
      Date.now()-m.pausedAt>=config.PAUSED_TIMEOUT_MS-2)expired.add(l.channelId);
  return release(l,committed);
};
const why={};const cancel=k=>{C.cancelled++;why[k]=(why[k]||0)+1;};
const ch0=flow.choose;flow.choose=(l,u,k,ids,cid)=>{const c=l.match?.choice,t=c&&c.id===cid&&c.tasks.find(t=>t.kind===k&&!t.done),r=ch0(l,u,k,ids,cid);if(r.error&&t&&t.captain===u&&l.match.status==="LIVE"&&ids.every(x=>t.options.includes(x)))note("captain offered a player who is then refused",l.channelId+" "+k+" "+ids+" replaces "+t.replaces);return r;};
const commits=[];const rec=db.recordMatch;db.recordMatch=a=>{const id=rec(a);if(id)commits.push({id,uid:a.lobby.id,ch:a.lobby.channelId,rows:a.rows,m:a.lobby.match,ranked:a.ranked,l:a.lobby});return id;};
const sig=l=>{const m=l.match;return m?[l.id,m.status,m.ballSeq,m.ball?.phase,m.ball?.bat,m.ball?.bowl,m.ball?.cBat,m.ball?.cField,m.choice?.id,m.backup?.misses,m.idle,m.innings.length,engine.cur(m).balls].join():[l.id,l.toss?.stage,l.toss?.uid,l.teamA.length].join();};
async function game(n,stop){
  const w=world("f"+SEED+"_"+n),ch=w.channel;
  const base=(n%9000)*100+100000,u=k=>String(base+k);
  const lat=async()=>{if(rnd()<.5)await wait(ri(0,3));};
  const send=ch.send.bind(ch),edit=ch.messages.edit;
  ch.send=async p=>{await lat();if(inject())throw new Error("injected send");const m=await send(p);await lat();if(ch.all.length>60)ch.all.splice(0,30);return m;};
  ch.messages.edit=async(...a)=>{await lat();if(inject())throw new Error("injected edit");const m=await edit(...a);await lat();return m;};
  const humans=MODE==="play"?ri(0,8):ri(2,8),mode=pick(["classic","classic","classic","duel","quick"]);
  const act=async f=>{C.actions++;try{await f();}catch(e){if(!injected.test(e.message))note("threw: "+e.stack.split("\n").slice(0,4).join(" | ").replaceAll(repo,"").slice(0,330),"");}};
  const say=(id,t)=>act(()=>w.say(id,t));const press=(id,c,o)=>act(()=>w.press(id,c,o));
  if(mode==="duel"){await say(u(1),"-duel "+ri(1,2));await say(u(2),"-j");}
  else if(mode==="quick")await say(u(1),"-quick "+ri(1,2)+" "+ri(4,6));
  else{await say(u(1),humans?"-c":"-c bots");
    await Promise.all(Array.from({length:Math.max(0,humans-1)},(_,k)=>k+2).map(k=>rnd()<.5?say(u(k),"-j"):press(u(k),"lb:join")));
    await say(u(1),"-so "+ri(1,3));await say(u(1),"-fill"+(rnd()<.5?" "+ri(4,6):""));}
  let last="",since=0,idleTicks=0,born=Date.now(),overtime=false,uid=null,done=false;
  while(!stop.now){
    const l=w.lobby();
    if(!l){if(!done&&store.finished.get(ch.id)&&uid){done=true;C.matches++;
        const f=store.finished.get(ch.id),was=f.match;
        for(const i of was.innings){if(i.number===2&&!was.result.forfeit&&!was.challenge){const T=was.target,want=i.score>=T?i.batting:i.score===T-1?"T":i.bowling;if(want!==was.result.winner)note("wrong match result",ch.id+" "+want+" vs "+was.result.winner);}}
        if(was.result.winner==="T"&&!was.result.forfeit&&rnd()<.8){C.super++;await Promise.all([press(u(1),"so"),press(u(1),"so")]);done=false;uid=null;if(w.lobby())continue;}}
      else if(!done){
        if(!uid)cancel("lobby emptied by leavers");
        else if(expired.delete(ch.id))cancel("pause expired");
        else {cancel("match gone");note("unexpected match disappearance",ch.id);}
      }
      break;}
    if(l.match)uid=l.id;
    const now=sig(l);if(now!==last){last=now;since=Date.now();idleTicks=0;}else idleTicks++;
    const waited=Date.now()-since;
    if(waited>3500&&idleTicks>150&&l.started&&!(l.match?.status==="PAUSED"&&l.match.result)){note("FROZEN "+[l.match?.status,"ball="+(l.match?.ball?.phase||null),"locked="+l.match?.ball?.locked,"choice="+!!l.match?.choice,"next="+!!l.match?.nextAt,"backup="+!!l.match?.backup].join(" "),ch.id+" seed "+SEED);await setup.close(l).catch(()=>{});cancel("frozen");break;}
    if(Date.now()-born>25000){const M=l.match;cancel("25s cap: "+(l.started?M?.status+" balls "+engine.cur(M).balls+"/"+M.maxOvers*6+" innings "+M.innings.length:"never started, teams "+l.teamA.length+"v"+l.teamB.length+" toss "+(l.toss?.stage||null)));await setup.close(l).catch(()=>{});break;}
    if(!l.started){
      const t=l.toss;
      if(MODE!=="play"&&rnd()<.35){await Promise.all([()=>say(u(ri(1,9)),"-j"),()=>say(u(ri(2,9)),"-leave"),()=>press(u(ri(1,9)),"lb:switch"),()=>say(u(1),"-shuffle"),()=>say(u(1),"-cc "+ri(1,8)),()=>say(u(1),"-so "+ri(1,3)),()=>say(u(1),"-kick "+ri(1,8)),()=>say(u(1),"-swap "+ri(1,4)+" "+ri(5,8))].sort(()=>rnd()-.5).slice(0,3).map(f=>f()));}
      if(!w.lobby()||l.started)continue;
      if(!t){await Promise.all([press(l.hostId,"lb:toss"),press(l.captainA||u(1),"lb:toss")]);if(!l.toss)await say(l.hostId,"-fill");}
      else if(!t.decision){const c=P.captainOf(l,t.stage==="CALL"?t.callerTeam:t.winner);if(c&&!c.startsWith("BOT")){const o=t.stage==="CALL"?["HEADS","TAILS"]:["BAT","BOWL"];await Promise.all([press(c,"ts:"+pick(o)),press(c,"ts:"+pick(o))]);}}
      else if(!l.quick){await act(async()=>{const r=await w.press(l.hostId,"lb:start");const card=r.replies[0],b=card?.components?.[0]?.components?.[0]?.custom_id;if(b)await Promise.all([w.press(l.hostId,b,{message:card}),w.press(l.hostId,b,{message:card})]);else if(!l.started)await w.say(l.hostId,"-fill");});}
      await wait(1);continue;
    }
    const m=l.match,i=engine.cur(m),b=m.ball,acts=[];
    const human=id=>id&&!P.isAuto(P.findPlayer(l,id));
    if(m.status==="PAUSED"&&rnd()<.3){const h=P.allPlayers(l).find(p=>!p.isBot);if(h)acts.push(()=>press(h.id,"mt:resume"),()=>press(h.id,"mt:resume"));}
    if(m.choice&&rnd()<.7)for(const t of m.choice.tasks)if(!t.done&&rnd()<.8){const o=t.kind==="openers"?[...t.options].sort(()=>rnd()-.5).slice(0,2):[pick([...t.options,"auto"])];acts.push(()=>press(t.captain,"ch:"+m.choice?.id+":"+t.kind,{values:o}));}
    if(b&&!b.locked){const pair=b.phase==="CATCH"?[[i.striker,"cBat"],[b.fielderId,"cField"]]:[[i.striker,"bat"],[i.bowler,"bowl"]];
      const lazy=MODE==="play"?.02:.12;
      for(const [id,slot] of pair)if(human(id)&&rnd()>lazy){const r=engine.rangeFor(P.findPlayer(l,id),slot,i,b),v=ri(r.min,r.max),key="pk:"+b.id+b.phase[0]+":";acts.push(()=>press(id,key+v));if(rnd()<.2)acts.push(()=>press(id,key+ri(0,6)));if(rnd()<.05)acts.push(()=>press(id,"pk:"+(b.id-1)+"B:"+v));}
      if(rnd()<.05)acts.push(()=>press(u(ri(1,9)),"pk:"+b.id+b.phase[0]+":"+ri(0,7)));}
    if(MODE!=="play"&&rnd()<.25){
      const side=pick(["A","B"]),cap=P.captainOf(l,side),mates=P.teamOf(l,side),mate=pick(mates),fresh=u(ri(20,40));
      acts.push(pick([()=>say(cap,"-next "+ri(1,12)),()=>press(cap,"np:bat",{values:[mate.id]}),()=>press(cap,"np:bowl",{values:[mate.id]}),()=>say(cap,"-pass "+ri(1,12)),
        ()=>say(cap,"-break"),()=>say(mate.id,"-ready"),()=>say(mate.id,"-auto"),()=>say(cap,"-vc "+ri(1,12)),()=>say(mate.id,"-live"),()=>press(mate.id,"mt:score"),()=>press(mate.id,"mt:captain"),()=>press(mate.id,"mt:scout"),
        ()=>say(mate.id,"-scout"),()=>say(mate.id,"-sb"),()=>say(mate.id,"-acting "+ri(1,12)),
        ...(rnd()<.05?[()=>act(async()=>{await flow.forfeit(l,side);})]:[]),
        async()=>{const h=mates.filter(p=>!p.isBot);if(!h.length)return;await say(cap,"-sub <@"+pick(h).id+"> <@"+fresh+">");const o=m.offers?.[side];if(o){await wait(ri(0,8));const had=l.outCount?.[side]||0;await press(o.invited,"sub:"+side+":"+o.token+":yes~"+l.id);await press(o.invited,"sub:"+side+":"+o.token+":yes~"+l.id);if((l.outCount?.[side]||0)>had)C.subs++;}}]));
    }
    await Promise.all(acts.sort(()=>rnd()-.5).map(f=>f()));
    if((MODE==="restart"&&rnd()<.03)&&w.lobby()===l&&l.match){
      // Crash: abandon this object mid-flight and reload what is on disk.
      const clean=rnd()<.5;if(clean)flow.clearTimers(l);
      const row=db.loadLobbies().find(x=>x.channelId===ch.id);
      if(!row){note("RESTART: no checkpoint for a live match",ch.id);break;}
      const a=applied.get(ch.id);
      if(a&&a.uid===row.id){const got=row.match.innings.map(x=>x.balls).join();if(!got.startsWith(a.balls)&&!a.balls.startsWith(got)||row.match.innings[a.balls.split(",").length-1]?.balls!==Number(a.balls.split(",").at(-1)))note("RESTART: scored ball missing from checkpoint",ch.id+" disk="+got+" live="+a.balls);}
      if(l.match.ball&&row.match.ball&&l.match.ball.id===row.match.ball.id)for(const k of ["bat","bowl","cBat","cField","fielderId","phase"])if(l.match.ball[k]!==row.match.ball[k]&&l.match.ball[k]!=null)note("RESTART: pick or catch lost ("+k+")",ch.id+" live="+l.match.ball[k]+" disk="+row.match.ball[k]);
      flow.clearTimers(l);C.restarts++;store.registerSaved(row);
      await act(()=>setup.restore(row));last="";
    }
    await wait(1);
  }
  faultGuard(w);
}
function faultGuard(w){for(const p of w.channel.problems)note("bad Discord payload: "+p.slice(0,160),w.channel.id);}
(async()=>{
  const stop={now:false};let n=0;const end=Date.now()+Number(secs)*1000;
  await Promise.all(Array.from({length:Number(par)},async()=>{while(Date.now()<end)await game(n++,stop);}));
  // ---- database reconciliation
  const seen=new Map();
  for(const c of commits){C.rows+=c.rows.length;
    const k=c.uid;if(seen.has(k))note("DUPLICATE result saved for one match",k);seen.set(k,1);
    const sm=db.getMatch("guild",c.id);if(!sm){note("saved match missing",String(c.id));continue;}
    const ids=new Set(c.rows.map(r=>r.userId));for(const [id,p] of Object.entries(sm.players))if(!p.isBot&&!ids.has(id))note("human missing from saved stats",k);
    for(const r of c.rows){let runs=0,balls=0,w=0,conc=0,ct=0;for(const i of sm.innings){const t=i.stats[r.userId];if(t){runs+=t.runs;balls+=t.balls;w+=t.wickets;conc+=t.runsConceded;ct+=t.catches;}}if(runs!==r.runs||balls!==r.balls||w!==r.wickets||conc!==r.runsConceded||ct!==r.catches)note("saved figures differ from scorecard",k);}
    const humans=c.rows.filter(r=>sm.players[r.userId]);
    if(c.ranked&&!["A","B"].every(sd=>humans.some(r=>sm.players[r.userId].side===sd)))note("practice match counted as ranked",k);
  }
  console.log(JSON.stringify({MODE,SEED,...C,why,games:n,issues:[...issues].map(([k,v])=>[v.n,k,v.d])}));
  process.exit(issues.size || !C.matches ? 1 : 0);
})();
