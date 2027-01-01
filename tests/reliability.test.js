const test = require("node:test");
const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const path = require("node:path");
const engine = require("../systems/engine");

test("multiplayer audit probes pass in an isolated bot process", async () => {
    const {stdout} = await promisify(execFile)(process.execPath,
        [path.join(__dirname,"audit","probe.js")], {timeout:60000,windowsHide:true});
    assert.doesNotMatch(stdout,/^(BUG|ERR)/m);
    assert.ok(stdout.match(/^OK  /gm)?.length >= 14);
});

test("bowling choices keep every finishable rotation, including advance nominations", () => {
    // Independent oracle for every three-bowler quota split up to four overs each.
    const ids = ["a","b","c"];
    function paths(q,prev,left) {
        if(!left)return true;
        return q.some((n,k)=>k!==prev && n>0 &&
            paths(q.map((x,j)=>x-Number(k===j)),k,left-1));
    }
    for(let a=0;a<=4;a++)for(let b=0;b<=4;b++)for(let c=0;c<=4;c++){
        const q=[a,b,c];
        for(let left=1;left<=Math.min(8,a+b+c);left++){
            const options=ids.filter((_,k)=>k && q[k]>0);
            const safe=options.filter(id=>{
                const k=ids.indexOf(id);
                return paths(q.map((x,j)=>x-Number(k===j)),k,left-1);
            });
            const inn={balls:6,planOvers:left+1,previousGroup:["a"],bowler:"a",
                over:{bowlers:["a"]},stats:{a:{ballsBowled:6}},bowlers:ids,
                caps:{a:6*(a+1),b:6*b,c:6*c}};
            const expected=safe.length?safe:options;
            assert.deepEqual(engine.bowlerOptions(inn),expected);
            inn.balls=3;
            inn.stats.a.ballsBowled=3;
            assert.deepEqual(engine.availableBowlers(inn),expected);
        }
    }
});
