// Faster cards must look the same, arrive in the same order and survive every failure.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCanvas, loadImage } = require("@napi-rs/canvas");
const config = require("../config");
Object.assign(config, { NEXT_BALL_MS: 0, BOT_BALL_DELAY_MS: 1, CATCH_DELAY_MS: 1 });
const { world, wait, until } = require("./fake-discord");
const { size } = require("./image-size");
const { simulate } = require("./simulate");
const db = require("../database/db");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const setup = require("../systems/setup");
const discord = require("../systems/discord");
const avatars = require("../utils/avatars");
const views = require("../utils/views");
const render = require("../utils/render");
const { encode, fileName } = require("../utils/encode");
const picture = require("./sample-avatar")();

test.before(() => db.open(":memory:"));
test.after(() => { for (const l of store.lobbies.values()) flow.clearTimers(l); db.close(); });
test.beforeEach(() => avatars.clear());

async function pixels(data) {
    const image = await loadImage(data), cv = createCanvas(image.width, image.height), g = cv.getContext("2d");
    g.drawImage(image, 0, 0);
    return Buffer.from(g.getImageData(0, 0, cv.width, cv.height).data);
}

test("WebP cards hold exactly the same pixels as PNG", async t => {
    const summary = views.summarise(simulate(11, 20));
    store.lobbies.delete("demo");
    const board = { side: "A", team: "North", score: "120/1", overs: "12.3", of: 20, need: "NEED 41 FROM 45 BALLS", over: { marks: ["4", "W"] },
        rows: [{ name: "Sam Walker", big: "42", small: "off 22" }, { name: "Max Bell", big: "1-21", small: "2.3 ov" }] };
    const {c,details,topics}=require("./portrait-samples");
    const cards = {
        ...Object.fromEntries(Object.keys(topics).map(key=>[key,()=>render.profileImage({name:"Arjun Rao"},{...c,detail:details[key]},"ranked",picture,key)])),
        lobby:()=>render.lobbyImage({mode:"classic",teams:["A","B"].map(side=>({side,name:"Team "+side,code:"T"+side,players:[]})),overs:20,status:"OPEN",toss:"PENDING"}),
        live: () => render.liveImage(board, {}), wicket: () => render.wicketImage({ name: "Sam", team: "North", side: "A", runs: 5, balls: 4, how: "Timed out" }, picture),
        innings: () => render.inningsImage(summary, 0), bowling: () => render.bowlingImage(summary, 1), result: () => render.resultImage(summary),
        analysis: () => render.resultImage(summary, { chart: true }), stats: () => render.statsImage(summary), award: () => render.potmImage(summary, picture),
        leaders: () => render.leaderboardImage({ title: "Most runs", section: "Batting", period: "ALL TIME", rows: [{ rank: 1, name: "Sam", matches: 3, value: "90" }] })
    };
    t.after(() => { config.IMAGE_FORMAT = "webp"; });
    for (const [name, draw] of Object.entries(cards)) {
        config.IMAGE_FORMAT = "webp";
        const webp = await draw();
        config.IMAGE_FORMAT = "png";
        const png = await draw();
        assert.equal(fileName(webp, name), name + ".webp");
        assert.equal(fileName(png, name), name + ".png");
        assert.deepEqual(size(webp), size(png), name);
        assert.ok((await pixels(webp)).equals(await pixels(png)), name + " changed");
    }
});

test("a card falls back to PNG when WebP fails", t => {
    t.mock.method(console, "warn", () => {});
    const cv = createCanvas(4, 4);
    const broken = { toBuffer: type => { if (type === "image/webp") throw Error("no encoder"); return cv.toBuffer(type); } };
    assert.equal(fileName(encode(broken), "live"), "live.png");
});

test("avatars are shared, kept, bounded and retried", async t => {
    const url = n => "https://cdn.discordapp.com/avatars/" + n + "/a.png?size=256";
    let now = 1e6, body = picture;
    t.mock.method(Date, "now", () => now);
    const get = t.mock.method(globalThis, "fetch", async () => new Response(body));
    const both = await Promise.all([avatars.get(url(1), 1000), avatars.get(url(1), 1000)]);
    assert.ok(both.every(b => b.equals(picture)));
    await avatars.get(url(1), 1000);
    assert.equal(get.mock.callCount(), 1);
    now += config.AVATAR_CACHE_MS + 1;
    await avatars.get(url(1), 1000);
    assert.equal(get.mock.callCount(), 2, "an old avatar is fetched again");

    body = "broken";
    assert.equal(await avatars.get(url(2), 1000), null);
    assert.equal(await avatars.get(url(2), 1000), null);
    assert.equal(get.mock.callCount(), 3, "a failure is not repeated straight away");
    body = picture;
    now += config.AVATAR_RETRY_MS + 1;
    assert.ok(await avatars.get(url(2), 1000));

    const max = config.AVATAR_CACHE_MAX, limit = config.AVATAR_CACHE_BYTES;
    t.after(() => Object.assign(config, { AVATAR_CACHE_MAX: max, AVATAR_CACHE_BYTES: limit }));
    config.AVATAR_CACHE_MAX = 3;
    for (let n = 10; n < 16; n++) await avatars.get(url(n), 1000);
    assert.equal(avatars.status().size, 3);
    config.AVATAR_CACHE_BYTES = picture.length * 2;
    await avatars.get(url(20), 1000);
    assert.deepEqual(avatars.status(), { size: 2, bytes: picture.length * 2 });

    const before = get.mock.callCount();
    assert.equal(await avatars.get("https://example.org/a.png", 1000), null);
    assert.equal(get.mock.callCount(), before, "only Discord's CDN is used");
});

test("a slow avatar misses its card but is ready for the next one", async t => {
    const url = "https://cdn.discordapp.com/avatars/9/slow.png";
    t.mock.method(globalThis, "fetch", async () => { await wait(60); return new Response(picture); });
    assert.equal(await avatars.get(url, 5), null);
    await wait(100);
    assert.ok((await avatars.get(url, 5)).equals(picture));
});

async function duel() {
    const w = world();
    await w.say("1", "-duel 1");
    await w.press("2", "lb:join");
    const l = w.lobby();
    l.toss = { winner: "A", decision: "BAT", stage: "DONE" };
    await setup.begin(l);
    await until(() => l.match?.ball?.deadline && l.cardId);
    return { w, l };
}

test("play carries on while Discord is slow to delete the old card", async () => {
    const { w, l } = await duel(), old = l.cardId, remove = w.channel.messages.delete;
    let release;
    w.channel.messages.delete = async id => { await new Promise(r => { release = r; }); return remove(id); };
    assert.equal(await flow.showCard(l, { fresh: true }), true);
    assert.notEqual(l.cardId, old);
    assert.ok(w.channel.live.has(old));
    assert.equal(store.isCurrent(l), true);
    release();
    await until(() => !w.channel.live.has(old));
    w.channel.messages.delete = remove;
    await flow.cancel(l);
});

test("closing cards are prepared together but posted in order", async t => {
    const { w, l } = await duel();
    await w.pick("1", 2); await w.pick("2", 3);
    await until(() => l.match.innings[0].balls === 1 && l.match.ball);
    w.channel.all.length = 0;
    const result = t.mock.method(render, "resultImage"), send = w.channel.send.bind(w.channel);
    let early = false;
    w.channel.send = async p => { if (p.files?.[0]?.name === "innings.webp") early = result.mock.callCount() > 0; return send(p); };
    await flow.forfeit(l, "B");
    assert.ok(early, "the result is drawn before the innings has finished sending");
    assert.deepEqual(w.channel.all.map(m => m.files?.map(f => f.name).join()), ["innings.webp,bowling.webp", "result.webp,player.webp"]);
});

test("without attachment permission the closing cards skip images and avatars", async t => {
    const { w, l } = await duel(), stray = [];
    const note = e => stray.push(e);
    process.on("unhandledRejection", note);
    t.after(() => process.off("unhandledRejection", note));
    t.mock.method(discord, "canAttach", () => false);
    const get = t.mock.method(globalThis, "fetch");
    await flow.forfeit(l, "A");
    await wait(10);
    assert.deepEqual(stray, []);
    assert.equal(get.mock.callCount(), 0);
    assert.equal(w.channel.last().files.length, 0, "without attachment permission the result goes straight to text");
});

for(const reject of [false,true])test("grouped final keeps all images and controls, reject="+reject, async t=>{
    const limit=config.CLOSING_BURST;
    config.CLOSING_BURST=1;
    t.after(()=>{config.CLOSING_BURST=limit;});
    const {w,l}=await duel();
    await w.pick("1",2);await w.pick("2",3);
    await until(()=>l.match.innings[0].balls===1 && l.match.ball);
    w.channel.all.length=0;
    if(reject){
        t.mock.method(console,"error",()=>{});
        w.channel.failSends=1;
    }
    await flow.forfeit(l,"B");
    assert.deepEqual(w.channel.problems,[]);
    assert.equal(w.channel.all.length,reject?2:1);
    assert.deepEqual(w.channel.all.flatMap(m=>m.files.map(f=>f.name)),["innings.webp","bowling.webp","result.webp","player.webp"]);
    const panel=w.channel.all[0],button=panel.components[0].components[1];
    const response=await w.press("1",button.custom_id,{message:panel});
    if(reject)assert.ok(response.updated);
    else {
        assert.equal(response.updated,null);
        assert.equal(response.replies[0].files[0].name,"analysis.webp");
        assert.ok(panel.components[1].components[0].custom_id.startsWith("sc:"));
        assert.ok(panel.content.includes("<@"));
    }
});
