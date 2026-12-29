const {results,seed}=require("../samples/season-million.json");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const sum=(a,k)=>a.reduce((n,r)=>n+r[k],0);
assert.equal(sum(results,"n"),1000000);
assert.equal(results.length,100);
const kinds=[...new Set(results.map(r=>r.kind))];
assert.equal(kinds.length,9);
for(const [i,r] of results.entries()){
 assert.equal(r.start,seed+i*10000);
 assert.equal(r.plan,"two");
 assert(r.acting);
 assert.equal(r.finished+r.stalled+r.forfeit,r.n);
 assert(r.ties+r.wins<=r.finished && r.forfeitWins<=r.forfeit);
 assert(r.subGames<=r.n && r.subs<=4*r.subGames);
 assert.equal(r.one+r.two,r.balls);
 assert.equal(r.inRange+r.slow+r.fast,2*r.finished);
 assert(r.one<=120*r.finished && r.two<=120*r.finished);
 if(r.kind==="clean")assert.equal(r.subs+r.retired+r.stage2+r.drops+r.pauses,0);
}
const rows=[["Scenario","Matches","Played","Forfeits","Stalled","Played %","Affected points % incl forfeits","Chaser % played only","First balls","Second balls","Overall balls","First runs","All out first %","13-16 %","Shorter %","Longer %","Sub games","Retirement games","Extension games","Acting appointments","BAT decisions","WK decisions","AR decisions","BOWL decisions"]];
for(const kind of [...kinds,"disruptions","total"]){
 const a=results.filter(r=>kind==="total"||(kind==="disruptions"?r.kind!=="clean":r.kind===kind));
 const s=k=>sum(a,k);
 const n=s("n"),p=s("finished");
 if(kinds.includes(kind))assert.equal(n,kind==="clean"?200000:100000);
 const vals=[n,p,s("forfeit"),s("stalled"),100*p/n,100*(s("wins")+s("forfeitWins")+s("ties")/2)/(n-s("stalled")),
  100*s("chase")/p,s("one")/p,s("two")/p,s("balls")/(2*p),s("runs")/p,100*s("allOut")/p,
  ...["inRange","fast","slow"].map(k=>50*s(k)/p),...["subGames","retireGames","extensionGames","appointments"].map(s),
  ...[4,1,2,4].map((count,j)=>a.reduce((z,r)=>z+r.turns[j],0)/(2*p*count))];
 rows.push([kind,...vals.map(v=>+v.toFixed(4))]);
}
const csv=rows.map(r=>r.join(",")).join("\n")+"\n";
fs.writeFileSync("samples/season-million.csv",csv);
console.log(csv);
