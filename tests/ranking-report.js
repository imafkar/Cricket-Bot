// Run after ranking-million.js. Select on 500 leagues, report on the other 500.
const fs=require('node:fs'),assert=require('node:assert/strict')
const leagues=JSON.parse(fs.readFileSync('tests/ranking-data.log'))
assert.equal(leagues.length,1000)
leagues.forEach((l,i)=>assert.equal(l.index,i))
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
function z(a){
 const m=mean(a),sd=Math.sqrt(mean(a.map(v=>(v-m)**2)))||1
 return a.map(v=>(v-m)/sd)
}
function ranks(a){
 const order=a.map((_,i)=>i).sort((i,j)=>a[i]-a[j]),r=[]
 for(let i=0,j;i<a.length;i=j){
   j=i+1
   while(j<a.length&&a[order[j]]===a[order[i]])j++
   for(let k=i;k<j;k++)r[order[k]]=(i+j-1)/2
 }
 return z(r)
}
const corr=(x,y)=>mean(x.map((v,i)=>v*y[i]))
const roles=['bat','wk','alr','bowl']
const skill=p=>({bat:p.bat,wk:p.bat,alr:(p.bat+p.bowl)/2,bowl:p.bowl}[p.role])*.9+.1*p.field
function features(players,half){
 const out=[]
 for(const role of roles){
   const group=players.filter(p=>p.role===role)
   const sum=k=>group.reduce((n,p)=>n+p[half][k],0)
   const rate=(x,n)=>sum(x)/Math.max(1,sum(n))
   const r=rate('runs','balls'),d=rate('out','balls'),c=rate('conceded','bowled'),w=rate('wickets','bowled'),f=sum('catches')/Math.max(1,sum('catches')+sum('drops'))
   for(const p of group){
     const a=p[half],n=a.catches+a.drops
     out[p.id]={...a,
       bat:(cost,k)=>(a.runs-r*a.balls-cost*(a.out-d*a.balls))/(a.balls+k||1),
       bowl:(cost,k)=>(c*a.bowled-a.conceded+cost*(a.wickets-w*a.bowled))/(a.bowled+k||1),
       field:(a.catches-n*f)/(n+30)}
   }
 }
 return out
}
function study(league){
 const ps=league.players,A=features(ps,'a'),B=features(ps,'b'),scores={}
 function evaluate(kind,models,eligible,truth,future){
   const ids=ps.filter(eligible).map(p=>p.id)
   const map=fn=>ids.map(i=>fn(A[i],ps[i],i))
   const latent=ranks(map((a,p)=>truth(p))),later=ranks(map((a,p,i)=>future(B[i],p,i)))
   const games=ranks(map(a=>a.games))
   const results=scores[kind]={}
   for(const [name,model] of Object.entries(models)){
     const values=map(model),pred=ranks(values)
     const top=Math.ceil(ids.length*.1),best=ids.map((id,j)=>j).sort((x,y)=>pred[y]-pred[x]).slice(0,top)
     const ideal=ids.map((id,j)=>j).sort((x,y)=>latent[y]-latent[x]).slice(0,top)
     results[name]=[corr(pred,latent),corr(pred,later),corr(pred,games),best.filter(j=>ideal.includes(j)).length/top]
   }
 }
 const bat={runs:a=>a.runs,average:a=>a.runs/Math.max(1,a.out),strike:a=>a.runs/a.balls}
 const bowl={wickets:a=>a.wickets,economy:a=>-a.conceded/a.bowled,strike:a=>a.wickets/a.bowled}
 for(const k of [0,30,90,180,360,720])for(const cost of [0,3,6,12,24]){
   bat[cost+'@'+k]=a=>a.bat(cost,k)
   bowl[cost+'@'+k]=a=>a.bowl(cost,k)
 }
 evaluate('bat',bat,p=>p.a.balls>=60,p=>p.bat,b=>b.bat(6,0))
 evaluate('bowl',bowl,p=>p.a.bowled>=60,p=>p.bowl,b=>b.bowl(6,0))
 const overall={season:a=>a.rating,winRate:a=>a.wins/a.games,points:a=>a.runs+20*a.wickets+10*a.catches,perGame:a=>(a.runs+20*a.wickets+10*a.catches)/a.games}
 function combine(arr,bc,wc,k,field,win,mode,bk=k){
   const batting=z(arr.map(a=>a.bat(bc,k))),bowling=z(arr.map(a=>a.bowl(wc,bk)))
   const catches=z(arr.map(a=>a.field)),rating=z(arr.map(a=>a.rating))
   const values=ps.map(({role},i)=>{
     const a=arr[i],weight=mode==='work'?a.balls/Math.max(1,a.balls+a.bowled):(mode==='equal' && a.bowled) ? 0.5 : {bat:1,wk:1,alr:.5,bowl:0}[role]
     return (1-field-win)*(weight*batting[i]+(1-weight)*bowling[i])+field*catches[i]+win*rating[i]
   })
   // Give equally strong players in each role comparable season ranks.
   for(const role of roles){
     const ids=ps.filter(p=>p.role===role).map(p=>p.id)
     const group=z(ids.map(i=>values[i]))
     ids.forEach((id,j)=>values[id]=group[j])
   }
   return values
 }
 for(const mode of ['role','work','equal'])for(const field of [0,.05,.1])for(const win of [0,.1,.25])for(const [bc,wc] of [[0,12],[3,6],[6,6]]){
   const vals=combine(A,bc,wc,90,field,win,mode)
   overall[[mode,field,win,bc,wc].join('/')]=(a,p,i)=>vals[i]
 }
 for(const mode of ['role','work'])for(const field of [0,.05,.1])for(const win of [0,.1])for(const bk of [180,360,720]){
   const vals=combine(A,0,3,90,field,win,mode,bk)
   overall[[mode,field,win,0,3,bk].join('/')]=(a,p,i)=>vals[i]
 }
 for(const limit of [120,240,480]) evaluate('bowl'+limit,bowl,p=>p.a.bowled>=limit,p=>p.bowl,b=>b.bowl(6,0))
 const future=combine(B,6,6,0,.1,0,'work')
 evaluate('overall',overall,p=>p.a.games>=10,skill,(b,p,i)=>future[i])
 return scores
}
const data=leagues.map(study)
function summary(lo,hi,kind,scenario=null){
 const group=data.slice(lo,hi).filter((_,i)=>scenario===null||leagues[lo+i].scenario===scenario)
 return Object.fromEntries(Object.keys(group[0][kind]).map(name=>[name,[0,1,2,3].map(j=>+mean(group.map(g=>g[kind][name][j])).toFixed(5))]))
}
const report={matches:1000000,balls:leagues.reduce((s,l)=>s+l.total,0),ties:leagues.reduce((s,l)=>s+l.ties,0),columns:['skillSpearman','futureSpearman','gamesSpearman','topDecileOverlap']}
for(const kind of ['bat','bowl','overall','bowl120','bowl240','bowl480']){
 const train=summary(0,500,kind),test=summary(500,1000,kind)
 const best=Object.keys(train).sort((a,b)=>train[b][0]-train[a][0])[0]
 const scenarios=[0,1,2,3].map(n=>summary(500,1000,kind,n)[best])
 report[kind]={best,train,test,scenarios}
 console.log(kind,best,test[best])

}
fs.writeFileSync('samples/ranking-trial.json',JSON.stringify(report,null,2))
