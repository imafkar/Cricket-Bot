const {results}=require("../samples/history-t20.json"),assert=require("node:assert/strict");
const fs=require("node:fs");
assert.equal(new Set(results.map(r=>[r.habit,r.style,r.mode].join())).size,16);
for(const r of results){
  assert.equal(r.n,12500);
  for(const t of [r.one,r.two]){
    assert.equal(t.short+t.inRange+t.long,r.n);
    assert(t.balls<=120*r.n && t.balls>=r.n);
  }
  assert(r.ties+r.wins<=r.n && r.read.calls>=r.read.won);
}
const rows=[["group","matches","first balls","second balls","pooled balls","under 78 %","78-96 %","over 96 %","challenges with history %","non-tied prediction set %","reader catch %","blind catch %","chaser or reader points %","first runs","all out first %"]];
function summary(label,data){
  const sum=f=>data.reduce((s,r)=>s+f(r),0);
  const n=sum(r=>r.n);
  const total=key=>sum(r=>r.one[key]+r.two[key]);
  const ratio=(a,b)=>100*sum(a)/sum(b);
  const vals=[sum(r=>r.one.balls)/n,sum(r=>r.two.balls)/n,total("balls")/(2*n),
   ...["short","inRange","long"].map(k=>50*total(k)/n),
   ...["history","informative","won"].map(k=>ratio(r=>r.read[k],r=>r.read.calls)),
   ratio(r=>r.blind.won,r=>r.blind.calls),label==="all"?NaN:100*sum(r=>r.wins+r.ties/2)/n,sum(r=>r.one.score)/n,100*sum(r=>r.one.allOut)/n];
  rows.push([label,n,...vals.map(v=>Number.isFinite(v)?v.toFixed(2):"")]);
}
summary("all",results);
for(const mode of ["equal","edge"]){
 const d=results.filter(r=>r.mode===mode);
 summary(mode,d);
 for(const s of ["attack","cautious","random","repeat","favorite","vary"])summary(mode+" "+s,d.filter(r=>[r.habit,r.style].includes(s)));
}
const csv=rows.map(r=>r.join(",")).join("\n")+"\n";
fs.writeFileSync("samples/history-t20.csv",csv);
console.log(csv);
