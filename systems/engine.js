// The rules of Mid Wicket. Pure game state: no Discord, no timers.
const rules=require("./rules");
const {pressure}=require("./pressure-trial");
const config = require("../config");
const { participants,participantSide,teamSizeError, findPlayer, teamOf, teamName, other, catcherName } = require("./players");

/** Default batting order by role. Bowlers are listed from the other end, so specialists open. */
const BATTING_PRIORITY = { bat: 1, wk: 2, alr: 3, bowl: 4 };
/** The innings being played is always the last one. */
const cur = match => match.innings[match.innings.length - 1];
const canBowl = p => p.role !== "wk";

/** One player's figures for one innings. `streak` counts consecutive wickets and unlocks the bowler's 0. */
function blankStats() {
    return {
        runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: null,
        wickets: 0, ballsBowled: 0, runsConceded: 0, maidens: 0, streak: 0,
        catches: 0, drops: 0
    };
}

// ------------------------------------
// SETUP
// ------------------------------------

/**
 * Builds a fresh innings: batting order, eligible bowlers, bowling quotas and the captain's saved plans.
 * Returns { innings }, or { error } when a side can't field a legal lineup.
 */
function createInnings(lobby, number, batting, overs=lobby.overs) {
    const bowling = other(batting);
    let order = teamOf(lobby, batting)
        .map((player, index) => ({ player, index }))
        .sort((a, b) =>
            (BATTING_PRIORITY[a.player.role] ?? 99) - (BATTING_PRIORITY[b.player.role] ?? 99) || a.index - b.index)
        .map(e => e.player.id);
    const plan = lobby.plans?.[batting]?.order;
    const plannedBat = plan?.length === order.length && new Set(plan).size === order.length && plan.every(id => order.includes(id));
    if (plannedBat) order = [...plan];
    const squad=teamOf(lobby,bowling);
    const bowlers=squad.filter(canBowl).sort((a,b)=>BATTING_PRIORITY[a.role]-BATTING_PRIORITY[b.role]).map(p=>p.id);
    const part=squad.filter(p=>p.role==="bat").map(p=>p.id);

    const solo = order.length === 1 && lobby.mode === "duel";
    const {opening,powerplay,middle,death,rotation}=lobby.plans?.[bowling]||{};
    const preferences={powerplay,middle,death};
    const preferred=[opening,powerplay].find(id=>bowlers.includes(id));
    const plannedBowl = rotation?.length && rotation.every(id => bowlers.includes(id));
    const leader = findPlayer(lobby,lobby["captain" + bowling]);
    const expert = lobby.difficulty === "expert" && !plannedBowl && !!(leader?.isBot || leader?.auto);
    if (expert) {
        bowlers.sort((a,b) => Number(findPlayer(lobby,a).role === "bowl") - Number(findPlayer(lobby,b).role === "bowl"));
    }
    if (!solo && order.length < 2) return { error: "The batting team needs at least two players." };
    if (!bowlers.length) return { error: "The bowling team needs at least one BOWL or ALR player." };

    const stats = {};
    for (const p of participants(lobby)) stats[p.id] = blankStats();

    return {
        innings: {
            number, batting, bowling, order, bowlers, stats, solo, part, caps:rules.quotas(squad,overs), expert, plannedBat: !!plannedBat,
            preferences,planOvers:overs,
            rotation: plannedBowl ? [...rotation] : null,
            striker: order[0],
            nonStriker: order[1] ?? null,
            bowler: plannedBowl ? rotation[0] : preferred || bowlers[bowlers.length - 1],
            previousBowler: null,
            batted: order.slice(0, 2),
            score: 0, wickets: 0, balls: 0,
            dismissed: [], fow: [], worm: [], chances: [],
            over: { marks: [], runs: 0, bowlers: [] },
            partnership: { runs: 0, balls: 0 },
            nextBatter: null, nextBowler: null,
            afkBat: {}, afkBowl: {},
            missedChoices: { A: 0, B: 0 },
            played: null, note: null, lastOver: null
        }
    };
}

/** Creates the match state for a lobby. A chase starts directly in the "second" innings with a set target. */
function createMatch(lobby, batting, { overs = lobby.overs, maxWickets = null, superOver = false } = {}) {
    const error = teamSizeError(lobby);
    if (error) return { error };
    const challenge = lobby.mode === "chase";
    const first = createInnings(lobby, challenge ? 2 : 1, batting,overs);
    if (lobby.mode === "duel") maxWickets = 1;
    if (lobby.mode === "sprint") maxWickets = 2;
    if (first.error) return first;
    return {
        match: {
            status: "LIVE", superOver, maxOvers: overs, maxWickets,
            innings: [first.innings], target: challenge ? lobby.target : null, challenge, result: null,
            picks: {}, histories: { bat: {}, bowl: {} }, ball: null, ballSeq: 0, idle: 0, startedAt: Date.now()
        }
    };
}

// ------------------------------------
// WHO IS NEXT
// ------------------------------------

/** Batters still to come in. Anyone retired for being AFK goes in only when nobody else is left. */
function availableBatters(inn) {
    const list=inn.order.filter(id => !inn.dismissed.includes(id) && id !== inn.striker && id !== inn.nonStriker);
    const ready=list.filter(id=>!inn.deferred?.[id]);
    return ready.length?ready:list;
}

/** Whether the captains had already named the next batter or bowler, so we needn't ask again. */
const hasNominee = inn => ({
    batter: availableBatters(inn).includes(inn.nextBatter),
    bowler: !!inn.nextBowler && availableBowlers(inn).includes(inn.nextBowler)
});

/** Uses the captain's nomination if it is still valid, otherwise the next in the order. */
function takeNextBatter(inn) {
    const options = availableBatters(inn);
    const chosen = options.includes(inn.nextBatter) ? inn.nextBatter : options[0] || null;
    inn.nextBatter = null;
    if (chosen && !inn.batted.includes(chosen)) inn.batted.push(chosen);
    return chosen;
}

// A bowler can fill at most every other remaining over. After picking
// them now they must sit out the first of those overs. Preserve all
// feasible rotations, without changing quotas or split-over AFK recovery.
function finishable(inn,options,advance){
    if(inn.solo || !inn.planOvers || !inn.caps || options.length<2 ||
        inn.replacing || Object.keys(inn.unavailable||{}).length)return options;
    const left=inn.planOvers-Math.floor(inn.balls/6)-advance-1;
    if(left<=0)return options;
    const quota=new Map();
    let capacity=0;
    const limit=Math.ceil(left/2);
    for(const id of inn.bowlers){
        const balls=rules.remaining(inn,id)-(advance && id===inn.bowler?6-inn.balls%6:0);
        if(balls<0 || balls%6)return options;
        quota.set(id,balls/6);
        capacity+=Math.min(limit,balls/6);
    }
    const safe=options.filter(id=>{
        const n=quota.get(id);
        return capacity-Math.min(limit,n)+Math.min(Math.floor(left/2),n-1)>=left;
    });
    return safe.length?safe:options;
}

function availableBowlers(inn) {
    return finishable(inn,rules.eligible(inn,inn.solo?[]:[inn.bowler,...inn.over.bowlers]),1);
}

/** Picks who bowls next: nomination, then fixed rotation, then phase preference, then automatic. */
function takeNextBowler(inn) {
    let options = bowlerOptions(inn);
    if (options.includes(inn.nextBowler)) {
        const chosen = inn.nextBowler;
        inn.nextBowler = null;
        return chosen;
    }
    inn.nextBowler = null;
    if (inn.rotation) {
        const next = inn.rotation[Math.floor(inn.balls / 6) % inn.rotation.length];
        if (options.includes(next)) return next;
    }
    const fraction=inn.balls/(6*inn.planOvers);
    const preference=inn.preferences?.[fraction<.3?"powerplay":fraction<.75?"middle":"death"];
    if(options.includes(preference))return preference;
    const main=options.filter(id=>!inn.part?.includes(id));
    if(main.length) options=main;
    if(!options.length)return null;
    if (inn.expert) {
        // Smooth the economy of a short spell towards two runs per ball.
        const cost = id => {
            const st = inn.stats[id];
            return (st.runsConceded + 12 - 5 * st.wickets) / (st.ballsBowled + 6);
        };
        return [...options].sort((a,b)=>cost(a)-cost(b))[0];
    }
    // Walk backwards through the list, so everybody gets a turn.
    const at = inn.bowlers.indexOf(inn.bowler), n = inn.bowlers.length;
    for (let step = 1; step <= n; step++) {
        const id = inn.bowlers[(at - step + n * 2) % n];
        if (options.includes(id)) return id;
    }
    return inn.bowler;
}

// ------------------------------------
// CAPTAINS' CHOICES
// The game always fills a gap by itself first. A captain's choice then replaces that player,
// so a match can never get stuck waiting for one.
// ------------------------------------

/** Only allowed before the first ball, and needs exactly two different players. */
function chooseOpeners(inn, ids) {
    const pair = [...new Set(ids.filter(id => inn.order.includes(id)))];
    if (inn.balls || pair.length !== 2 || ids.length !== 2) return false;
    inn.order = [...pair, ...inn.order.filter(id => !pair.includes(id))];
    [inn.striker, inn.nonStriker] = pair;
    inn.batted = [...pair];
    return true;
}

/** Swaps the automatically chosen incoming batter for the captain's choice. */
function chooseIncoming(inn, currentId, id) {
    if (id === currentId) return true;
    if (!availableBatters(inn).includes(id) || ![inn.striker, inn.nonStriker].includes(currentId)) return false;
    // The player who steps back out hasn't batted, unless they were here earlier.
    if (!inn.stats[currentId].balls && !inn.afkBat[currentId]) inn.batted = inn.batted.filter(x => x !== currentId);
    if (inn.striker === currentId) inn.striker = id;
    else inn.nonStriker = id;
    if (!inn.batted.includes(id)) inn.batted.push(id);
    return true;
}

/** Excludes everyone who bowled part of the previous over (nobody bowls back to back). */
function bowlerOptions(inn){
    return finishable(inn,rules.eligible(inn,inn.solo?[]:inn.previousGroup||[inn.previousBowler]),0);
}
/** A bowler can only be changed between overs, or when replacing an AFK bowler. */
function chooseBowler(inn, id) {
    if ((inn.over.marks.length && !inn.replacing) || !bowlerOptions(inn).includes(id)) return false;
    inn.bowler = id;
    return true;
}

/** Chooses who takes a catch. The keeper gets KEEPER_CATCH_CHANCE; anyone AFK is skipped. */
function pickFielder(lobby, inn, random = Math.random) {
    const team = teamOf(lobby, inn.bowling).filter(p => !inn.unavailable?.[p.id] && !inn.fieldAway?.[p.id]);
    const keeper = team.find(p => p.role === "wk");
    const fielders = team.filter(p => p!==keeper);
    if (keeper && (!fielders.length || random() < config.KEEPER_CATCH_CHANCE)) return keeper;
    return fielders[Math.floor(random() * fielders.length)] || keeper || null;
}

// ------------------------------------
// NUMBERS
// ------------------------------------

const {rangeFor,protection}=rules;
const getsCatchChance=(batter,inn,shot)=>protection(batter,inn,shot)>1;
/** What a pair of picks means: RUNS, CATCH or BOWLED. Duels and a batting 0 never give a catch. */
function outcomeOf(batter,bat,bowl,inn){
    if(bat!==bowl)return "RUNS";
    return !inn?.solo && bat && getsCatchChance(batter,inn,bat)?"CATCH":"BOWLED";
}

// ------------------------------------
// APPLYING RESULTS
// ------------------------------------

const wicketLimit = (match, inn) => match.maxWickets ?? inn.order.length - 1;

/** True once the target is passed, wickets or balls run out, or no batter is left. */
function inningsOver(match, inn) {
    return (match.target !== null && inn.number === 2 && inn.score >= match.target) ||
        inn.wickets >= wicketLimit(match, inn) ||
        inn.balls >= match.maxOvers * 6 ||
        !inn.striker;
}

/** Records a wicket in the stats and fall-of-wickets list, and starts a new partnership. */
function dismiss(lobby, inn, batterId, how, text, extra = {}) {
    const st = inn.stats[batterId];
    st.out = true;
    st.dismissal = text;
    inn.wickets += 1;
    inn.dismissed.push(batterId);
    const wicket = {
        batterId, how, text, score: inn.score, wicket: inn.wickets,
        over: `${Math.floor(inn.balls / 6)}.${inn.balls % 6}`,
        runs: st.runs, balls: st.balls, partnership: { ...inn.partnership }, ...extra
    };
    inn.fow.push(wicket);
    inn.partnership = { runs: 0, balls: 0 };
    return wicket;
}

/** Puts the next batter at whichever end the outgoing one stood. */
function bringIn(match, inn, outgoingId) {
    if (inningsOver(match, inn)) return null;
    const incoming = takeNextBatter(inn);
    if (inn.striker === outgoingId) inn.striker = incoming;
    else inn.nonStriker = incoming;
    return incoming;
}

/**
 * Score one legal delivery.
 * catchResult = null for an ordinary ball, or { fielderId, caught }.
 */
function applyBall(lobby, match, { bat, bowl, catchResult = null }) {
    const inn = cur(match);
    const batterId = inn.striker, bowlerId = inn.bowler;
    const batter = findPlayer(lobby, batterId), bowler = findPlayer(lobby, bowlerId);
    const bs = inn.stats[batterId], ws = inn.stats[bowlerId];
    const outcome = outcomeOf(batter, bat, bowl,inn);
    const runs = outcome === "RUNS" ? bat : outcome==="CATCH" && catchResult?.caught===false ? Math.ceil(bat/2) : 0;
    const choices=catchResult ? rules.protection(batter,inn,bat) : 0;
    rules.consume(bs,inn.balls,bat);
    inn.afkBat[batterId]=inn.afkBowl[bowlerId]=0;
    inn.bowlMisses=0;
    const out = outcome === "BOWLED" || Boolean(catchResult?.caught);
    const event = {
        batterId, bowlerId, bat, bowl, runs, wicket: null, dropped: null,
        milestones: [], overEnd: null, inningsEnd: false, incoming: null, newBowler: null,
        named: hasNominee(inn) // did the captains choose ahead of time?
    };

    inn.played = { bat, bowl, tag: out ? "OUT" : catchResult ? "DROPPED" : null };
    inn.note = catchResult?.caught===false ? "Dropped · "+runs+" runs" : null;

    (match.picks[batterId] ||= []).push(bat);
    (match.picks[bowlerId] ||= []).push(bowl);

    match.histories ||= { bat: {}, bowl: {} };
    (match.histories.bat[batterId] ||= []).push(bat);
    (match.histories.bowl[bowlerId] ||= []).push(bowl);
    if(!batter.isBot && !bowler.isBot){
        const duels=match.histories.duels??={};
        const byBowler=duels[bowlerId]??={};
        const pair=byBowler[batterId]??={balls:0,runs:0,wickets:0};
        pair.balls++;
        pair.runs+=runs;
        pair.wickets+=Number(out);
    }
    const before = bs.runs;
    // Expected catch value splits the luck of a catch between the bowler
    // and fielder. Never change the actual score, wickets or career figures.
    const expected=choices ? 3/choices-Math.ceil(bat/2)*(1-1/choices) : 0;
    const adjustment=(choices ? (expected-(3*Number(out)-runs))/2 : 0)+Number(out && before>=30);
    ws.chanceValue=(ws.chanceValue||0)+adjustment;
    if(out) {
        (bs.outPicks??=Array(7).fill(0))[bat]++;
        (ws.wicketPicks??=Array(7).fill(0))[bowl]++;
    }
    if(match.maxOvers===20 && inn.order.length===11){
        const context=pressure({
            need:inn.number===2 ? match.target-inn.score : Infinity,
            balls:120-inn.balls,wickets:10-inn.wickets,score:inn.score,
            batRuns:bs.runs,batBalls:bs.balls,conceded:ws.runsConceded,bowled:ws.ballsBowled
        });
        if(context.bat){
            bs.pressureBalls=(bs.pressureBalls||0)+1;
            bs.pressureRuns=(bs.pressureRuns||0)+runs;
        }
        if(context.bowl){
            ws.pressureValue=(ws.pressureValue||0)+adjustment;
            ws.pressureBowled=(ws.pressureBowled||0)+1;
            ws.pressureCost=(ws.pressureCost||0)+runs;
            ws.pressureWickets=(ws.pressureWickets||0)+Number(out);
        }
        if(out && before>=30)ws.setWickets=(ws.setWickets||0)+1;
    }
    inn.balls += 1;
    inn.score += runs;
    bs.balls += 1;
    bs.runs += runs;
    if(before<50 && bs.runs>=50)bs.fast50=bs.balls;
    if(before<100 && bs.runs>=100)bs.fast100=bs.balls;
    if (runs === 4) bs.fours += 1;
    if (runs === 6) bs.sixes += 1;
    ws.ballsBowled += 1;
    ws.runsConceded += runs;
    inn.partnership.runs += runs;
    inn.partnership.balls += 1;
    inn.over.runs += runs;
    inn.over.marks.push(out ? "W" : String(runs));
    if (!inn.over.bowlers.includes(bowlerId)) inn.over.bowlers.push(bowlerId);

    for (const mark of [50, 100, 150, 200]) {
        if (before < mark && bs.runs >= mark) event.milestones.push({ type: "BAT", playerId: batterId, mark });
    }

    if (out) {
        ws.wickets += 1;
        ws.streak += 1;
        const mutualTimeout = catchResult?.miss === "both";
        const fielder = catchResult && !mutualTimeout && findPlayer(lobby, catchResult.fielderId);
        if (fielder) inn.stats[fielder.id].catches += 1;
        const text = fielder?.id===bowlerId ? "c & b "+bowler.name : fielder ? `c ${catcherName(fielder)} b ${bowler.name}` : `b ${bowler.name}`;
        event.wicket = dismiss(lobby, inn, batterId, mutualTimeout ? "AFK" : fielder ? "Caught" : "Bowled",
            mutualTimeout ? text+" (AFK)" : text,
            { bowlerId, fielderId: fielder?.id || null });
        event.incoming = bringIn(match, inn, batterId);
        if (ws.streak === 3) { ws.hatTricks=(ws.hatTricks||0)+1; event.milestones.push({ type: "HATTRICK", playerId: bowlerId }); ws.streak=0; }
        if (ws.wickets === 5) event.milestones.push({ type: "FIVE", playerId: bowlerId });
    } else {
        ws.streak = 0;
        if (catchResult?.fielderId) {
            inn.stats[catchResult.fielderId].drops += 1;
            event.dropped = { fielderId: catchResult.fielderId };
        }
        if (!inn.solo && runs % 2 === 1) [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
    }

    if(catchResult && outcome==="CATCH"){
        // Snapshot after scoring, before the over can roll over or a sub can enter.
        event.chance={
            ball:inn.balls,batterId,bowlerId,fielderId:catchResult.fielderId,
            shot:bat,runs,caught:out && catchResult.miss!=="both",miss:catchResult.miss||null,
            score:inn.score,wickets:inn.wickets,batterRuns:bs.runs,balls:bs.balls
        };
        (inn.chances??=[]).push(event.chance);
    }
    // Keep only resolved deliveries in the live checkpoint, outside saved scorecards.
    const recent = match.scout ??= {};
    for (const [id, pick] of [[batterId, bat], [bowlerId, bowl]]) {
        const list = recent[id] ??= [];
        list.push({pick});
        if (list.length > 6) list.shift();
    }
    inn.worm.push({ s: inn.score, w: out ? 1 : 0, bowlerId });
    event.inningsEnd = inningsOver(match, inn);

    if (inn.balls % 6 === 0) {
        const { marks, runs: overRuns, bowlers } = inn.over;
        // A maiden needs one bowler to bowl the whole over.
        if (overRuns === 0 && bowlers.length === 1) ws.maidens += 1;
        event.overEnd = { number: inn.balls / 6, marks, runs: overRuns, bowlerId };
        inn.lastOver = event.overEnd;
        inn.over = { marks: [], runs: 0, bowlers: [] };
        if (!event.inningsEnd) {
            if (!inn.solo) [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
            inn.previousBowler = bowlerId;
            inn.previousGroup=bowlers;
            inn.replacing=false;
            event.newBowler=takeNextBowler(inn);
            inn.blocked=!event.newBowler;
            if(event.newBowler)inn.bowler=event.newBowler;
        }
    }
    return event;
}

/** Nobody picked in time. missed = [{ id, role: "bat" | "bowl" }] */
function applyAfk(lobby, match, missed) {
    const inn = cur(match);
    const result = { notes: [], wicket: null, incoming: null, changed: false, inningsEnd: false };

    for (const { id, role } of missed) {
        const name = findPlayer(lobby, id).name;
        if (role === "bat") {
            const count = inn.afkBat[id] = (inn.afkBat[id] || 0) + 1;
            if (count >= config.BATTER_AFK_OUT || (inn.deferred?.[id] && count>=config.BATTER_AFK_RETIRE)) {
                result.wicket = dismiss(lobby, inn, id, "Retired out", "retired out (AFK)", { bowlerId: null, fielderId: null });
                result.incoming = bringIn(match, inn, id);
                result.changed = true;
                result.notes.push({ kind: "OUT", id, text: `${name} is retired out after ${count} missed balls.` });
            } else if (count === config.BATTER_AFK_RETIRE ) {
                (inn.deferred??={})[id]=true;
                inn.afkBat[id]=0;
                inn.order.splice(inn.order.indexOf(id), 1);
                inn.order.push(id);
                const incoming = takeNextBatter(inn)||id;
                inn.striker = incoming;
                inn.partnership = { runs: 0, balls: 0 };
                result.incoming = incoming;
                result.changed = true;
                result.notes.push({ kind: "RETIRED", id, text: `${name} missed ${count} balls and moves to last in the order. ${findPlayer(lobby, incoming).name} comes in.` });
            } else {
                result.notes.push({ kind: "MISS", id, text: `${name} didn't pick a shot (${count}/${config.BATTER_AFK_RETIRE}).` });
            }
        } else {
            const count = inn.afkBowl[id] = (inn.afkBowl[id] || 0) + 1;
            inn.bowlMisses=(inn.bowlMisses||0)+1;
            if(count>=config.BOWLER_AFK_REPLACE){
                (inn.unavailable??={})[id]=true;
                inn.replacing=true;
                inn.afkBowl[id]=0;
                const replacement=bowlerOptions(inn).at(-1);
                inn.blocked=!replacement;
                if(replacement)inn.bowler=replacement;
                result.changed = true;
                result.notes.push({ kind: "REPLACED", id, text: `${name} missed ${count} balls. ${replacement?findPlayer(lobby,replacement).name+" takes over.":"Checking availability."}` });
            } else {
                result.notes.push({ kind: "MISS", id, text: `${name} didn't bowl in time (${count}/${config.BOWLER_AFK_REPLACE}).` });
            }
        }
    }
    result.inningsEnd = inningsOver(match, inn);
    return result;
}

/** Call when an innings has ended. Starts the chase, or sets match.result. */
function advance(lobby, match) {
    const inn = cur(match);
    if (inn.number === 1) {
        const next = createInnings(lobby, 2, inn.bowling,match.maxOvers);
        if (next.error) {
            match.result = { winner: "T", text: `Match abandoned: ${next.error}` };
            return "RESULT";
        }
        match.target = inn.score + 1;
        delete match.scout;
        match.innings.push(next.innings);
        return "CHASE";
    }
    if (match.challenge) {
        const won = inn.score >= match.target;
        match.result = { winner: won ? inn.batting : inn.bowling, text: won
            ? "Challenge won · " + inn.score + " runs in " + inn.balls + " balls"
            : "Challenge missed by " + (match.target - inn.score) + " to reach " + match.target };
        return "RESULT";
    }
    const first = match.innings[0];
    if (inn.score >= match.target) {
        const left = wicketLimit(match, inn) - inn.wickets;
        const ballsLeft = match.maxOvers * 6 - inn.balls;
        match.result = {
            winner: inn.batting,
            text: `${teamName(lobby, inn.batting)} won by ${left} wicket${left === 1 ? "" : "s"}` +
                (ballsLeft ? ` with ${ballsLeft} ball${ballsLeft === 1 ? "" : "s"} left` : " off the last ball")
        };
    } else if (inn.score === first.score) {
        match.result = { winner: "T", text: "Match tied" };
    } else {
        const margin = first.score - inn.score;
        match.result = { winner: first.batting, text: `${teamName(lobby, first.batting)} won by ${margin} run${margin === 1 ? "" : "s"}` };
    }
    return "RESULT";
}

// ------------------------------------
// TOTALS
// ------------------------------------

/** Add a player's innings together. Everybody bats in one and fields in the other. */
function totalsFor(innings, id) {
    const total = blankStats();
    for (const inn of innings) {
        const st = inn.stats[id];
        if (!st) continue;
        for (const key of ["runs", "balls", "fours", "sixes", "wickets", "ballsBowled", "runsConceded", "maidens", "catches", "drops"]) {
            total[key] += st[key];
        }
        if (st.out) { total.out = true; total.dismissal = st.dismissal; }
    }
    return total;
}

/** Player of the Match weighting. Never shown to players. */
const pointsFor = st => st.runs + st.wickets * 20 + st.catches * 10;

/** Highest points wins; see the tie-breaks inside. */
function playerOfMatch(lobby, match) {
    let best = null;
    for (const p of participants(lobby)) {
        const stats = totalsFor(match.innings, p.id);
        const points = pointsFor(stats);
        const won = participantSide(lobby,p.id)===match.result?.winner && match.result?.winner !== "T" ? 1 : 0;
        // Level on points? Prefer the winning side, then whoever gave away fewer runs.
        const rank = [points, won, -stats.runsConceded];
        const at = best ? rank.findIndex((v, i) => v !== best.rank[i]) : 0;
        if (!best || (at >= 0 && rank[at] > best.rank[at])) best = { id: p.id, stats, points, rank };
    }
    if (best) delete best.rank;
    return best;
}

module.exports = {
    blankStats, protection, cur, canBowl, createMatch, availableBatters, availableBowlers, pickFielder, rangeFor, outcomeOf,
    getsCatchChance, chooseOpeners, chooseIncoming, chooseBowler, bowlerOptions, applyBall, applyAfk, advance, totalsFor, pointsFor, playerOfMatch
};
