const assert=require("node:assert/strict");
const {results}=require("../samples/captain-200k.json");
const sum=(rows,k)=>rows.reduce((s,r)=>s+r[k],0);
const avg=(rows,k)=>+(sum(rows,k)/rows.length).toFixed(3);
assert.equal(sum(results,"n"),200000);
assert.equal(results.length,14);
for(const mode of ["equal","both","bowling","BAT","WK","AR","BOWL"]){
  const rows=results.filter(r=>r.mode===mode);
  assert.equal(rows.length,2);
  assert.equal(rows[0].n,rows[1].n);
  assert.notEqual(rows[0].style,rows[1].style);
  for(const r of rows)assert.equal(100*(r.wins+r.ties/2)/r.n,r.pointsPct);
  console.log(mode,sum(rows,"n"),avg(rows,"pointsPct"),rows.map(r=>r.pointsPct.toFixed(2)));
  if(mode!=="equal") continue;
  console.log("opposite winners",sum(rows,"flips"),sum(rows,"decisive"),100*sum(rows,"flips")/sum(rows,"decisive"));
  console.log("including ties",sum(rows,"changed")/200);
  for(const k of ["firstRuns","firstBalls","allOutPct","allSixPct"]) console.log(k,avg(rows,k));
  for(const role of Object.keys(rows[0].totals)){
    const t=rows.map(r=>r.totals[role]);
    console.log(role,Object.fromEntries(Object.keys(t[0]).map(k=>[k,avg(t,k)])));
  }
}
