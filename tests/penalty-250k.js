const {Worker,workerData,isMainThread,parentPort}=require('node:worker_threads')
const {run}=require('./pressure-500k')
const {study}=require('./pressure-report')
const fs=require('node:fs'),assert=require('node:assert/strict')
const models={positive:x=>Math.max(0,x),symmetric:x=>x,soft:x=>x<0?.5*x:x,
 heavy:x=>x<0?2*x:x,capped:x=>Math.max(-10,x),harsh:x=>x<0?x-5:x}
function simulate(i){
 const games=[],counts={negativeBat:0,negativeBowl:0,bat:0,bowl:0}
 const l=run(20000+i,{
  startGame(A,B,m){if(m<500)for(const p of [...A,...B])p.prev={...p.s}},
  endGame(A,B,m){
   if(m>=500)return
   for(const p of [...A,...B]){
    const diff=k=>p.s[k]-p.prev[k]
    games.push({id:p.id,balls:diff('balls'),runs:diff('runs'),bowled:diff('bowled'),net:3*diff('wickets')-diff('conceded')+diff('quality'),
     pb:diff('pb'),pr:diff('pr'),pd:diff('pd'),pn:3*diff('pw')-diff('pc')+diff('pquality')})
   }
  }
 })
 assert.equal(games.length,11000)
 const rates={}
 for(const [role,group] of Map.groupBy(games,g=>l.players[g.id].role)){
  const sum=k=>group.reduce((a,g)=>a+g[k],0)
  rates[role]=[sum('runs')/(sum('balls')||1),sum('pr')/(sum('pb')||1),sum('net')/(sum('bowled')||1),sum('pn')/(sum('pd')||1)]
 }
 const totals=l.players.map(()=>Object.fromEntries(Object.keys(models).map(k=>[k,[0,0]])))
 for(const g of games){
   const [r,pr,c,pc]=rates[l.players[g.id].role]
   const b=g.runs-g.balls*r+.25*(g.pr-g.pb*pr)
   const w=g.net-g.bowled*c+.25*(g.pn-g.pd*pc)
   if(g.balls)counts.bat++
   if(g.bowled)counts.bowl++
   if(b<0)counts.negativeBat++
   if(w<0)counts.negativeBowl++
   for(const [key,f] of Object.entries(models)){const a=totals[g.id][key];a[0]+=f(b);a[1]+=f(w)}
 }
 const scores=study(l,({players,A,evals,overall})=>{
  for(const key in models){
   const bat=players.map(({id,a})=>totals[id][key][0]/(a.balls+.25*a.pb+90))
   const bowl=players.map(({id,a})=>totals[id][key][1]/(a.bowled+.25*a.pd+720))
   if(key==='symmetric')A.forEach((a,j)=>{
    assert.ok(Math.abs(a.bat(.25,0)-bat[j])<1e-8)
    assert.ok(Math.abs(a.bowl(.25,1)-bowl[j])<1e-8)
   })
   evals.bat(key,bat);evals.bowl(key,bowl);evals.overall(key,overall(bat,bowl,A.map(x=>x.field),0))
  }
 })
 return {i,counts,scores,balls:l.total,ties:l.ties}
}
if(isMainThread){
 const rows=[]
 for(let i=0;i<6;i++)new Worker(__filename,{workerData:i}).on('message',row=>{
  rows.push(row)
  if(rows.length%50===0)console.log(rows.length*1000)
  if(rows.length!==250)return
  rows.sort((a,b)=>a.i-b.i);rows.forEach((r,i)=>assert.equal(i,r.i))
  const sum=f=>rows.reduce((a,b)=>a+f(b),0)
  const report={matches:250000,balls:sum(r=>r.balls),ties:sum(r=>r.ties),counts:{}}
  for(const k in row.counts)report.counts[k]=sum(r=>r.counts[k])
  for(const type of ['bat','bowl','overall']){
   report[type]={}
   for(const key in models)report[type][key]=[0,1].map(i=>sum(r=>r.scores[type][key][i])/250)
  }
  fs.writeFileSync('samples/penalty-report.json',JSON.stringify(report,null,2))
  console.log(report)
 })
}else for(let i=workerData;i<250;i+=6)parentPort.postMessage(simulate(i))
