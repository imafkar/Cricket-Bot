// node tests/upgrade-trial.js > samples/upgrades-200k.json
const {trial}=require("./captain-trial");
const assert=require("node:assert/strict");
const seed=806510902;
const results=[];
const randomGuess=(_,base,k,max,roll)=>Math.floor(roll()*k);
function guess(history,base,k,max,roll){
  // Only completed picks and public challenge size. A downgrade implies a repeat.
  const previous=history.at(-1);
  if(k<base){
    assert(previous>0);
    return (previous-1)%k;
  }
  const votes=Array(k).fill(0);
  for(let n=1;n<=max;n++){
    if(n===previous) continue;
    votes[(n-1)%k]+=1+history.filter(v=>v===n).length;
  }
  const best=Math.max(...votes);
  const tied=votes.flatMap((v,i)=>v===best?[i]:[]);
  return tied[Math.floor(roll()*tied.length)];
}
const saved=Math.random;
let count=0;
for(const plan of ["baseline","bat","catch","both"]){
  let offset=0;
  for(const [mode,n] of [["equal",10000],["both",5000],["BAT",5000],["field",5000]]){
    for(const style of ["attack","cautious"]){
      const rules={boost:plan==="bat"||plan==="both",guess:["catch","both"].includes(plan)?guess:null,randomGuess};
      const row=trial(mode,style,n,seed+offset,rules);
      results.push({...row,plan});
      count+=n;offset+=n;
      console.error(count,plan,mode,style,row.pointsPct);
    }
  }
}
Math.random=saved;
assert.equal(count,200000);
console.log(JSON.stringify({seed,count,results},null,2));
