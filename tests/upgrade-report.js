const assert=require("node:assert/strict");
const fs=require("node:fs");
const {results}=require("../samples/upgrades-200k.json");
assert.equal(results.reduce((s,r)=>s+r.n,0),200000);
assert.equal(new Set(results.map(r=>[r.plan,r.mode,r.style].join())).size,32);
const table=[["plan","chasePct","predictionPct","attackPct","cautiousPct","fieldPct","fullSideVsRandomBatPct","catchReplayFlipPct","catchConversionPct","firstRuns","firstBalls","allOutPct","allSixPct","batRuns","keeperRuns","arRuns","bowlerRuns","batTurns","keeperTurns","arTurns","bowlerTurns"]];
for(const plan of ["baseline","bat","catch","both"]){
  const rows=results.filter(r=>r.plan===plan);
  const modes=m=>rows.filter(r=>r.mode===m);
  const eq=modes("equal");
  const sum=f=>eq.reduce((s,r)=>s+f(r),0);
  const mean=f=>sum(f)/2;
  const pct=m=>modes(m).reduce((s,r)=>s+r.pointsPct,0)/2;
  const roles=["BAT","WK","AR","BOWL"];
  const total=k=>sum(r=>roles.reduce((s,l)=>s+r.totals[l][k]*r.totals[l].players,0));
  assert.equal(sum(r=>roles.reduce((s,l)=>s+r.totals[l].players,0)),440000);
  assert.equal(sum(r=>r.totals.WK.bowl+r.totals.BAT.bowl),0);
  assert(total("caught")<=total("field"));
  for(const r of rows){
    assert.equal(r.n,r.mode==="equal"?10000:5000);
    assert.equal(r.pointsPct,100*(r.wins+r.ties/2)/r.n);
  }
  const metrics=[pct("equal"),pct("both"),...modes("both").map(r=>r.pointsPct),pct("field"),pct("BAT"),
    100*sum(r=>r.flips)/sum(r=>r.decisive),100*total("caught")/total("field"),
    ...["firstRuns","firstBalls","allOutPct","allSixPct"].map(k=>mean(r=>r[k])),
    ...["runs","turns"].flatMap(k=>roles.map(l=>mean(r=>r.totals[l][k])))];
  table.push([plan,...metrics.map(v=>v.toFixed(2))]);
}
const csv=table.map(r=>r.join(",")).join("\n")+"\n";
fs.writeFileSync("samples/upgrades-200k.csv",csv);
console.log(csv);
