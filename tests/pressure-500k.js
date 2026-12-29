const {Worker,workerData,isMainThread,parentPort}=require('node:worker_threads')
const {league}=require('./ranking-million')
const {pressure}=require('../systems/pressure-trial')
const fs=require('node:fs')
const assert=require('node:assert/strict')
function run(n,hooks={}){
 const counts={close:0,rescue:0,finish:0,deniedBat:0,deniedBowl:0,setWickets:0,drops:0,clutchCatches:0}
 const varying=n%8>=4
 const trial={...hooks,
  init(players,rnd){
   for(const p of players){
    p.nerve=varying?(rnd()-.5)*.8:0
    for(const s of [p.a,p.b])Object.assign(s,{pb:0,pr:0,po:0,pd:0,pc:0,pw:0,quality:0,pquality:0,fieldNet:0,fieldN:0})
   }
  },
  before({on,bow,need,left,w,score,u,v}){
   const x=pressure({need,balls:left,wickets:10-w,score,batRuns:u.runs,batBalls:u.count||0,conceded:v.cost||0,bowled:v.count||0})
   for(const k of ['close','rescue','finish'])if(x[k])counts[k]++
   if(x.close&&!x.bat)counts.deniedBat++
   if(x.close&&!x.bowl)counts.deniedBowl++
   // Behaviour changes on the actual situation, independent of bonus eligibility.
   const clamp=v=>Math.min(1,Math.max(0,v))
   return {...x,batSkill:clamp(on.bat+((x.close||x.rescue||x.finish)?on.nerve:0)),
     bowlSkill:clamp(bow.bowl+((x.close||x.finish)?bow.nerve:0))}
  },
  catch(f,n,out,x){
   const weight=(x.close||x.finish||x.rescue)?1.5:1
   f.s.fieldNet+=weight*(Number(out)-1/n);f.s.fieldN+=weight
   if(out&&weight>1)counts.clutchCatches++
   if(!out)counts.drops++
  },
  after({on,bow,u,v,context:x,out,runs,chance,shot}){
   u.count=(u.count||0)+1;v.count=(v.count||0)+1;v.cost=(v.cost||0)+runs
   const a=on.s,b=bow.s
   const set=u.runs>=30
   if(set&&out)counts.setWickets++
   // Partial credit for creating a chance rather than relying on catch luck.
   const realized=3*Number(out)-runs
   const expected=chance?3/chance-Math.ceil(shot/2)*(1-1/chance):realized
   const adj=.5*(expected-realized)+Number(set&&out)
   b.quality+=adj
   if(x.bat){a.pb++;a.pr+=runs;a.po+=Number(out)}
   if(x.bowl){b.pd++;b.pc+=runs;b.pw+=Number(out);b.pquality+=adj}
  }
 }
 const result=league(n+10000,trial)
 return {...result,counts,varying}
}
module.exports={run}
if(require.main===module && isMainThread){
 const results=[]
 for(let i=0;i<8;i++){
   new Worker(__filename,{workerData:i}).on('message',r=>{
    results.push(r)
    if(results.length%100===0)console.log(results.length*1000,'matches')
    if(results.length===500){
     results.sort((a,b)=>a.index-b.index)
     results.forEach((r,i)=>assert.equal(r.index,i+10000))
     fs.writeFileSync('tests/pressure-data.log',JSON.stringify(results))
    }
   })
 }
}else if(require.main===module) for(let i=workerData;i<500;i+=8)parentPort.postMessage(run(i))
