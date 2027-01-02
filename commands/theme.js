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

const previews=new Map();
async function preview(theme,images){
    const e=embed(themes.title(theme));
    const files=[];
    if(images){
        if(!previews.has(theme)){
            const b={theme,side:"B",code:"TB",opponentCode:"VSS",score:"49/2",overs:"3.0",of:5,rate:"16.33",
                need:"NEED 86 FROM 12 BALLS",over:{marks:[..."611WW3"],total:"11 runs",title:"LAST OVER"},
                rows:[{name:"Hamza Khan",on:true,big:"3",small:"off 1"},{name:"Oscar Bennett",big:"24",small:"off 8"},
                    {name:"Nuwan Perera",big:"2-11",small:"1.0 ov"}]};
            previews.set(theme,Promise.resolve(draw("liveImage",[b,{}],null,require("../utils/priority").BROWSE)));
        }
        const bytes=await previews.get(theme);
        if(bytes){
            const name=fileName(bytes,"theme-"+theme);
            files.push(new AttachmentBuilder(bytes,{name}));
            e.setImage("attachment://"+name);
        }else previews.delete(theme);
    }
    if(!files.length)e.setFooter({text:"Image preview unavailable."});
    return {embeds:[e],files};
}
async function gallery({message,lobby}){
    const images=attachments(message);
    const cards=await Promise.all(themes.names.map((_,i)=>preview(i+1,images)));
    const guild=message.guildId||message.guild.id;
    const content=["**Mid Wicket · Graphics themes**",
        "Server default · "+themes.title(db.displayTheme(guild)),
        ...(lobby?["Match · "+themes.title(lobby.theme)]:[])].join("\n");
    const files=cards.flatMap(c=>c.files);
    if(!files.length)return send(message,{content:content+"\n\n"+themes.names.map((_,i)=>themes.title(i+1)).join("\n")+"\nImage previews unavailable."});
    return send(message,{content,embeds:cards.flatMap(c=>c.embeds),files});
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
        return send(message,{embeds:[embed("Graphics themes",body)],components:[row(menu)]});
    }
    if(scope!=="preview"&&!allowed)return notice(message,restricted);
    const reset=raw==="reset";
    const id=reset?themes.id(db.displayTheme(guild)):raw==="random"?randomInt(1,6):themes.parse(raw);
    if(!id)return notice(message,"Choose 1–5, random or reset. See `-help theme`.");
    if(scope==="preview")return send(message,await preview(id,attachments(message)));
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
async function handle(i,[owner,scope],{user,lobby:l}){
    const hint=content=>i.reply({content,flags:MessageFlags.Ephemeral});
    if(owner!==user.id)return hint("Open your own menu with `-theme`.");
    const id=themes.parse(i.values?.[0]);
    if(!id)return hint("Invalid theme.");
    if(scope==="preview"){
        await i.deferReply({flags:MessageFlags.Ephemeral});
        return i.editReply(await preview(id,attachments(i)));
    }
    if(!l||l.id!==scope||l.guildId!==i.guildId)return hint("That lobby has closed.");
    const error=change(l,user,id);
    if(error)return hint(error);
    return i.update({content:"Match theme · "+themes.title(id),embeds:[],components:[]});
}
module.exports={command,handle,gallery};
