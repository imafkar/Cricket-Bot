const test=require("node:test");
const assert=require("node:assert/strict");
const db=require("../database/db");
const engine=require("../systems/engine");
const setup=require("../systems/setup");
const {world}=require("./fake-discord");

test("public Scout only shows resolved picks in the current channel and innings",async t=>{
    db.open(":memory:");
    const w=world();
    await w.say("1","-scout");
    assert.match(w.channel.last().content,/live match/);
    await w.say("1","-c");
    const l=w.lobby();
    t.after(async()=>{await setup.close(l);db.close();});
    for(let id=2;id<=8;id++)await w.say(String(id),"-j");
    // Drain the join redraws before inserting a synthetic match. Otherwise a
    // queued lobby repost can become the last message during Scout assertions.
    await setup.refresh(l);
    l.overs=5;
    const m=l.match=engine.createMatch(l,"A").match;
    const {striker,bowler}=engine.cur(m);
    engine.applyBall(l,m,{bat:4,bowl:4,catchResult:{caught:true,fielderId:bowler}});
    engine.applyBall(l,m,{bat:6,bowl:6,catchResult:{caught:false,fielderId:bowler}});
    m.ball={phase:"BALL",bat:5,bowl:2};
    await w.say("99","-scout <@"+bowler+">",{mention:bowler});
    const report=w.channel.last().embeds[0];
    assert.match(report.title,/Bowling/);
    assert.match(report.description,/1 wicket for 3 runs\*\*\n0\.2 ov · Econ 9\.00/);
    assert.ok(report.description.endsWith("**Wickets taken on**\n`4`"));
    assert.ok(report.description.includes("**Last 2 picks**\n`4` `6`\n"));
    assert.doesNotMatch(report.description,/`[25]`/);
    await w.say(striker,"-scout");
    const bat=w.channel.last().embeds[0];
    assert.match(bat.title,/Batting/);
    assert.match(bat.description,/0 runs off 1 ball\*\* · SR 0\.00/);
    assert.ok(bat.description.endsWith("**Dismissed on**\n`4`"));
    assert.ok(bat.description.includes("**Last 1 pick**\n`4`\n"));
    await w.say("99","-scout");
    assert.match(w.channel.last().content,/isn't in this match/);
    m.ball=null;
    engine.advance(l,m);
    await w.say(bowler,"-scout");
    assert.match(w.channel.last().embeds[0].title,/Batting/);
    assert.match(w.channel.last().embeds[0].description,/No completed picks/);
    m.result={winner:"A"};
    await w.say(bowler,"-scout");
    assert.match(w.channel.last().content,/live match/);
});
