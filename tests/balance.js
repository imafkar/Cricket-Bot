// Offline Draft v6 simulator. Run with node tests/balance.js [games per cell] [seed].
// No Discord, persistence, or changes to production rules.
const assert = require("node:assert/strict");
const {choose} = require("../systems/bots");
const games=Number(process.argv[2]||1000), seed=Number(process.argv[3]||30521);
assert(games>0 && games%2===0);
const roles=["BAT","BAT","BAT","BAT","WK","AR","AR","BOWL","BOWL","BOWL","BOWL"];
const plans={
  warning:{mix:true,read:true,safe:true,warning:true},
  six:{mix:true,read:true,safe:true,six:true},
  hardRepeat:{mix:true,read:true,safe:true,repeat:true},
  mix:{mix:true},mixRead:{mix:true,read:true},mixTail:{mix:true,read:true,tail:10},
  mixRepeat:{mix:true,read:true,repeat:true},
  mixSafe:{mix:true,read:true,safe:true},draftSafe:{safe:true},
  balanced:{balanced:true}, tail:{balanced:true,tail:10},tail20:{balanced:true,tail:20},
  tailFree:{balanced:true,tail:10,free:true},
  tailRepeat:{balanced:true,tail:10,repeat:true},
  tailRead:{balanced:true,tail:10,read:true},
  balancedRead:{balanced:true,read:true},
  relay:{scaled:true,rotate:true,relay:true},
  share:{share:true}, read:{share:true,read:true},
  readOnly:{read:true},
  draft:{}, scaled:{scaled:true}, relaxed:{scaled:true,free:true},
  rotate:{scaled:true,free:true,rotate:true},
  spread:{scaled:true,free:true,rotate:true,spread:true},
  repeat:{scaled:true,free:true,rotate:true,repeat:true},
  yorker:{scaled:true,free:true,rotate:true,yorker:true}
};
function randomSeed(n){
  return ()=>{n=(n+0x6d2b79f5)|0;let x=Math.imul(n^(n>>>15),n|1);
    x^=x+Math.imul(x^(x>>>7),x|61);return ((x^(x>>>14))>>>0)/4294967296};
}
function shuffled(ids){
  const a=ids.slice();
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
const fields=()=>({bat:0,bowl:0,field:0,catchBat:0,runs:0,wkts:0,zeros:0});
const side=()=>roles.map(fields);
function innings(overs,p,batting,bowling,reader,target=Infinity){
  const short=overs===3, mid=overs===10;
  const top=p.scaled?(short?[10,15,2]:mid?[20,35,4]:[30,45,6]):[30,45,6];
  const ar=p.scaled?(short?[5,10,1]:mid?[8,20,2]:[10,25,2]):[15,30,2];
  const order=[...shuffled([0,1,2,3,4,5,6]),...shuffled([7,8,9,10])];
  // In standard lineups all five top-order slots precede both all-rounders.
  if(!p.rotate) order.sort((a,b)=>Number(a>4)-Number(b>4));
  const [a,b,c,d]=shuffled([7,8,9,10]),[e,f]=shuffled([5,6]);
  const schedule=short?[a,b,c]:Array.from({length:overs/5},(_,i)=>[a,b,i%2?f:e,c,d]).flat();
  if(p.captain){
    if(p.captain==="middle") schedule.splice(0,20,a,b,c,d,a,b,e,f,c,d,e,f,a,b,c,d,a,b,c,d);
    if(p.captain==="front") schedule.splice(0,20,a,b,c,d,a,b,c,d,e,f,e,f,a,b,c,d,a,b,c,d);
    assert.equal(schedule.length,20);
    roles.forEach((role,i)=>assert.equal(schedule.filter(x=>x===i).length,role==="BOWL"?4:role==="AR"?2:0));
    assert(schedule.every((x,i)=>x!==schedule[i-1]));
  }
  if(p.share && overs===20){
    const subs=shuffled([0,1,2,3]);
    for(const slot of [2,6,10,18]) schedule[slot]=subs.pop();
  }
  if(p.balanced){
    const [g,h,j,k]=shuffled([0,1,2,3]);
    schedule.splice(0,20,a,b,e,g,c,d,f,h,a,b,e,j,c,d,f,k,a,b,c,d);
  }
  if(p.mix){
    const [g,h,j,k]=shuffled([0,1,2,3]);
    schedule.splice(0,20,a,b,e,g,c,d,f,h,a,b,j,c,d,e,k,a,b,f,c,d);
  }
  if(p.early){
    const [g,h,j,k]=shuffled([0,1,2,3]);
    schedule.splice(0,20,a,b,e,g,c,h,d,j,f,k,a,b,c,e,d,a,f,b,c,d);
  }
  if(p.trial) for(let id=0;id<11;id++){
    assert(schedule.filter(x=>x===id).length<=[1,1,1,1,0,2,2,4,4,4,4][id]);
    assert(schedule.every((x,i)=>x!==schedule[i-1]));
  }
  const queue=order.slice(2),teamHistory=[];
  const history=()=>roles.map(()=>[]);
  const bat=history(),bowl=history(),streak=roles.map(()=>0),used=roles.map(()=>false);
  let striker=order[0],other=order[1],score=0,w=0,challenges=0,drops=0,balls=0;
  for(const scheduled of schedule){
    let bowler=scheduled;
    const overPlayers=p.afk?new Set():null;
    const power=roles.map(()=>({high:0,six:0,zero:0}));
    for(let i=0;i<6;i++){
      if(p.afk){
        p.afk.tick(balls);
        while(!p.afk.ready(striker)){
          if(p.afk.defer(striker)){
            queue.push(striker);
          } else {
            w++;
            if(w===10) break;
          }
          striker=queue.shift();
        }
        if(w===10) break;
        bowler=p.afk.select(bowler,bowling,overPlayers);
        overPlayers.add(bowler);
      }
      const id=striker,player=batting[id],pitcher=bowling[bowler],q=power[id];
      const [t1,t2,z]=p.thresholds?p.thresholds[id<4?0:id<5?1:id<7?2:3]:
        id<4 && p.boost?[35,50,6]:id<5?top:id<7?ar:[0,p.tail||0,1];
      const options=player.runs<t1?3:player.runs<t2?2:1;
      const max=id<7||p.free?6:q.high>=3?3:q.six>=2?5:6;
      const hat=streak[bowler]===2;
      const left=overs*6-balls,need=target===Infinity?null:target-score;
      const ctx={need,left,wickets:10-w,batterMax:max,catchChance:options>1};
      // Production chooser skips defensive zero. Model cautious use when ahead or exposed.
      const defend=player.zeros<z && q.zero<(id<5?2:1) && left>1 &&
        (need===null||need<=3*(left-1)) && Math.random()<(hat?.2:p.safe?.22:options===1?.08:.025);
      const pick=()=>player.random?1+Math.floor(Math.random()*max):
        choose("bat",{min:1,max},{...ctx,ownPicks:bat[id],opponentPicks:p.blindBat?[]:bowl[bowler]});
      let shot=p.scripted?p.scripted(bat[id],max,pick):defend?0:pick();
      if(p.vary && shot && shot===bat[id].at(-1)) shot=pick();
      const york=p.yorker && bowler>=7 && !used[bowler] && !hat && options>1;
      if(york) used[bowler]=true;
      // Both policies have the same legal moves. Only the reader uses batter history.
      const delivery=hat && Math.random()<.2?0:pitcher.random?1+Math.floor(Math.random()*max):choose("bowl",{min:1,max},{...ctx,ownPicks:bowl[bowler],
        opponentPicks:reader?(p.read && bat[id].length<3?teamHistory:bat[id]):[]});
      assert(shot<=max && delivery<=6 && (delivery>0||hat));
      const same=shot===bat[id].at(-1);
      const repeated=(p.repeat || (p.six && shot===6)) && same;
      const choices=p.penalty?p.penalty(options,bat[id],shot,delivery):
        p.warning && same && (!p.boundary || shot>=4)?Math.max(1,options-1):options;
      bat[id].push(shot);teamHistory.push(shot);bowl[bowler].push(delivery);
      if(!shot){player.zeros++;q.zero++}
      if(shot>=4) q.high++;
      if(shot===6) q.six++;
      player.bat++;pitcher.bowl++;balls++;
      let out=shot===delivery,runs=out?0:shot;
      if(out && shot && choices>1 && !york && !repeated){
        challenges++;
        const j=Math.floor(Math.random()*10);
        let fielder=Math.random()<(p.spread?.25:.5)?4:j>=4?j+1:j;
        if(p.priority && fielder!==4){
          const load=i=>bowling[i].bowl+bowling[i].field;
          for(let k=1;k<10;k++){
            const idx=(j+k)%10, candidate=idx>=4?idx+1:idx;
            if(load(candidate)<load(fielder)) fielder=candidate;
          }
        }
        if(p.afk) fielder=p.afk.field(fielder);
        bowling[fielder].field++;
        if(p.guess){
          const guess=p.guess(bat[id].slice(-7,-1),options,choices,max,p.catchRoll);
          assert(guess>=0 && guess<choices);
          out=guess===(shot-1)%choices;
        } else {
          player.catchBat++;
          out=p.catchDuel?p.catchDuel(id,choices,fielder):(p.catchRoll?p.catchRoll():Math.random())<1/choices;
        }
        if(p.captain && out) bowling[fielder].caught=(bowling[fielder].caught||0)+1;
        if(!out){drops++;runs=Math.ceil(shot/2)}
      }
      score+=runs;player.runs+=runs;
      if(out){
        pitcher.wkts++;w++;streak[bowler]=hat?0:streak[bowler]+1;
        if(w<10) striker=queue.shift();
      } else {
        streak[bowler]=0;
        if((short && p.relay && player.bat%3===0) ||
            (p.rest && player.bat%p.rest===0 && queue.some(x=>!batting[x].bat))){
          queue.push(striker);striker=queue.shift();
        }
        if(runs%2) [striker,other]=[other,striker];
      }
      if(w===10||score>=target) break;
    }
    if(p.afk) p.afk.previous=overPlayers;
    if(w===10||score>=target) break;
    [striker,other]=[other,striker];
  }
  assert.equal(score,batting.reduce((s,r)=>s+r.runs,0));
  assert.equal(w,bowling.reduce((s,r)=>s+r.wkts,0)+(p.afk?.retired||0));
  assert(balls<=overs*6 && w<=10 && !bowling[4].bowl);
  return {score,w,balls,challenges,drops,allOut:+(w===10),lastOver:+(balls>6*(overs-1))};
}
function experiment(overs,plan,mode,p=plans[plan],base=seed+overs*1000000){
  const totals={},first={},teams=2*games;
  let low=0,minimum=0,cv=0,everySix=0;
  let wins=0,ties=0,idle=0;
  for(let i=0;i<games;i++){
    Math.random=randomSeed(base+i);
    const x=side(),y=side(),readerFirst=i%2===0;
    const m=innings(overs,p,x,y,mode==="equal"||!readerFirst);
    const n=innings(overs,p,y,x,mode==="equal"||readerFirst,m.score+1);
    if(m.score===n.score) ties++;
    else if(mode==="equal"?n.score>m.score:(m.score>n.score)===readerFirst) wins++;
    for(const key in m)first[key]=(first[key]||0)+m[key]/games;
    for(const team of [x,y]){
      const decisions=team.map(r=>r.bat+r.bowl+r.field+r.catchBat);
      const mean=decisions.reduce((a,b)=>a+b)/11;
      minimum+=Math.min(...decisions);
      everySix+=+(Math.min(...decisions)>=6);
      low+=decisions.filter(t=>t<6).length;
      cv+=Math.sqrt(decisions.reduce((s,t)=>s+(t-mean)**2,0)/11)/mean;
      team.forEach((r,id)=>{
      const role=roles[id],t=totals[role]??={...fields(),idle:0,count:0};
      t.count++;
      if(!r.bat&&!r.bowl&&!r.field){idle++;t.idle++}
      for(const k in r)t[k]+=r[k];
      });
    }
  }
  for(const r of Object.values(totals)){
    r.turns=r.bat+r.bowl+r.field+r.catchBat;
    for(const k in r) if(k!=="count") r[k]/=r.count;
    delete r.count;
  }
  return {overs,plan,mode,games,wins,ties,pointsPct:100*(wins+ties/2)/games,idlePerXI:idle/teams,
    lowPerXI:low/teams,minimum:minimum/teams,cv:cv/teams,everySixPct:100*everySix/teams,first,roles:totals};
}
if(require.main!==module){
  module.exports={roles,side,innings,randomSeed};
} else {
const results=[];
if(process.argv[4]==="trial"){
  const early={early:true,warning:true};
  const variants={
    original:{},v7:{mix:true,warning:true},early,
    noPenalty:{early:true},hard:{early:true,repeat:true},
    highOnly:{...early,boundary:true},field:{...early,priority:true},
    tail:{...early,tail:10},rest:{...early,rest:12},
    combined:{...early,priority:true,rest:12,tail:10}
  };
  const saved=Math.random;
  for(const [plan,rules] of Object.entries(variants)){
    for(const style of ["attack","cautious"]) for(const mode of ["equal","reader"]){
      const p={trial:true,read:true,safe:style==="cautious",vary:style==="cautious",...rules};
      const base=seed+games*((mode==="reader"?1:0)+(p.safe?2:0));
      results.push({...experiment(20,plan,mode,p,base),style,base});
    }
    console.error(plan,results.length*games);
  }
  Math.random=saved;
} else for(const overs of [20,3,10]) for(const plan in plans) for(const mode of ["equal","reader"]){
  if(process.argv[4]==="20" && overs!==20) continue;
  if(process.argv[5] && !process.argv[5].split(",").includes(plan)) continue;
  if((plans[plan].balanced || plans[plan].mix || plans[plan].safe) && overs!==20) continue;
  if(plan==="relay" && overs!==3 || ["share","read"].includes(plan) && overs!==20) continue;
  const row=experiment(overs,plan,mode);results.push(row);
  console.error(overs,plan,mode,row.pointsPct,row.idlePerXI.toFixed(2));
}
console.log(JSON.stringify({seed,results},(_,v)=>typeof v==="number"?+v.toFixed(4):v,2));
}
