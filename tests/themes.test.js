const test=require("node:test");
const assert=require("node:assert/strict");
const db=require("../database/db");
const store=require("../systems/lobbies");
const setup=require("../systems/setup");
const {world}=require("./fake-discord");
const views=require("../utils/views");
const render=require("../utils/render");
const {simulate}=require("./simulate");
const {version}=require("../systems/preparation");

test.before(()=>db.open(":memory:"));
test.after(()=>db.close());

const first="262896169351512065", second="1007182472401924126";
test("theme help covers the public gallery and owner-only controls",async()=>{
    const w=world();
    await w.say("2","-help themes");
    const body=w.channel.last().embeds[0].description;
    assert.match(body,/-themes/);
    assert.match(body,/Bot owners only/);
    assert.doesNotMatch(body,/Host or admin/);
    assert.deepEqual(w.channel.problems,[]);
});

test("everyone can compare all five themes without a lobby or attachments",async()=>{
    const w=world();
    await w.say("2","-themes");
    const gallery=w.channel.last();
    assert.equal(gallery.components[0].components[0].options.length,5);
    assert.match(gallery.content,/MW Signature/);
    for(const theme of [1,2,3,4,5]){
        const {updated}=await w.press("2","gallery",{values:[String(theme)]});
        assert.equal(updated.files.length,8);
        assert.deepEqual(updated.embeds.map(e=>e.title),["Lobby","Live score","End of over","Wicket","Batting","Bowling","Match summary","Player of the match"]);
        assert.equal(new Set(updated.files.map(f=>f.name)).size,8);
        assert.ok(updated.files.every(f=>f.name.startsWith("theme-"+theme+"-")));
        assert.deepEqual(updated.attachments,[]);
    }
    await w.say("2","-themes 3");
    assert.match(w.channel.last().content,/Midnight Gold/);
    assert.equal(w.lobby(),undefined);
    w.channel.guild={members:{me:{}}};
    w.channel.permissionsFor=()=>({has:flag=>flag!=="AttachFiles"});
    await w.say("2","-theme all");
    for(const name of require("../utils/themes").names)assert.ok(w.channel.last().content.includes(name));
    assert.deepEqual(w.channel.problems,[]);
});

test("theme changes are owner-only including old menus, with no settings selector",async t=>{
    const w=world();
    await w.say("1","-c 11");
    const l=w.lobby();
    t.after(async()=>{l.started=false;await setup.close(l);assert.deepEqual(w.channel.problems,[])});
    const original=version(l,"A");
    const panel=(await w.press("1","lb:settings")).replies[0];
    assert.equal(panel.components.length,4);
    assert.doesNotMatch(JSON.stringify(panel),/Graphics theme/);
    const stale=panel.components[0].components[0].custom_id.replace(":overs~",":theme~");
    await w.press("1",stale,{values:["3"]});
    await w.press("1","theme:1:"+l.id,{values:["3"]});
    for(const uid of ["1","owner","2"]){
        for(const arg of ["03","server 2","me 1","random","reset"]){
            await w.say(uid,"-theme "+arg,{admin:uid==="2"});
            assert.match(w.channel.last().content,/Only the bot owners/);
        }
        assert.equal(db.displayTheme("guild",uid),undefined);
    }
    assert.equal(l.theme,5);
    assert.equal(db.displayTheme("guild"),undefined);
    await w.say("1","-theme");
    assert.match(w.channel.last().components[0].components[0].custom_id,/:preview$/);
    await w.say("1","-theme preview 4");
    assert.match(w.channel.last().content,/Elite/);
    await w.say(first,"-theme server 2");
    assert.equal(l.theme,5);
    assert.equal(db.displayTheme("guild"),2);
    assert.equal(db.displayTheme("other"),undefined);
    await w.say(second,"-theme 03");
    assert.equal(l.theme,3);
    await w.say(first,"-theme me 1");
    assert.equal(db.displayTheme("guild",first),1);
    await w.say(first,"-theme");
    const menu=w.channel.last().components[0].components[0];
    assert.equal(menu.options.length,5);
    await w.press("2",menu.custom_id,{values:["4"]});
    assert.equal(l.theme,3);
    await w.press(first,menu.custom_id,{values:["4"]});
    assert.equal(l.theme,4);
    assert.equal(db.loadLobbies().find(v=>v.id===l.id).theme,4);
    await w.say(first,"-theme reset");
    await w.say(second,"-theme 6");
    await w.press(first,"theme:"+first+":old",{values:["4"]});
    assert.equal(l.theme,2);
    l.started=true;
    await w.say(first,"-theme 4");
    await w.press(first,menu.custom_id,{values:["1"]});
    assert.equal(l.theme,2);
    assert.equal(version(l,"A"),original);
    l.started=false;
    const next=store.createLobby({guildId:"guild",hostId:"1",channelId:"next"});
    assert.equal(next.theme,2);
    store.lobbies.delete("next");
    await w.say(second,"-theme server reset");
    await w.say(first,"-theme me reset");
    assert.equal(db.displayTheme("guild"),undefined);
    assert.equal(db.displayTheme("guild",first),undefined);
});

test("five distinct renders on each surface, default 05 and immutable summary",async()=>{
    const l=simulate(11,20);
    store.lobbies.delete("demo");
    l.theme=3;
    const summary=views.summarise(l);
    assert.equal(summary.theme,3);
    const saved=JSON.stringify(summary);
    const board={side:"A",team:"North",code:"NOR",opponentCode:"SOU",score:"100/2",overs:"8.5",of:20,
        over:{marks:["1","4","W","6","2"]},rows:[{name:"Striker",on:true,big:"49",small:"off 13"},{name:"Bowler",big:"1–21",small:"0.5 ov"}]};
    const teams=["A","B"].map(side=>({side,name:"Team "+side,code:"T"+side,players:[{n:1,name:"A long player username",roleKey:"bat",captain:true}]}));
    const cards=[
        theme=>render.lobbyImage({theme,teams,mode:"classic",overs:20,status:"OPEN",toss:"PENDING"}),
        theme=>render.liveImage({...board,theme},{}),
        theme=>render.liveImage({...board,theme,completed:true},{}),
        theme=>render.wicketImage({name:"Walker",how:"Bowled",side:"A",theme,runs:4,balls:2}),
        theme=>render.inningsImage({...summary,theme},0),theme=>render.bowlingImage({...summary,theme},0),
        theme=>render.resultImage({...summary,theme}),theme=>render.potmImage({...summary,theme})
    ];
    for(const draw of cards){
        const hashes=new Set();
        for(let i=1;i<=5;i++){
            const buf=await draw(i);
            assert.ok(buf?.length>1000);
            hashes.add(require("node:crypto").createHash("sha256").update(buf).digest("hex"));
        }
        assert.equal(hashes.size,5);
        assert.deepEqual(await draw(undefined),await draw(5));
    }
    assert.equal(JSON.stringify(summary),saved);
});
