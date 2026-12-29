const assert=require("node:assert/strict");
const {results}=require("../samples/repeat-t20.json");
assert.equal(results.reduce((a,r)=>a+r.n,0),200000);
assert.equal(new Set(results.map(t=>[t.rule,t.mode,t.style].join())).size,16);
const table=[["rule","mode","style","games","first balls","second balls","overall balls","13-16 %","chaser (equal) or reader (edge) points %","first all out %","XI all 6+ %","BAT turns","WK turns","AR turns","BOWL turns","penalties","extra direct wickets","first score"]];
for(const rule of ["second","third","progressive","none"]){
  for(const mode of ["equal","edge","all"]){
    for(const style of ["all","attack","cautious"]){
      if(mode==="all"&&style!=="all")continue;
      const rows=results.filter(t=>t.rule===rule && (mode==="all"||t.mode===mode) && (style==="all"||t.style===style));
      const sum=k=>rows.reduce((s,t)=>s+t[k],0);
      const n=sum("n");
      assert(n && sum("inRange")<=2*n && sum("wins")+sum("ties")<=n);
      const m=[sum("first")/n,sum("second")/n,(sum("first")+sum("second"))/(2*n),
        50*sum("inRange")/n,mode==="all"?NaN:100*(sum("wins")+sum("ties")/2)/n,
        100*sum("firstOut")/n,50*sum("six")/n,
        ...Object.entries({BAT:4,WK:1,AR:2,BOWL:4}).map(([role,k])=>rows.reduce((s,t)=>s+t.turns[role],0)/(2*k*n)),
        sum("penalties"),sum("extra"),sum("score")/n];
      table.push([rule,mode,style,n,...m.map(v=>isNaN(v)?"":+v.toFixed(4))]);
    }
  }
}
const csv=table.map(r=>r.join(",")).join("\n")+"\n";
require("node:fs").writeFileSync("samples/repeat-t20.csv",csv);
console.log(csv);
