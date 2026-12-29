// Deterministic offline simulation. No Discord client or database required.
const e = require("../systems/engine");
const bots = require("../systems/bots");
const store = require("../systems/lobbies");
const { findPlayer } = require("../systems/players");
function seed(n) {
    Math.random = () => ((n = (Math.imul(1664525,n) + 1013904223) >>> 0) / 4294967296);
}

function simulate(size, overs, mode = "classic", difficulty = "normal") {
    const l = store.createLobby({guildId:"demo",channelId:"demo",hostId:"10"});
    store.fill(l,size);
    l.overs = overs;
    l.difficulty = difficulty;
    l.mode = mode;
    l.teamAName = "Harbour XI";
    l.teamBName = "Southern Stars";
    const names = ["Arjun Rao","Kai Ellis","Milan Roy","Owen Park","Ravi Gill","Leo Tran","Max Bell","Dev Patel","Noah Hall","Hugo Lim","Ian West",
        "Sam Walker","Eli Ali","Ryan Fox","Ben Young","Louis Hart","Avi Shah","Adam Cole","Tom King","Jay Ross","Ali Khan","Chris Reid"];
    [...l.teamA,...l.teamB].forEach((p,i) => {p.name = names[i];});
    if (mode === "duel") for (const team of [l.teamA,l.teamB]) { team.length = 1; team[0].role = "alr"; }
    if (mode === "chase") l.target = Math.ceil(overs * 36 * Math.random()) || 1;
    const m = l.match = e.createMatch(l,Math.random() < 0.5 ? "A" : "B").match;
    while (!m.result) {
        const i = e.cur(m), batter = findPlayer(l,i.striker);
        if(i.blocked)throw Error("Bowling dead end "+[size,overs,mode,i.balls]);
        if (i.balls >= overs*6 || i.dismissed.includes(i.striker) || i.striker === i.nonStriker)
            throw new Error("Invalid turn");
        const ctx = {difficulty,catchChance:e.getsCatchChance(batter,i),need:m.target == null ? null : m.target - i.score,left:overs*6-i.balls,
            wickets:(m.maxWickets ?? size-1)-i.wickets,batterMax:e.rangeFor(batter,"bat",i).max};
        const bat = bots.choose("bat",e.rangeFor(batter,"bat",i),{...ctx,ownPicks:m.histories.bat[i.striker],opponentPicks:m.histories.bowl[i.bowler]});
        const bowl = bots.choose("bowl",e.rangeFor(findPlayer(l,i.bowler),"bowl",i),{...ctx,ownPicks:m.histories.bowl[i.bowler],opponentPicks:m.histories.bat[i.striker]});
        if (!Number.isInteger(bat) || bat<0 || bat>ctx.batterMax || !Number.isInteger(bowl) || bowl<0 || bowl>6) throw new Error("Illegal pick");
        const catchResult = e.outcomeOf(batter,bat,bowl,i)==="CATCH" ? {fielderId:e.pickFielder(l,i).id,caught:Math.random()<1/e.protection(batter,i,bat)} : null;
        const ev = e.applyBall(l,m,{bat,bowl,catchResult});
        if (ev.inningsEnd) {
            if (ev.incoming) throw new Error("Extra batter on the final ball");
            e.advance(l,m);
        }
    }
    return l;
}
module.exports = {seed,simulate};
