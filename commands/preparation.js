// Each private menu carries the squad version and a compact, unsaved draft.
const {StringSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,ButtonStyle}=require("discord.js");
const {row,button,embed}=require("../utils/views");
const signature=require("../utils/signature");
const {safe,plural}=require("../utils/format");
const {allPlayers,canManage,teamOf,captainOf,teamName,sideOf}=require("../systems/players");
const {ROLE_ORDER,ROLE_INFO,assignRoles,autoAssignRoles}=require("../systems/roleManager");
const {phases,version,ready,battingOrder,reconcile}=require("../systems/preparation");
const {ranked}=require("../systems/substitutions");
const setup=require("../systems/setup");
const actions=require("../systems/actions");
const config=require("../config");
const store=require("../systems/lobbies");
const green=ButtonStyle.Success,blue=ButtonStyle.Primary;
const privateReply=(i,p)=>i.reply({...(typeof p==="string"?{content:p}:p),flags:MessageFlags.Ephemeral});
const card=(title,body,...components)=>({embeds:[embed(title,body)],components});
const menu=(id,title,options,count=1)=>row(new StringSelectMenuBuilder().setCustomId(id)
    .setPlaceholder(title).setMinValues(count).setMaxValues(count).addOptions(options));
const opt=(value,label,selected=false)=>({label,value:String(value),default:selected});
const code=(l,s,action)=>"prep:"+s+":"+version(l,s==="host"?null:s)+":"+action+"~"+l.id;

function confirmation(l){
    const review=require("node:crypto").randomBytes(5).toString("hex");
    l.review=review;
    const id=action=>code(l,"host",action+":"+review);
    const bots=allPlayers(l).filter(p=>p.isBot).length;
    const team=s=>safe(teamName(l,s),30);
    return card("Confirm match",[
        "**"+team("A")+" vs "+team("B")+"**",
        plural(l.overs,"over")+" · "+l.teamA.length+"v"+l.teamB.length+" · "+(ranked(l)?"Ranked":"Practice"),
        team(l.toss.winner)+" chose to "+l.toss.decision.toLowerCase()+" first",
        plural(allPlayers(l).length-bots,"human")+" · "+plural(bots,"bot"),
        "✓ Equal teams   ·   ✓ Roles checked   ·   ✓ Toss complete"
    ].join("\n"),row(button(id("confirm"),"Confirm start",green),button(id("cancel"),"Cancel")));
}
function settings(l){
    const id=a=>code(l,"host",a);
    const sizes=Array.from({length:config.MAX_TEAM-config.MIN_TEAM+1},(_,i)=>i+config.MIN_TEAM)
        .filter(n=>n>=Math.max(l.teamA.length,l.teamB.length));
    const balanced=l.teamA.length===l.teamB.length && l.teamA.length>=(l.teamSize||config.MIN_TEAM);
    return card("Match settings","Tap **Teams** for names and abbreviations. Changes save immediately.",
        menu(id("overs"),"Overs",Array.from({length:config.MAX_OVERS},(_,i)=>opt(i+1,plural(i+1,"over"),l.overs===i+1))),
        menu(id("size"),"Players per team",[opt(0,"Flexible · 4–11 per side",!l.teamSize),...sizes.map(n=>opt(n,n+"v"+n,n===l.teamSize))]),
        menu(id("level"),"Bot difficulty",config.DIFFICULTIES.map(k=>({...opt(k,"Bots · "+k,k===l.difficulty),...signature.option("bots")}))),
        row(button(id("fill"),"Fill bots",green,{icon:"bots",disabled:balanced}),button(id("names"),"Teams"),button(id("close"),"Close")));
}
function names(l){
    const fields=[];
    for(const s of ["A","B"])for(const k of ["Name","Code"]){
        const key="team"+s+k;
        const field=new TextInputBuilder().setCustomId(key).setLabel("Team "+s+(k==="Code"?" Abbreviation (optional)":" name"))
            .setStyle(TextInputStyle.Short).setRequired(k==="Name").setMaxLength(k==="Name"?30:3);
        if(k==="Code")field.setPlaceholder("1–3 letters or digits, or leave blank for auto");
        if(l[key])field.setValue(l[key]);
        fields.push(row(field));
    }
    return new ModalBuilder().setCustomId(code(l,"host","rename")).setTitle("Team names & abbreviations").addComponents(fields);
}
const labels={opening:"Opening bowler",powerplay:"Powerplay",middle:"Middle overs",death:"Death overs"};
const roleNames={bat:"Batters",wk:"Keeper",alr:"All-rounders",bowl:"Bowlers"};
function captain(l,s,page="home",draft="",moving=""){
    const id=a=>code(l,s,a),team=teamOf(l,s),plan=l.plans?.[s]||{};
    const back=button(id("home"),"Back");
    const title=safe(teamName(l,s),30)+" · "+team.length+" players";
    const pick=(p,selected=false)=>({...opt(p.id,(p.isBot?"◆ ":"")+p.name,selected),...signature.role(p.role),description:ROLE_INFO[p.role].name+(p.preference?.first?" · Wants "+p.preference.first.toUpperCase():"")+(p.manualRole?" · Locked":"")});
    const order=battingOrder(team,plan).map(uid=>team.findIndex(p=>p.id===uid).toString(16)).join("");
    const list=(seq,roles)=>[...seq].map((n,i)=>{
        const j=parseInt(n,16),p=team[j];
        return "**"+(i+1)+"**  "+(p.isBot?"◆ ":"")+safe(p.name,25)+" · "+ROLE_INFO[roles?ROLE_ORDER[roles[j]]:p.role].name;
    }).join("\n");
    const size=l.teamSize||team.length;
    const roleList=players=>{
        const requests=players.filter(p=>p.preference?.first && p.preference.first!=="any");
        const count=requests.filter(p=>p.preference.first===p.role).length;
        const lines=players.map(p=>{
        const role=signature.icon(({bat:"willow",wk:"gloves",alr:"alr",bowl:"bowl"})[p.role]);
        const first=p.preference?.first;
        const wanted=first&&first!=="any"?(first===p.role?" ✓":" → "+first.toUpperCase()+(p.preference.second?" / "+p.preference.second.toUpperCase():"")):"";
        return (role?"<:"+role.name+":"+role.id+"> ":p.role.toUpperCase()+" ")+(p.isBot?"◆ ":"")+safe(p.name,18)+wanted+(p.manualRole?" 🔒":"");
        });
        if(requests.length)lines.unshift("**"+count+"/"+requests.length+" primary choices matched**");
        return lines.join("\n");
    };
    if(page==="fillRoles"){
        const preview=team.map(p=>({...p}));
        autoAssignRoles(preview,size);
        return card("Fill remaining · Preview",roleList(preview)+"\nLocked roles stay assigned.",
            row(button(id("applyFill"),"Apply roles",green),back));
    }
    if(page==="locks"){
        return card("Captain locks","Select a player to lock or unlock their current assignment. Unlocking reapplies preferences.\n"+roleList(team),
            menu(id("toggle"),"Choose a player",team.map(p=>pick(p))),row(back));
    }
    if(page==="roles"){
        draft=draft||team.map(p=>ROLE_ORDER.indexOf(p.role)).join("");
        const players=team.map((p,j)=>({...p,role:ROLE_ORDER[draft[j]]}));
        const menus=ROLE_ORDER.flatMap(r=>{
            const count=players.filter(p=>p.role===r).length;
            if(!count)return [];
            return [menu(id("role:"+draft+":"+r),roleNames[r],players.map(p=>({...pick(p,p.role===r),label:roleNames[r]+" · "+(p.isBot?"◆ ":"")+p.name})),count)];
        });
        return card("Assign roles","✓ Matched · → Preferred · 🔒 Locked\n"+roleList(players),
            ...menus,row(button(id("saveRoles:"+draft),"Save",green),button(id("locks"),"Locks"),back));
    }
    if(page==="order"){
        draft=draft||order;
        const person=team.find(p=>p.id===moving);
        return card("Batting order","The first two open. Select a player, then a position.\n"+list(draft),
            menu(id("move:"+draft),"Select player",[...draft].map((n,i)=>{
                const p=team[parseInt(n,16)];
                return {...pick(p,p.id===moving),description:ROLE_INFO[p.role].name+" · No. "+(i+1)+(i<2?" · Opener":"")};
            })),
            ...(person?[menu(id("position:"+draft+":"+moving),"Move to position",team.map((_,i)=>opt(i,"Position "+(i+1))))]:[]),
            row(button(id("saveOrder:"+draft),"Save order",green),button(id("autoOrder"),"Auto order"),back));
    }
    if(page==="bowling"){
        const options=team.filter(p=>p.role!=="wk").sort((a,b)=>ROLE_ORDER.indexOf(b.role)-ROLE_ORDER.indexOf(a.role));
        return card("Bowling preferences","Opening · Powerplay · Middle · Death\nChoices save immediately and replace a fixed rotation. You can override them during play.",
            ...phases.map(k=>menu(id("phase:"+k),labels[k],[opt("auto",labels[k]+" · Auto",!plan[k]),
                ...options.map(p=>({...pick(p,p.id===plan[k]),label:labels[k]+" · "+(p.isBot?"◆ ":"")+p.name}))])),
            row(button(id("autoBowl"),"Auto plan"),back));
    }
    const counts=ROLE_ORDER.map(r=>ROLE_INFO[r].name+" "+team.filter(p=>p.role===r).length).join(" · ");
    return card("Captain · "+title,counts+"\n"+list(order)+"\n-# ◆ Bot · Ready is optional",
        row(button(id("roles"),"Roles",blue),button(id("order"),"Batting",ButtonStyle.Secondary,{icon:"willow"}),button(id("bowling"),"Bowling",ButtonStyle.Secondary,{icon:"bowl"})),
        row(button(id("ready"),ready(l,s)?"Unready":"Ready",green),button(id("auto"),"Auto lineup"),button(id("reset"),"Reset")),
        row(button(id("fillRoles"),"Fill remaining"),button(id("close"),"Close")));
}
function open(i,l,user,action){
    if(l.started||l.quick)return privateReply(i,"Setup is closed.");
    if(action==="start")return privateReply(i,actions.startError(l,user)?.error||confirmation(l));
    if(action==="settings")return privateReply(i,canManage(l,user)?settings(l):"Only the host or an admin can edit settings.");
    const s=sideOf(l,user.id);
    return privateReply(i,s&&captainOf(l,s)===user.id?captain(l,s):"Only team captains can manage lineups.");
}

async function handle(i,[s,stamp,a,x,y],{lobby:l,user}){
    const fail=msg=>privateReply(i,require("./prefix").examples(msg,i.guildId));
    const close=content=>i.update({content,embeds:[],components:[]});
    if(!l||l.started||l.quick)return fail("Setup is closed.");
    const host=s==="host";
    if(host?!canManage(l,user):(!["A","B"].includes(s)||captainOf(l,s)!==user.id))return fail("You no longer manage this panel.");
    if(a==="close")return close("Panel closed.");
    if(stamp!==version(l,host?null:s))return fail("Setup changed. Reopen the panel from the lobby.");
    const v=i.values?.[0];
    if(host){
        if(a==="confirm"||a==="cancel"){
            if(l.hostId!==user.id)return fail("Only the host can confirm or cancel.");
            if(!x||x!==l.review)return fail("Review the latest start request.");
            delete l.review;
            if(a==="cancel")return close("Start cancelled.");
            const work=actions.start(l,user);
            await i.deferUpdate();
            const result=await work;
            const payload={content:result?.error||"Match started.",components:[],embeds:[]};
            return i.editReply?i.editReply(payload):i.update(payload);
        }
        if(a==="fill"){
            const result=actions.fill(l,user);
            if(result.error)return fail(result.error);
            const panel=settings(l);
            panel.embeds[0].setDescription("Added "+plural(result.added,"bot")+" · "+l.teamA.length+"v"+l.teamB.length+". Changes saved.");
            return i.update(panel);
        }
        if(a==="names")return i.showModal(names(l));
        if(a==="rename"){
            const values={};
            for(const k of ["teamAName","teamBName","teamACode","teamBCode"]){
                const name=i.fields.getTextInputValue(k).trim();
                if(k.endsWith("Code")){
                    if(!/^[a-z0-9]{0,3}$/i.test(name))return fail("Use up to three letters or digits.");
                    values[k]=name.toUpperCase()||null;
                }else{
                    if(!name||name.length>30)return fail("Enter both team names.");
                    values[k]=name;
                }
            }
            if(values.teamACode&&values.teamACode===values.teamBCode)return fail("Choose a different abbreviation for each team.");
            Object.assign(l,values);
        }else if(a==="size"){
            const n=Number(v);
            if(!Number.isInteger(n)||n!==0&&(n<Math.max(config.MIN_TEAM,l.teamA.length,l.teamB.length)||n>config.MAX_TEAM))return fail("Choose a valid team size.");
            l.teamSize=n||null;
            store.settle(l);
        }else if(a==="theme"){
            return fail("Theme selection moved to `-theme` for bot owners. Use `-themes` to browse.");
        }else if(a==="level"||a==="overs"){
            const result=a==="level"?actions.setDifficulty(l,user,v):actions.setOvers(l,user,Number(v));
            if(result.error)return fail(result.error);
            return i.update(settings(l));
        }else return fail("Unknown setting.");
        setup.refresh(l);
        return i.update(settings(l));
    }
    const team=teamOf(l,s),own=()=>((l.plans??={})[s]??={});
    const show=(...args)=>i.update(captain(l,s,...args));
    if(["home","roles","order","bowling","fillRoles","locks"].includes(a))return show(a);
    if(a==="role"||a==="saveRoles"){
        const players=team.map((p,j)=>({...p,role:ROLE_ORDER[x[j]]}));
        if(a==="role"){
            const selected=players.filter(p=>i.values.includes(p.id));
            if(!selected.length||selected.length!==players.filter(p=>p.role===y).length)return fail("Select the full role group.");
            const result=assignRoles(players,selected,y,l.teamSize||team.length);
            if(!result.success)return fail(result.error);
            return show("roles",players.map(p=>ROLE_ORDER.indexOf(p.role)).join(""));
        }
        if(players.some(p=>!p.role)||players.map(p=>p.role).sort().join()!==team.map(p=>p.role).sort().join())return fail("Invalid role mix.");
        team.forEach((p,j)=>{
            if(p.role!==players[j].role)Object.assign(p,{role:players[j].role,manualRole:true});
        });
    }else if(a==="toggle"||a==="applyFill"){
        if(a==="toggle"){
            const p=team.find(p=>p.id===v);
            if(!p)return fail("Select a teammate.");
            p.manualRole=!p.manualRole;
        }
        autoAssignRoles(team,l.teamSize||team.length);
    }else if(["move","position","saveOrder"].includes(a)){
        const seq=[...x].map(n=>team[parseInt(n,16)]?.id);
        if(seq.length!==team.length||seq.includes(undefined)||new Set(seq).size!==team.length)return fail("Reopen the batting order.");
        if(a==="move")return show("order",x,v);
        if(a==="position"){
            if(!seq.includes(y)||!team[Number(v)])return fail("Choose a player and position.");
            const draft=[...x];
            draft.splice(Number(v),0,...draft.splice(seq.indexOf(y),1));
            return show("order",draft.join(""));
        }
        own().order=seq;
    }else if(a==="phase"&&phases.includes(x)){
        if(v!=="auto"&&!team.some(p=>p.id===v&&p.role!=="wk"))return fail("Choose an eligible bowler.");
        const plan=own();
        delete plan.rotation;
        if(v==="auto")delete plan[x];else plan[x]=v;
    }else if(a==="autoBowl"){
        for(const k of [...phases,"rotation"])delete own()[k];
    }else if(a==="autoOrder")delete own().order;
    else if(a==="ready"){
        const mark=ready(l,s)?null:version(l,s);
        (l.readySides??={})[s]=mark;
    }else if(a==="auto"||a==="reset"){
        for(const p of team)p.manualRole=false;
        autoAssignRoles(team,l.teamSize||team.length);
        if(a==="reset")delete l.plans?.[s];else delete own().order;
    }else return fail("Unknown action.");
    reconcile(l,s);
    if(a!=="ready")delete l.readySides?.[s];
    setup.refresh(l);
    return show(a==="phase"||a==="autoBowl"?"bowling":"home");
}
module.exports={open,handle,confirmation};
