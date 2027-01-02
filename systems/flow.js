const traffic=require("./traffic");
const metrics=require("../utils/metrics");
// Runs a match in Discord: asks for numbers, waits, scores the ball, updates the card.
const config = require("../config");
const db = require("../database/db");
const engine = require("./engine");
const rules=require("./rules");
const subs=require("./substitutions");
const bots = require("./bots");
const store = require("./lobbies");
const discord = require("./discord");
const taps = require("./taps");
const graphics = require("../utils/graphics");
const avatars = require("../utils/avatars");
const views = require("../utils/views");
const { participants,participantSide,findPlayer, allPlayers, isAuto, teamName, other, sideOf, captainOf } = require("./players");
const { safe, relative } = require("../utils/format");

// Timers and queues live here, never on the lobby, so a lobby can be saved as plain JSON.
const runtimes = new WeakMap();
/** Per-match timers and card queue, created on first use. */
function rt(lobby) {
    if (!runtimes.has(lobby)) runtimes.set(lobby, { timer: null, reminder: null, nudgeId: null, chatter: 0, draws: 0, pinged: new Set(), queue: Promise.resolve(), failures: 0 });
    return runtimes.get(lobby);
}

/** True only while this exact lobby is still current and playing. Check it again after every await. */
const live = lobby => store.isCurrent(lobby) && lobby.match?.status === "LIVE";

/** Cancels the pending step and reminder, and removes the "seconds left" nudge message. */
function clearTimers(lobby) {
    const r = rt(lobby);
    clearTimeout(r.timer);
    clearTimeout(r.reminder);
    clearTimeout(r.correction);
    r.correction = null;
    r.timer = r.reminder = r.phaseToken = null;
    if (r.nudgeId) { discord.remove(lobby, r.nudgeId); r.nudgeId = null; }
}

/** Run a step. If it fails, the match pauses with a Resume button rather than dying. */
async function guard(lobby, step) {
    try { await step(); }
    catch (error) {
        console.error("Match step failed:", error);
        if (live(lobby)) await pause(lobby, "A match update failed. Retry when the service is available.").catch(e => console.error("Could not pause:", e));
    }
}
/** Schedules the next step. There is only one step timer per match, so this replaces any earlier one. */
function after(lobby, ms, step) {
    const r = rt(lobby);
    clearTimeout(r.timer);
    r.timer = setTimeout(() => guard(lobby, step), ms);
}

/** Post a card. If the channel won't take its image, post the same thing as text. */
async function announce(lobby, card) {
    const { fallback, ...payload } = await card;
    if (!await discord.post(lobby, payload) && fallback) await discord.post(lobby, fallback);
}

// ------------------------------------
// THE LIVE CARD
// ------------------------------------

// Capture the assignment before rendering. Keep an uninterrupted batting or
// bowling turn across temporary menus, but notify again after a change of strike.
function cardNotifications(match, previous) {
    const striker = engine.cur(match).striker;
    const choice = match.choice?.id;
    const backup = match.backup;
    const catcher = match.ball?.phase === "CATCH" && match.ball.fielderId;
    const ball = match.ball?.id;
    const current = new Set();
    if (choice || catcher) {
        for (const key of previous) if (key.startsWith("play:")) current.add(key);
    }
    return content => {
        const users = [];
        for (const [,id] of content.matchAll(/<@!?(\d+)>/g)) {
            let key;
            if (choice) key = `choice:${choice}:${id}`;
            else if (backup) key = `backup:${id}`;
            else if (catcher === id) key = `catch:${ball}:${id}`;
            else key = `play:${id === striker ? "bat" : "bowl"}:${id}`;
            if (!previous.has(key) && !current.has(key)) users.push(id);
            current.add(key);
        }
        return {current,users};
    };
}

/**
 * Card updates run one at a time, and an update that is already out of date is skipped.
 * hold = only edit the current card, and leave any new card and its ping for later.
 */
function showCard(lobby, { fresh = false, hold = false, clock } = {}) {
    const r = rt(lobby), turn = ++r.draws;
    r.queue = r.queue.then(async () => {
        if (turn <= r.retiredThrough || !["LIVE", "PAUSED"].includes(lobby.match?.status) || !store.isCurrent(lobby)) return true;
        if (!fresh && turn !== r.draws && lobby.cardId) return true;
        const match = lobby.match;
        const notifications = cardNotifications(match,r.pinged);
        const payload = await views.matchCard(lobby,discord.canAttach(lobby));
        if (turn <= r.retiredThrough || !store.isCurrent(lobby) || lobby.match !== match || !["LIVE","PAUSED"].includes(match.status)) return true;
        if (!fresh && turn !== r.draws && lobby.cardId) return true;
        // Only replaceable edits may be skipped while waiting for an upload,
        // an interaction ACK or a message slot. Never discard a new ping.
        const valid = () => turn===r.draws && store.isCurrent(lobby) && lobby.match===match;
        const deliver = id => discord.liveCard(lobby, id, payload, r, () => ({
            ...views.matchCard(lobby,false), allowedMentions:payload.allowedMentions
        }), clock, id && !fresh && !clock ? valid : undefined);
        if (hold && lobby.cardId) {
            payload.allowedMentions = { parse: [] };
            return Boolean(await deliver(lobby.cardId));
        }
        // Edits don't notify anyone, so somebody who is newly needed gets a new card.
        const {current,users} = notifications(payload.content);
        payload.allowedMentions={parse:[],users};
        if (lobby.cardId && !fresh && !users.length && r.chatter < config.REPOST_AFTER_MESSAGES) {
            const edited=await deliver(lobby.cardId);
            if(edited?.superseded)return true;
            if (edited) {
                r.pinged = current;
                return true;
            }
        }
        const old = lobby.cardId;
        const sent = await deliver(null);
        if (!sent) return false;
        lobby.cardId = sent.id;
        r.pinged = current;
        r.chatter = 0;
        if (old) void discord.remove(lobby, old); // play on while the old card goes
        store.save(lobby);
        return true;
    }).catch(error => { console.error("Could not draw the match card:", error); return false; });
    return r.queue;
}

/** Starts a card early. A failure is raised when the card is awaited, not while other cards are going out. */
function prepare(build) {
    const card = (async () => build())();
    card.catch(() => {});
    return card;
}

/** Take the live card away, for example at the end of an innings. */
function retireCard(lobby, posts) {
    for (const inn of lobby.match.innings) graphics.cancel(inn);
    const r = rt(lobby);
    // A pending pick update from the old innings must never post the chase twice.
    r.retiredThrough=++r.draws;
    r.queue = r.queue.then(async () => {
        const id = lobby.cardId;
        lobby.cardId = null;
        r.pinged.clear();
        r.strip=null;
        r.visible=null;
        graphics.release(lobby);
        for(const inn of lobby.match.innings) graphics.release(inn);
        if (posts?.length===1 && (traffic.crowded() || !r.chatter) && taps.has(id) && await discord.keepOver(id,await posts[0])) {
            posts.length=0;
        } else void discord.remove(lobby,id,true);
        return true;
    }).catch(error => { console.error("Could not close the match card:", error); return false; });
    return r.queue;
}

// ------------------------------------
// CAPTAINS' CHOICES
// ------------------------------------

/**
 * Show dropdowns on the match card and wait for the captains.
 * wanted = [{ kind: "openers" | "batter" | "bowler", replaces? }]
 * Returns false when there is nothing to ask: a bot captain, one option, or a captain who keeps missing.
 */
async function askCaptains(lobby, wanted, { ms, fresh = false }) {
    const match = lobby.match, inn = engine.cur(match);
    const tasks = wanted.filter(t => t.kind === "bowler" ? !inn.rotation || inn.replacing : !inn.plannedBat).map(({ kind, replaces = null }) => {
        const side = kind === "bowler" ? inn.bowling : inn.batting;
        const options = kind === "openers" ? inn.order
            : kind === "bowler" ? engine.bowlerOptions(inn)
            : [replaces, ...engine.availableBatters(inn)];
        return { kind, side, replaces, options, captain: captainOf(lobby, side), done: false };
    }).filter(t => {
        const captain = findPlayer(lobby, t.captain);
        return captain && !isAuto(captain) && inn.missedChoices[t.side] < 2 && t.options.length > (t.kind === "openers" ? 2 : 1);
    });
    if (!tasks.length || !live(lobby)) return false;

    match.pending = null;
    const choice = match.choice = { id: ++match.ballSeq, tasks, deadline: Date.now() + ms };
    await displayChoice(lobby, choice, ms, fresh);
    return true;
}

// Set the real timeout only on delivery. A pick or newer board often carries
// the corrected second before a separate embed edit is needed.
function startWindow(lobby, turn, {ms, estimate}) {
    const estimated = estimate ?? turn.deadline;
    turn.deadline = Date.now() + ms;
    if (relative(estimated) !== relative(turn.deadline)) {
        store.save(lobby);
        metrics.count("clockNeeded");
        const r = rt(lobby), id = lobby.cardId, deadline = turn.deadline;
        const current = () => live(lobby) && lobby.cardId === id && turn.deadline === deadline &&
            (lobby.match.choice === turn || (lobby.match.ball === turn && !turn.locked)) && Date.now() < deadline;
        // Under load, merge a one-second rounding correction with the first pick.
        r.correction = setTimeout(() => {
            r.correction = null;
            const draw = r.draws;
            r.queue = r.queue.then(() => discord.correctClock(lobby, id, r, deadline,
                () => current() && draw === r.draws));
        }, Math.min(store.playing()>=config.QUIET_COUNTDOWN_AT && turn.deadline-estimated<1000
            ? 2500 : 350, Math.floor(ms / 10)));
    }
    return Math.max(0, turn.deadline - Date.now());
}

/** Shows the captain dropdowns and starts their timer once the card is visible. */
async function displayChoice(lobby, choice, ms, fresh = true) {
    clearTimers(lobby);
    choice.ms = ms;
    choice.deadline = Date.now() + ms;
    store.save(lobby);
    const clock = {ms};
    const shown = await showCard(lobby, { fresh, clock });
    if (!live(lobby) || lobby.match.choice !== choice) return;
    if (!shown) return retryCard(lobby, () => displayChoice(lobby, choice, ms));
    rt(lobby).failures = 0;
    after(lobby, startWindow(lobby, choice, clock), () => closeChoice(lobby, choice, true));
}

/** Ends a captain choice. On timeout a deputy gets one chance to choose before play carries on. */
async function closeChoice(lobby, choice, timedOut) {
    const match = lobby.match;
    if (!live(lobby) || match.choice !== choice) return;
    clearTimers(lobby);
    match.choice = null;
    if (timedOut) for (const t of choice.tasks) if (!t.done) {
        const inn=engine.cur(match),vc=lobby.vice?.[t.side];
        inn.missedChoices[t.side]++;
        (match.missedLeaders??={})[t.captain]=true;
        if(vc && sideOf(lobby,vc)===t.side && vc!==t.captain && !inn.unavailable?.[vc]){
            lobby["captain"+t.side]=vc;
            delete lobby.vice[t.side];
            t.captain=vc;
            inn.missedChoices[t.side]=0;
            if(isAuto(findPlayer(lobby,vc))){ t.done=true; continue; }
            match.choice=choice;
            return displayChoice(lobby,choice,config.CHOICE_MS);
        }
    }
    engine.cur(match).replacing=false;
    await betweenBalls(lobby);
}

/** A captain used a dropdown. id = "auto" leaves the choice to the bot. */
function choose(lobby, userId, kind, ids, choiceId = lobby.match?.choice?.id) {
    const match = lobby.match, choice = match?.choice;
    if (!live(lobby) || !choice || choice.id !== choiceId) return { error: "That choice has already been made." };
    const task = choice.tasks.find(t => t.kind === kind && !t.done);
    if (!task) return { error: "That choice has already been made." };
    if (task.captain !== userId) return { error: `Only the ${kind === "bowler" ? "bowling" : "batting"} captain can choose this.` };
    const inn = engine.cur(match);
    if (ids[0] !== "auto") {
        const ok = kind === "openers" ? engine.chooseOpeners(inn, ids)
            : kind === "bowler" ? engine.chooseBowler(inn, ids[0])
            : engine.chooseIncoming(inn, task.replaces, ids[0]);
        if (!ok) return { error: kind === "openers" ? "Choose exactly two openers." : "That player isn't available." };
    }
    if(match.missedLeaders)delete match.missedLeaders[userId];
    task.done = true;
    inn.missedChoices[task.side] = 0;
    if (choice.tasks.every(t => t.done)) guard(lobby, () => closeChoice(lobby, choice, false));
    else { store.save(lobby); guard(lobby, () => showCard(lobby)); }
    return { ok: true };
}

/** What captains decide before the first ball of an innings. */
const openingChoices = [{ kind: "openers" }, { kind: "bowler" }];
/** Asks for openers and first bowler, or goes straight to the first ball. */
async function beginInnings(lobby, pause = 0) {
    if (await askCaptains(lobby, openingChoices, { ms: config.OPENERS_CHOICE_MS, fresh: true })) return;
    if (pause && live(lobby)) after(lobby, pause, () => nextBall(lobby, { fresh: true }));
    else await nextBall(lobby, { fresh: true });
}

// ------------------------------------
// ONE DELIVERY
// ------------------------------------

/** A bot's number for one slot. It only sees past deliveries, never the hidden current pick. */
function autoPick(lobby, ball, slot) {
    const match = lobby.match, inn = engine.cur(match);
    const id = { bat: inn.striker, bowl: inn.bowler, cBat: inn.striker, cField: ball.fielderId }[slot];
    const opponent = slot === "bat" ? inn.bowler : inn.striker;
    const history = slot==="cField"?inn.catchLog?.[inn.striker]:match.histories?.[slot === "bat" ? "bowl" : "bat"]?.[opponent];
    return bots.choose(slot, engine.rangeFor(findPlayer(lobby, id), slot,inn,ball), {
        hatTrick:inn.stats[inn.bowler].streak===2, difficulty: lobby.difficulty, opponentPicks: history || [],
        ownPicks: match.histories?.[slot]?.[id] || [],
        catchChance: engine.getsCatchChance(findPlayer(lobby, inn.striker),inn),
        need: match.target == null ? null : match.target - inn.score,
        left: match.maxOvers * 6 - inn.balls,
        wickets: (match.maxWickets ?? inn.order.length - 1) - inn.wickets,
        batterMax: engine.rangeFor(findPlayer(lobby, inn.striker), "bat",inn,ball).max
    });
}

/** The two [slot, playerId] pairs that must pick in the current phase. */
function slotsOf(lobby, ball) {
    const inn = engine.cur(lobby.match);
    return ball.phase === "CATCH"
        ? [["cBat", inn.striker], ["cField", ball.fielderId]]
        : [["bat", inn.striker], ["bowl", inn.bowler]];
}
/** Both numbers are in. */
const isReady = (lobby, ball) => slotsOf(lobby, ball).every(([slot]) => ball[slot] !== null);

/** Fill in bot numbers, then either wait for people or carry on. */
async function openPhase(lobby, ball, { fresh, delay }) {
    const r = rt(lobby);
    clearTimers(lobby);
    const token = r.phaseToken = Symbol(); // A resume can supersede an in-flight upload.
    for (const [slot, id] of slotsOf(lobby, ball)) {
        if (ball[slot] === null && isAuto(findPlayer(lobby, id))) ball[slot] = autoPick(lobby, ball, slot);
    }
    if (isReady(lobby, ball)) {
        ball.locked = true;
        ball.resolveAt = Date.now() + delay;
        store.save(lobby);
        const visible = await showCard(lobby, { fresh });
        if (r.phaseToken !== token) return;
        if (!visible) return cardFailed(lobby, ball);
        r.failures = 0;
        if (live(lobby) && lobby.match.ball === ball) after(lobby, delay, () => resolve(lobby, ball));
        return;
    }
    ball.resolveAt = null;
    ball.deadline = Date.now() + config.PICK_TIMEOUT_MS;
    const phase = ball.phase;
    store.save(lobby);
    const clock = {ms: config.PICK_TIMEOUT_MS};
    const visible = await showCard(lobby, { fresh, clock });
    if (r.phaseToken !== token || !live(lobby) || lobby.match.ball !== ball || ball.phase !== phase || ball.locked) return;
    if (!visible) return cardFailed(lobby, ball);
    // The clock starts once the buttons are up, so a slow card never eats into anyone's turn.
    const remaining = startWindow(lobby, ball, clock);
    r.timer = setTimeout(() => guard(lobby, () => timeUp(lobby, ball)), remaining);
    const remindIn = remaining - (config.PICK_TIMEOUT_MS - config.REMINDER_MS);
    if (remindIn > 0 && remindIn < remaining) r.reminder = setTimeout(() => guard(lobby, () => nudge(lobby, ball)), remindIn);
    if (lobby.dm) promptByDM(lobby, ball);
    r.failures = 0;
}

/** Discord refused the card. Try again a few times, then pause so nobody loses balls. */
async function cardFailed(lobby, ball) {
    if (!live(lobby) || lobby.match.ball !== ball) return;
    clearTimers(lobby);
    return retryCard(lobby, () => {
        if (live(lobby) && lobby.match.ball === ball) return reopen(lobby);
    });
}

/** Retries a failed card, then pauses the match after MAX_RETRIES. */
function retryCard(lobby, retry) {
    const r = rt(lobby);
    if (++r.failures > config.MAX_RETRIES) {
        r.failures = 0;
        return pause(lobby, "Discord could not display the match. Check channel permissions and resume.");
    }
    after(lobby, config.RETRY_MS, retry);
}

// Only announce a specific next delivery once a catch and captain choices
// have settled. One timer drives the same card, with no pick buttons yet.
async function betweenBalls(lobby, fresh = false) {
    const m = lobby.match;
    if (!live(lobby) || m.ball || m.choice || m.nextAt) return;
    const inn = engine.cur(m);
    const bothAuto = [inn.striker,inn.bowler].every(id => isAuto(findPlayer(lobby,id)));
    if (!inn.balls || !config.NEXT_BALL_MS || bothAuto) return nextBall(lobby,{fresh});
    m.pending = null;
    m.nextAt = Date.now() + config.NEXT_BALL_MS;
    store.save(lobby);
    await tick(lobby, m.nextAt, fresh);
}

/** Redraws the between-ball countdown about once a second until the deadline. */
async function tick(lobby, deadline, fresh = false) {
    const active = () => live(lobby) && lobby.match.nextAt === deadline && !lobby.match.ball && !lobby.match.choice;
    if (!active()) return;
    if (Date.now() >= deadline) return nextBall(lobby,{fresh});
    // When busy, a tapped card counts down where it is, which is free. The next card is then
    // posted once, already open, instead of being posted for the countdown and edited to open.
    const busy = store.playing() >= config.QUIET_COUNTDOWN_AT;
    // The second pick's ACK can be registered as soon as submit returns.
    await Promise.resolve();
    if(!active())return;
    const hold = busy && taps.has(lobby.cardId);
    // Keep the opening countdown update, skip cosmetic ticks when work backs up.
    const seconds=Math.ceil((deadline-Date.now())/1000);
    if(seconds<=0)return nextBall(lobby,{fresh});
    const ok = await showCard(lobby,hold ? {hold} : {fresh});
    if (!active()) return;
    const left = deadline - Date.now();
    if (!ok || left <= 0) return nextBall(lobby,{fresh:!ok || (hold && fresh)});
    // Anchor each tick to the absolute deadline so network time doesn't add up.
    const costly = busy && !taps.has(lobby.cardId);
    const wait = graphics.busy() || discord.busy() || costly ? left : Math.max(1,left-(seconds-1)*1000);
    after(lobby,wait,()=>tick(lobby,deadline,hold && fresh));
}

/** Opens a new delivery, first applying queued substitutions and finding a legal bowler. */
async function nextBall(lobby, { fresh = false } = {}) {
    const match = lobby.match;
    if (!live(lobby) || match.ball || match.choice || match.backup) return;
    for(const content of subs.commit(lobby))void discord.post(lobby,{content});
    const inn=engine.cur(match);
    if(inn.blocked || !rules.eligible(inn).includes(inn.bowler)){
        if(!ensureBowler(lobby))return backup(lobby);
    }
    inn.replacing=false;
    match.nextAt = null;
    match.pending = null;
    match.ball = { id: ++match.ballSeq, phase: "BALL", bat: null, bowl: null, cBat: null, cField: null, fielderId: null, deadline: null, locked: false };
    await openPhase(lobby, match.ball, { fresh, delay: config.BOT_BALL_DELAY_MS });
}

/** What this user may pick right now, or null if it isn't their turn. */
function options(lobby,userId){
    const m=lobby.match,b=m?.ball;
    if(!live(lobby)||!b||b.locked)return null;
    const slot=slotsOf(lobby,b).find(([,id])=>id===userId)?.[0];
    if(!slot)return null;
    const inn=engine.cur(m),player=findPlayer(lobby,userId);
    return {slot,range:engine.rangeFor(player,slot,inn,b),text:rules.detail(player,slot,inn,b)};
}
/**
 * A player picked a number. Checks happen synchronously, so two picks that land together
 * can only ever finish the ball once.
 */
function submit(lobby, userId, n) {
    const match = lobby.match, ball = match?.ball;
    if (match?.status === "PAUSED") return { error: "The match is paused. Press **Resume match** first." };
    if (live(lobby) && match.choice) return { error: "Hold on, the captains are still choosing." };
    if (live(lobby) && match.nextAt) return { error:"The next ball opens " + relative(match.nextAt) + "." };
    if (!live(lobby) || !ball) return { error: "No ball is waiting for a number right now." };
    const mine = slotsOf(lobby, ball).find(([, id]) => id === userId);
    if (!mine) return { error: ball.phase === "CATCH" ? "Only the batter and the fielder pick for a catch." : "You're not batting or bowling this ball." };
    const [slot] = mine;
    if (ball[slot] !== null) return { error: `You've already locked in **${ball[slot]}** for this ball.` };
    if (ball.locked) return { error: "Too late, that ball has been bowled." };
    const inn=engine.cur(match);
    const range = engine.rangeFor(findPlayer(lobby, userId), slot,inn,ball);
    if (!Number.isInteger(n) || n < range.min || n > range.max) {
        return { error: `Pick a number from **${range.min} to ${range.max}**.` };
    }
    ball[slot] = n;
    if(match.absent)delete match.absent[userId];
    delete match.missedLeaders?.[userId];
    if(slot==="bat")inn.afkBat[userId]=0;
    if(slot==="bowl"){inn.afkBowl[userId]=0;inn.bowlMisses=0;}
    match.idle = 0;
    try { store.save(lobby); }
    catch (error) {
        ball[slot] = null;
        guard(lobby, () => pause(lobby, "Storage unavailable. Check the database and resume."));
        return { error: "Storage unavailable. Your pick was not saved." };
    }
    if (isReady(lobby, ball)) {
        ball.locked = true;
        clearTimers(lobby);
        guard(lobby, () => resolve(lobby, ball));
    } else {
        if (rt(lobby).nudgeId) updateReminder(lobby, ball, rt(lobby).nudgeId);
        guard(lobby, () => showCard(lobby));
    }
    return { ok: true };
}

/** Both numbers are in: either score the ball or move to the catch phase. */
async function resolve(lobby, ball) {
    const match = lobby.match;
    if (!live(lobby) || match.ball !== ball) return;
    const inn = engine.cur(match);
    if (ball.phase === "CATCH") {
        return finishBall(lobby, ball, { fielderId: ball.fielderId, caught: ball.cBat === ball.cField });
    }
    if (engine.outcomeOf(findPlayer(lobby, inn.striker), ball.bat, ball.bowl,inn) !== "CATCH") return finishBall(lobby, ball, null);

    const fielder = engine.pickFielder(lobby, inn);
    if (!fielder) return finishBall(lobby, ball, { fielderId: null, caught: false });
    ball.options=engine.protection(findPlayer(lobby,inn.striker),inn,ball.bat);
    ball.phase = "CATCH";
    ball.fielderId = fielder.id;
    ball.locked = false;
    ball.deadline = null;
    // A human fielder needs a ping, and only a new message pings.
    await openPhase(lobby, ball, { fresh: !isAuto(fielder), delay: config.CATCH_DELAY_MS });
}

/** Scores the delivery, then posts wicket, milestone and over cards. */
async function finishBall(lobby, ball, catchResult) {
    const match = lobby.match, inn = engine.cur(match);
    match.ball = null;
    clearTimers(lobby);
    if(catchResult && ball.cBat!=null){
        const log=inn.catchLog??={};
        log[inn.striker]=[...(log[inn.striker]||[]),ball.cBat].slice(-5);
    }
    const pair = [inn.striker, inn.nonStriker];
    const event = engine.applyBall(lobby, match, { bat: ball.bat, bowl: ball.bowl, catchResult });

    const wanted = [];
    if (event.incoming && !event.named.batter) wanted.push({ kind: "batter", replaces: event.incoming });
    if (event.newBowler && !event.named.bowler) wanted.push({ kind: "bowler" });

    const posts = [];
    if(event.chance && !event.wicket)posts.push(views.dropCard(lobby,inn,event.chance));
    if (event.wicket) posts.push(views.wicketCard(lobby, inn, event.wicket, wicketAvatar(lobby,event.wicket.batterId),discord.canAttach(lobby)));
    for (const m of event.milestones) posts.push(views.milestoneCard(lobby, inn, m));
    if (event.overEnd) posts.push(views.overCard(lobby, event.overEnd, pair, event.inningsEnd,discord.canAttach(lobby)));
    await wrapUp(lobby, { posts, wanted, inningsEnd: event.inningsEnd });
}

/** Shared ending for balls and timeouts. The new state is saved before any message goes out. */
async function wrapUp(lobby, { posts, wanted = [], inningsEnd, fresh = false }) {
    const match = lobby.match;
    // Resolve accepted changes before building the chase lineup.
    if(inningsEnd && !match.challenge && match.innings.length===1){
        for(const content of subs.commit(lobby))posts.push({content});
    }
    let stage = null;
    if (inningsEnd) {
        stage = engine.advance(lobby, match);
        if (stage === "RESULT") return finish(lobby, { posts });
    }
    match.pending = stage === "CHASE" ? openingChoices : wanted;
    // With no posts or innings break, the next choice/countdown/ball saves
    // its complete state synchronously before the first Discord request.
    if (stage || posts.length || wanted.length) store.save(lobby);

    if (stage === "CHASE") {
        const end=traffic.beginEnding();
        try {
            const early=prepare(()=>views.breakCard(lobby,discord.canAttach(lobby)));
            await retireCard(lobby,posts);
            const over=await sendHighlights(lobby,posts);
            if(!live(lobby))return;
            const panel=await early;
            if(!await sendGroup(lobby,[over,panel])) {
                if(over)await announce(lobby,over);
                await sendPanel(lobby,panel,0);
            }
        } finally {end();}
        if (live(lobby)) await beginInnings(lobby, config.BOT_BALL_DELAY_MS * 2);
        return;
    }
    // Only a standalone over can replace its own live card. Keep chat,
    // wicket alerts, milestones and the new captain prompt in order.
    if(!fresh && posts.length===1 && !rt(lobby).chatter && taps.has(lobby.cardId) &&
        store.playing()>=config.QUIET_COUNTDOWN_AT){
        const card=await posts[0];
        if(card.files?.[0]?.name?.startsWith("over.")){
            const r=rt(lobby), id=lobby.cardId;
            const archive=r.queue.then(async()=>{
                if(!live(lobby)||lobby.cardId!==id||r.chatter||!await discord.keepOver(id,card))return false;
                lobby.cardId=null;
                r.strip=r.visible=null;
                return true;
            });
            r.queue=archive.catch(()=>false);
            if(await r.queue)posts.length=0;
        }
    }
    for (const payload of posts) await announce(lobby, payload);
    if (!live(lobby)) return;
    const move = fresh || posts.length > 0 || !lobby.cardId;
    if (wanted.length && await askCaptains(lobby, wanted, { ms: config.CHOICE_MS, fresh: move })) return;
    await betweenBalls(lobby, move);
}

// ------------------------------------
// TIME LIMITS
// ------------------------------------

function reminderPayload(lobby, ball) {
    const users = slotsOf(lobby, ball).filter(([slot]) => ball[slot] === null).map(([, id]) => id);
    if (!users.length || Date.now() >= ball.deadline) return null;
    return {
        content: "⏰ " + users.map(id => "<@" + id + ">").join(" ") + " · Picks close " + relative(ball.deadline),
        allowedMentions: { parse: [], users }
    };
}

function updateReminder(lobby, ball, id) {
    const payload = reminderPayload(lobby, ball);
    if (payload) void discord.edit(lobby, id, {content: payload.content, allowedMentions: {parse: []}});
}

/** Pings whoever hasn't picked when time is nearly up. */
async function nudge(lobby, ball) {
    const r = rt(lobby), token = r.phaseToken;
    const current = () => token && r.phaseToken === token && live(lobby) &&
        lobby.match.ball === ball && !ball.locked && Date.now() < ball.deadline;
    let payload;
    const sent = await discord.postWhen(lobby, () => {
        if (!current()) return null;
        payload = reminderPayload(lobby, ball);
        return payload;
    });
    if (!sent) return;
    if (!current()) return discord.remove(lobby, sent.id);
    r.nudgeId = sent.id;
    if (payload.content !== reminderPayload(lobby, ball)?.content) updateReminder(lobby, ball, sent.id);
}

/** The pick timer expired. Catches resolve by who answered; missed balls count as AFK. */
async function timeUp(lobby, ball) {
    const match = lobby.match;
    if (!live(lobby) || match.ball !== ball || ball.locked) return;
    ball.locked = true;
    clearTimers(lobby);

    if (ball.phase === "CATCH") {
        if(ball.cBat===null && ball.cField===null && !ball.retried){
            ball.retried=true;ball.id=++match.ballSeq;ball.locked=false;
            return openPhase(lobby,ball,{fresh:true,delay:config.CATCH_DELAY_MS});
        }
        if(ball.cField===null)(engine.cur(match).fieldAway??={})[ball.fielderId]=true;
        return finishBall(lobby, ball, { fielderId: ball.fielderId, caught: ball.cBat === null,
            miss:ball.cBat===null?(ball.cField===null?"both":"batter"):"fielder" });
    }
    match.ball = null;
    const missed = slotsOf(lobby, ball).filter(([slot]) => ball[slot] === null).map(([role, id]) => ({ id, role }));
    if (!missed.length) return finishBall(lobby, ball, null);

    const people = slotsOf(lobby, ball).filter(([, id]) => !isAuto(findPlayer(lobby, id))).length;
    match.idle = missed.length === people ? match.idle + 1 : 0;

    const inn = engine.cur(match);
    const nominated = inn.nextBatter;
    const result = engine.applyAfk(lobby, match, missed);
    inn.note = result.notes.map(n => safe(n.text, 200)).join("\n");
    const posts = [];
    for(const n of result.notes)if(n.kind!=="MISS"&&!findPlayer(lobby,n.id)?.isBot){
        (match.incidents??={})[n.id]=true;
        (match.absent??={})[n.id]=true;
        const side=sideOf(lobby,n.id),vc=lobby.vice?.[side];
        if(captainOf(lobby,side)===n.id && vc && sideOf(lobby,vc)===side){
            lobby["captain"+side]=vc;delete lobby.vice[side];
        }
    }
    if (result.wicket) posts.push(views.wicketCard(lobby, inn, result.wicket, wicketAvatar(lobby,result.wicket.batterId),discord.canAttach(lobby)));
    const serious = result.notes.filter(n => n.kind === "RETIRED" || n.kind === "REPLACED");
    if (serious.length) {
        const retired = serious.find(n => n.kind === "RETIRED");
        posts.push(views.noteCard(serious, lobby, inn, retired && wicketAvatar(lobby,retired.id),discord.canAttach(lobby)));
    }
    if (match.idle >= config.IDLE_BALLS_BEFORE_PAUSE && !result.inningsEnd) {
        for (const payload of posts) await announce(lobby, payload);
        return pause(lobby);
    }
    const wanted=inn.replacing&&!inn.blocked?[{kind:"bowler"}]:[];
    if (result.wicket && result.incoming && result.incoming !== nominated)
        wanted.push({kind:"batter",replaces:result.incoming});
    await wrapUp(lobby, { posts,wanted, inningsEnd: result.inningsEnd, fresh: result.changed });
}

/** Sets an eligible bowler, preferring front-line bowlers. False if there is none. */
function ensureBowler(lobby){
    const inn=engine.cur(lobby.match);
    const options=engine.bowlerOptions(inn);
    if(!options.length)return false;
    inn.bowler=options.find(id=>!inn.part.includes(id))||options[0];
    inn.blocked=false;
    return true;
}

// Count one expired availability check as one missed turn. The checks have their own deadlines so a
// restart, repeated -live, or a slow image upload cannot grant more quota.
async function backup(lobby){
    const m=lobby.match,inn=engine.cur(m);
    m.nextAt=null;
    const state=m.backup??={misses:inn.bowlMisses||0};
    const absent=inn.bowlers.some(id=>!inn.part.includes(id)&&inn.unavailable?.[id]&&
        sideOf(lobby,id)===inn.bowling&&!inn.previousGroup?.includes(id)&&rules.remaining(inn,id)>0);
    if(absent && state.misses>=6)inn.emergency=1;
    if(absent && state.misses>=12 && !inn.extended){
        inn.extended=true;
        for(const id of inn.part)inn.caps[id]=12;
        inn.note="Emergency bowling · BAT limit now 2 overs including earlier balls.";
    }
    if(ensureBowler(lobby)){
        delete m.backup;
        inn.replacing=true;
        if(!await askCaptains(lobby,[{kind:"bowler"}],{ms:config.CHOICE_MS,fresh:true}))
            await nextBall(lobby,{fresh:true});
        return;
    }
    const rescue=!absent||inn.extended;
    state.until??=Date.now()+(rescue?config.RESCUE_MS:config.AVAILABILITY_MS);
    inn.note=(rescue?"Final call before forfeit":"Bowler availability check "+state.misses+"/12")+require("../commands/prefix").examples(" · use -ready or -sub before ",lobby.guildId)+relative(state.until);
    store.save(lobby);
    after(lobby,Math.max(1,state.until-Date.now()),async()=>{
        if(!live(lobby)||m.backup!==state)return;
        if(rescue)return forfeit(lobby,inn.bowling);
        state.misses++;
        delete state.until;
        await backup(lobby);
    });
    return showCard(lobby,{fresh:true});
}

/** Re-checks after -ready or a substitution. */
async function refreshAvailability(lobby){
    if(!live(lobby))return;
    const m=lobby.match;
    if(m.backup){
        clearTimers(lobby);
        for(const content of subs.commit(lobby))void discord.post(lobby,{content});
        return backup(lobby);
    }
    return showCard(lobby);
}

/** One reconnect break per side. Returns false if it can't be taken now. */
async function reconnect(lobby,side){
    const m=lobby.match;
    if(!live(lobby)||m.ball?.locked||m.backup||(!m.ball&&!m.choice&&!m.nextAt)||lobby.grace?.[side])return false;
    (lobby.grace??={})[side]=true;
    m.reconnectUntil=Date.now()+config.RECONNECT_MS;
    await pause(lobby,"Reconnect break · resumes "+relative(m.reconnectUntil));
    return true;
}

/** Optional DM copy of the turn (host enables it with -dm). */
function promptByDM(lobby, ball) {
    const match = lobby.match, inn = engine.cur(match);
    for (const [slot, id] of slotsOf(lobby, ball)) {
        if (ball[slot] !== null) continue;
        const range = engine.rangeFor(findPlayer(lobby, id), slot,inn,ball);
        const job = { bat: "You're batting.", bowl: "You're bowling.", cBat: "Save your wicket!", cField: "Take the catch!" }[slot];
        const code = pickCode(lobby);
        const current=()=>lobby.match===match && match.ball===ball && isWaitingFor(lobby,id) && pickCode(lobby)===code;
        discord.getClient().users.fetch(id)
            .then(user => current() && traffic.run(()=>current() && user.send(`**${safe(teamName(lobby, inn.batting), 30)} ${inn.score}/${inn.wickets}**\n${job} ${rules.detail(findPlayer(lobby,id),slot,inn,ball)}\nPlay in <#${lobby.channelId}> or reply with **${code} ${range.min}** (replace the last digit).`)))
            .catch(() => {}); // Closed DMs are fine: the buttons in the channel still work.
    }
}

// ------------------------------------
// PAUSE, RESUME, AUTOPILOT
// ------------------------------------

/** Short code that ties a DM reply to one specific ball and phase. */
function pickCode(lobby) {
    const ball = lobby.match.ball;
    return lobby.id + "-" + ball.id + ball.phase[0];
}

/** Stops the clock and leaves a Resume button. */
async function pause(lobby, reason = "Nobody was picking numbers.") {
    const match = lobby.match;
    clearTimers(lobby);
    match.pauseReason = reason;
    match.status = "PAUSED";
    match.pausedAt = Date.now();
    try { store.save(lobby); } catch (e) { console.error("Checkpoint failed", e.message); }
    armPausedTimeout(lobby);
    await showCard(lobby, { fresh: true });
}

/** Ends a reconnect break automatically, or abandons a match paused for too long. */
function armPausedTimeout(lobby) {
    if(lobby.waitingForSlot){
        const remaining=(lobby.match.reconnectUntil||0)-Date.now();
        return after(lobby,Math.max(config.SLOT_RETRY_MS,remaining),()=>resume(lobby));
    }
    if(lobby.match.reconnectUntil){
        return after(lobby,Math.max(1,lobby.match.reconnectUntil-Date.now()),()=>resume(lobby));
    }
    const left = Math.max(1000, config.PAUSED_TIMEOUT_MS - (Date.now() - lobby.match.pausedAt));
    after(lobby, left, async () => {
        if (lobby.match.status !== "PAUSED" || !store.isCurrent(lobby) || lobby.match.result) return;
        await cancel(lobby);
        await discord.post(lobby, { embeds: [views.embed("Match abandoned", "It was paused for too long, so I've closed it. Nothing was recorded.")] });
    });
}

/** Restarts a paused match, or retries saving a finished one. */
async function resume(lobby) {
    const match = lobby.match;
    if (match?.status !== "PAUSED" || !store.isCurrent(lobby)) return false;
    if (!store.canEnter(lobby)) {
        if (lobby.waitingForSlot || match.reconnectUntil)
            after(lobby,config.SLOT_RETRY_MS,()=>resume(lobby));
        return false;
    }
    clearTimers(lobby);
    delete lobby.waitingForSlot;
    match.status = "LIVE";
    delete match.reconnectUntil;
    match.idle = 0;
    if (match.result) await finish(lobby);
    else await guard(lobby, () => reopen(lobby));
    return true;
}

/** Rebuilds whatever was in progress (countdown, captain choice, ball) with a fresh timer. */
async function reopen(lobby) {
    const m = lobby.match;
    if(m.backup)return backup(lobby);
    if (m.nextAt) return tick(lobby,m.nextAt,true);
    if (m.choice) return displayChoice(lobby, m.choice, m.choice.ms || config.CHOICE_MS);
    if (m.ball) {
        const ball = m.ball;
        ball.locked = false;
        return openPhase(lobby, ball, { fresh: true, delay: ball.phase === "CATCH" ? config.CATCH_DELAY_MS : config.BOT_BALL_DELAY_MS });
    }
    if (m.pending?.length && await askCaptains(lobby, m.pending, {
        ms: m.pending.some(t => t.kind === "openers") ? config.OPENERS_CHOICE_MS : config.CHOICE_MS, fresh: true
    })) return;
    await nextBall(lobby, { fresh: true });
}

/** Turns autopilot on or off. Using it once makes that player's game unranked. */
function setAuto(lobby, player, on) {
    player.auto = on;
    if (on) player.autoUsed = true;
    for (const t of (on && lobby.match?.choice?.tasks) || []) {
        if (t.captain === player.id && !t.done) choose(lobby, player.id, t.kind, ["auto"]);
    }
    store.save(lobby);
    const ball = lobby.match?.ball;
    if (on && live(lobby) && ball && !ball.locked) {
        const mine = slotsOf(lobby, ball).find(([slot, id]) => id === player.id && ball[slot] === null);
        if (mine) { submit(lobby, player.id, autoPick(lobby, ball, mine[0])); return; }
    }
}

/** Drops a match without recording anything. */
async function cancel(lobby) {
    for (const inn of lobby.match?.innings || []) graphics.cancel(inn);
    if (lobby.match) lobby.match.status = "CANCELLED";
    clearTimers(lobby);
    const card = lobby.cardId;
    lobby.cardId = null;
    store.release(lobby);
    await discord.remove(lobby, card);
}

// ------------------------------------
// START AND FINISH
// ------------------------------------

/** Starts a match from a completed toss. Ranked games reject players on an AFK cooldown. */
async function startMatch(lobby) {
    if (!store.canEnter(lobby)) return { error: store.grounds };
    const { winner, decision } = lobby.toss;
    if(subs.ranked(lobby)){
        for(const p of allPlayers(lobby)){
            const until=!p.isBot && db.cooldown(lobby.guildId,p.id);
            if(until)return {error:safe(p.name,24)+" has a ranked AFK cooldown until "+relative(until)+"."};
        }
    }
    const setup = engine.createMatch(lobby, decision === "BAT" ? winner : other(winner));
    if (setup.error) return setup;
    delete lobby.waitingForSlot;
    lobby.match = setup.match;
    lobby.match.pending = openingChoices;
    lobby.started = true;
    return launchMatch(lobby);
}

async function launchMatch(lobby) {
    try { store.save(lobby); }
    catch (error) {
        console.error("Cannot save match",error.message);
        await pause(lobby,"Storage unavailable. Restore the database before resuming.");
        return {error:"Cannot save the game. It has been paused."};
    }
    await discord.post(lobby, views.startCard(lobby));
    await guard(lobby, () => beginInnings(lobby));
    return { ok: true };
}

/** Reuses the lobby with a new id, so buttons from the tied match stop working. */
async function startSuperOver(lobby) {
    if (store.full()) return { error: store.grounds };
    // The side that batted second bats first, as in the real thing.
    const setup = engine.createMatch(lobby, engine.cur(lobby.match).batting, { overs: 1, maxWickets: 2, superOver: true });
    if (setup.error) return setup;
    lobby.id = require("node:crypto").randomBytes(6).toString("hex");
    lobby.tiedMatchId = lobby.tiedMatchId || lobby.matchId || null;
    lobby.match = setup.match;
    lobby.match.pending = openingChoices;
    lobby.cardId = null;
    store.lobbies.set(lobby.channelId, lobby);
    store.finished.delete(lobby.channelId);
    return launchMatch(lobby);
}

/** Writes the result and each human's figures. Call it inside db.commitGame. */
function record(lobby, summary) {
    const match = lobby.match, { winner, text, forfeit } = match.result;
    if (match.superOver) {
        // A super over settles the tied match. Its runs don't count towards career stats.
        if (lobby.tiedMatchId) db.setResult(lobby.tiedMatchId, winner, `${text} (Super Over)`, summary);
        return null;
    }
    const people = participants(lobby).filter(p => !p.isBot);
    if (!people.length) return null;
    const bothSides = ["A", "B"].every(side => people.some(p => participantSide(lobby, p.id) === side && !p.autoUsed));
    const ranked = bothSides && !(forfeit && match.innings.length < 2);
    summary.practice = !ranked;
    if(ranked)for(const id of Object.keys(match.incidents||{}))db.logAbsence(lobby.guildId,id,lobby.id);
    return db.recordMatch({
        lobby, summary, winner, result: text, ranked, potmId: summary.potm?.id || null,
        rows: people.map(p => {
            const st = engine.totalsFor(match.innings, p.id);
            const batted = match.innings.some(i => i.batted.includes(p.id));
            return {
                userId: p.id, name: p.name, username: p.username, outcome: winner === "T" ? "T" : winner === participantSide(lobby, p.id) ? "W" : "L",
                ranked: ranked && !p.autoUsed ? 1 : 0, potm: summary.potm?.id === p.id ? 1 : 0,
                batted: batted ? 1 : 0, out: st.out ? 1 : 0, runs: st.runs, balls: st.balls, fours: st.fours, sixes: st.sixes,
                wickets: st.wickets, ballsBowled: st.ballsBowled, runsConceded: st.runsConceded, maidens: st.maidens,
                catches: st.catches, drops: st.drops
            };
        })
    });
}

// Wickets, milestones and notices keep their original order. Only an
// immediately adjacent last-over image can travel with the innings panel.
async function sendHighlights(lobby,posts) {
    for(const [i,p] of posts.entries()){
        const card=await p;
        if(i===posts.length-1 && traffic.crowded() && card.files?.[0]?.name?.startsWith("over."))return card;
        await announce(lobby,card);
    }
    return null;
}

async function sendPanel(lobby,card,index){
    if(!await discord.post(lobby,card) && card.files?.length)
        await discord.post(lobby,views.inningsPanel(lobby,index,"full",false));
}

// Use the same files, embeds, buttons, content and mentions. Text fallback,
// intervening notices or rejected uploads use the separate delivery path.
async function sendGroup(lobby,parts){
    const cards=parts.filter(Boolean);
    if(cards.length<2 || cards.some(c=>!c.files?.length))return false;
    const files=cards.flatMap(c=>c.files);
    const embeds=cards.flatMap(c=>c.embeds);
    const components=cards.flatMap(c=>c.components || []);
    if(files.length>10 || embeds.length>10 || components.length>5 ||
        files.reduce((n,f)=>n+f.attachment.length,0)>8*1024*1024)return false;
    const {fallback,...last}=cards.at(-1);
    return Boolean(await discord.post(lobby,{...last,files,embeds,components}));
}

async function finish(lobby, options) {
    const end=traffic.beginEnding();
    try { return await closeMatch(lobby,options); }
    finally { end(); }
}

async function closeMatch(lobby, { posts = [] } = {}) {
    const match = lobby.match;
    match.nextAt = null;
    match.status = "DONE";
    match.ball = match.choice = null;
    clearTimers(lobby);
    lobby.finishedAt = Date.now();

    const summary = views.summarise(lobby);
    // The image depends on final figures, not the database ID or practice footer.
    // Overlap worker rendering with the commit. Never publish a failed save.
    const images=discord.canAttach(lobby), last=match.innings.length-1;
    const mainImage=images?prepare(()=>graphics.draw("resultImage",[summary])):null;
    let matchId = null;
    try {
        matchId = db.commitGame(lobby, () => {
            const id = record(lobby, summary);
            if (lobby.cupId) require("./cup").settle(lobby);
            return id;
        });
    } catch (error) {
        console.error("Could not save the match:", error);
        return pause(lobby, "Saving the result failed. Resume to retry after storage is restored.");
    }
    store.release(lobby, true);
    store.remember(lobby);

    const panel = match.innings[last].balls ? prepare(() => views.inningsPanel(lobby, last, "full", images))
        .catch(error => {
            console.error("Final innings card unavailable:", error.message);
            return null; // The saved result and award still need to go out.
        }) : null;
    const closing = prepare(async () => {
        const avatar = images ? avatarOf(participants(lobby).find(p => p.id === summary.potm?.id)) : null;
        return lobby.match === match ? views.resultCard(lobby, summary, { matchId, avatar, images, mainImage }) : null;
    });
    await retireCard(lobby,posts);
    void discord.remove(lobby,lobby.messageId,true);
    lobby.messageId=null;
    const over=await sendHighlights(lobby,posts);
    const grouped=panel && (over || traffic.crowded()) &&
        !(matchId && !summary.practice && Object.keys(match.incidents||{}).length);
    let sent=false;
    if(grouped){
        const [innings,result]=await Promise.all([panel,closing]);
        if(result && lobby.match===match)sent=await sendGroup(lobby,[over,innings,result]);
    }
    if(!sent){
        if(over)await announce(lobby,over);
        const innings=await panel;
        if(innings)await sendPanel(lobby,innings,last);
    }
    if(matchId && !summary.practice && match.incidents){
        const notices=Object.keys(match.incidents).map(id=>{
            const until=db.cooldown(lobby.guildId,id);
            return "<@"+id+"> · "+(until?"ranked cooldown until "+relative(until):"ranked AFK warning");
        });
        if(notices.length)await discord.post(lobby,{content:notices.join("\n"),allowedMentions:{parse:[]}});
    }
    const card = await closing;
    if (!card || lobby.match !== match) return; // a Super Over has already started
    if(!sent)sent=await discord.post(lobby, card);
    // No permission to attach files? Send the same result as text.
    if (!sent) await discord.post(lobby, await views.resultCard(lobby, summary, { matchId, images: false }));
    if (lobby.cupId) await require("./cup").announce(lobby);
}

function wicketAvatar(lobby,id) {
    if (process.env.CRICKET_TEXT_ONLY === "1" || !discord.canAttach(lobby)) return null;
    return avatarOf(findPlayer(lobby,id),800);
}

/** Bound both Discord user lookup and image download. Cards have local fallbacks. */
async function avatarOf(player, timeout = 3000) {
    if (!player || player.isBot) return null;
    const signal = AbortSignal.timeout(timeout), started = Date.now();
    try {
        const user = await Promise.race([
            discord.getClient().users.fetch(player.id),
            new Promise(resolve => signal.addEventListener("abort",()=>resolve(null),{once:true}))
        ]);
        if (!user || signal.aborted) return null;
        const url = user.displayAvatarURL({ extension: "png", size: 256, forceStatic: true });
        return await avatars.get(url, Math.max(1, timeout - (Date.now() - started)));
    } catch { return null; }
}

/** `side` is the team giving up. */
async function forfeit(lobby, side) {
    if (!["LIVE", "PAUSED"].includes(lobby.match?.status) || lobby.match.result || !store.isCurrent(lobby)) return false;
    lobby.match.result = {
        winner: other(side), forfeit: true,
        text: `${teamName(lobby, side)} forfeited. ${teamName(lobby, other(side))} won`
    };
    await finish(lobby);
    return true;
}

/** Pick up a saved match after the bot restarts. */
async function restore(lobby) {
    const match = lobby.match;
    for(const inn of match.innings)if(!inn.caps){
        const team=lobby["team"+inn.bowling];
        inn.caps=rules.quotas(team,match.maxOvers);
        inn.part=team.filter(p=>p.role==="bat").map(p=>p.id);
        inn.bowlers=team.filter(engine.canBowl).map(p=>p.id);
    }
    for (const inn of match.innings) inn.missedChoices ||= { A: 0, B: 0 }; // saved by an older version
    if (match.status === "PAUSED") { armPausedTimeout(lobby); return showCard(lobby, { fresh: true }); }
    await discord.post(lobby, { embeds: [views.embed(null, "🔌 I'm back online. Resuming your saved turn with a fresh timer.")] });
    await guard(lobby, () => reopen(lobby));
}

/** Is this player's number the one we need right now? */
function isWaitingFor(lobby, userId) {
    const ball = lobby.match?.ball;
    return Boolean(live(lobby) && ball && !ball.locked && slotsOf(lobby, ball).some(([slot, id]) => id === userId && ball[slot] === null));
}
/** Chat messages since the last card; past a limit the card is reposted so it isn't buried. */
const noteChatter = lobby => { rt(lobby).chatter++; };
const isBuried = lobby => rt(lobby).chatter >= config.REPOST_AFTER_MESSAGES;
const resetChatter = lobby => { rt(lobby).chatter = 0; };

module.exports = {
    options,reconnect,refreshAvailability, startMatch, startSuperOver, pickCode, submit, choose, showCard, resume, setAuto, cancel, forfeit, restore, isWaitingFor, noteChatter, isBuried, resetChatter, clearTimers
};
