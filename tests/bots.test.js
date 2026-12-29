const test = require("node:test");
const assert = require("node:assert/strict");
const {choose} = require("../systems/bots");
const full = {min:0,max:6};

test("bots target only feasible scores and respect restricted batters",()=>{
    for (const difficulty of ["easy","normal","hard","expert"]) {
        for(let i=0;i<100;i++){
            const ctx={difficulty,batterMax:4,opponentPicks:[6,6,6]};
            assert.ok(choose("bowl",full,ctx)<=4);
            if(difficulty==="easy") continue;
            for (const slot of ["bat","bowl"]) {
                assert.equal(choose(slot,full,{difficulty,left:2,need:12}),6);
                assert.ok(choose(slot,full,{difficulty,left:1,need:5})>=5);
            }
        }
    }
});

test("completed picks guide batting and bowling in opposite directions",t=>{
    let seed=17;
    t.mock.method(Math,"random",()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296));
    const ctx={difficulty:"expert",left:10,wickets:2,opponentPicks:Object.freeze([4,6,4,6,4,6,4,6,4,6,4])};
    let blocks=0, risky=0;
    for(let i=0;i<1000;i++) {
        if(choose("bowl",full,ctx)===6) blocks++;
        if(choose("bat",full,ctx)===6) risky++;
    }
    assert.ok(blocks>800 && blocks<1000);
    assert.ok(risky<100);
});
