// Offline ranked T20 leagues. No production writes. Run from project root with Node 22.
const {Worker,workerData,isMainThread,parentPort}=require('node:worker_threads')
const {randomSeed}=require('./balance')
const rules=require('../systems/rules')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const roles=['bat','wk','alr','bowl'],slots=[4,1,2,4],seed=831720
const blank=()=>({games:0,runs:0,balls:0,out:0,conceded:0,bowled:0,wickets:0,catches:0,drops:0,rating:1000,wins:0})
function league(index,trial){
 const rnd=randomSeed(seed+index),int=n=>Math.floor(rnd()*n)
 function shuffle(a){for(let i=a.length-1;i;i--){let j=int(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
 let id=0
 const pools=slots.map((n,k)=>Array.from({length:12*n},()=>{
   const skill=rnd()
   return {id:id++,role:roles[k],weight:index%2?0.12+1.76*rnd():1,
     bat:.7*rnd()+.3*skill,bowl:.7*rnd()+.3*skill,field:rnd(),a:blank(),b:blank()}
 }))
 const players=pools.flat(),scenario=index%4
 if(trial)trial.init(players,rnd,index)
 let total=0,ties=0
 function innings(team,opp,target){
   const order=shuffle(team.slice(0,5)).concat(shuffle(team.slice(5,7)),shuffle(team.slice(7)))
   const [a,b,c,d]=shuffle(opp.slice(7)),[e,f]=shuffle(opp.slice(5,7))
   const schedule=int(2)?[a,b,c,d,a,b,e,f,c,d,e,f,a,b,c,d,a,b,c,d]:[a,b,e,c,d,a,b,f,c,d,a,b,e,c,d,a,b,f,c,d]
   if(scenario>=2){const part=shuffle(opp.slice(0,4));for(const j of [3,7,12,16])schedule[j]=part.pop()}
   const inn={stats:[],balls:0}
   for(const p of team)inn.stats[p.id]={runs:0,hist:[],log:[]}
   for(const p of opp)inn.stats[p.id]={streak:0}
   let on=order[0],off=order[1],score=0,w=0
   for(let i=0;i<120;i++){
     inn.balls=i
     const bow=schedule[Math.floor(i/6)],u=inn.stats[on.id],v=inn.stats[bow.id],range=rules.rangeFor(on,'bat',inn)
     const max=range.max,need=target-score,left=120-i
     const context=trial?.before({on,bow,need,left,w,score,u,v})
     const batSkill=context?.batSkill??on.bat,bowlSkill=context?.bowlSkill??bow.bowl
     // Strategies use only past picks and public match state.
     let shot=1+int(max)
     if(rnd()<batSkill){
       shot=Math.max(shot,1+int(max))
       if(shot===u.lastShot&&u.repeat>=2&&rnd()<.8)shot=1+shot%max
       if(need<=max&&left<=3)shot=Math.max(shot,need)
     }else if(rnd()<.42)shot=Math.min(max,on.favorite)
     if(!range.min&&left>1&&rnd()<.04)shot=0
     let delivery=1+int(6)
     if(rnd()<bowlSkill){
       delivery=u.hist.length&&rnd()<.55?Math.min(max,u.hist[int(u.hist.length)]):Math.max(1+int(max),1+int(max))
       if(left===1&&need===max)delivery=max
     }
     if(v.streak===2&&rnd()<.15)delivery=0
     let out=shot===delivery,runs=out?0:shot
     let chance=0
     if(out&&shot){
       const n=rules.protection(on,inn,shot)
       if(n>1){
         const j=int(10),fielder=opp[rnd()<.5?4:j>=4?j+1:j]
         const pick=rnd()<(1-batSkill)*.6?on.favorite%n:int(n)
         let guess=int(n)
         if(u.log.length&&rnd()<fielder.field)guess=u.log[int(u.log.length)]%n
         u.log.push(pick);if(u.log.length>5)u.log.shift()
         out=guess===pick
         chance=n
         if(trial)trial.catch(fielder,n,out,context)
         if(out)fielder.s.catches++
         else{fielder.s.drops++;runs=Math.ceil(shot/2)}
       }
     }
     if(trial)trial.after({on,bow,u,v,context,out,runs,chance,shot})
     rules.consume(u,i,shot);u.hist.push(shot);if(u.hist.length>8)u.hist.shift()
     total++;score+=runs;u.runs+=runs;on.s.runs+=runs;on.s.balls++;bow.s.bowled++;bow.s.conceded+=runs
     if(out){
       v.streak=(v.streak+1)%3;bow.s.wickets++;on.s.out++
       if(++w===10)break
       on=order[w+1]
     }else{v.streak=0;if(runs%2)[on,off]=[off,on]}
     if(score>=target)break
     if(i%6===5)[on,off]=[off,on]
   }
   return score
 }
 for(let m=0;m<1000;m++){
   const A=[],B=[]
   for(let k=0;k<4;k++){
     const pool=pools[k],n=slots[k]
     for(const p of pool)p.key=-Math.log(1-rnd())/p.weight
     pool.sort((a,b)=>a.key-b.key)
     const pick=shuffle(pool.slice(0,2*n));A.push(...pick.slice(0,n));B.push(...pick.slice(n))
   }
   for(const p of [...A,...B]){p.s=m<500?p.a:p.b;p.s.games++;p.favorite=1+int(6)}
   trial?.startGame?.(A,B,m)
   const first=innings(A,B,Infinity),second=innings(B,A,first+1)
   trial?.endGame?.(A,B,m)
   if(first===second){ties++;continue}
   const W=first>second?A:B,L=first>second?B:A
   const avg=t=>t.reduce((a,p)=>a+p.s.rating,0)/11
   const move=Math.round(24/(1+10**((avg(W)-avg(L))/400)))
   for(const p of W){p.s.rating+=move;p.s.wins++}
   for(const p of L)p.s.rating-=move
 }
 for(const half of ['a','b']){
   const sum=k=>players.reduce((n,p)=>n+p[half][k],0)
   assert.equal(sum('games'),11000);assert.equal(sum('runs'),sum('conceded'))
   assert.equal(sum('out'),sum('wickets'));assert.equal(sum('balls'),sum('bowled'))
 }
 return {index,scenario,total,ties,players:players.map(({id,role,bat,bowl,field,a,b})=>({id,role,bat,bowl,field,a,b}))}
}
module.exports={league}
if(require.main===module && isMainThread){
 const count=1000,threads=8,results=[]
 for(let i=0;i<threads;i++){
   const worker=new Worker(__filename,{workerData:{i,threads,count}})
   worker.on('message',r=>{
     results.push(r)
     if(results.length%100===0)console.log(results.length*1000,'matches finished')
     if(results.length===count){
       results.sort((a,b)=>a.index-b.index)
       fs.writeFileSync('tests/ranking-data.log',JSON.stringify(results))
     }
   })
 }
}else if(require.main===module){
 const {i,threads,count}=workerData
 for(let k=i;k<count;k+=threads)parentPort.postMessage(league(k))
}
