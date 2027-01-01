// 200 simultaneous tosses with doubled taps, plus statistics separation checks.
const path=require("node:path"),repo=path.resolve(process.argv[2]||path.join(__dirname,"../.."));process.env.CRICKET_TEXT_ONLY="1";const R=p=>require(path.join(repo,p));
const {world,wait}=R("tests/fake-discord.js"),db=R("database/db.js"),store=R("systems/lobbies.js"),setup=R("systems/setup.js"),flow=R("systems/flow.js"),{captainOf}=R("systems/players.js");
const errs=[];console.error=(...a)=>errs.push(a.join(" ").slice(0,200));db.open(":memory:");
(async()=>{
 const ws=await Promise.all(Array.from({length:200},async(_,n)=>{const w=world("t"+n);const s=w.channel.send.bind(w.channel);w.channel.send=async p=>{await wait(Math.random()*40);return s(p);};const u=k=>String(100000+n*100+k);w.u=u;await w.say(u(1),"-c");await Promise.all(Array.from({length:7},(_,k)=>w.say(u(k+2),"-j")));await w.say(u(1),"-so 1");return w;}));
 const t0=performance.now();
 await Promise.all(ws.map(w=>Promise.all([w.press(w.lobby().captainA,"lb:toss"),w.press(w.lobby().captainB,"lb:toss")])));
 const posted=ws.map(w=>w.channel.all.filter(m=>JSON.stringify(m.embeds).includes("Heads or tails")).length);
 await Promise.all(ws.map(async w=>{const l=w.lobby(),t=l.toss,c=captainOf(l,t.callerTeam);await Promise.all([w.press(c,"ts:HEADS"),w.press(c,"ts:TAILS"),w.say(w.u(30),"-j")]);}));
 const stale=ws.filter(w=>!w.lobby().toss||w.lobby().toss.stage!=="DECIDE").length;
 await Promise.all(ws.map(async w=>{const l=w.lobby(),c=captainOf(l,l.toss.winner);await Promise.all([w.press(c,"ts:BAT"),w.press(c,"ts:BOWL")]);}));
 const undecided=ws.filter(w=>!w.lobby().toss?.decision).length,ms=Math.round(performance.now()-t0);
 console.log(JSON.stringify({tosses:200,ms,duplicateCards:posted.filter(n=>n!==1).length,lostAfterJoin:stale,undecided,errors:errs.slice(0,3)}));
 for(const w of ws)await setup.close(w.lobby());
 // separation: guilds, practice, years
 const D=[];const row=(id,o)=>({userId:id,name:id,outcome:"W",ranked:1,potm:0,batted:1,out:1,runs:10,balls:10,fours:0,sixes:0,wickets:0,ballsBowled:0,runsConceded:0,maidens:0,catches:0,drops:0,...o});
 const sum=ids=>({overs:1,players:Object.fromEntries(ids.map((id,i)=>[id,{name:id,role:"bat",side:i%2?"B":"A"}])),innings:[]});
 const save=(g,ranked,runs)=>db.recordMatch({lobby:{guildId:g,channelId:"c",overs:1,teamAName:"a",teamBName:"b"},summary:sum(["p","q"]),winner:"A",result:"r",ranked,potmId:null,rows:[row("p",{ranked:ranked?1:0,runs}),row("q",{ranked:ranked?1:0,runs:1,outcome:"L"})]});
 save("g1",true,10);save("g1",false,500);save("g2",true,77);
 const now=Date.now;Date.now=()=>Date.UTC(2020,5,1);save("g1",true,33);Date.now=now;
 const y=new Date().getUTCFullYear();const r=db.ratings("g1"),ry=db.ratings("g1",y),r20=db.ratings("g1",2020);
 console.log(JSON.stringify({board_g1:db.leaderboard("g1","runs")[0].score,want:43,board_g2:db.leaderboard("g2","runs")[0].score,allTimeGames:r.find(p=>p.uid==="p").games,thisYear:ry.find(p=>p.uid==="p")?.games,y2020:r20.find(p=>p.uid==="p")?.games,crossGuildMatch:db.getMatch("g2",1),losingRating:r.find(p=>p.uid==="q").rating}));
 const failed=posted.some(n=>n!==1)||stale||undecided||errs.length||
    db.leaderboard("g1","runs")[0].score!==43||db.leaderboard("g2","runs")[0].score!==77||
    r.find(p=>p.uid==="p").games!==2||ry.find(p=>p.uid==="p")?.games!==1||
    r20.find(p=>p.uid==="p")?.games!==1||db.getMatch("g2",1);
 process.exit(failed?1:0);
})();
