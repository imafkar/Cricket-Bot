const {StringSelectMenuBuilder,MessageFlags,AttachmentBuilder}=require("discord.js");
const {randomInt}=require("node:crypto");
const themes=require("../utils/themes");
const db=require("../database/db");
const themeOwners=new Set(["262896169351512065","1007182472401924126"]);
const restricted="Only the bot owners can change themes. Use `-themes` to see all five.";
const {attachments}=require("../systems/permissions");
const {row,embed}=require("../utils/views");
const {send,notice}=require("./reply");
const {draw}=require("../utils/graphics");
const {fileName}=require("../utils/encode");

// Frozen, synthetic match data. Never run a simulation or alter live lobbies to browse.
const sample=require("../assets/theme-sample.json");
const previews=new Map();
const {BROWSE}=require("../utils/priority");
const prefix=require("./prefix");
async function preview(theme,images){
    const summary={...sample.summary,theme};
    const jobs=[
        ["Lobby","lobbyImage",{...sample.lobby,theme}],
        ["Live score","liveImage",{...sample.board,theme}],
        ["End of over","liveImage",{...sample.board,theme,completed:true,need:null}],
        ["Wicket","wicketImage",{...sample.wicket,theme}],
        ["Batting","inningsImage",summary,0],
        ["Bowling","bowlingImage",summary,0],
        ["Match summary","resultImage",summary],
        ["Player of the match","potmImage",summary]
    ];
    const options=themes.options(theme);
    const select=new StringSelectMenuBuilder().setCustomId("gallery").setPlaceholder("Browse all five designs")
        .addOptions(options);
    const page={content:"**"+themes.title(theme)+"** · Sample cards · "+theme+"/5",
        components:[row(select)],attachments:[],files:[],embeds:[]};
    if(images){
        const cards=await Promise.all(jobs.map(async ([label,method,...args],index)=>{
            const key="theme-"+theme+"-"+index;
            if(!previews.has(key)){
                const job=Promise.resolve().then(()=>draw(method,args,null,BROWSE)).catch(()=>null);
                previews.set(key,job);
                job.then(bytes=>{if(!bytes)previews.delete(key);});
            }
            const bytes=await previews.get(key);
            if(!bytes)return null;
            const name=fileName(bytes,key);
            return {file:new AttachmentBuilder(bytes,{name,description:themes.title(theme)+" · "+label}),
                card:embed(label).setImage("attachment://"+name)};
        }));
        for(const item of cards)if(item){page.files.push(item.file);page.embeds.push(item.card);}
    }
    if(!page.files.length)page.content+="\n"+options.map(o=>o.label).join("\n")+"\nImage previews unavailable.";
    else if(page.files.length<jobs.length)page.content+="\nSome previews are unavailable. Try again shortly.";
    return page;
}
async function postPage(message,id){
    const page=await preview(id,attachments(message));
    try{return await send(message,page);}
    catch(err){
        if(!page.files.length||(![50013,50035,40005].includes(err.code)&&err.status!==413))throw err;
        return send(message,await preview(id,false));
    }
}
async function gallery({message,lobby,args=[]}){
    const guild=message.guildId||message.guild.id;
    const id=args.length?themes.parse(args.join(" ")):themes.id(lobby?.theme||db.displayTheme(guild));
    if(!id)return notice(message,"Choose a design from 1 to 5.");
    return postPage(message,id);
}
function change(l,user,id){
    if(!themeOwners.has(user.id))return restricted;
    if(!l)return "Open a lobby with `-c` first.";
    if(l.started || l.quick)return "This match is locked. Choose a theme before starting a classic match.";
    if(l.theme!==id){
        l.theme=id;
        require("../systems/setup").refresh(l,{silentRoles:true});
    }
    return null;
}
async function command({message,args,lobby:l,user}){
    const guild=message.guildId||message.guild.id;
    const scope=["me","server","preview"].includes(args[0]?.toLowerCase())?args.shift().toLowerCase():"match";
    const allowed=themeOwners.has(user.id);
    const owner=scope==="server"?"server":user.id;
    const current=scope==="match"?l?.theme:db.displayTheme(guild,owner);
    const raw=args.join(" ").toLowerCase();
    if(scope==="match" && raw==="all")return gallery({message,lobby:l});
    if(!raw){
        const edit=scope==="match"&&l&&!l.started&&!l.quick&&allowed;
        const selected=current||db.displayTheme(guild);
        const menu=new StringSelectMenuBuilder().setCustomId("theme:"+user.id+":"+(edit?l.id:"preview"))
            .setPlaceholder(edit?"Set match theme":"Preview a theme").addOptions(themes.options(selected));
        const body=[(edit?"**Select to change this match.**":"Select to preview a design privately."),
            "Server default · "+themes.title(db.displayTheme(guild)),
            ...(l?["Match · "+themes.title(l.theme)]:[]),
            "Personal · "+(db.displayTheme(guild,user.id)?themes.title(db.displayTheme(guild,user.id)):"Inherit"),
            allowed?"`-themes` · `-theme me 2` · `-theme server 5`":"`-themes` shows all five. Only bot owners can change themes."].join("\n");
        return send(message,{embeds:[embed("Graphics themes",prefix.examples(body,guild))],components:[row(menu)]});
    }
    if(scope!=="preview"&&!allowed)return notice(message,restricted);
    const reset=raw==="reset";
    const id=reset?themes.id(db.displayTheme(guild)):raw==="random"?randomInt(1,6):themes.parse(raw);
    if(!id)return notice(message,"Choose 1–5, random or reset. See `-help theme`.");
    if(scope==="preview")return postPage(message,id);
    if(scope==="match"){
        const error=change(l,user,id);
        if(error)return notice(message,error);
    }else{
        if(!db.available())return notice(message,"Theme storage is unavailable.");
        db.saveTheme(guild,owner,reset?null:id);
    }
    const label=scope==="server"?"New matches":scope==="me"?"Personal cards":"This match";
    return send(message,{content:label+" · "+(reset&&scope==="me"?"Inherit":themes.title(reset&&scope==="server"?5:id))});
}
async function handle(i,[owner,scope],{user,lobby:l},updateGraphic){
    const hint=content=>i.reply({content:prefix.examples(content,i.guildId),flags:MessageFlags.Ephemeral});
    if(owner!==user.id)return hint("Open your own menu with `-theme`.");
    const id=themes.parse(i.values?.[0]);
    if(!id)return hint("Invalid theme.");
    if(scope==="preview"){
        return updateGraphic(i,images=>preview(id,images),true);
    }
    if(!l||l.id!==scope||l.guildId!==i.guildId)return hint("That lobby has closed.");
    const error=change(l,user,id);
    if(error)return hint(error);
    return i.update({content:"Match theme · "+themes.title(id),embeds:[],components:[]});
}
module.exports={command,handle,gallery,preview};
