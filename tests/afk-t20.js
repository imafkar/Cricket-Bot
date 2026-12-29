// node tests/afk-t20.js > samples/afk-t20.json
const {Worker,isMainThread,workerData,parentPort}=require("node:worker_threads");
const assert=require("node:assert/strict");
const {side,innings,randomSeed}=require("./balance");
const {challenge}=require("./history-t20");
const {penaltyFor}=require("./repeat-t20");
const seed=162040550, n=5000;
const plans={none:[0,true],one:[1,true],two:[2,true],noExtension:[2,false]};
const scenarios=["clean","batter","reconnect","twoQuick","fourQuick","allSix","threeRandom","bothThree","leadership","outage"];
const ids=Array.from({length:11},(_,i)=>i);
const quick=[7,8,9,10],main=[...quick,5,6],part=[0,1,2,3];
function shuffle(list,rng){
 const a=list.slice();
 for(let j=a.length-1;j>0;j--){const k=Math.floor(rng()*(j+1));[a[k],a[j]]=[a[j],a[k]]}
 return a;
}
function team(kind,rng,limit){
 const squad=side(),order=shuffle(ids,rng),pace=shuffle(quick,rng);
 const missing={clean:[],batter:[order.find(x=>x<4)],reconnect:order.slice(0,3),twoQuick:pace.slice(0,2),
   fourQuick:quick,allSix:main,threeRandom:order.slice(0,3),bothThree:order.slice(0,3),leadership:[0,1,...pace.slice(0,2)],outage:ids}[kind];
 const start=kind==="outage"?24:6+Math.floor(31*rng());
 const bench=new Set(),known=new Set();
 const active=(id,time)=>bench.has(id)||time<start||!missing.includes(id);
 return {squad,known,bench,active,kind,limit,missing,start,grace:true};
}
function controls(bat,field,base,extend,t){
 let clock=base,stage=0;
 const deferred=new Set();
 const up=(team,id)=>team.active(id,clock);
 function check(team,id){
   if(up(team,id))return true;
   if(team.grace){
     team.grace=false;t.pauses++;
     if(team.kind==="reconnect"){
       team.missing.length=0;t.recovered++;
       assert(ids.every(i=>up(team,i)));
       return true;
     }
   }
   if(!team.known.has(id)){team.known.add(id);t.windows++}
   const authorized=up(team,0)||up(team,1);
   if(team.bench.size<team.limit && (authorized||t.acting&&ids.some(i=>up(team,i)))){
     if(!authorized&&!team.acting){team.acting=true;t.appointments++}
     team.bench.add(id);t.subs++;assert(team.bench.size<=2);return true;
   }
   return false;
 }
 const cap=id=>id<4?(stage===2?12:6):id===4?0:id<7?12:24;
 return {
   previous:new Set(),retired:0,
   tick(balls){
     clock=base+balls;
     const dead=[bat,field].filter(team=>ids.every(id=>!up(team,id)));
     if(dead.length===2)throw "stalled";
     if(dead.length===1)throw dead[0];
   },
   ready(id){return check(bat,id)},
   defer(id){
     if(!deferred.has(id)){deferred.add(id);t.deferred++;return true}
     t.windows++;t.retired++;this.retired++;return false;
   },
   select(current,squad,over){
     const legal=id=>!this.previous.has(id)&&squad[id].bowl<cap(id);
     const choices=list=>list.filter(legal).sort((a,b)=>(cap(b)-squad[b].bowl)-(cap(a)-squad[a].bowl));
     if(legal(current)&&check(field,current))return current;
     // Prefer an available specialist. Keep an existing replacement until the over ends.
     for(const id of choices(main))if(up(field,id))return id;
     for(const id of choices(main))if(check(field,id))return id;
     const absent=main.filter(id=>!up(field,id)&&squad[id].bowl<cap(id));
     if(absent.length && !stage){stage=1;t.stage1++;t.checks+=2}
     for(const id of choices(part))if(check(field,id))return id;
     if(stage===1&&extend&&absent.length){
       stage=2;t.stage2++;t.checks+=2;
       for(const id of choices(part))if(check(field,id))return id;
     }
     throw field;
   },
   field(id){
     if(field.known.has(id)&&!up(field,id)){
       const alternate=ids.filter(i=>!field.known.has(i)||up(field,i));
       id=alternate[Math.floor(Math.random()*alternate.length)];
     }
     if(!up(field,id)&&field.kind==="reconnect")check(field,id);
     if(!up(field,id)){field.known.add(id);t.drops++}
     return id;
   },
   online(id){return up(field,id)}
 };
}
function trial(kind,plan,start,size=n,acting=false){
 const [limit,extend]=plans[plan];
 const t={kind,plan,start,n:size,acting,appointments:0,finished:0,forfeit:0,stalled:0,wins:0,ties:0,forfeitWins:0,subs:0,retired:0,
   chase:0,one:0,two:0,runs:0,inRange:0,allOut:0,turns:[0,0,0,0],slow:0,fast:0,penalties:0,extra:0,
   pauses:0,recovered:0,windows:0,drops:0,deferred:0,stage1:0,stage2:0,checks:0,subGames:0,retireGames:0,extensionGames:0,offered:0,balls:0};
 for(let i=0;i<size;i++){
   const s=start+i, rng=randomSeed(s+3000000), first=i%2===0;
   const A=team(kind,rng,limit),B=team(["bothThree","outage"].includes(kind)?kind:"clean",rng,limit);
   const x=first?A:B,y=first?B:A;
   const before=t.retired,ext=t.stage2;
   const safe=(i>>1)%2===0;
   function play(bat,field,offset,base,target){
     Math.random=randomSeed(s+offset);
     const afk=controls(bat,field,base,extend,t);
     const duel=challenge(s+offset+2000000,["favorite","vary","repeat","random"][(i>>2)%4],true,{calls:0,history:0,informative:0,won:0});
     const catchDuel=(id,k,f)=>afk.online(f)&&duel(id,k);
     const p={afk,catchDuel,safe,vary:safe,read:true,tail:10,boost:true,penalty:penaltyFor("progressive",t),
       captain:["front","middle","spread"][Math.floor(i/16)%3]};
     return innings(20,p,bat.squad,field.squad,true,target);
   }
   try{
     const m=play(x,y,0,0),r=play(y,x,1000000,m.balls,m.score+1);
     t.finished++;t.balls+=m.balls+r.balls;
     t.one+=m.balls;t.two+=r.balls;t.runs+=m.score;t.allOut+=m.allOut;
     t.chase+=r.score>m.score?1:r.score===m.score?.5:0;
     for(const inn of [m,r]) t[inn.balls<78?"fast":inn.balls>96?"slow":"inRange"]++;
     for(const team of [A,B])team.squad.forEach((v,id)=>{
       t.turns[id<4?0:id===4?1:id<7?2:3]+=v.bat+v.bowl+v.field+v.catchBat;
     });
     if(m.score===r.score)t.ties++;
     else if((m.score>r.score)===first)t.wins++;
   }catch(loser){
     if(loser==="stalled")t.stalled++;
     else if(loser===A||loser===B){t.forfeit++;t.forfeitWins+=+(loser===B)}
     else throw loser;
   }
   t.subGames+=+(A.bench.size+B.bench.size>0);t.retireGames+=+(before<t.retired);t.extensionGames+=+(ext<t.stage2);
   for(const team of [A,B])team.squad.forEach((v,id)=>assert(v.bowl<=(id<4?(extend?12:6):id===4?0:id<7?12:24)));
 }
 assert.equal(t.finished+t.forfeit+t.stalled,size);
 if(kind==="reconnect"||kind==="clean")assert.equal(t.finished,size);
 if(kind==="outage")assert.equal(t.stalled,size);
 return t;
}
module.exports={trial};
if(require.main!==module){
 // Imported by another offline experiment.
}else if(isMainThread){
 const results=[];
 for(const plan of Object.keys(plans)){
   const w=new Worker(__filename,{workerData:plan});
   w.on("message",row=>{
     results.push(row);console.error(results.length*n,row.kind,row.plan,row.finished);
     if(results.length===40){
       assert.equal(results.length*n,200000);
       results.sort((a,b)=>a.start-b.start||a.plan.localeCompare(b.plan));
       console.log(JSON.stringify({seed,plans,results},null,2));
     }
   });
 }
}else scenarios.forEach((kind,i)=>parentPort.postMessage(trial(kind,workerData,seed+i*n)));
