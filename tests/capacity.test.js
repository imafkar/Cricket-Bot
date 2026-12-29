// Busy-server behaviour: tap edits skip the global limit, slow cards don't cost time, new games wait when full.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { AttachmentBuilder, EmbedBuilder } = require("discord.js");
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

let seq = 0;
const tap = (id, token = "token" + ++seq) => ({ token, applicationId: "123", message: { id }, client: { options: { allowedMentions: { parse: ["users"], repliedUser: false } } } });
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
