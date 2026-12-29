const fs=require('node:fs'),assert=require('node:assert/strict')
const data=require.main===module?JSON.parse(fs.readFileSync('tests/pressure-data.log')):[]
if(require.main===module)assert.equal(data.length,500)
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
function z(a){
 const m=mean(a),sd=Math.sqrt(mean(a.map(x=>(x-m)**2)))||1
 return a.map(x=>(x-m)/sd)
}
function rank(a){
 const idx=a.map((_,i)=>i).sort((i,j)=>a[i]-a[j]),ans=[]
 for(let i=0,j;i<a.length;i=j){
  j=i+1
  while(j<a.length&&a[idx[j]]===a[idx[i]])j++
  for(let k=i;k<j;k++)ans[idx[k]]=(i+j-1)/2
 }
 return z(ans)
}
const corr=(a,b)=>mean(a.map((x,i)=>x*b[i]))
function study(l,custom){
 const players=l.players,groups=[...Map.groupBy(players,p=>p.role).values()]
 function features(half){
  const rows=[]
  for(const g of groups){
   const sum=k=>g.reduce((s,p)=>s+p[half][k],0)
   const norm=(key,n)=>sum(key)/Math.max(1,sum(n))
   const br=norm('runs','balls'),bo=norm('out','balls'),pr=norm('pr','pb'),po=norm('po','pb')
   const ec=norm('conceded','bowled'),wr=norm('wickets','bowled'),pc=norm('pc','pd'),pw=norm('pw','pd')
   const q=norm('quality','bowled'),pq=norm('pquality','pd')
   for(const p of g){
    const s=p[half]
    rows[p.id]={
     bat:(extra,cost)=>((s.runs-s.balls*br)-cost*(s.out-s.balls*bo)+extra*(s.pr-s.pb*pr-cost*(s.po-s.pb*po)))/(s.balls+extra*s.pb+90),
     bowl:(extra,quality)=>(s.bowled*ec-s.conceded+3*(s.wickets-wr*s.bowled)+quality*(s.quality-q*s.bowled)
       +extra*(s.pd*pc-s.pc+3*(s.pw-pw*s.pd)+quality*(s.pquality-pq*s.pd)))/(s.bowled+extra*s.pd+720),
     futureBat:(pressure)=>pressure?(s.pr-s.pb*pr-3*(s.po-po*s.pb))/(s.pb||1):(s.runs-s.balls*br-3*(s.out-s.balls*bo))/(s.balls||1),
     futureBowl:(pressure)=>pressure?(s.pd*pc-s.pc+3*(s.pw-pw*s.pd))/(s.pd||1):(s.bowled*ec-s.conceded+3*(s.wickets-wr*s.bowled))/(s.bowled||1),
     field:s.fieldNet/(30+s.fieldN),rating:s.rating
    }
   }
  }
  return rows
 }
 const A=features('a'),B=features('b')
 function overall(bat,bowl,field,f,win=0){
  const r=z(bat),w=z(bowl),c=z(field),e=z(A.map(x=>x.rating))
  const v=players.map((p,i)=>(1-f-win)*(p.role==='bowl'?w[i]:p.role==='alr'?(r[i]+w[i])/2:r[i])+f*c[i]+win*e[i])
  for(const group of groups){
   const adj=z(group.map(p=>v[p.id]))
   group.forEach((p,j)=>v[p.id]=adj[j])
  }
  return v
 }
 const scores={bat:{},bowl:{},overall:{}}
 const mask=(kind,pressure)=>players.filter(({a,b})=>kind==='bat'?a.balls>=60&&(!pressure||b.pb>=10):
   kind==='bowl'?a.bowled>=60&&(!pressure||b.pd>=10):a.games>=10&&(!pressure||b.pb+b.pd>=10)).map(p=>p.id)
 for(const pressure of [false,true]){
  const bat=B.map(x=>x.futureBat(pressure)),bowl=B.map(x=>x.futureBowl(pressure))
  const target={bat,bowl,overall:overall(bat,bowl,B.map(x=>x.field),.05)}
  const evals={}
  for(const kind of Object.keys(scores)){
    const ids=mask(kind,pressure),subset=a=>rank(ids.map(i=>a[i])),later=subset(target[kind])
    evals[kind]=(key,values)=>(scores[kind][key]??=[]).push(corr(subset(values),later))
  }
  if(custom){custom({players,A,evals,overall});continue}
  for(const bonus of [0,.25,.5,1,2,4]){
   for(const cost of [0,3])evals.bat([bonus,cost].join('/'),A.map(x=>x.bat(bonus,cost)))
   for(const q of [0,1])evals.bowl([bonus,q].join('/'),A.map(x=>x.bowl(bonus,q)))
   for(const q of [0,1])for(const f of [0,.05,.1])for(const win of [0,.1]){
    evals.overall([bonus,q,f,win].join('/'),overall(A.map(x=>x.bat(bonus,0)),A.map(x=>x.bowl(bonus,q)),A.map(x=>x.field),f,win))
   }
  }
 }
 return scores
}
module.exports={study}
if(require.main===module){
const rows=data.map(l=>study(l))
const total=k=>data.reduce((s,l)=>s+l[k],0)
const report={matches:data.length*1000,balls:total('total'),ties:total('ties'),counts:{}}
for(const k in data[0].counts)report.counts[k]=data.reduce((s,l)=>s+l.counts[k],0)
console.log(report)
for(const [kind,base] of Object.entries({bat:'0/0',bowl:'0/0',overall:'0/0/0/0'})){
 const summarize=list=>Object.fromEntries(Object.keys(rows[0][kind]).map(k=>[k,[0,1].map(i=>mean(list.map(r=>r[kind][k][i])))]))
 const train=summarize(rows.slice(0,250)),test=summarize(rows.slice(250))
 const objective=([all,clutch])=>.7*all+.3*clutch
 const winner=Object.keys(train).sort((a,b)=>objective(train[b])-objective(train[a]))[0]
 function delta(i){
  const diffs=rows.slice(250).map(r=>r[kind][winner][i]-r[kind][base][i])
  const m=mean(diffs),err=1.96*Math.sqrt(mean(diffs.map(x=>(x-m)**2))/(diffs.length-1))
  return [m-err,m+err]
 }
 const byNerve=[false,true].map(v=>summarize(rows.slice(250).filter((_,i)=>data[i+250].varying===v)))
 report[kind]={base,winner,train,test,interval:[delta(0),delta(1)],byNerve}
 console.log(kind,base,test[base],winner,test[winner],report[kind].interval)
}
fs.writeFileSync('samples/pressure-report.json',JSON.stringify(report,null,2))

}
