// Speed check: node tests/performance.js [matches] [seconds] [--matches to skip the graphics table]
// Times every graphic, then plays all-human 11v11 matches at a natural pace against a pretend Discord
// and finishes them all at once. Real Discord delivery and rate limits are not measured.
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const { monitorEventLoopDelay } = require("node:perf_hooks");
const [count = 200, seconds = 30] = process.argv.slice(2).filter(a => !a.startsWith("-")).map(Number);
// Independent input stream per channel, unaffected by other channels' response order.
const seed=Number(process.argv.find(x=>x.startsWith("--seed="))?.split("=")[1]);
const streams=new WeakMap();
function random(l){
    if(!Number.isFinite(seed))return Math.random();
    let x=streams.get(l)??(seed^Math.imul(Number(l.channelId.slice(4))+1,2654435761));
    x=(Math.imul(x,1664525)+1013904223)>>>0;
    streams.set(l,x);
    return x/4294967296;
}
const NETWORK_MS = 80;
const limited=process.argv.includes("--limited"), burst=process.argv.includes("--burst");
const turnover=process.argv.includes("--turnover");
let nextSend=0, collecting=burst;
const metrics=require("../utils/metrics");

const { Options } = require("discord.js");
const config = require("../config");
config.MAX_LIVE_MATCHES = Math.max(config.MAX_LIVE_MATCHES, count);
const db = require("../database/db");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const discord = require("../systems/discord");
const taps = require("../systems/taps");
const graphics = require("../utils/graphics");
const render = require("../utils/render");
const views = require("../utils/views");
const { simulate } = require("./simulate");

const wait = ms => new Promise(r => setTimeout(r, ms));
const at = (list, q) => list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] : 0;
const ms = n => n.toFixed(1) + " ms";

async function benchmark() {
    const match = simulate(11, 20), summary = views.summarise(match);
    store.lobbies.delete("demo");
    const board = { side: "B", team: "Southern Stars", code: "STS", opponentCode: "RGR", score: "155/4", overs: "16.4", of: 20, rate: "9.30",
        over: { marks: ["1", "4", "0", "6"], total: "11 runs" }, rows: [{ name: "Sam Walker", big: "37", small: "off 22" },
            { on: true, name: "Hugo Lim", big: "18", small: "off 17" }, { name: "Max Bell", big: "0-11", small: "0.4 ov" }] };
    const career = { matches: 22, wins: 14, losses: 7, ties: 1, streak: 3, potm: 5, innings: 21, runs: 683, balls: 296, outs: 16,
        form: [..."WWWLT"].map(outcome => ({ outcome })), best: { runs: 107, out: false }, fifties: 4, hundreds: 1, wickets: 18, ballsBowled: 168,
        runsConceded: 313, bestBowling: { wickets: 5, runs: 19 }, fives: 1, maidens: 0, catches: 9, drops: 2 };
    const jobs = {
        live: () => render.liveImage(board, {}),
        wicket: () => render.wicketImage({ name: "Sam Walker", runs: 59, balls: 37, team: "Stars", code: "STS", side: "A", how: "Bowled by Max Bell" }),
        innings: () => render.inningsImage(summary, 0), bowling: () => render.bowlingImage(summary, 0),
        result: () => render.resultImage(summary), award: () => render.potmImage(summary),
        stats: () => render.statsImage(summary), profile: () => render.profileImage({ name: "Arjun Rao" }, career)
    };
    for (const [name, draw] of Object.entries(jobs)) {
        await draw();
        const times = [];
        let image;
        for (let i = 0; i < 15; i++) { const t = performance.now(); image = await draw(); times.push(performance.now() - t); }
        console.log(name.padEnd(9), ms(at(times, .5)).padStart(9), (Math.round(image.length / 1024) + " KB").padStart(8));
    }
}

const editTypes={};
function noteEdit(p) {
    const text=p.embeds?.[0]?.data?.description ?? p.embeds?.[0]?.description ?? "";
    const key=!p.components?"clock":text.includes("Next ball")?"countdown":text.includes("Catch!")?"catch":
        text.includes("Pick a number")?(text.includes("✅")?"picked":"open"):"other";
    editTypes[key]=(editTypes[key]||0)+1;
}
const calls = {}, channels = new Map();
let bytes = 0, seq = 1;
/** One pretend request. */
async function request(kind, payload) {
    calls[kind] = (calls[kind] || 0) + 1;
    for (const file of payload?.files || []) bytes += Buffer.byteLength(file.attachment || file.data || "");
    if(limited && ["send","delete","edit"].includes(kind)){
        const slot=Math.max(performance.now(),nextSend);
        nextSend=slot+20;
        await wait(slot-performance.now());
    }
    await wait(NETWORK_MS);
    const file = payload?.files?.[0];
    return { id: payload?.id || String(++seq), attachments: file ? [{ id: "1", name: file.name, filename: file.name, url: "https://example.org/x" }] : [] };
}
// Mark only attachments produced by the forfeit itself. A send queued before
// shutdown can finish after collection starts, including an innings break.
const ending=new (require("node:async_hooks").AsyncLocalStorage)();
const closingFiles=new WeakSet(), visibleLive=new Set();
const completedImages=new Map();
const post=discord.post;
discord.post=(l,p)=>{
    if(ending.getStore()===l)for(const f of p.files||[])closingFiles.add(f);
    if(!turnover || !p.files?.some(f=>f.name.startsWith("result.")))return post(l,p);
    return post(l,p).then(message=>{
        if(message){
            if(!p.files.some(f=>f.name.startsWith("player.")))throw Error("Missing award "+l.id);
            completedImages.set(l,1+(completedImages.get(l)||0));
        }
        return message;
    });
};
const tappedId=route=>route.split("/").at(-3).split("_").at(-1);
let archived=0;
function trackEdit(id,files){
    if(files?.some(f=>f.name.startsWith("live.")))visibleLive.add(id);
    // keepOver replaces the live strip with a permanent, non-interactive recap.
    if(files?.some(f=>f.name.startsWith("over.")) && visibleLive.delete(id))archived++;
}
function channel(id) {
    const c = { posts: [], drops:0, send: async p => {
        const m = await request("send", p);
        if(p.embeds?.[0]?.data?.title?.startsWith("DROPPED"))c.drops++;
        const files=p.files||[];
        if(files.some(f=>f.name.startsWith("live.")))visibleLive.add(m.id);
        if(collecting)c.posts.push({id:m.id,at:performance.now(),closing:files.some(f=>closingFiles.has(f)),files:files.map(f=>f.name)});
        return m; }, messages: {
        edit: async (id, p) => {noteEdit(p);const m=await request("edit", p); trackEdit(id,p.files); return {...m,id};}, delete: async id => {await request("delete");visibleLive.delete(id);} } };
    channels.set(id, c);
}
function tap(lobby) {
    const i = { token: "t" + ++seq + "_" + lobby.cardId, applicationId: "1", message: { id: lobby.cardId }, client: { options: Options.createDefault() } }; // as the real client has
    taps.remember(i, request("tap"));
}

async function play(lobby, stop) {
    let done = null;
    while (!stop.now) {
        await wait(100);
        if(!store.isCurrent(lobby)||stop.now)return;
        const m = lobby.match, ball = m?.ball;
        if (m?.choice) {
            await wait(1500 + random(lobby) * 2000);
            if(stop.now)return;
            for (const t of m.choice?.tasks || []) if (!t.done) { if (flow.choose(lobby, t.captain, t.kind, ["auto"]).ok) tap(lobby); break; }
            continue;
        }
        const key = ball && ball.id + ball.phase;
        if (!ball?.deadline || ball.locked || key === done || !lobby.cardId) continue;
        done = key;
        const inn = m.innings.at(-1), pair = ball.phase === "CATCH" ? [inn.striker, ball.fielderId] : [inn.striker, inn.bowler];
        await Promise.all(pair.map(async id => {
            const delay=1000+random(lobby)*4000, pick=random(lobby);
            await wait(delay);
            const range = flow.options(lobby, id)?.range;
            if (!range || stop.now) return;
            if (flow.submit(lobby, id, range.min + Math.floor(pick * (range.max - range.min + 1))).ok) tap(lobby);
        }));
    }
}

async function simulation() {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(),"mw-perf-")),"bench.db");
    if(!db.open(file)) throw Error("Cannot open temporary benchmark database");
    try {
        await runMatches();
    } finally { await cleanup(file); }
}

const removals=new Set();
async function drainCleanup(start){
    while(removals.size)await Promise.all([...removals]);
    console.log("incl. cleanup",ms(performance.now()-start));
}
async function runMatches(){
    const remove=discord.remove;
    discord.remove=(...args)=>{
        const job=remove(...args);
        removals.add(job);
        return job.finally(()=>removals.delete(job));
    };
    const traffic=require("../systems/traffic");
    traffic.enable();
    taps.rest.patch = async (route, { body, files }) => {
        const id=tappedId(route);
        const m=await request("tap edit", { ...body, files });
        trackEdit(id,files);
        return {...m,id};
    };
    taps.rest.post = () => request("tap"); taps.rest.delete = async route => {
        await request(route.endsWith("@original") ? "tap delete" : "tap");
        if(route.endsWith("@original"))visibleLive.delete(tappedId(route));
    };
    discord.setClient({ channels: { fetch: async id => channels.get(id) }, users: { fetch: async id => ({ id, displayAvatarURL: () => "https://cdn.discordapp.com/avatars/" + id + ".png" }) } });
    const avatar = require("./sample-avatar")();
    globalThis.fetch = async () => { calls.avatar = (calls.avatar || 0) + 1; await wait(NETWORK_MS); return new Response(avatar); };
    await graphics.start(config.RENDER_WORKERS);

    const make = n => {
        const id = "perf" + n;
        channel(id);
        const l = store.createLobby({ guildId: "perf", channelId: id, hostId: n + "00" });
        for (let p = 0; p < 22; p++) store.addPlayer(l, { id: n + String(p).padStart(2, "0"), name: "Player " + n + " " + p });
        if(process.argv.includes("--themes")) l.theme=n%5+1;
        l.overs = turnover?1:20;
        l.toss = { winner: "A", decision: "BAT", stage: "DONE" };
        return l;
    };
    const lobbies=Array.from({length:count},(_,n)=>make(n));
    const allGames=new Set(lobbies);
    if (process.argv.includes("--drops")) return dropTest(lobbies);
    if (process.argv.includes("--overlap")) return overlapTest(lobbies);
    if (process.argv.includes("--audit")) {
        // Two new games, one unopened chase, all remaining games in play.
        // --played is the control group with no empty innings.
        const engine=require("../systems/engine");
        for (const [n,l] of lobbies.entries()) {
            l.started=true;
            const m=l.match=engine.createMatch(l,"A").match;
            if (process.argv.includes("--played") || n>=3) {
                engine.applyBall(l,m,{bat:2,bowl:3});
            } else if (n===2) {
                for(let j=0;j<120;j++)engine.applyBall(l,m,{bat:2,bowl:3});
                if(engine.advance(l,m)!=="CHASE")throw Error("Missing chase");
            }
        }
        return closeMatches(lobbies);
    }
    if (burst) {
        await bursts(lobbies);
        return;
    }
    const stop = { now: false };
    await Promise.all(lobbies.map(async l => { await wait(random(l) * 3000); const r = await flow.startMatch(l); if (r?.error) throw Error(r.error); void play(l, stop); }));
    await wait(8000); // let openers and first balls spread out
    for (const k of Object.keys(calls)) delete calls[k];
    for (const k of Object.keys(editTypes)) delete editTypes[k];
    const beforeRequests = metrics.snapshot().totals;
    bytes = 0;
    const balls = () => lobbies.reduce((n, l) => n + l.match.innings.reduce((s, i) => s + i.balls, 0), 0);
    const delay = monitorEventLoopDelay({ resolution: 10 });
    const first = balls(), cpu = process.cpuUsage();
    let queued = 0;
    const watch = setInterval(() => { queued = Math.max(queued, graphics.status().queued); }, 20);
    delay.enable();
    let completedBalls=0, completed=0, peakRSS=0;
    const measure=setInterval(()=>{
        peakRSS=Math.max(peakRSS,process.memoryUsage().rss);
        for (const [n,l] of lobbies.entries()) if(!store.isCurrent(l)){
            completedBalls+=l.match.innings.reduce((s,i)=>s+i.balls,0);
            completed++;
            const replacement=lobbies[n]=make(n);
            if(turnover)allGames.add(replacement);
            flow.startMatch(replacement).then(r=>{
                if(r?.error)throw Error(r.error);
                return play(replacement,stop);
            });
        }
    },1000);
    const progress=setInterval(()=>console.log("completed",completed,"playing",store.playing(),"peak RSS MB",Math.round(peakRSS/1048576)),60000);
    await wait(seconds * 1000);
    clearInterval(measure);
    clearInterval(progress);
    delay.disable();
    const used = process.cpuUsage(cpu), n = completedBalls + balls() - first;
    const bot = (calls.send || 0) + (calls.edit || 0) + (calls.delete || 0);
    console.log("\n" + count + " matches, " + seconds + " s, " + n + " balls");
    console.log("requests on the bot limit", (bot / seconds).toFixed(1) + "/s,", (bot / n).toFixed(2), "per ball", JSON.stringify(calls));
    console.log("ordinary edit mix",JSON.stringify(editTypes));
    const totals = metrics.snapshot().totals;
    const keys = ["liveSend","liveEdit","liveTap","clockNeeded","clockEdit","clockTap","liveDuplicate"];
    console.log("live operations", JSON.stringify(Object.fromEntries(keys.map(k=>[k,(totals[k]||0)-(beforeRequests[k]||0)]))));
    console.log("upload", (bytes * 8 / seconds / 1e6).toFixed(1), "Mbps   CPU", ((used.user + used.system) / seconds / 1e4).toFixed(0) + "% of one core   event loop p99", ms(delay.percentile(99) / 1e6), "  queue peak", queued);

    stop.now = true;
    await wait(5500);
    clearInterval(watch);
    console.log("completed",completed,"peak play RSS MB",Math.round(peakRSS/1048576));
    if(!turnover)return closeMatches(lobbies);
    await closeMatches(lobbies.filter(l=>store.isCurrent(l)));
    const until=Date.now()+30000;
    while(completedImages.size<allGames.size && Date.now()<until)await wait(100);
    const errors=[...allGames].filter(l=>completedImages.get(l)!==1);
    console.log("turnover",completed,"replacements,",allGames.size,"games,",errors.length,"missing or duplicate result sets");
    if(!completed || errors.length)throw Error("Turnover audit failed");
}

// Release the private choices together through the same scheduler as a normal turn.
async function dropTest(lobbies){
    const engine=require("../systems/engine");
    for(const l of lobbies){
        const m=l.match=engine.createMatch(l,"A").match;
        l.started=true;
        const i=engine.cur(m);
        m.ball={id:++m.ballSeq,phase:"CATCH",bat:6,bowl:6,cBat:null,cField:null,
            fielderId:i.bowler,options:3,deadline:Date.now()+180000,locked:false};
    }
    const start=performance.now();
    for(const l of lobbies){
        const i=engine.cur(l.match);
        if(!flow.submit(l,i.striker,1).ok || !flow.submit(l,i.bowler,2).ok)throw Error("Pick rejected");
    }
    while(!lobbies.every(l=>channels.get(l.channelId).drops && l.match.ball?.phase==="BALL")){
        if(performance.now()-start>60000)throw Error("Drop alert or next turn missing");
        await wait(30);
    }
    for(const l of lobbies){
        const i=engine.cur(l.match);
        if(i.chances.length!==1 || i.chances[0].caught || i.score!==3 || i.balls!==1 ||
            channels.get(l.channelId).drops!==1)throw Error("Incorrect drop in "+l.channelId);
    }
    console.log(lobbies.length,"single drop alerts and next turns",ms(performance.now()-start));
    return closeMatches(lobbies);
}

// Reproduce the historical 49 mismatches without depending on network timing.
// Hold already requested sends until the instant of a synchronized forfeit.
async function overlapTest(lobbies){
    if(lobbies.length<49)throw Error("Use at least 49 matches for --overlap");
    const engine=require("../systems/engine");
    const gate=Promise.withResolvers();
    const blocked=[];
    let waiting=0;
    const live=discord.liveCard,send=discord.post;
    discord.liveCard=async(...args)=>{
        waiting++;
        await gate.promise;
        return live(...args);
    };
    discord.post=async(l,p)=>{
        if(!ending.getStore() && p.files?.some(f=>f.name.startsWith("innings."))){
            waiting++;
            await gate.promise;
        }
        return send(l,p);
    };
    for(const [n,l] of lobbies.entries()){
        l.started=true;
        const m=l.match=engine.createMatch(l,"A").match;
        const boundary=n===47||n===48;
        for(let j=0;j<(boundary?119:1);j++)engine.applyBall(l,m,{bat:2,bowl:3});
        m.ball={id:++m.ballSeq,phase:"BALL",bat:null,bowl:null,cBat:null,cField:null,deadline:Date.now()+180000,locked:false};
        if(n<47)blocked.push(flow.showCard(l,{fresh:true}));
        if(boundary){
            const i=engine.cur(m);
            flow.submit(l,i.striker,2);
            flow.submit(l,i.bowler,3);
        }
    }
    const until=Date.now()+30000;
    while(waiting<49 && Date.now()<until)await wait(10);
    if(waiting!==49)throw Error("Expected 49 pending sends, got "+waiting);
    const closing=closeMatches(lobbies);
    gate.resolve();
    await Promise.all([closing,...blocked]);
}

// Compare filenames per channel. An extra image in one game must never
// hide an absent card in another, even when the aggregate count matches.
async function closeMatches(lobbies){
    let queued=0;
    const watch=setInterval(()=>{queued=Math.max(queued,graphics.status().queued);},20);
    for (const l of lobbies) channels.get(l.channelId).posts.length = 0;
    collecting=true;
    const started = performance.now(), ends = [];
    const failures=[], empty=[], counts={};
    let expected=0,received=0;
    try {
        await Promise.all(lobbies.map(async l=>{
            const channel=l.channelId, inn=l.match.innings.at(-1);
            const wanted=inn.balls ? ["innings","bowling","result","player"] : ["result","player"];
            if(!await ending.run(l,()=>flow.forfeit(l,"A"))){
                failures.push({channel,reason:"forfeit not accepted"});
                return;
            }
            ends.push(performance.now()-started);
            const files=channels.get(channel).posts.filter(p=>p.closing).flatMap(p=>p.files.map(f=>f.replace(/\.(webp|png)$/,"")));
            for(const name of files)counts[name]=(counts[name]||0)+1;
            const detail={channel,innings:inn.number,balls:inn.balls,files};
            if(!inn.balls)empty.push(detail);
            if(files.join()!==wanted.join())failures.push({...detail,wanted});
            received+=files.length;
            expected+=wanted.length;
        }));
    } finally {clearInterval(watch);}
    console.log("closed",ends.length,"median",ms(at(ends,.5)),"last",ms(Math.max(...ends)),"queue peak",queued,
        "final images",received,"of",expected,"text fallback",metrics.snapshot().totals.textOnly||0);
    console.log("by type",counts,"empty innings",empty.length,"examples",JSON.stringify(empty.slice(0,5)));
    await drainCleanup(started);
    const overlap={};
    for(const l of lobbies){
        const extra=channels.get(l.channelId).posts.filter(p=>!p.closing).flatMap(p=>p.files.map(f=>f.split(".")[0]));
        for(const name of extra)overlap[name]=(overlap[name]||0)+1;
        const panels=extra.filter(n=>["innings","bowling"].includes(n));
        if(extra.some(n=>["result","player"].includes(n)) ||
            (panels.length && (l.match.innings.length!==2 || l.match.innings[1].balls || panels.join()!=="innings,bowling")))
            failures.push({channel:l.channelId,extra});
    }
    console.log("overlapping sends",overlap,"archived overs",archived,"live images left after cleanup",visibleLive.size);
    if(process.argv.includes("--overlap") && (overlap.live!==47 || overlap.innings!==2 || overlap.bowling!==2))
        throw Error("Unexpected overlap counts");
    if(visibleLive.size)throw Error("Stale live messages: "+[...visibleLive].slice(0,5));
    if(failures.length)throw Error(failures.length+" closing mismatches: "+JSON.stringify(failures.slice(0,5)));
}
async function cleanup(file){
    await graphics.stop();
    db.close();
    for (const end of ["", "-wal", "-shm"]) fs.rmSync(file + end, { force: true });
    fs.rmdirSync(path.dirname(file));
}

// Pre-play 119 legal deliveries per innings. Submit the final picks through
// production flow, including a wicket on ball 120 of the first innings.
async function bursts(lobbies){
    const engine=require("../systems/engine");
    config.OPENERS_CHOICE_MS=180000;
    for(const l of lobbies){
        l.match=engine.createMatch(l,"A").match;
        l.started=true;
    }
    for(const chase of [false,true]){
        for(const l of lobbies){
            const m=l.match;
            flow.clearTimers(l);
            m.choice=m.nextAt=m.pending=null;
            for(let j=0;j<119;j++){
                const event=engine.applyBall(l,m,{bat:chase?1:2,bowl:3});
                if(event.inningsEnd)throw Error("early innings end");
            }
            m.ball={id:++m.ballSeq,phase:"BALL",bat:null,bowl:null,cBat:null,cField:null,deadline:Date.now()+180000,locked:false};
            channels.get(l.channelId).posts.length=0;
        }
        const start=performance.now();
        const browse=process.argv.includes("--mixed")?lobbies.map(async(l,n)=>{
            const {c}=require("./portrait-samples");
            const data=await (n%2?graphics.draw("profileImage",[{name:"Player "+n},c]):
                graphics.draw("leaderboardImage",[{title:"Top runs",section:"Batting",period:"ALL TIME",rows:[{rank:1,name:"Player "+n,matches:3,value:"90"}]}]));
            if(!data)throw Error("missing browse image");
            await discord.sendCommand({send:p=>request("send",p)},{files:[{name:n%2?"profile.webp":"leaders.webp",attachment:data}]});
        }):[];
        for(const l of lobbies){
            const i=engine.cur(l.match);
            for(const [id,n] of [[i.striker,2],[i.bowler,chase?3:2]]){
                const result=flow.submit(l,id,n);
                if(!result.ok)throw Error(result.error);
            }
        }
        const end=chase?"result.":"innings.";
        const last=l=>channels.get(l.channelId).posts.find(p=>p.files.some(f=>f.startsWith(end)));
        while(!lobbies.every(l=>last(l)&&(chase||l.match.choice))){
            if(performance.now()-start>120000)throw Error("missing "+end+" "+JSON.stringify(channels.get(lobbies[0].channelId).posts));
            await wait(20);
        }
        const timings=lobbies.map(l=>last(l).at-start);
        await Promise.all(browse);
        const allDone=performance.now()-start;
        await drainCleanup(start);
        const expected=chase?["over","innings","bowling","result","player"]:["wicket","over","innings","bowling"];
        for(const [id,c] of channels) {
            const files=c.posts.flatMap(p=>p.files).map(f=>f.split(".")[0]).filter(f=>expected.includes(f));
            if(files.join()!==expected.join())throw Error(id+" unexpected files "+files.join());
        }
        const names={};
        for(const c of channels.values())for(const p of c.posts)for(const f of p.files)names[f]=(names[f]||0)+1;
        console.log(end,"median",ms(at(timings,.5)),"p95",ms(at(timings,.95)),"last",ms(Math.max(...timings)),JSON.stringify(names),"browse",browse.length,"all cards",ms(allDone));
    }
    console.log("message wait p95/p99 ms",metrics.snapshot().tails.messageWait);
    console.log("fallback",metrics.snapshot().totals.textOnly||0,"issues",metrics.snapshot().errors);
}

(async () => { if (!process.argv.includes("--matches")) await benchmark(); await simulation(); process.exit(0); })().catch(e => { console.error(e); process.exit(1); });
