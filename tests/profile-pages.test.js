const test=require('node:test')
const assert=require('node:assert/strict')
const db=require('../database/db')
const engine=require('../systems/engine')
const {world}=require('./fake-discord')
const {topics}=require('../utils/profile')
test('profile dropdown, scoped details, records, shared ranks and all leaderboard options',async t=>{
    db.open(':memory:')
    t.after(()=>db.close())
    const save=(id,ranked,runs)=>{
        const row={userId:id,name:'Player'+id,outcome:'W',ranked,potm:1,batted:1,out:1,runs,balls:runs?24:1,
            fours:0,sixes:0,wickets:4,ballsBowled:18,runsConceded:30,maidens:0,catches:2,drops:1}
        const summary={players:{[id]:{role:'wk'}},overs:20,innings:[{order:Array(11).fill(id),stats:{[id]:{
            fast50:runs?12:null,fast100:runs?23:null,pressureRuns:12,pressureBalls:4,hatTricks:1
        }}}]}
        db.recordMatch({lobby:{guildId:'guild',channelId:'x',overs:20,teamAName:'A',teamBName:'B'},summary,winner:'A',
            result:'A won',ranked,potmId:id,rows:[row]})
    }
    save('100',1,101);save('200',1,101);save('100',0,0)
    assert.equal(db.profileRanks('guild','200').battingRank,1)
    assert.equal(db.profileRanks('guild','100').bowlingRank,1)
    assert.equal(db.career('guild','100','practice').golden,1)
    const c=db.career('guild','100','ranked')
    assert.deepEqual([c.fast50,c.fast100,c.hats,c.pb,c.pr,c.threes,c.keeper,c.ducks],[12,23,1,4,12,1,2,0])
    const w=world()
    await w.say('100','-stats')
    const initial=w.channel.last(),select=initial.components[1].components[0]
    assert.equal(select.options.length,Object.keys(topics).length)
    for(const value of Object.keys(topics)){
        const card=(await w.press('100',select.custom_id,{message:initial,values:[value]})).updated
        if(value!=='overview'){
            assert.equal(card.embeds[0].title,topics[value])
            assert.deepEqual(card.attachments,[])
            const back=(await w.press('100',card.components[0].components[1].custom_id,{message:card})).updated
            assert.equal(back.embeds[0].title,topics[value])
        }
    }
    for(const key in db.LEADERBOARDS)assert.ok((await w.press('100','ld',{values:[key]})).updated)
})
test('engine records milestone delivery, pressure balls and a completed hat-trick',()=>{
    const team=prefix=>['bat','bat','bat','bat','wk','alr','alr','bowl','bowl','bowl','bowl'].map((role,i)=>({role,id:prefix+i,name:prefix+i}))
    const l={overs:20,teamA:team('A'),teamB:team('B')}
    const m=engine.createMatch(l,'A').match,i=engine.cur(m)
    const bat=i.stats[i.striker],bow=i.stats[i.bowler]
    i.balls=108;bat.runs=i.score=49;bat.balls=10
    engine.applyBall(l,m,{bat:4,bowl:3})
    assert.equal(bat.fast50,11)
    assert.equal(bat.pressureRuns,4)
    bat.runs=i.score=98
    engine.applyBall(l,m,{bat:4,bowl:2})
    assert.equal(bat.fast100,12)
    bow.streak=2
    engine.applyBall(l,m,{bat:0,bowl:0})
    assert.deepEqual([bow.hatTricks,bow.setWickets,bow.pressureWickets],[1,1,1])
})
