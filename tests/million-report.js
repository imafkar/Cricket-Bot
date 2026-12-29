const assert=require("node:assert/strict");
const fs=require("node:fs");
const {results,plans}=require("../samples/million.json");
assert.equal(results.reduce((s,r)=>s+r.n,0),1000000);
assert.equal(new Set(results.map(r=>[r.plan,r.mode,r.style].join())).size,60);
const rows=[["plan","first balls","second balls","mean balls","13-16 pct","chase pct","reader pct","attack reader","cautious reader","spam pct","665 pct","BAT","WK","AR","BOWL","all six pct","all out pct","first runs","penalties","direct overrides"]];
for(const plan of Object.keys(plans)){
 const all=results.filter(r=>r.plan===plan);
 const eq=all.filter(r=>r.mode==="equal");
 const reg=all.filter(r=>r.mode==="equal"||r.mode==="edge");
 const sum=(list,k)=>list.reduce((s,r)=>s+r[k],0);
 const pts=(mode,style)=>{
   const a=all.filter(r=>r.mode===mode&&(!style||r.style===style));
   return 100*(sum(a,"wins")+sum(a,"ties")/2)/sum(a,"n");
 };
 assert.equal(sum(reg,"n"),80000);
 assert.equal(sum(eq,"n"),40000);
 for(const r of all){
   assert(r.wins+r.ties<=r.n && r.inRange<=2*r.n && r.won<=r.calls);
   assert(r.first<=120*r.n && r.second<=120*r.n);
 }
 const vals=[sum(reg,"first")/80000,sum(reg,"second")/80000,(sum(reg,"first")+sum(reg,"second"))/160000,
   sum(reg,"inRange")/1600,pts("equal"),pts("edge"),pts("edge","attack"),pts("edge","cautious"),pts("spam"),pts("cycle"),
   ...Object.entries({BAT:4,WK:1,AR:2,BOWL:4}).map(([k,c])=>eq.reduce((s,r)=>s+r.turns[k],0)/(80000*c)),
   sum(eq,"six")/800,sum(reg,"allOut")/800,sum(reg,"score")/80000,sum(reg,"penalties"),sum(reg,"extra")];
 rows.push([plan,...vals.map(v=>+v.toFixed(3))]);
}
const csv=rows.map(r=>r.join(",")).join("\n")+"\n";
fs.writeFileSync("samples/million.csv",csv);
console.log(csv);
