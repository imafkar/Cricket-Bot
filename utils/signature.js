// Discord application emoji are shared across servers. Never modify guild emoji.
const path = require("node:path");
const digits = ["0","1","2","3","4","5","6"];
const keys = [...digits, "bat","bowl","heads","tails","captain","score","stats",
    "settings","switch","award","bots","gloves","break","cap","willow","alr","scout","join","leave","start","jersey"];
const emojiName = key => "mw05_" + key;
const file = key => path.join(__dirname,"../assets/signature",emojiName(key)+".png");
let icons = new Map();

function useEmojis(collection) {
    const byName = new Map([...collection.values()].map(e=>[e.name,e]));
    const found = new Map();
    for (const key of keys) {
        const e = byName.get(emojiName(key));
        if (e?.id && e.available !== false) found.set(key,{id:e.id,name:e.name});
    }
    // Never mix text and emoji digits in one keypad.
    if (!digits.every(k=>found.has(k))) for (const key of digits) found.delete(key);
    icons = found;
}

async function install(manager, collection) {
    const known = new Map([...collection.values()].map(e=>[e.name,e]));
    useEmojis(known);
    for (const key of keys) {
        const name = emojiName(key);
        if (known.has(name)) continue;
        const created = await manager.create({name,attachment:file(key)});
        known.set(name,created);
        useEmojis(known);
    }
}

const icon = key => icons.get(key);
const option = (key, fallback) => {
    const emoji = icon(key) || fallback;
    return emoji ? {emoji} : {};
};
const menuIcons = {
    start:"bat",scoring:"score",protection:"captain",shots:"6",catches:"gloves",
    theme:"jersey",prefix:"settings",host:"settings",captain:"cap",scout:"scout",match:"bowl",team:"switch",afk:"break",
    modes:"bots",cups:"award",records:"stats",leaderboards:"award",ranking:"stats",
    commands:"score",trouble:"settings",overview:"score",batting:"willow",bowling:"bowl",
    fielding:"gloves",pressure:"6",form:"stats",awards:"award",ranks:"award",
    impact:"stats",progress:"stats",rivals:"switch",deliveries:"bowl",hall:"award",
    clutch:"6",rankings:"award"
};
const topic = (key, fallback) => option(menuIcons[key],fallback);
const role = key => option({bat:"willow",bowl:"bowl",alr:"alr",wk:"gloves"}[key]);
module.exports = {keys,emojiName,file,icon,option,topic,role,useEmojis,install};
