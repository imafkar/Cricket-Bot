// Both innings must send batting and bowling together, as pictures or as text.
const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../config");
Object.assign(config, { NEXT_BALL_MS: 0, BOT_BALL_DELAY_MS: 0, CATCH_DELAY_MS: 0, OPENERS_CHOICE_MS: 1, CHOICE_MS: 1 });
const db = require("../database/db");
const flow = require("../systems/flow");
const store = require("../systems/lobbies");
const views = require("../utils/views");
const { allPlayers } = require("../systems/players");
const { world, until } = require("./fake-discord");
const { seed, simulate } = require("./simulate");

test.before(() => { seed(77); db.open(":memory:"); });
test.after(() => { for (const l of store.lobbies.values()) flow.clearTimers(l); db.close(); });

async function play(command, before = () => {}) {
    const w = world();
    await w.say("1", command);
    const l = w.lobby();
    before(w);
    for (const p of allPlayers(l)) p.isBot = true;
    if (!l.started) {
        l.toss = { winner: "A", decision: "BAT", stage: "DONE" };
        await require("../systems/setup").begin(l);
    }
    await until(() => w.channel.all.some(m => m.embeds?.[0]?.author?.name?.includes("FULL TIME")), 15000, "the result");
    assert.deepEqual(w.channel.problems, []);
    return { w, l };
}
const names = m => (m.files || []).map(f => f.name);
const pairs = w => w.channel.all.filter(m => names(m).join() === "innings.webp,bowling.webp");

test("each innings shows batting and bowling together, with analysis a tap away", async () => {
    const { w, l } = await play("-quick 1");
    const cards = pairs(w);
    assert.equal(cards.length, 2);
    assert.match(cards[0].embeds[0].title, /need \d+ from 1 over/);
    for(const [i,inn] of l.match.innings.entries()){
        assert.equal(cards[i].embeds[0].image.url,"attachment://innings.webp");
        assert.equal(cards[i].embeds[1].image.url,"attachment://bowling.webp");
        const [full,analysis]=cards[i].components[0].components;
        assert.ok(full.disabled);
        const bowler=inn.bowlers.find(id=>inn.stats[id].ballsBowled),st=inn.stats[bowler];
        assert.ok(cards[i].files[1].description.includes(st.wickets+"-"+st.runsConceded+" in "));
        const chart=(await w.press("1",analysis.custom_id,{message:cards[i]})).updated;
        assert.deepEqual(names(chart),["analysis.webp"]);
        // Back again, and the old Bowling button on earlier messages still works.
        for(const id of [full.custom_id,full.custom_id.replace(/full$/,"bowl")])
            assert.deepEqual(names((await w.press("1",id,{message:chart})).updated),["innings.webp","bowling.webp"]);
    }
    const at = w.channel.all.findIndex(m => names(m)[0] === "result.webp");
    assert.equal(w.channel.all.indexOf(cards[1]), at - 1, "the second innings comes just before the result");
});

test("a single-innings chase sends its one scorecard", async () => {
    const { w } = await play("-chase 24 1");
    assert.equal(pairs(w).length, 1);
});

test("refused pictures become text with both batting and bowling", async () => {
    const { w } = await play("-quick 1", w => {
        const send = w.channel.send.bind(w.channel);
        w.channel.send = async p => { if (p.files?.length) throw Object.assign(new Error("Missing Permissions"), { code: 50013 }); return send(p); };
    });
    const text = w.channel.all.filter(m => /BATTER[\s\S]*BOWLER/.test(JSON.stringify(m.embeds)));
    assert.equal(text.length, 2);
});

test("the largest scorecards fit in one message", () => {
    const l = simulate(11, 20);
    for (const p of allPlayers(l)) p.name = "W".repeat(32);
    const summary = views.summarise(l), { check, normal } = require("./fake-discord");
    for (const i of [0, 1]) for (const images of [true, false]) check(normal(views.inningsCard(summary, i, images)));
    check(normal(views.breakCard(l, false)));
});
