// The coin GIF plays with the toss result, and a refused upload never blocks the captain's choice.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const db = require("../database/db");
const setup = require("../systems/setup");
const { world } = require("./fake-discord");

test.before(() => db.open(":memory:"));
test.after(() => db.close());

async function toss(before = () => {}) {
    const w = world();
    await w.say("1", "-duel 1");
    await w.press("2", "lb:join");
    const l = w.lobby();
    await setup.startToss(l);
    before(w);
    await setup.callToss(l, "HEADS");
    const card = w.channel.live.get(l.toss.messageId);
    await setup.close(l);
    return card;
}
const buttons = card => card.components[0].components.map(c => c.label);

test("the toss result plays the coin GIF", async () => {
    const card = await toss();
    assert.equal(card.embeds[0].image.url, "attachment://toss.gif");
    assert.equal(fs.readFileSync(card.files[0].attachment).toString("latin1", 0, 4), "GIF8");
    assert.deepEqual(buttons(card), ["Bat first", "Bowl first"]);
});

test("without permission to attach files the choice still appears", async () => {
    const card = await toss(w => {
        const edit = w.channel.messages.edit;
        w.channel.messages.edit = async (id, p) => { if (p.files?.length) throw Object.assign(new Error("Missing Permissions"), { code: 50013 }); return edit(id, p); };
    });
    assert.equal(card.embeds[0].image, undefined);
    assert.deepEqual(buttons(card), ["Bat first", "Bowl first"]);
});
