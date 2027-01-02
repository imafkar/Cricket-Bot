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
    assert.equal(initial.embeds[0].author.name,'user100')
    assert.equal(select.options.length,Object.keys(topics).length)
    for(const value of Object.keys(topics)){
        const card=(await w.press('100',select.custom_id,{message:initial,values:[value]})).updated
        if(require('../utils/render').available() && process.env.CRICKET_TEXT_ONLY!=='1'){
            const image=card.files[0].attachment
            assert.deepEqual(require("./image-size").size(image),[1200,1980],value)
        }
        if(value!=='overview'){
            assert.equal(card.embeds[0].title,topics[value])
            assert.deepEqual(card.attachments,[])
            const back=(await w.press('100',card.components[0].components[1].custom_id,{message:card})).updated
            assert.equal(back.embeds[0].title,topics[value])
        }
    }
    const boards=require('../utils/leaderboards')
    assert.deepEqual(Object.values(boards.groups).flatMap(g=>g.keys).sort(),Object.keys(boards.metrics).sort())
    for(const command of ['-lb','-lb mvp','-lb potm']){
        await w.say('100',command)
        const card=w.channel.last()
        assert.equal(card.embeds[0].title,boards.metrics[command.endsWith('potm')?'potm':'impact'].label)
        assert.equal(card.components.length,2)
    }
    // Discord can reject the upload after acknowledging a menu interaction.
    const {handleInteraction}=require('../commands/buttons')
    for(const [customId,value] of [['ld','impact'],[select.custom_id,'batting']]){
        let deferred=false,updated
        await handleInteraction({
            isButton:()=>false,isStringSelectMenu:()=>true,customId,values:[value],guildId:'guild',
            user:{id:'100',username:'Tester'},message:initial,
            deferUpdate:async()=>{deferred=true},
            editReply:async payload=>{
                if(payload.files.length)throw Object.assign(new Error('Attachment rejected'),{code:50013})
                updated=payload
            }
        })
        assert.ok(deferred && updated)
        assert.equal(updated.components.length,2)
        assert.deepEqual(updated.attachments,[])
        assert.match(updated.embeds[0].data.description,/201 pts|All matches/)
    }
    const tied=boards.display('impact',boards.entries('guild','impact'))
    assert.deepEqual(tied.rows.map(r=>[r.rank,r.value]),[[1,'201 pts'],[1,'201 pts']])
    for(const [key,section] of Object.entries(boards.groups)){
        const card=(await w.press('100','ldsection',{values:[key]})).updated
        assert.deepEqual(card.components[1].components[0].options.map(o=>o.value),section.keys)
        assert.deepEqual(card.attachments,[])
    }
    for(const key in boards.metrics)assert.ok((await w.press('100','ld',{values:[key]})).updated)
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
