// node tests/million.js > samples/million.json
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");
const assert=require("node:assert/strict");
const {side,innings,randomSeed,roles}=require("./balance");
const {challenge}=require("./history-t20");
const {penaltyFor}=require("./repeat-t20");
const plans={
 progressive:{},second:{rule:"second"},third:{rule:"third"},none:{rule:"none"},
 highSecond:{high:true},fourth:{four:true},noHistory:{blind:true},
 noTail:{tail:0},freeTail:{free:true},shortAR:{ar:[10,25,2]}
};
const seed=164703088;
function run(plan,mode,style,start,n){
 const config=plans[plan];
 const t={plan,mode,style,start,n,wins:0,ties:0,first:0,second:0,score:0,inRange:0,allOut:0,
   penalties:0,extra:0,six:0,turns:{BAT:0,WK:0,AR:0,BOWL:0},calls:0,won:0,history:0,informative:0};
 const standard=penaltyFor(config.rule||"progressive",t);
 const penalty=(base,h,shot,bowl)=>{
   if(base===3 && config.four && shot>0 && shot===bowl && h.at(-1)===shot && h.at(-2)===shot && h.at(-3)===shot){
     t.penalties++;t.extra++;return 1;
   }
   if(config.high && base>1 && shot>=4 && shot===bowl && h.at(-1)===shot && h.at(-2)!==shot){
     t.penalties++;return base-1;
   }
   return standard(base,h,shot,bowl);
 };
 const stress=mode==="spam"||mode==="cycle";
 for(let i=0;i<n;i++){
   const x=side(),y=side(),first=i%2===0;
   const habit=["random","favorite","repeat","vary"][(i>>1)%4];
   const p={penalty,read:true,safe:style==="cautious",vary:style==="cautious",free:config.free,
    thresholds:[[35,50,6],[30,45,6],config.ar||[15,30,2],[0,config.tail??10,1]],
    captain:["middle","spread","front"][Math.floor(i/8)%3]};
   function play(a,b,subject,offset,target){
     const s=start+i+offset;
     Math.random=randomSeed(s);
     const catchDuel=challenge(s+2000000,habit,!config.blind,t);
     const scripted=stress&&subject?(h,max)=>mode==="spam"?max:Math.min(max,[6,6,5][h.length%3]):null;
     const r=innings(20,{...p,catchDuel,scripted},a,b,mode!=="edge"||!subject,target);
     t.inRange+=+(r.balls>=78 && r.balls<=96);
     return r;
   }
   const a=play(x,y,first,0),b=play(y,x,!first,1000000,a.score+1);
   t.first+=a.balls;t.second+=b.balls;t.score+=a.score;t.allOut+=a.allOut;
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
 assert.equal(Object.values(t.turns).reduce((a,b)=>a+b),2*(t.first+t.second+t.calls));
 return t;
}
if(isMainThread){
 const results=[];
 let count=0;
 for(const plan of Object.keys(plans)){
   const w=new Worker(__filename,{workerData:plan});
   w.on("message",row=>{
     results.push(row);count+=row.n;
     console.error(count,row.plan,row.mode,row.style);
     if(results.length===60){
       assert.equal(count,1000000);
       results.sort((a,b)=>a.plan.localeCompare(b.plan)||a.start-b.start);
       console.log(JSON.stringify({seed,count,plans,results},null,2));
     }
   });
 }
}else{
 let start=seed;
 for(const mode of ["equal","edge","spam","cycle"]){
   const stress=["spam","cycle"].includes(mode);
   for(const style of stress?["attack"]:["attack","cautious"]){
     const n=stress?10000:20000;
     parentPort.postMessage(run(workerData,mode,style,start,n));
     start+=n;
   }
 }
}
