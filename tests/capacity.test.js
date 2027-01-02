// Busy-server behaviour: tap edits skip the global limit, slow cards don't cost time, new games wait when full.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { AttachmentBuilder, EmbedBuilder, Options } = require("discord.js");
const config = require("../config");
const db = require("../database/db");
Object.assign(config, { NEXT_BALL_MS: 0, BOT_BALL_DELAY_MS: 1, CATCH_DELAY_MS: 1 });
const { world, wait, until } = require("./fake-discord");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const setup = require("../systems/setup");
const taps = require("../systems/taps");
const discord = require("../systems/discord");

const calls = [];
let reply = null;
const server = http.createServer((req, res) => {
    const parts = [];
    req.on("data", d => parts.push(d)).on("end", () => {
        calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: Buffer.concat(parts).toString("latin1") });
        const [status, data] = reply || [200, { id: "note", attachments: [{ id: "9", filename: "live.png", url: "http://x/live.png" }] }];
        res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
    });
});
test.before(async () => {
    db.open(":memory:");
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    taps.rest.options.api = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.closeAllConnections(); server.close(); db.close(); for (const l of store.lobbies.values()) flow.clearTimers(l); });
test.beforeEach(() => { calls.length = 0; reply = null; });

test("queued reminders recheck locks and discard completed turns at dispatch", async t => {
    const traffic = require("../systems/traffic");
    const old = config.REMINDER_MS;
    config.REMINDER_MS = 100;
    t.after(() => { config.REMINDER_MS = old; });
    for (const complete of [false, true]) {
        const w = world();
        await w.say("1", "-duel 1");
        await w.press("2", "lb:join");
        const l = w.lobby();
        l.toss = { winner: "A", decision: "BAT", stage: "DONE" };
        await flow.startMatch(l);
        const run = traffic.run;
        let dispatch;
        try {
            traffic.run = (job, priority) => priority !== require("../utils/priority").REQUEST ? run(job, priority) : new Promise(resolve => {
                dispatch = () => resolve(job());
                traffic.run = run;
            });
            await until(() => dispatch, 2000, "reminder queued");
            const inn = l.match.innings[0];
            assert.ok(flow.submit(l, inn.striker, 2).ok);
            if (complete) assert.ok(flow.submit(l, inn.bowler, 3).ok);
            dispatch();
            await wait(20);
            const reminders = w.channel.all.filter(p => p.content?.includes("Picks close"));
            assert.equal(reminders.length, complete ? 0 : 1);
            if (!complete) assert.deepEqual(reminders[0].allowedMentions.users, [inn.bowler]);
        } finally {
            traffic.run = run;
            await setup.close(l);
        }
    }
});

let seq = 0;
const tap = (id, token = "token" + ++seq) => ({ token, applicationId: "123", message: { id }, client: { options: Options.createDefault() } });
const card = () => ({ content: "hi", embeds: [new EmbedBuilder().setTitle("t")], components: [], attachments: [], files: [new AttachmentBuilder(Buffer.from("PNG"), { name: "live.png" })] });

test("a tapped card is edited through its tap, with the image and without the bot token", async () => {
    taps.remember(tap("m1", "abc"), Promise.resolve());
    const payload = card(), sent = await taps.edit("m1", payload);
    assert.equal(calls[0].method, "PATCH");
    assert.match(calls[0].url, /\/webhooks\/123\/abc\/messages\/@original/);
    assert.equal(calls[0].auth, undefined);
    assert.match(calls[0].body, /live\.png/);
    assert.equal(sent.attachments[0].name, "live.png");
    assert.equal(payload.attachments.length, 0, "the payload stays reusable for a fallback");
});

test("deadlines are stamped at dispatch and corrections keep the image and buttons", async t => {
    const w=world(), lobby={channelId:w.channel.id}, cache={}, clock={ms:30000};
    const traffic=require("../systems/traffic");
    let release;
    const queue=t.mock.method(traffic,"run",job=>new Promise(resolve=>{release=()=>resolve(job());}));
    const payload=card();
    payload.embeds[0].setDescription("Closes <t:123:R>").setImage("attachment://live.png");
    const send=w.channel.send.bind(w.channel);
    w.channel.send=async p=>({...await send(p),attachments:[{name:"live.png",id:"9",url:"https://example.org/live.png"}]});
    const pending=discord.liveCard(lobby,null,payload,cache,()=>assert.fail(),clock);
    await until(()=>release);
    assert.equal(clock.estimate,undefined);
    const before=Date.now();
    release();
    const sent=await pending;
    queue.mock.restore();
    assert.ok(clock.estimate>=before+30000);
    assert.equal(sent.embeds[0].description,"Closes <t:"+Math.floor(clock.estimate/1000)+":R>");
    taps.remember(tap(sent.id),Promise.resolve());
    t.after(()=>taps.forget(sent.id));
    const deadline=clock.estimate+2000;
    await discord.correctClock(lobby,sent.id,cache,deadline,()=>true);
    const patch=JSON.parse(calls[0].body);
    assert.equal(patch.embeds[0].image.url,"https://example.org/live.png");
    assert.equal(patch.embeds[0].description,"Closes <t:"+Math.floor(deadline/1000)+":R>");
    for(const key of ["content","components","attachments"])assert.equal(patch[key],undefined);
    assert.equal(w.channel.edits,0);
    await discord.correctClock(lobby,sent.id,cache,deadline,()=>true);
    assert.equal(calls.length,1,"already corrected or merged");
    let ack;
    taps.remember(tap(sent.id),new Promise(resolve=>{ack=resolve;}));
    let current=true;
    const late=discord.correctClock(lobby,sent.id,cache,deadline+1000,()=>current);
    await wait(15);
    current=false;
    ack();
    await late;
    assert.equal(calls.length,1,"stale after ACK");
    assert.equal(w.channel.edits,0);
});

test("superseded corrections leave the ordinary message budget available", async()=>{
    const {MessageBudget}=require("../systems/traffic");
    const budget=new MessageBudget(1,50);
    await budget.run(()=>true);
    let current=true;
    const stale=budget.run(()=>assert.fail(),undefined,()=>current);
    current=false;
    assert.equal(await stale,null);
    assert.equal(budget.starts.length,0);
});

test("tap edits are not held to 50 a second", async () => {
    const started = Date.now();
    await Promise.all(Array.from({ length: 200 }, (_, n) => { taps.remember(tap("bulk" + n), Promise.resolve()); return taps.edit("bulk" + n, { content: "x" }); }));
    assert.equal(calls.length, 200);
    assert.ok(Date.now() - started < 2500, `took ${Date.now() - started}ms`);
});

test("an edit waits for Discord to accept the tap, and a refused tap is dropped", async () => {
    let accept;
    taps.remember(tap("m2"), new Promise(r => { accept = r; }));
    const editing = taps.edit("m2", { content: "x" });
    await wait(30);
    assert.equal(calls.length, 0);
    accept();
    assert.ok(await editing);
    taps.remember(tap("m3"), Promise.reject(new Error("Unknown interaction"))).catch(() => {});
    assert.equal(await taps.edit("m3", { content: "x" }), null);
    assert.equal(taps.has("m3"), false);
});

test("an expired token falls back to a normal edit of the same card", async () => {
    const w = world(), sent = await w.channel.send({ content: "old" });
    taps.remember(tap(sent.id), Promise.resolve());
    reply = [401, { code: 50027, message: "Invalid Webhook Token" }];
    assert.ok(await discord.liveCard({ channelId: w.channel.id }, sent.id, { content: "new", embeds: [], components: [] }, {}, () => ({})));
    assert.equal(w.channel.live.get(sent.id).content, "new");
    assert.equal(taps.has(sent.id), false);
});

test("the pick clock starts when the buttons are visible", async () => {
    const w = world();
    await w.say("1", "-duel 1");
    await w.press("2", "lb:join");
    const l = w.lobby(), send = w.channel.send.bind(w.channel);
    l.toss = { winner: "A", decision: "BAT", stage: "DONE" };
    w.channel.send = async p => { await wait(400); return send(p); };
    const started = flow.startMatch(l);
    await until(() => l.match?.ball?.deadline && l.cardId);
    await started;
    const shown = Date.now();
    assert.ok(l.match.ball.deadline - shown > config.PICK_TIMEOUT_MS - 200, `only ${l.match.ball.deadline - shown}ms left`);
    await setup.close(l);
});

test("new games wait politely when every ground is full", async () => {
    const limit = config.MAX_LIVE_MATCHES;
    config.MAX_LIVE_MATCHES = 0;
    try {
        for (const command of ["-c", "-quick", "-duel 1", "-sprint", "-chase 24 2"]) {
            const w = world();
            await w.say("1", command);
            assert.equal(w.lobby(), undefined, command);
            assert.match(w.channel.text(), /grounds are full/, command);
        }
    } finally { config.MAX_LIVE_MATCHES = limit; }
});

test("the 201st game cannot resume or start until a slot opens",async t=>{
    const actions=require("../systems/actions");
    const w=world();
    await w.say("1","-duel 1");
    await w.press("2","lb:join");
    const l=w.lobby();
    l.toss={winner:"A",decision:"BAT",stage:"DONE"};
    await flow.startMatch(l);
    flow.clearTimers(l);
    l.match.status="PAUSED";
    const fillers=[];
    t.after(async()=>{
        for(const f of fillers)store.lobbies.delete(f.channelId);
        await setup.close(l);
    });
    for(let n=0;n<200;n++){
        const f=store.createLobby({channelId:"occupied-"+n});
        f.match={status:"LIVE"};
        fillers.push(f);
    }
    assert.equal(store.playing(),200);
    assert.equal(await flow.resume(l),false);
    assert.equal((await actions.resume(l,{id:"1"})).error,actions.grounds);
    assert.equal((await flow.startMatch(l)).error,actions.grounds);
    assert.equal((await flow.startSuperOver(l)).error,actions.grounds);
    assert.equal(l.match.status,"PAUSED");
    store.lobbies.delete(fillers.pop().channelId);
    const results=await Promise.all([flow.resume(l),flow.resume(l)]);
    assert.deepEqual(results,[true,false]);
    assert.equal(store.playing(),200);
    const duration=config.RECONNECT_MS;
    t.after(()=>{config.RECONNECT_MS=duration;});
    config.RECONNECT_MS=150;
    assert.ok(await flow.reconnect(l,"A"));
    assert.ok(store.full(),"a timed break keeps its place");
    await until(()=>l.match.status==="LIVE");
    assert.equal(store.playing(),200);
});

test("quick reservations and saved overflow respect the configured cap",async t=>{
    const prev=config.MAX_LIVE_MATCHES;
    config.MAX_LIVE_MATCHES=1;
    const quick={channelId:"saved-quick",quick:true};
    const overflow={channelId:"saved-live",match:{status:"LIVE"}};
    const other={channelId:"saved-extra",quick:true};
    t.after(()=>{
        config.MAX_LIVE_MATCHES=prev;
        for(const l of [quick,overflow,other])store.lobbies.delete(l.channelId);
    });
    store.registerSaved(quick);
    assert.equal(store.canEnter(quick),true);
    store.registerSaved(overflow);
    store.registerSaved(other);
    assert.equal(overflow.match.status,"PAUSED");
    assert.ok(other.waitingForSlot);
    assert.equal(store.playing(),1);
    assert.equal(store.canEnter(overflow),false);
    store.lobbies.delete(quick.channelId);
    assert.equal(store.canEnter(overflow),true);
});

test("message budget gives live traffic priority and enforces a rolling window",async()=>{
    const {MessageBudget}=require("../systems/traffic");
    const {LIVE,BROWSE}=require("../utils/priority");
    const gate=new MessageBudget(2,50),sent=[];
    const enqueue=(name,p)=>gate.run(()=>sent.push({name,at:performance.now()}),p);
    await Promise.all([enqueue("first"),enqueue("second"),enqueue("profile",BROWSE),enqueue("live",LIVE),enqueue("next",LIVE)]);
    assert.deepEqual(sent.map(x=>x.name),["first","second","live","next","profile"]);
    for(let i=2;i<sent.length;i++)assert.ok(sent[i].at-sent[i-2].at>=49);
    assert.equal(gate.queue.length,0);
});
