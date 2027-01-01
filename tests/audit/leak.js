// Memory after repeated matches in the same 40 channels: node --expose-gc tests/audit/leak.js [seconds]
const path=require("node:path"),repo=path.join(__dirname,"../..");process.env.CRICKET_TEXT_ONLY="1";const R=p=>require(path.join(repo,p));
Object.assign(R("config.js"),{NEXT_BALL_MS:0,BOT_BALL_DELAY_MS:0,CATCH_DELAY_MS:0,MAX_LIVE_MATCHES:1e9});
const {world,until}=R("tests/fake-discord.js"),db=R("database/db.js"),store=R("systems/lobbies.js");db.open(":memory:");
const end=Date.now()+Number(process.argv[2]||50)*1000;let games=0;
(async()=>{
  const ws=Array.from({length:40},(_,n)=>world("leak"+n));const seen=[];
  while(Date.now()<end || games<1000){
    for(let k=0;k<5;k++)await Promise.all(ws.map(async(w,n)=>{const u=String(5000+n);
      await w.say(u,"-c bots");await w.say(u,"-so 1");const l=w.lobby();l.toss={winner:"A",decision:"BAT",stage:"DONE"};
      await R("systems/setup.js").begin(l);await until(()=>!w.lobby(),20000,"finish");await until(()=>w.channel.text().includes("FULL TIME"),5000,"result");
      w.channel.all.length=0;w.channel.live.clear();games++;}));
    await new Promise(r=>setTimeout(r,50));global.gc();const m=process.memoryUsage();
    seen.push(games+": "+(m.heapUsed/1048576).toFixed(1)+"MB");
  }
  const step=Math.max(1,Math.floor(seen.length/10));console.log("games "+games+" finished kept "+store.finished.size+" open "+store.lobbies.size+"\n"+seen.filter((_,i)=>i%step===0||i===seen.length-1).join("  "));process.exit(store.lobbies.size||store.finished.size!==ws.length?1:0);
})();
