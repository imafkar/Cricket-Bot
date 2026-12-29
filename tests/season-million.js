// node tests/season-million.js > samples/season-million.json
const {Worker,workerData,isMainThread,parentPort}=require("node:worker_threads");
const {trial}=require("./afk-t20");
const assert=require("node:assert/strict");
const seed=471208131,size=10000;
const scenarios=["clean","clean","batter","reconnect","twoQuick","threeRandom","bothThree","fourQuick","allSix","leadership"];
if(isMainThread){
 const results=[];
 for(let i=0;i<10;i++){
   const worker=new Worker(__filename,{workerData:i});
   worker.on("message",row=>{
     results.push(row);
     if(results.length%5===0)console.error(results.length*size);
     if(results.length===100){
       results.sort((a,b)=>a.start-b.start);
       results.forEach((r,j)=>assert.equal(r.start,seed+j*size));
       assert.equal(results.reduce((s,r)=>s+r.n,0),1e6);
       console.log(JSON.stringify({seed,results},null,2));
     }
   });
 }
}else{
 for(let j=0;j<10;j++){
   const i=10*workerData+j;
   const row=trial(scenarios[(workerData+j)%10],"two",seed+size*i,size,true);
   assert.equal(row.fast+row.inRange+row.slow,2*row.finished);
   assert.equal(row.balls,row.one+row.two);
   parentPort.postMessage(row);
 }
}
