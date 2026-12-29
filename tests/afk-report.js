const {results}=require("../samples/afk-t20.json");
const assert=require("node:assert/strict");
assert.equal(new Set(results.map(r=>r.kind+r.plan)).size,40);
const total=(rs,k)=>rs.reduce((a,b)=>a+b[k],0);
assert.equal(total(results,"n"),200000);
const lines=["scenario,plan,matches,played,forfeit,stalled,completed %,affected side points % including forfeits,affected side points % played only,sub games,retirement games,extension games"];
for(const r of results){
 assert.equal(r.finished+r.forfeit+r.stalled,5000);
 const pts=r.wins+r.ties/2;
 const pct=(a,b)=>b?(100*a/b).toFixed(2):"";
 lines.push([r.kind,r.plan,r.n,r.finished,r.forfeit,r.stalled,pct(r.finished,r.n),pct(pts+r.forfeitWins,r.n-r.stalled),pct(pts,r.finished),r.subGames,r.retireGames,r.extensionGames].join(","));
}
require("node:fs").writeFileSync("samples/afk-t20.csv",lines.join("\n")+"\n");
for(const plan of ["all","none","one","two","noExtension"]){
 const list=results.filter(r=>plan==="all"||r.plan===plan);
 console.log(plan,...["n","finished","forfeit","stalled"].map(k=>total(list,k)));
}
for(const kind of new Set(results.map(r=>r.kind))){
 const rows=results.filter(r=>r.kind===kind);
 console.log(kind,...["none","one","two","noExtension"].map(p=>rows.find(r=>r.plan===p).finished/50),...rows.filter(r=>r.plan==="two").map(r=>[r.wins+r.ties/2+r.forfeitWins,r.finished,r.subGames,r.retireGames,r.extensionGames]));
}
