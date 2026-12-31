// Worker recovery, picture priorities, request saving and the owner's -performance card.
const test = require("node:test");
const assert = require("node:assert/strict");
const { Options } = require("discord.js");
const config = require("../config");
Object.assign(config, { NEXT_BALL_MS: 1500, BOT_BALL_DELAY_MS: 1, CATCH_DELAY_MS: 1 });
const { world, wait, until, check, normal } = require("./fake-discord");
const db = require("../database/db");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const setup = require("../systems/setup");
const discord = require("../systems/discord");
const taps = require("../systems/taps");
const graphics = require("../utils/graphics");
const metrics = require("../utils/metrics");

test.before(() => db.open(":memory:"));
test.after(() => db.close());
test.afterEach(async () => { for (const l of [...store.lobbies.values()]) await setup.close(l); });

const wicket = n => ["wicketImage", [{ name: "Sam " + n, team: "North", side: "A", runs: n, balls: 9, how: "Timed out" }]];
const board = ["leaderboardImage", [{ title: "Most runs", section: "Batting", period: "ALL TIME", rows: [{ rank: 1, name: "Sam", matches: 3, value: "90" }] }]];
async function pool(t, count) {
    const made = [], note = worker => made.push(worker);
    process.on("worker", note);
    t.mock.method(console, "warn", () => {});
    await graphics.start(count);
    t.after(async () => { process.off("worker", note); await graphics.stop(); });
    return made;
}

test("a lost image worker is replaced, and cards use text until it is back", async t => {
    const made = await pool(t, 1);
    assert.ok(await graphics.draw(...wicket(1)));
    await made[0].terminate();
    await until(() => graphics.status().workers === 0);
    assert.equal(graphics.draw(...wicket(2)), null);
    await until(() => graphics.status().workers === 1, 8000, "a new worker");
    assert.ok(await graphics.draw(...wicket(3)));
    assert.equal(made.length, 2);
});

test("stopping the bot does not bring workers back", async t => {
    const made = await pool(t, 1);
    await made[0].terminate();
    await until(() => graphics.status().workers === 0);
    await graphics.stop();
    await wait(1200);
    assert.equal(made.length, 1);
});

test("match cards overtake leaderboards, which still get a turn", async t => {
    await pool(t, 1);
    const order = [], jobs = [];
    const add = (name, job) => jobs.push(graphics.draw(...job).then(image => { assert.ok(image); order.push(name); }));
    for (let n = 0; n < 4; n++) add("board", [board[0],[{...board[1][0],title:"Most runs "+n}]]);
    for (let n = 0; n < 12; n++) add("match", wicket(n));
    await Promise.all(jobs);
    assert.equal(order[0], "board", "it was already being drawn");
    assert.ok(order.slice(1, 4).every(x => x === "match"), order.join());
    assert.ok(order.slice(1, 12).includes("board"), order.join());
});

/** Records tap requests and applies them to the pretend channel. */
function webhooks(t, w) {
    const calls = [];
    const id = route => route.split("/")[3].slice(1); // tokens below are "t" + message id
    t.mock.method(taps.rest, "patch", async (route, { body, files }) => { calls.push("edit"); const m = await w.channel.messages.edit(id(route), { ...body, files }); return { id: m.id, attachments: [] }; });
    t.mock.method(taps.rest, "delete", async route => { calls.push("delete"); await w.channel.messages.delete(id(route)); });
    return calls;
}
const tap = id => taps.remember({ token: "t" + id, applicationId: "1", message: { id }, client: { options: Options.createDefault() } }, Promise.resolve());

test("a tapped card is deleted through its tap, with the normal route as backup", async t => {
    const w = world(), lobby = { channelId: w.channel.id }, calls = webhooks(t, w);
    const normalDelete = t.mock.method(w.channel.messages, "delete");
    const a = await w.channel.send({ content: "a" });
    tap(a.id);
    await discord.remove(lobby, a.id);
    assert.deepEqual(calls, ["delete"]);
    assert.equal(w.channel.live.size, 0);
    assert.equal(taps.has(a.id), false);

    const before = normalDelete.mock.callCount(), b = await w.channel.send({ content: "b" });
    tap(b.id);
    taps.rest.delete.mock.mockImplementation(async () => { throw Object.assign(Error("expired"), { code: 50027 }); });
    await discord.remove(lobby, b.id);
    assert.equal(normalDelete.mock.callCount(), before + 1);
    assert.equal(w.channel.live.size, 0);
});

for (const busy of [false, true]) test(busy ? "a busy server posts the next card once, open, with its ping" : "a quiet server still pings at the start of the countdown", async t => {
    const limit = config.QUIET_COUNTDOWN_AT;
    config.QUIET_COUNTDOWN_AT = busy ? 1 : 100;
    t.after(() => { config.QUIET_COUNTDOWN_AT = limit; });
    const w = world();
    for (const id of ["1", "2", "3", "4", "5", "6", "7", "8"]) await w.say(id, id === "1" ? "-c" : "-j");
    const l = w.lobby();
    l.overs = 1;
    l.toss = { winner: "A", decision: "BAT", stage: "DONE" };
    await setup.begin(l);
    while (l.match.choice) { const task = l.match.choice.tasks.find(x => !x.done); flow.choose(l, task.captain, task.kind, ["auto"]); await wait(5); }
    await until(() => l.match.ball?.deadline && l.cardId);
    await flow.showCard(l);
    const calls = webhooks(t, w), inn = l.match.innings[0], old = l.cardId, next = inn.nonStriker;
    tap(old);
    w.channel.all.length = 0;
    flow.submit(l, inn.bowler, 3); flow.submit(l, inn.striker, 1); // one run changes the strike
    await until(() => l.match.nextAt);
    await wait(150);
    if (busy) {
        assert.equal(l.cardId, old);
        assert.equal(w.channel.all.length, 0);
        assert.match(JSON.stringify(w.channel.live.get(old).embeds), /Next ball in/);
    } else assert.notEqual(l.cardId, old);
    await until(() => l.match.ball?.deadline && l.cardId !== old && /Pick a number/.test(JSON.stringify(w.channel.live.get(l.cardId)?.embeds)));
    await until(() => !w.channel.live.has(old));
    const cards = w.channel.all.filter(m => m.embeds);
    assert.equal(cards.length, 1);
    assert.deepEqual(cards[0].allowedMentions.users, [next]);
    assert.ok(calls.includes("delete"));
    assert.deepEqual(w.channel.problems, []);
});

test("-performance is sent privately, and only to the owner", async t => {
    const { commands } = require("../commands"), { command, refresh } = require("../commands/performance");
    assert.equal(commands.get("performance").run, command);
    metrics.start(store.playing);
    t.after(() => metrics.stop());
    for (const owner of [{ id: "1" }, { ownerId: "1", id: "team" }]) {
        const sent = [], posted = [], client = { ws: { ping: 42 }, application: { owner: null, fetch: async () => ({ owner }) } };
        const message = { client, author: { id: "1", send: async p => { sent.push(p); } }, react: async () => {}, channel: { send: async p => { posted.push(p); return { delete: async () => {} }; } } };
        await command({ message, user: { id: "2" } });
        assert.equal(sent.length, 0);
        assert.match(posted[0].content, /Only the bot's owner/);
        await command({ message, user: { id: "1" } });
        assert.equal(posted.length, 1);
        const card = normal(sent[0]);
        check(card);
        assert.equal(card.components[0].components[0].custom_id, "perf");
        const seen = [], i = { client, user: { id: "2" }, reply: async p => seen.push(["reply", p]), update: async p => seen.push(["update", p]) };
        await refresh(i);
        await refresh({ ...i, user: { id: "1" } });
        assert.deepEqual(seen.map(s => s[0]), ["reply", "update"]);
        await refresh({...i,user:{id:"1"}},"details");
        check(normal(seen.at(-1)[1]));
        assert.equal(normal(seen.at(-1)[1]).components[0].components[0].custom_id,"perf:details");
        message.author.send = async () => { throw Error("closed"); };
        await command({ message, user: { id: "1" } });
        assert.match(posted[1].content, /direct messages/);
    }
});

test("identical jobs share a render and cache, changed input misses, stale owner jobs cancel", async t=>{
    await pool(t,1);
    const first=graphics.draw(...board);
    assert.equal(graphics.draw(...board),first);
    const owner={};
    const old=graphics.draw(...wicket(1),owner);
    const latest=graphics.draw(...wicket(2),owner);
    assert.equal(await old,null);
    assert.ok(await latest);
    assert.equal(await graphics.draw(...board),await first);
    assert.notEqual(await graphics.draw(board[0],[{...board[1][0],title:"Other"}]),await first);
    assert.equal(graphics.status().cached,2);
});

test("live uploads take the next slot and rejected transfers release it", async t=>{
    const limit=config.UPLOAD_CONCURRENCY;
    config.UPLOAD_CONCURRENCY=1;
    t.after(()=>{config.UPLOAD_CONCURRENCY=limit;});
    const order=[];
    let release;
    const start=discord.upload({files:[{name:"result.webp"}]},()=>new Promise(resolve=>{release=resolve;}));
    const later=discord.upload({files:[{name:"profile.webp"}]},()=>order.push("profile"));
    const live=assert.rejects(discord.upload({files:[{name:"live.webp"}]},()=>{order.push("live");throw Error("test");}));
    await discord.upload({},()=>order.push("plain"));
    release();
    await Promise.all([start,later,live]);
    assert.deepEqual(order,["plain","live","profile"]);
    assert.deepEqual(discord.status(),{active:0,waiting:0});
});

test("history tap is acknowledged before lookup and image upload, with text retry",async t=>{
    const events=[];
    t.mock.method(db,"getMatch",()=>{events.push("query"); return {};});
    t.mock.method(require("../utils/views"),"scorecard",(summary,page,key,images)=>{
        events.push(images?"graphic":"text");
        return images?{files:[{name:"scorecard.webp"}]}:{content:"Score"};
    });
    await require("../commands/buttons").handleInteraction({
        user:{id:"1"},customId:"hs",values:["1"],isButton:()=>true,
        deferReply:async p=>{assert.equal(p.flags,64);events.push("ack");},
        editReply:async p=>{if(p.files)throw Object.assign(Error("large"),{status:413});events.push(p.content);}
    });
    assert.deepEqual(events,["ack","query","graphic","text","Score"]);
});

test("a replaced result loses its expiry timer and the newest result still expires",t=>{
    const timers=[];
    t.mock.method(globalThis,"setTimeout",fn=>{
        const timer={fn,unref(){return this;}};
        timers.push(timer);
        return timer;
    });
    t.mock.method(globalThis,"clearTimeout",timer=>{if(timer)timer.cleared=true;});
    const result={channelId:"replace-test",finishedAt:Date.now()};
    const newer={...result};
    store.remember(result);
    store.remember(newer);
    assert.ok(timers[0].cleared);
    timers[0].fn();
    assert.equal(store.finished.get(result.channelId),newer);
    timers[1].fn();
    assert.equal(store.finished.has(result.channelId),false);
});

test("tapped final over clears live controls and expires safely",async t=>{
    const data={files:[{name:"over.webp"}],embeds:[]};
    const edit=t.mock.method(taps,"edit",async()=>({id:"highlight"}));
    tap("highlight");
    assert.ok(await discord.keepOver("highlight",data));
    const payload=edit.mock.calls[0].arguments[1];
    assert.deepEqual(payload.components,[]);
    assert.equal(payload.content,"");
    assert.equal(payload.files,data.files);
    assert.equal(taps.has("highlight"),false);
    tap("expired");
    edit.mock.mockImplementation(async()=>{throw Error("gone");});
    assert.equal(await discord.keepOver("expired",data),false);
});
