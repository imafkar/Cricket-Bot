// node tests/repeat-t20.js > samples/repeat-t20.json
const assert=require("node:assert/strict");
const {side,innings,randomSeed,roles}=require("./balance");
const {challenge}=require("./history-t20");
const seed=715896204, n=12500;
function penaltyFor(rule,t){
  return (base,h,shot,bowl)=>{
    if(!shot || shot!==bowl || base===1 || rule==="none")return base;
    let run=1;
    while(run<5 && h.at(-run)===shot) run++;
    if(run<(rule==="second"?2:3))return base;
    t.penalties++;
    if(rule==="progressive" && run>=5 && base===3){t.extra++;return 1;}
    return base-1;
  };
}
for(const [rule,want] of Object.entries({none:"333333",second:"322222",third:"332222",progressive:"332211"})){
  const f=penaltyFor(rule,{penalties:0,extra:0});
  assert.equal(Array.from({length:6},(_,i)=>f(3,Array(i).fill(6),6,6)).join(""),want);
  assert.equal(f(3,[6,6,6,6,0],6,6),3);
  assert.equal(f(3,[6,6,6,6],6,2),3);
  assert.equal(f(2,[6,6],6,6),rule==="none"?2:1);
  assert.equal(f(3,[6,6,6,6],4,4),3);
}
function trial(rule,mode,style,start){
  const t={rule,mode,style,start,n,penalties:0,extra:0,wins:0,ties:0,first:0,second:0,inRange:0,firstOut:0,
    turns:{BAT:0,WK:0,AR:0,BOWL:0},six:0,score:0};
  const penalty=penaltyFor(rule,t);
  const stats={calls:0,won:0,informative:0,history:0};
  for(let i=0;i<n;i++){
    const x=side(),y=side(),first=i%2===0;
    const habit=["random","favorite","repeat","vary"][(i>>1)%4];
    const p={boost:true,tail:10,penalty,read:true,safe:style==="cautious",vary:style==="cautious",
      captain:["middle","spread","front"][Math.floor(i/8)%3]};
    function play(a,b,reader,offset,target){
      const s=start+i+offset;
      Math.random=randomSeed(s);
      const catchDuel=challenge(s+2000000,habit,true,stats);
      const r=innings(20,{...p,catchDuel},a,b,reader,target);
      t.inRange+=+(r.balls>=78&&r.balls<=96);
      assert.equal(r.challenges,a.reduce((sum,v)=>sum+v.catchBat,0));
      return r;
    }
    const a=play(x,y,mode==="equal"||!first,0);
    const b=play(y,x,mode==="equal"||first,1000000,a.score+1);
    t.first+=a.balls;t.second+=b.balls;t.firstOut+=a.allOut;t.score+=a.score;
    if(a.score===b.score)t.ties++;
    else if(mode==="equal"?b.score>a.score:(a.score>b.score)===first)t.wins++;
    for(const team of [x,y]){
      let min=Infinity;
      team.forEach((r,id)=>{
        const d=r.bat+r.bowl+r.field+r.catchBat;
        t.turns[roles[id]]+=d;min=Math.min(min,d);
      });
      t.six+=+(min>=6);
    }
  }
  assert.equal(Object.values(t.turns).reduce((a,b)=>a+b),2*(t.first+t.second+stats.calls));
  return t;
}
module.exports={penaltyFor};
if(require.main===module){
const results=[],saved=Math.random;
for(const rule of ["second","third","progressive","none"]){
  for(const mode of ["equal","edge"]) for(const style of ["attack","cautious"]){
    results.push(trial(rule,mode,style,seed+(results.length%4)*n));
    console.error(n*results.length,rule,mode,style);
  }
}
Math.random=saved;
assert.equal(results.length*n,200000);
console.log(JSON.stringify({seed,results},null,2));
}
