const assert = require("node:assert/strict");
const {seed,simulate} = require("./simulate");
const {DIFFICULTIES} = require("../config");
seed(20261229);
const count = 10000, modes = {}, winners = {A:0,B:0,T:0};
let balls = 0, wickets = 0;
for (let n=0;n<count;n++) {
    const mode = ["classic","classic","duel","sprint","chase"][n%5];
    const overs = mode === "sprint" ? 1 : 1+Math.floor(n/5)%20;
    const size = 4+Math.floor(n/100)%8;
    const m = simulate(size,overs,mode,DIFFICULTIES[Math.floor(n/800)%4]).match;
    modes[mode] = (modes[mode]||0)+1;
    winners[m.result.winner]++;
    const chase = m.innings.at(-1);
    assert.equal(m.innings.length,mode === "chase" ? 1 : 2);
    if (mode !== "chase") assert.equal(m.target,m.innings[0].score+1);
    assert.equal(m.result.winner,chase.score >= m.target ? chase.batting :
        mode !== "chase" && chase.score === m.target-1 ? "T" : chase.bowling);
    for (const i of m.innings) {
        balls += i.balls;
        wickets += i.wickets;
        const sum = k => Object.values(i.stats).reduce((v,s)=>v+s[k],0);
        assert.equal(i.score,sum("runs"));
        assert.equal(i.score,sum("runsConceded"));
        assert.equal(i.wickets,sum("wickets"));
        assert.equal(i.wickets,i.fow.length);
        assert.equal(i.wickets,new Set(i.dismissed).size);
        assert.ok(i.wickets <= (m.maxWickets ?? size-1));
        assert.equal(i.balls,sum("balls"));
        assert.equal(i.balls,sum("ballsBowled"));
        assert.equal(i.balls,i.worm.length);
        assert.equal(i.worm.at(-1).s,i.score);
        assert.ok(i.balls<=overs*6);
    }
}
console.log(JSON.stringify({seed:20261229,count,modes,balls,wickets,winners},null,2));
