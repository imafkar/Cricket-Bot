/* Run after node tests/balance.js 5000 87645123 trial > samples/balance-200k.json */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {results}=require("../samples/balance-200k.json");
assert.equal(results.length,40);
assert.equal(results.reduce((n,r)=>n+r.games,0),200000);
assert.equal(new Set(results.map(r=>[r.plan,r.style,r.mode].join("/"))).size,40);
const plans=[...new Set(results.map(r=>r.plan))];
const headers=["Plan","Chasing %","Reader attack %","Reader cautious %","Reader pooled %","All 11 get 6+ %","Players below 6 per XI","Least active","Within-team CV","BAT","WK","AR","BOWL","First innings balls","Over 20 %","All out %","Catch challenges"];
const rows=plans.map(plan=>{
  const data=results.filter(r=>r.plan===plan);
  const equal=data.filter(r=>r.mode==="equal"),reader=data.filter(r=>r.mode==="reader");
  assert.equal(equal.length,2);
  assert.equal(reader.length,2);
  const avg=fn=>equal.reduce((s,r)=>s+fn(r),0)/2;
  for(const r of data){
    assert.equal(r.games,5000);
    assert(r.wins+r.ties<=r.games);
    assert(r.first.balls<=120 && r.first.w<=10);
    assert(Math.abs(r.pointsPct-100*(r.wins+r.ties/2)/r.games)<0.0001);
  }
  const pct=style=>reader.find(r=>r.style===style).pointsPct;
  return [plan,...[avg(r=>r.pointsPct),pct("attack"),pct("cautious"),(pct("attack")+pct("cautious"))/2,
    avg(r=>r.everySixPct),avg(r=>r.lowPerXI),avg(r=>r.minimum),avg(r=>r.cv),
    ...["BAT","WK","AR","BOWL"].map(k=>avg(r=>r.roles[k].turns)),avg(r=>r.first.balls),
    avg(r=>100*r.first.lastOver),avg(r=>100*r.first.allOut),avg(r=>r.first.challenges)].map(v=>v.toFixed(2))];
});
const table=[headers,...rows].map(r=>r.join(",")).join("\n")+"\n";
fs.writeFileSync("samples/balance-200k.csv",table);
console.log(table);
