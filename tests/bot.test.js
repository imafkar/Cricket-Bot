const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const config = require("../config");
Object.assign(config, { NEXT_BALL_MS: 0, BOT_BALL_DELAY_MS: 0, CATCH_DELAY_MS: 0, PICK_TIMEOUT_MS: 5000, REMINDER_MS: 4000, NOTICE_MS: 5, OPENERS_CHOICE_MS: 1, CHOICE_MS: 1 });

const db = require("../database/db");
const engine = require("../systems/engine");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const setup = require("../systems/setup");
const { allPlayers, findPlayer, sideOf } = require("../systems/players");
const { world, wait, until } = require("./fake-discord");

const file = path.join(fs.mkdtempSync(path.join(__dirname, "tmp-")), "test.db");
db.open(file);
require("./simulate").seed(307);
const errors = [];
console.error = (...a) => errors.push(a.map(x => x?.stack || String(x)).join(" "));

// Drawing thousands of boards is slow, so the bulk simulations draw a sample and use the text card for the rest.
const render = require("../utils/render");
const drawLive = render.liveImage;
const drawImages = on => { render.liveImage = on ? drawLive : () => null; };
test.afterEach(() => drawImages(true));

/** Two humans (100 captains A, 200 captains B) plus bots, ready to start. */
async function twoPlayers({ overs = 2, size = 4, start = true } = {}) {
    const w = world();
    await w.say("100", "-c");
    await w.say("200", "-j");
    await w.say("100", `-fill ${size}`);
    await w.say("100", `-so${overs}`);
    const l = w.lobby();
    l.toss = { stage: "DONE", winner: "A", decision: "BAT", callerTeam: "A", call: "HEADS", result: "HEADS" };
    if (start) { await w.start("100"); await until(() => l.match?.ball, 2000, "first ball"); }
    return { w, l };
}
test("team names generate initials automatically unless the team overrides them", async () => {
    const { w, l } = await twoPlayers({ start: false });
    const { teamCodes } = require("../systems/players");
    await w.say("100", "-ctn 1 sunrises meow");
    await w.say("200", "-ctn sunrisers royal hyderabd");
    assert.deepEqual(teamCodes(l), { A: "SM", B: "SRH" });
    await w.say("200", "-abb roy");
    await w.say("200", "-ctn Royal Blue Star Club");
    await w.say("100", "-ctn 1 North Stars");
    assert.deepEqual(teamCodes(l), { A: "NS", B: "ROY" });
    await w.say("200", "-abb auto");
    assert.equal(teamCodes(l).B, "RBS");
    await setup.close(l);
});

test("matching initials use the team name and respect manual abbreviations", () => {
    const { teamCodes } = require("../systems/players");
    const teams = {teamAName:"River Riders", teamBName:"Royal Rangers"};
    assert.deepEqual(teamCodes(teams), {A:"RR", B:"RRA"});
    assert.deepEqual(teamCodes({...teams,teamBCode:"RR"}), {A:"RRI", B:"RR"});
    assert.deepEqual(teamCodes({...teams,teamACode:"RR"}), {A:"RR", B:"RRA"});
    assert.deepEqual(teamCodes({teamAName:"Red Rock Stars",teamBName:"Royal River Suns"}), {A:"RRS",B:"RRU"});
    assert.deepEqual(teamCodes({teamAName:"RR",teamBName:"RR"}), {A:"RR",B:"RR2"});
});

test("team abbreviations stay short, distinct and separate from full names", async () => {
    const { w, l } = await twoPlayers({start:false});
    const { teamCodes } = require("../systems/players");
    await w.say("100", "-ctn 1 Harbour");
    await w.say("100", "-ctn 2 Harbour");
    assert.deepEqual(teamCodes(l), { A:"HAR", B:"HAB" });
    await w.say("100", "-abb 1 hxi");
    await w.say("200", "-abb hxi");
    assert.equal(l.teamBCode, null);
    await w.say("200", "-abb rr");
    await w.say("100", "-abb 1 ABCD");
    assert.deepEqual(teamCodes(l), { A:"HXI", B:"RR" });
    assert.equal(l.teamAName, "Harbour");
    await w.say("100", "-abb 2 auto");
    assert.equal(teamCodes(l).B, "HAR");
    await setup.close(l);
    const next = store.rematchLobby(l, "100");
    assert.deepEqual(teamCodes(next), teamCodes(l));
    await setup.close(next);
});

/** Put chosen people at each end of the current ball. */
async function face(l, striker, bowler, role = "bat") {
    flow.clearTimers(l);
    const inn = engine.cur(l.match);
    inn.striker = striker; inn.bowler = bowler;
    if (inn.nonStriker === striker) inn.nonStriker = inn.order.find(id => id !== striker && !inn.dismissed.includes(id));
    findPlayer(l, striker).role = role;
    l.match.ball = null; l.match.choice = null; l.match.pending = null; l.match.status = "PAUSED";
    await flow.resume(l);
}
const title = m => m.embeds?.[0]?.title || "";

test("bot matches of every size finish, add up, and free the channel", async () => {
    let longest = 0;
    for (let i = 0; i < 64; i++) {
        drawImages(i % 16 === 4);
        const w = world(), size = 4 + i % 8, overs = [1, 2, 5, 20][i % 4];
        await w.say("1", "-c", { name: "x".repeat(32) });
        await w.say("1", `-fill ${size}`);
        await w.say("1", `-so ${overs}`);
        if (i % 2) await w.say("1", "-diff hard");
        const l = w.lobby();
        for (const p of allPlayers(l)) { p.isBot = true; p.name = (p.name + "_very_long_discord_username_here").slice(0, 32); }
        await w.press("1", "lb:toss");
        await until(() => l.toss?.decision, 2000, "toss");
        await w.start("1");
        await until(() => l.match?.status === "DONE", 60000, `match ${i} (${l.match?.status})`);
        await wait(5);
        for (const inn of l.match.innings) {
            const sum = key => Object.values(inn.stats).reduce((s, st) => s + st[key], 0);
            assert.equal(sum("runs"), inn.score);
            assert.equal(sum("runsConceded"), inn.score);
            assert.equal(sum("balls"), inn.balls);
            assert.equal(sum("ballsBowled"), inn.balls);
            assert.equal(sum("wickets"), inn.wickets);
            assert.equal(inn.worm.length, inn.balls);
            assert(inn.balls <= overs * 6 && inn.wickets < size);
            for (const id of inn.bowlers) assert(sideOf(l, id) === inn.bowling);
        }
        assert(l.match.innings[1].score <= l.match.target + 5);
        assert.deepEqual(w.channel.problems, []);
        if (size === 11 && overs === 20) longest = Math.max(longest, w.channel.all.length);
        assert.equal(store.lobbies.has(w.channel.id), false);
        await w.say("1", "-c");
        assert.ok(w.lobby(), "a new lobby opens straight away");
        await setup.close(w.lobby());
    }
    console.log("messages in the longest 11v11, 20-over match:", longest);
});

test("bug 1: the channel is free after a match, and rematch keeps the teams", async () => {
    const { w, l } = await twoPlayers({ overs: 1 });
    flow.setAuto(l, findPlayer(l, "100"), true); flow.setAuto(l, findPlayer(l, "200"), true);
    await until(() => l.match.status === "DONE" && w.channel.all.some(m => m.components?.some(r => r.components.some(c => c.custom_id?.startsWith("sc:")))));
    assert.equal(w.lobby(), undefined);
    assert.ok(!w.channel.all.some(m => m.components?.some(r => r.components.some(c => c.custom_id?.startsWith("rm")))), "no rematch button");
    await w.say("200", "-rematch");
    assert.deepEqual(w.lobby().teamA.map(p => p.id), l.teamA.map(p => p.id));
    assert.equal(w.lobby().overs, 1);
    assert.equal(findPlayer(w.lobby(), "100").auto, false);
    await setup.close(w.lobby());
});

test("bug 2: closed DMs never stop a match", async () => {
    const { w, l } = await twoPlayers();
    w.dmsClosed = true;
    await w.say("100", "-dm");
    await face(l, "100", "200");
    await w.pick("100", 4); await w.pick("200", 1);
    await until(() => engine.cur(l.match).score === 4);
    assert.equal(l.match.status, "LIVE");
    await setup.close(l);
});

test("bug 3: a number that arrives as time runs out is handled once, without errors", async () => {
    config.PICK_TIMEOUT_MS = 200;
    const { w, l } = await twoPlayers();
    await face(l, "100", "200");
    const id = l.match.ball.id;
    await w.pick("200", 2);
    await wait(199);
    await w.press("100", "pk:"+id+"B:3");
    await until(() => l.match.ball?.id !== id);
    const inn = engine.cur(l.match);
    assert((inn.balls === 1 && inn.score === 3) || (inn.balls === 0 && inn.afkBat["100"] === 1));
    assert.equal(l.match.status, "LIVE");
    config.PICK_TIMEOUT_MS = 5000;
    await setup.close(l);
});

test("bug 4: simultaneous matching numbers start one catch", async () => {
    const { w, l } = await twoPlayers();
    for (let n = 0; n < 15; n++) {
        engine.cur(l.match).caps["200"]=120;
        await face(l, "100", "200");
        const before = engine.cur(l.match).balls;
        const shot=n%2?4:3;
        // Exercise the catch race without triggering a direct repeat dismissal.

        const key = `${l.match.ball.id}B`; // four taps on the same card, including double taps
        await Promise.all([["100", shot], ["200", shot], ["100", shot], ["200", 5]].map(([id, n]) => w.press(id, `pk:${key}:${n}`)));
        await until(() => l.match.ball?.phase === "CATCH");
        assert.equal(engine.cur(l.match).balls, before);
        const fielder = l.match.ball.fielderId;
        await wait(3);
        assert.equal(l.match.ball.fielderId, fielder);
        assert.equal(l.match.ball.cBat, null, "a double tap is not a catch pick");
        if(l.match.ball.cField===null)await w.pick(fielder,1);
        const theirs = l.match.ball.cField;
        assert.notEqual(theirs, null);
        await w.pick("100", theirs % 3 + 1); // dodge the catch
        await until(() => engine.cur(l.match).balls === before + 1);
        // Let the permanent drop alert and over recap finish before face()
        // replaces the next turn with a synthetic striker/bowler pair.
        await until(()=>l.match.ball || l.match.choice);
        assert.equal(engine.cur(l.match).chances.length,n+1);
        if (engine.cur(l.match).balls >= 11) break;
    }
    assert.equal(engine.cur(l.match).wickets, 0);
    await setup.close(l);
});

test("bug 5: captains always play for the team they lead", async () => {
    const { w, l } = await twoPlayers({ start: false });
    const ok = () => assert(sideOf(l, l.captainA) === "A" && sideOf(l, l.captainB) === "B");
    await w.say("100", "-swap 1 6"); ok();
    await w.say("100", "-swap 1 5"); ok();
    await w.say("100", "-cc 3"); ok();
    for (let i = 0; i < 20; i++) { await w.say("100", "-shuffle"); ok(); await w.press("200", "lb:switch"); ok(); }
    await setup.close(l);
});

test("only captains assign roles, and captains kick only from their own team", async () => {
    const { w, l } = await twoPlayers({ start: false });
    const mate = l.teamA.find(p => p.isBot), rival = l.teamB.find(p => p.isBot);
    l.captainA = "100"; l.captainB = "200";
    const roles = () => l.teamA.concat(l.teamB).map(p => p.id + p.role).join();
    const number = p => l.teamA.concat(l.teamB).indexOf(p) + 1;
    const role = p => p.role === "bowl" ? "bat" : "bowl";

    let before = roles();
    await w.say("100", `-a ${number(rival)} ${role(rival)}`);
    assert.equal(roles(), before, "the host can't set the other team's roles");
    await w.say("300", `-a ${number(rival)} ${role(rival)}`, { admin: true });
    assert.equal(roles(), before, "nor can an admin");
    await w.say("200", `-a ${number(rival)} ${role(rival)}`);
    assert.notEqual(roles(), before, "their captain can");

    await w.say("200", `-kick ${number(mate)}`);
    assert.ok(l.teamA.includes(mate), "not from the other team");
    await w.say("200", "-kick 1");
    assert.ok(findPlayer(l, "100"), "never the host");
    await w.say("300", `-kick ${number(mate)}`);
    assert.ok(l.teamA.includes(mate), "ordinary users can't kick");
    await w.say("200", `-kick ${number(rival)}`);
    assert.ok(!l.teamB.includes(rival), "captain kicks own player");
    await w.say("100", `-kick ${number(l.teamB.find(p => p.isBot))}`);
    await w.say("100", `-kick ${number(mate)}`);
    assert.ok(!l.teamA.includes(mate), "host kicks from either team");
    assert.equal(l.teamB.length, 2);
    await setup.close(l);
});

test("bug 6: three misses really move a batter to last, six are out", async () => {
    config.PICK_TIMEOUT_MS = 150; config.IDLE_BALLS_BEFORE_PAUSE = 99;
    const { w, l } = await twoPlayers();
    const bowler = l.teamB.find(p => p.isBot && engine.canBowl(p)).id;
    await face(l, "100", bowler);
    const inn = engine.cur(l.match);
    await until(() => inn.deferred?.["100"] === true);
    await until(() => w.channel.all.some(m => m.files?.[0]?.name === "retired.webp"));
    assert.equal(inn.stats["100"].out, false);
    assert.notEqual(inn.striker, "100");
    assert.equal(inn.order.at(-1), "100");
    inn.nonStriker = "100"; inn.afkBat["100"] = 2;
    await face(l, "100", bowler);
    await until(() => inn.dismissed.includes("100"));
    assert.match(inn.stats["100"].dismissal, /retired out/);
    config.PICK_TIMEOUT_MS = 5000; config.IDLE_BALLS_BEFORE_PAUSE = 8;
    await setup.close(l);
});

test("bug 8 and 9: no @everyone in names, no raw bot ids", async () => {
    const { w, l } = await twoPlayers({ start: false });
    await w.say("100", "-ctn 1 @everyone");
    assert.equal(l.teamAName, "@everyone");
    await w.say("100", "-a 2 bowl"); await w.say("100", "-cc 2"); await w.start("100");
    await until(() => l.match?.ball);
    assert.doesNotMatch(w.channel.text(), /@everyone|<@BOT/);
    await setup.close(l);
});

test("picks are checked: wrong player, wrong range, twice", async () => {
    const { w, l } = await twoPlayers();
    await face(l, "100", "200", "bowl");
    assert.match((await w.pick("999", 1)).replies[0].content, /not batting or bowling/);
    engine.cur(l.match).stats["100"].power={over:0,zeros:0,sixes:2,high:2};
    assert.match((await w.pick("100", 6)).replies[0].content, /0 to 5/);
    await w.pick("100", 2);
    assert.match((await w.pick("100", 3)).replies[0].content, /already locked in/);
    assert.doesNotMatch(JSON.stringify(w.channel.live.get(l.cardId)?.embeds), /Bat 2/, "the pick stays secret");
    await setup.close(l);
});

test("everyone AFK pauses the match, and Resume carries on", async () => {
    config.PICK_TIMEOUT_MS = 150; config.IDLE_BALLS_BEFORE_PAUSE = 2;
    const { w, l } = await twoPlayers();
    await face(l, "100", "200");
    await until(() => l.match.status === "PAUSED");
    config.PICK_TIMEOUT_MS = 5000;
    await w.press("200", "mt:resume");
    assert.equal(l.match.status, "LIVE");
    assert.ok(l.match.ball);
    config.IDLE_BALLS_BEFORE_PAUSE = 8;
    await setup.close(l);
});

test("a match survives a restart", async () => {
    const { w, l } = await twoPlayers();
    await face(l, "100", "200");
    await w.pick("100", 4); await w.pick("200", 1);
    await until(() => engine.cur(l.match).score === 4 && l.match.ball);
    flow.clearTimers(l);
    store.lobbies.clear();
    const saved = db.loadLobbies().find(x => x.channelId === l.channelId);
    for (const inn of saved.match.innings) delete inn.missedChoices; // as saved by the first v2
    store.lobbies.set(saved.channelId, saved);
    await setup.restore(saved);
    assert.equal(engine.cur(saved.match).score, 4);
    assert.ok(saved.match.ball);
    flow.setAuto(saved, findPlayer(saved, "100"), true); flow.setAuto(saved, findPlayer(saved, "200"), true);
    await until(() => saved.match.status === "DONE");
    assert.equal(db.loadLobbies().some(x => x.channelId === l.channelId), false);
});

test("Discord refusing messages retries, then pauses", async () => {
    const { w, l } = await twoPlayers();
    w.channel.failSends = 1;
    flow.setAuto(l, findPlayer(l, "100"), true); flow.setAuto(l, findPlayer(l, "200"), true);
    await until(() => w.channel.failSends === 0);
    await wait(20);
    assert.notEqual(l.match.status, "CANCELLED");
    await setup.close(l);
});

test("ties offer a super over, which settles the match", async () => {
    const { w, l } = await twoPlayers({ overs: 1 });
    flow.clearTimers(l);
    const inn = engine.cur(l.match);
    engine.advance(l, l.match);
    const chase = engine.cur(l.match);
    chase.balls = 5; chase.worm = [0, 0, 0, 0, 0].map(() => ({ s: 0, w: 0 }));
    for (const p of allPlayers(l)) p.role = p.role === "bat" ? "alr" : p.role;
    await face(l, "200", "100", "alr");
    await w.pick("200", 0); await w.pick("100", 3);
    await until(() => l.match.status === "DONE" && w.channel.all.some(m => m.components?.some(r => r.components.some(c => c.custom_id === "so~" + l.id))));
    assert.equal(l.match.result.winner, "T");
    assert.equal(inn.score, chase.score);
    flow.setAuto(l, findPlayer(l, "100"), true); flow.setAuto(l, findPlayer(l, "200"), true);
    const id = l.matchId;
    await w.press("999", "so"); assert.equal(w.lobby(), undefined, "strangers can't start it");
    await w.press("100", "so");
    assert.equal(l.match.superOver, true);
    await until(() => l.match.status === "DONE");
    const saved = db.getMatch("guild", id);
    if (l.match.result.winner !== "T") assert.match(saved.result, /Super Over/);
});

test("stats, leaderboards, history and saved scorecards", async () => {
    const { w, l } = await twoPlayers({ overs: 5, size: 6 });
    // Play it out by pressing buttons, as people would.
    while (l.match.status !== "DONE") {
        for (const id of ["100", "200"]) if (flow.isWaitingFor(l, id)) await w.pick(id, l.match.ball.phase === "CATCH" ? 1 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 5));
        await wait(1);
    }
    await until(() => w.channel.all.some(m => m.files?.some(f => f.name === "result.webp")));
    const full = w.channel.all.find(m => m.files?.some(f => f.name === "result.webp"));
    assert.deepEqual(full.files.map(f => f.name), ["result.webp", "player.webp"]);
    assert(w.channel.all.some(m => m.files?.[0]?.name === "innings.webp"), "the break shows the first innings");
    const total = engine.totalsFor(l.match.innings, "100");
    const row = db.career("guild", "100");
    assert(row.ranked >= 1 && row.runs >= total.runs);
    for (const metric of Object.keys(db.LEADERBOARDS)) { await w.say("100", `-lb ${metric}`); await w.press("100", "ld", { values: [metric] }); }
    if (l.match.result.winner !== "T") assert(db.leaderboard("guild", "wins").length >= 1, JSON.stringify([l.match.result, row]));
    await w.say("100", "-stats");
    const own = w.channel.last();
    assert.equal(own.files[0].name,"profile.webp");
    assert.equal(own.embeds[0].fields,undefined);
    assert.deepEqual(own.components[0].components.map(b=>b.label),["All matches","Ranked","Practice"]);
    await w.say("100", "-stats @x", { mention: "200" });
    const other = w.channel.last();
    const ranked = (await w.press("100",other.components[0].components[1].custom_id,{message:other})).updated;
    assert.equal(ranked.embeds[0].author.name, "user200");
    assert.ok(ranked.components[0].components[1].disabled);
    assert.match(ranked.files[0].description,/Ranked/);
    assert.deepEqual(ranked.attachments,[]);
    await w.say("100", "-stats @y", { mention: "777" });
    const empty=w.channel.last();
    assert.match(empty.embeds[0].title,/No games/);
    const practice=(await w.press("100","profile:777:practice",{message:empty})).updated;
    assert.equal(practice.files.length,0);
    assert.match(practice.embeds[0].title,/Practice/);
    w.channel.guild={members:{me:{}}};
    w.channel.permissionsFor=()=>({has:k=>k!=="AttachFiles"});
    await w.say("100","-stats");
    assert.match(w.channel.last().embeds[0].fields[0].name,/Batting/);
    delete w.channel.guild;
    await w.say("100", "-history"); await w.say("100", "-raw"); await w.say("100", "-sb");
    const opened = await w.press("100", "hs", { values: [String(l.matchId)] });
    assert.equal(opened.replies[0].files[0].name, "scorecard.webp");
    for (const p of ["1", "2", "b1", "b2", "sum", "stats"]) {
        const page = await w.press("100", `sc:${l.matchId}:${p}`, { message: { embeds: [{ author: { name: "MID WICKET  •  SCORECARD" } }] } });
        assert(page.updated.files[0].attachment.length > 10000);
        assert.deepEqual(page.updated.attachments, [], "the old image is replaced");
    }
    assert.equal(db.getMatch("another-server", l.matchId), null, "servers can't read each other's matches");
});

test("dropdowns: openers and first bowler, then every wicket and over", async () => {
    Object.assign(config, { OPENERS_CHOICE_MS: 5000, CHOICE_MS: 5000 });
    const { w, l } = await twoPlayers({ size: 6, start: false });
    await w.start("100");
    await until(() => l.match?.choice && l.cardId);
    const inn = engine.cur(l.match);
    const pick = (uid, kind, values) => w.press(uid, `ch:${l.match.choice?.id}:${kind}`, { values });
    assert.equal(l.match.ball, null, "no ball starts until the captains have chosen");
    assert.match((await pick("200", "openers", inn.order.slice(0, 2))).replies[0].content, /batting captain/);
    assert.match((await w.pick("100", 3)).replies[0].content, /still choosing/);

    const openers = inn.order.slice(-2), first = inn.bowlers[0];
    await pick("100", "openers", openers);
    assert.ok(l.match.choice, "still waiting for the bowling captain");
    await pick("200", "bowler", [first]);
    await until(() => l.match.ball);
    assert.deepEqual([inn.striker, inn.nonStriker], openers);
    assert.equal(inn.bowler, first);

    // A wicket asks the batting captain. The player who was due in goes back to waiting.
    const due = engine.availableBatters(inn)[0], wanted = engine.availableBatters(inn).at(-1), out = inn.striker;
    findPlayer(l, out).role = "alr";
    inn.stats[out].runs=30;
    flow.clearTimers(l);
    Object.assign(l.match.ball, { bat: null, bowl: null, locked: false });
    findPlayer(l, out).isBot = findPlayer(l, first).isBot = false;
    await w.pick(out, 2); await w.pick(first, 2);
    await until(() => l.match.choice);
    const old = l.match.choice.id;
    await pick("100", "batter", [wanted]);
    assert.match((await w.press("100", `ch:${old}:batter`, { values: [due] })).replies[0].content, /already been made/);
    assert.equal(inn.striker, wanted);
    assert(!inn.batted.includes(due) && inn.batted.includes(wanted));
    await setup.close(l);
    Object.assign(config, { OPENERS_CHOICE_MS: 1, CHOICE_MS: 1 });
});

test("dropdowns never hold a match up: timeouts, absent captains, choosing early, restarts", async () => {
    const { w, l } = await twoPlayers({ size: 6, overs: 20 });
    const inn = engine.cur(l.match);
    assert.equal(inn.missedChoices.A, 1, "the opening choice timed out by itself");
    flow.setAuto(l, findPlayer(l, "200"), true);
    config.CHOICE_MS = 5000;
    // Choosing ahead with -np means no dropdown at the end of the over.
    flow.setAuto(l, findPlayer(l, "200"), false);
    inn.balls = 5; inn.over.marks = ["1", "1", "1", "1", "1"]; inn.bowlers.length = 3;
    inn.nextBowler = inn.bowlers.find(id => id !== inn.bowler);
    const named = inn.nextBowler;
    await face(l, "100", inn.bowler);
    if (flow.isWaitingFor(l, "200")) await w.pick("200", 1);
    if (l.match.ball && flow.isWaitingFor(l, "100")) await w.pick("100", l.match.ball.bowl === 1 ? 3 : 1);
    if (l.match.ball?.phase === "CATCH") await w.pick("100", 1);
    await until(() => inn.over.marks.length === 0 && l.match.ball || l.match.choice);
    if (!l.match.choice?.tasks.some(t => t.kind === "batter")) assert.equal(l.match.choice ?? null, null);
    assert.equal(inn.bowler, named);
    // Two misses in a row and that captain isn't asked again this innings.
    inn.missedChoices.A = inn.missedChoices.B = 2;
    await setup.close(l);

    Object.assign(config, { OPENERS_CHOICE_MS: 5000 });
    const next = await twoPlayers({ size: 6, start: false });
    await next.w.start("100");
    await until(() => next.l.match?.choice);
    flow.clearTimers(next.l);
    store.lobbies.delete(next.l.channelId);
    const saved = db.loadLobbies().find(x => x.channelId === next.l.channelId);
    store.lobbies.set(saved.channelId, saved);
    await setup.restore(saved);
    assert.deepEqual(saved.match.choice.tasks, next.l.match.choice.tasks, "a restart preserves the pending choices");
    await setup.close(saved);
    Object.assign(config, { OPENERS_CHOICE_MS: 1, CHOICE_MS: 1 });
});

test("the live card stays quiet", async () => {
    const { w, l } = await twoPlayers({ overs: 10, size: 8 });
    while (l.match.status !== "DONE") {
        for (const id of ["100", "200"]) if (flow.isWaitingFor(l, id)) await w.pick(id, l.match.ball.phase === "CATCH" ? 1 : Math.floor(Math.random() * 5));
        await wait(1);
    }
    await until(() => w.channel.all.some(m => m.files?.some(f => f.name === "result.webp")));
    const balls = l.match.innings.reduce((s, i) => s + i.balls, 0), left = [...w.channel.live.values()];
    const wickets = l.match.innings.reduce((s, i) => s + i.wickets, 0);
    console.log(`${balls} balls, ${wickets} wickets: ${left.length} messages left in the channel, ${w.dms.length} DMs`);
    assert.equal(w.dms.length, 0);
    assert.equal(left.filter(m => /INNINGS$/.test(m.embeds?.[0]?.author?.name || "")).length, 0, "no old live cards are left behind");
    const overs = l.match.innings.reduce((s, i) => s + Math.floor(i.balls/6), 0);
    assert.equal(left.filter(m=>m.files?.[0]?.name==="over.webp").length,overs);
    assert.equal(left.filter(m=>m.files?.[0]?.name==="wicket.webp").length,wickets);
    const drops=l.match.innings.flatMap(i=>i.chances).filter(c=>!c.caught).length;
    assert.equal(left.filter(m=>/^(DROPPED|MISSED CHANCE|NO FIELDER)/.test(m.embeds?.[0]?.title)).length,drops);
    assert(left.length <= wickets + overs + drops + 14);
});

test("captains choose who's next, forfeits need the captain", async () => {
    const { w, l } = await twoPlayers({ size: 6 });
    const inn = engine.cur(l.match);
    const next = engine.availableBatters(inn).at(-1);
    await w.press("100", "mt:captain");
    await w.press("100", "np:bat", { values: [next] });
    assert.equal(inn.nextBatter, next);
    assert.match((await w.press("200", "np:bat", { values: [next] })).replies[0].content, /batting captain/);
    const bowler = inn.bowlers.find(id => id !== inn.bowler);
    const n = allPlayers(l).findIndex(p => p.id === bowler) + 1;
    await w.say("200", `-np ${n}`);
    assert.equal(inn.nextBowler, bowler);
    await w.say("200", "-ff");
    await w.press("100", `ff:yes:${l.id}x`); assert.equal(l.match.status, "LIVE", "an old button does nothing");
    await w.press("200", `ff:yes:${l.id}`);
    assert.equal(l.match.result.winner, "A");
});

test("quick match goes from one command to the first ball", async () => {
    const w = world();
    await w.say("300", "-quick 1");
    const l = w.lobby();
    await until(() => {
        if (l.toss?.stage === "CALL") w.press("300", "ts:HEADS");
        if (l.toss?.stage === "DECIDE") w.press("300", "ts:BAT");
        return l.match?.ball;
    });
    assert.equal(l.match.maxOvers, 1);
    await setup.close(l);
});

test("joining takes a filler bot's seat, and leaving hands over the lobby", async () => {
    const w = world();
    await w.press("1", "lb:join");
    await w.say("1", "-c"); await w.press("1", "lb:fill");
    const l = w.lobby();
    assert.equal(allPlayers(l).length, 8);
    await w.press("2", "lb:join"); await w.press("3", "lb:join");
    assert.equal(allPlayers(l).length, 8);
    assert(Math.abs(l.teamA.filter(p => !p.isBot).length - l.teamB.filter(p => !p.isBot).length) <= 1);
    await w.press("1", "lb:leave");
    assert.equal(l.hostId, "2");
    assert.match((await w.press("3", "lb:overs", { values: ["5"] })).replies[0].content, /host/);
    await w.press("2", "lb:leave"); await w.press("3", "lb:leave");
    assert.equal(w.lobby(), undefined, "a lobby with only bots closes");
});

test("every command survives being typed at any stage with odd input", async () => {
    const { commands } = require("../commands");
    drawImages(false);
    for (const stage of ["none", "lobby", "match"]) {
        for (const name of commands.keys()) for (const tail of ["", " 1", " 99", " @nobody bat", " 2 -1", " bot 1"]) {
            let w;
            if (stage === "none") w = world();
            else ({ w } = await twoPlayers({ start: stage === "match" }));
            await w.say("100", `-${name}${tail}`);
            assert.deepEqual(w.channel.problems, [], `${name}${tail}`);
            if (w.lobby()) await setup.close(w.lobby());
        }
    }
    assert.equal(await world().say("1", "-notacommand"), false);
});

test("nothing was logged as an error along the way", () => {
    const unexpected = errors.filter(e => !/Missing Access/.test(e));
    assert.deepEqual(unexpected.slice(0, 3), []);
    for (const l of [...store.lobbies.values()]) flow.clearTimers(l);
    db.close();
    fs.rmSync(path.dirname(file), { recursive:true, force:true });
});
