const db=require("../database/db");
const {PREFIX}=require("../config");
const {send,notice}=require("./reply");

const current=guild=>db.prefix(guild)||PREFIX;

// A mention always works for recovery, even when nobody remembers the prefix.
function parse(message){
    const guild=message.guildId||message.guild?.id;
    const text=message.content, prefix=current(guild);
    const mention=text.match(/^<@!?(\d+)>\s+(prefix|help)(?=\s|$)/i);
    if(mention && mention[1]===message.client?.user?.id)return text.slice(text.indexOf(">")+1).trim();
    return text.startsWith(prefix)?text.slice(prefix.length):null;
}

async function command({message,user,args}){
    const guild=message.guildId||message.guild.id;
    if(args.length){
        if(!user.isAdmin)return notice(message,"Only server owners and administrators can change the prefix.");
        const value=args.join(" ");
        const reset=value.toLowerCase()==="reset"||value===PREFIX;
        if(!reset&&!/^[!#$%&()+,./:;=?^_~*|-]{1,5}$/.test(value))
            return notice(message,"Use 1–5 punctuation marks such as !, . or ??, or use reset.");
        if(!db.available())return notice(message,"Prefix storage is unavailable.");
        db.savePrefix(guild,reset?null:value);
    }
    const p=current(guild);
    return send(message,{content:"Server prefix · `"+p+"`\nTry `"+p+"help` or `"+p+"themes`."});
}

// Replace only command examples, leaving hyphenated words and scores alone.
function examples(text,guild){
    const p=current(guild);
    return p===PREFIX?text:text.replace(/(^|[\s`*])-(?=[a-z])/gm,(_,before)=>before+p);
}
module.exports={current,parse,command,examples};
