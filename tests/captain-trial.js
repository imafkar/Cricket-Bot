// Run node tests/captain-trial.js > samples/captain-200k.json
const assert=require("node:assert/strict");
const {roles,side,innings,randomSeed}=require("./balance");
const seed=571280431;
const schedules=["spread","middle","front"];
const results=[];
const labels=["BAT","WK","AR","BOWL"];
function trial(mode,style,n,start,rules={}){
  const totals=Object.fromEntries(labels.map(k=>[k,{players:0,bat:0,bowl:0,runs:0,wkts:0,field:0,caught:0,turns:0,under6:0,idle:0}]));
  let wins=0,ties=0,flips=0,decisive=0,changed=0,last=0,allOut=0,balls=0,runs=0,allSix=0;
  const pairs=mode==="equal";
  for(let i=0;i<n;i++){
    const index=pairs?i>>1:i;
    const captain=schedules[(index>>1)%3],cautious=style==="cautious";
    const params={captain,tail:10,warning:true,read:true,safe:cautious,vary:cautious,boost:rules.boost};
    const inningsSeed=start+index;
    const x=side(),y=side();
    // The test side alternates batting order. In role trials only its opponent has a random player.
    const first=index%2===0;
    if(labels.includes(mode)) (first?y:x)[roles.indexOf(mode)].random=true;
    const ablate=mode==="bowling"||mode==="both";
    function play(bat,field,testBats,offset,target){
      Math.random=randomSeed(inningsSeed+offset);
      const catchRoll=randomSeed(start+i+offset+5000000);
      const guess=rules.guess && (testBats && ["both","field"].includes(mode)?rules.randomGuess:rules.guess);
      return innings(20,{...params,catchRoll,guess,blindBat:!testBats&&mode==="both"},
        bat,field,!testBats||!ablate,target);
    }
    const m=play(x,y,first,0),r=play(y,x,!first,1000000,m.score+1);
    const sign=Math.sign(r.score-m.score);
    if(!sign) ties++;
    else if(pairs?sign>0:(sign<0)===first) wins++;
    if(!pairs) continue;
    if(i%2){
      if(last && sign){decisive++;if(sign!==last) flips++}
      if(last!==sign) changed++;
    }
    last=sign;
    allOut+=m.allOut;balls+=m.balls;runs+=m.score;
    for(const team of [x,y]){
      let min=Infinity;
      team.forEach((t,id)=>{
        const stat=totals[roles[id]];
        const turns=t.bat+t.bowl+t.field+t.catchBat;
        min=Math.min(min,turns);
        stat.players++;stat.turns+=turns;stat.under6+=+(turns<6);stat.idle+=+(turns===0);
        for(const k of ["bat","bowl","runs","wkts","field","caught"])stat[k]+=t[k]||0;
      });
      allSix+=+(min>=6);
    }
  }
  const row={mode,style,n,start,wins,ties,pointsPct:100*(wins+ties/2)/n};
  if(pairs){
    assert.equal(Object.values(totals).reduce((s,t)=>s+t.players,0),22*n);
    assert.equal(totals.WK.bowl+totals.BAT.bowl,0);
    for(const t of Object.values(totals)) for(const k in t) if(k!=="players")t[k]/=t.players;
    Object.assign(row,{flips,decisive,changed,allSixPct:50*allSix/n,firstBalls:balls/n,firstRuns:runs/n,allOutPct:100*allOut/n,totals});
  }
  return row;
}
module.exports={trial};
if(require.main===module){
const saved=Math.random;
let count=0;
for(const mode of ["equal","both","bowling",...labels]){
  for(const style of ["attack","cautious"]){
    const n=mode==="equal"?20000:labels.includes(mode)?15000:10000;
    const row=trial(mode,style,n,seed+count);
    results.push(row);count+=n;
    console.error(count,mode,style,row.pointsPct);
  }
}
Math.random=saved;
assert.equal(count,200000);
console.log(JSON.stringify({seed,count,results},null,2));
}
