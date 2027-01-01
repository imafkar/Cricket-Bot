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

test("real toss buttons survive joins, filling and recovery but cannot answer a different toss",async t=>{
    const w=world();
    await w.say("1","-c");
    const l=w.lobby();
    t.after(()=>setup.close(l));
    await w.say("2","-j");
    await w.say("1","-so 5");
    await setup.startToss(l);
    const toss=l.toss;
    const firstButton=()=>w.channel.live.get(toss.messageId).components[0].components[0].custom_id;
    const call=firstButton();
    await w.say("3","-j");
    await w.press(l["captain"+toss.callerTeam],call);
    assert.equal(toss.stage,"DECIDE");
    const choice=firstButton();
    await w.say("1","-fill 4");
    await setup.restore(l);
    const winner=l["captain"+toss.winner];
    await w.press(winner,choice);
    assert.equal(toss.decision,"BAT");
    l.toss=null;
    await setup.startToss(l);
    assert.match((await w.press(winner,choice)).replies[0].content,/expired/);
    assert.equal(l.toss.stage,"CALL");
});

test("the call deadline cannot expire a duel while the winner card uploads",async t=>{
    const w=world(), config=require("../config");
    await w.say("1","-duel 1");
    await w.press("2","lb:join");
    const l=w.lobby(), timeout=config.TOSS_TIMEOUT_MS;
    t.after(()=>{config.TOSS_TIMEOUT_MS=timeout;return setup.close(l)});
    config.TOSS_TIMEOUT_MS=15;
    await setup.startToss(l);
    config.TOSS_TIMEOUT_MS=timeout;
    const edit=w.channel.messages.edit;
    w.channel.messages.edit=async (id,p)=>{
        if(p.files?.some(f=>f.name==="toss.gif"))await new Promise(resolve=>setTimeout(resolve,40));
        return edit(id,p);
    };
    await setup.callToss(l,"TAILS");
    assert.equal(l.toss?.stage,"DECIDE");
    const bowl=w.channel.live.get(l.toss.messageId).components[0].components[1];
    await w.press(l["captain"+l.toss.winner],bowl.custom_id);
    assert.equal(l.toss.decision,"BOWL");
});
