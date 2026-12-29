// node tests/history-t20.js > samples/history-t20.json
const {side,innings,randomSeed}=require("./balance");
const assert=require("node:assert/strict");
const seed=32816654, n=12500, results=[];
function challenge(seed,habit,reader,stats){
  const rb=randomSeed(seed),rf=randomSeed(seed+4000000);
  const logs=Array.from({length:11},()=>[]);
  return (id,k)=>{
    const log=logs[id],last=log.at(-1);
    // Fielder sees only this batter's previous catch selections in this match.
    const count=Array(k).fill(0);
    if(reader) for(const v of log) if(v<k) count[v]++;
    const most=Math.max(...count);
    const best=count.flatMap((v,i)=>v===most?[i]:[]);
    const guess=best[Math.floor(rf()*best.length)];
    const valid=last!==undefined && last<k;
    let pick=Math.floor(rb()*k);
    if(valid && habit==="repeat" && rb()<.4) pick=last;
    if(valid && habit==="vary" && rb()<.4) pick=(last+1+Math.floor(rb()*(k-1)))%k;
    if(habit==="favorite" && rb()<.4) pick=(id+seed)%k;
    stats.calls++;stats.history+=+(log.length>0);stats.informative+=+(best.length<k);
    stats.won+=+(guess===pick);
    log.push(pick);if(log.length>5)log.shift();
    return guess===pick;
  };
}
function run(style,habit,mode,start){
  const line=()=>({balls:0,short:0,inRange:0,long:0,score:0,allOut:0});
  const one=line(),two=line(),newStat=()=>({calls:0,history:0,informative:0,won:0});
  const read=newStat(),blind=newStat();
  let wins=0,ties=0;
  for(let i=0;i<n;i++){
    const x=side(),y=side(),first=i%2===0;
    const p={boost:true,tail:10,warning:true,read:true,safe:style==="cautious",vary:style==="cautious",
      captain:["middle","spread","front"][Math.floor(i/2)%3]};
    function play(a,b,reader,offset,t,target){
      const s=start+i+offset;
      Math.random=randomSeed(s);
      const catchDuel=challenge(s+2000000,habit,reader,reader?read:blind);
      const r=innings(20,{...p,catchDuel},a,b,true,target);
      t.balls+=r.balls;t.score+=r.score;t.allOut+=+(r.w===10);
      t[r.balls<78?"short":r.balls<=96?"inRange":"long"]++;
      assert.equal(r.challenges,a.reduce((s,v)=>s+v.catchBat,0));
      assert.equal(r.challenges,b.reduce((s,v)=>s+v.field,0));
      return r.score;
    }
    const a=play(x,y,mode==="equal"||!first,0,one);
    const b=play(y,x,mode==="equal"||first,1000000,two,a+1);
    if(a===b)ties++;
    else if(mode==="equal"?b>a:(a>b)===first) wins++;
  }
  return {style,habit,mode,start,n,one,two,read,blind,wins,ties};
}
module.exports={challenge};
if(require.main===module){
const saved=Math.random;
for(const habit of ["random","favorite","repeat","vary"])for(const style of ["attack","cautious"])for(const mode of ["equal","edge"]){
  results.push(run(style,habit,mode,seed+results.length*n));
  console.error(n*results.length,habit,style,mode);
}
Math.random=saved;
assert.equal(n*results.length,200000);
console.log(JSON.stringify({seed,results},null,2));
}
