const test = require("node:test"), assert = require("node:assert/strict");
const {inspect,attachments} = require("../systems/permissions");
const {world,normal,check} = require("./fake-discord");
const {simulate} = require("./simulate");
const views = require("../utils/views"), store = require("../systems/lobbies");
const db = require("../database/db");

test("channels and threads check distinct send permissions",()=>{
    const c = {guild:{members:{me:{}}},permissionsFor:()=>({has:k=>["ViewChannel","SendMessages","EmbedLinks"].includes(k)})};
    assert.deepEqual(inspect(c).missing,[]);
    assert.equal(attachments({channel:c}),false);
    c.isThread=()=>true;
    assert.deepEqual(inspect(c).missing,["SendMessagesInThreads"]);
});
test("without attachment permissions the scoreboard and analysis still work",async()=>{
    const w=world(), l=simulate(6,2);
    store.finished.set(w.channel.id,l);
    w.channel.guild={members:{me:{}}};
    w.channel.permissionsFor=()=>({has:k=>k!=="AttachFiles"});
    await w.say("10","-sb"); assert.equal(w.channel.last().files,undefined);
    await w.say("10","-analysis"); assert.equal(w.channel.last().files,undefined);
    await w.say("10","-raw"); assert.match(w.channel.last().content,/Attach Files/);
    store.finished.delete(w.channel.id);
});
test("oversized display names fit Discord messages in text mode",()=>{
    const s = views.summarise(simulate(11,20));
    for (const p of Object.values(s.players)) p.name="🌟".repeat(32);
    for (const page of ["1","2","stats","sum"]) check(normal(views.scorecard(s,page,"21",false)));
});
test("no permission to embed reports the missing setting before creating a lobby",async()=>{
    db.open(":memory:");
    const w=world();
    w.channel.guild={members:{me:{}}};
    w.channel.permissionsFor=()=>({has:k=>k!=="EmbedLinks"});
    await w.say("120","-quick");
    assert.equal(w.lobby(),undefined);
    assert.match(w.channel.last().content,/EmbedLinks/);
    db.close();
});
