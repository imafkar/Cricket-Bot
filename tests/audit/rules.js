// Independent re-statement of RULES.md, compared with the engine for every role, score, shot, repeat and pick.
const path=require("node:path"),repo=path.resolve(process.argv[2]||path.join(__dirname,"../.."));const R=p=>require(path.join(repo,p));
const e=R("systems/engine.js"),rules=R("systems/rules.js"),store=R("systems/lobbies.js"),season=R("systems/season.js");
let checks=0;const bad=new Map();const eq=(a,b,k)=>{checks++;if(a!==b&&!bad.has(k))bad.set(k,`got ${a} want ${b}`);};
const band={bat:[35,50],wk:[30,45],alr:[15,30],bowl:[0,10]};const zero={bat:[6,2],wk:[6,2],alr:[2,1],bowl:[1,1]};
const fresh=()=>{const l=store.createLobby({guildId:"g",channelId:"r",hostId:"1"});for(let k=1;k<=22;k++)store.addPlayer(l,{id:String(k),name:"P"+k});l.overs=20;l.match=e.createMatch(l,"A").match;return l;};
const base=fresh();
for(const role of Object.keys(band))for(let score=0;score<=60;score++)for(let shot=0;shot<=6;shot++)for(let rep=0;rep<=6;rep++)for(let bowl=0;bowl<=6;bowl++)for(const caught of [true,false]){
  const l=base,m=l.match=e.createMatch(l,"A").match,i=e.cur(m),p=l.teamA.find(p=>p.id===i.striker),old=p.role;p.role=role;
  const st=i.stats[p.id];st.runs=score;i.score=score;if(rep){st.lastShot=shot;st.repeat=rep;}
  let c=score<band[role][0]?3:score<band[role][1]?2:1;const nth=rep+1;if(shot){if(nth>=5)c=1;else if(nth>=3)c=Math.max(1,c-1);}
  const want=shot!==bowl?"RUNS":shot===0||c===1?"BOWLED":"CATCH";
  const got=e.outcomeOf(p,shot,bowl,i);eq(got,want,`outcome ${role} on ${score} shot ${shot} x${nth} v ${bowl}`);
  if(want==="CATCH")eq(rules.protection(p,i,shot),c,`choices ${role} ${score}`);
  if(want!=="CATCH"&&!caught){p.role=old;continue;}
  const f=l.teamB[0].id,on=i.striker;e.applyBall(l,m,{bat:shot,bowl,catchResult:want==="CATCH"?{fielderId:f,caught}:null});
  const runs=want==="RUNS"?shot:want==="CATCH"&&!caught?Math.ceil(shot/2):0;eq(i.score-score,runs,`runs ${want} ${shot} caught ${caught}`);
  const out=want==="BOWLED"||want==="CATCH"&&caught;eq(i.wickets,out?1:0,"wicket");if(!out)eq(i.striker!==on,runs%2===1,`strike after ${runs}`);
  p.role=old;
}
for(const role of Object.keys(zero)){const l=fresh(),i=e.cur(l.match),p=l.teamA.find(p=>p.id===i.striker);p.role=role;const st=i.stats[p.id];let used=0;
  for(let o=0;o<20;o++){let inOver=0;for(let b=0;b<6;b++){const min=rules.rangeFor(p,"bat",{...i,balls:o*6+b}).min;const ok=used<zero[role][0]&&inOver<zero[role][1];eq(min,ok?0:1,`zero limit ${role} used ${used}`);if(ok){rules.consume(st,o*6+b,0);used++;inOver++;}else rules.consume(st,o*6+b,1);}}}
{const l=fresh(),i=e.cur(l.match),p=l.teamA[0];p.role="bowl";for(const seq of [[6,6],[4,4,6],[5,5,5],[6,6,5],[6,4,6],[1,6,6]]){const st=i.stats[p.id]={...e.blankStats()};for(const x of seq)rules.consume(st,0,x);const hi=seq.filter(x=>x>=4).length,six=seq.filter(x=>x===6).length;eq(rules.rangeFor(p,"bat",{...i,balls:0}).max,hi>=3?3:six>=2?5:6,"power "+seq);}}
{const l=fresh(),m=l.match,i=e.cur(m);const bw=i.bowler;const out=()=>{l.teamA.find(p=>p.id===i.striker).role="bowl";i.stats[i.striker].runs=20;const r=rules.rangeFor(l.teamB.find(p=>p.id===bw),"bowl",i).min;e.applyBall(l,m,{bat:2,bowl:2});return r;};
 eq(out(),1,"0 locked");eq(out(),1,"0 locked after 1");eq(rules.rangeFor(l.teamB.find(p=>p.id===bw),"bowl",i).min,0,"hat-trick unlocks 0");eq(e.outcomeOf(l.teamA.find(p=>p.id===i.striker),0,0,i),"BOWLED","0 v 0");out();eq(i.stats[bw].hatTricks,1,"hat-trick");eq(i.stats[bw].streak,0,"streak resets");}
// Fixed selection stream makes rare quota dead ends reproducible.
let seed=20261231;
const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
for(let size=4;size<=11;size++)for(let overs=1;overs<=20;overs++)for(let t=0;t<6;t++){const l=store.createLobby({guildId:"g",channelId:"q",hostId:"1"});for(let k=1;k<=size*2;k++)store.addPlayer(l,{id:String(k),name:"P"+k});l.overs=overs;const m=l.match=e.createMatch(l,"A").match,i=e.cur(m);let prev=null;
  while(i.balls<overs*6){eq(!!i.blocked,false,`bowling dead end ${size}v${size} ${overs}ov`);if(i.blocked)break;if(i.balls%6===0){eq(i.bowler!==prev,true,"consecutive overs");const o=e.bowlerOptions(i);if(t&&i.balls){const c=o[Math.floor(random()*o.length)];const main=o.filter(x=>!i.part.includes(x));e.chooseBowler(i,t%2&&main.length?main[Math.floor(random()*main.length)]:c);}prev=i.bowler;}e.applyBall(l,m,{bat:2,bowl:3});}
  for(const id of i.bowlers)eq(rules.used(i,id)<=i.caps[id],true,"quota");}
// Two specialists exhaust their six overs each. Two part-timers and the
// remaining specialist must cover six overs without back-to-back spells.
{
  const l=store.createLobby({guildId:"g",channelId:"quota",hostId:"1"});
  for(let n=1;n<=12;n++)store.addPlayer(l,{id:String(n),name:"P"+n});
  l.overs=18;
  const m=l.match=e.createMatch(l,"A").match,i=e.cur(m);
  const preferred=[12,10,12,10,12,10,12,10,12,10,12,10,2,8,4,8];
  while(!i.blocked && i.balls<108){
    const id=preferred[i.balls/6];
    if(id)e.chooseBowler(i,String(id));
    for(let b=0;b<6;b++)e.applyBall(l,m,{bat:2,bowl:3});
  }
  eq(i.balls,108,"6v6 rotation with the last remaining bowler ineligible");
}
{const l=fresh();l.teamA.forEach(p=>p.role="bowl");const m=l.match,i=e.cur(m);let n=0;while(i.wickets<10&&n++<20){i.stats[i.striker].runs=20;e.applyBall(l,m,{bat:2,bowl:2});}eq(i.wickets,10,"ten wickets");eq(i.balls,10,"all out in 10 balls");eq(e.advance(l,m),"CHASE","all out starts chase");}
console.log(JSON.stringify({checks,mismatches:bad.size,first:[...bad].slice(0,12)}));process.exit(bad.size || !checks ? 1 : 0);
