const fs = require("node:fs");
const path = require("node:path");
const {seed,simulate} = require("./simulate");
const render = require("../utils/render");
const views = require("../utils/views");
const dir = path.join(__dirname,"..","samples");
fs.mkdirSync(dir,{recursive:true});
function save(file,image) {
    if (!image) throw new Error("Install optional canvas binaries first.");
    fs.writeFileSync(path.join(dir,file+".png"),image);
}
async function main() {
    seed(321);
    let l;
    do { l = simulate(8,10,"classic","normal"); } while (l.match.innings[1].balls < 54 || l.match.innings[0].wickets < 3);
    const s = views.summarise(l);
    const over = require("../utils/over");
    const icons = path.join(__dirname,"..","assets","timeline");
    fs.mkdirSync(icons,{recursive:true});
    for (const m of over.marks)
        fs.writeFileSync(path.join(icons,over.emojiName(m)+".png"),render.emojiImage(m));
    save("over",render.overImage({over:{marks:[]},lastOver:{marks:["1","2","4","W","6","3"],runs:16}}));
    save("result",render.resultImage(s));
    save("innings",render.inningsImage(s,0));
    save("stats",render.statsImage(s));
    save("award",await render.potmImage(s));
    save("profile",render.profileImage({name:"Arjun Rao"},{form:[..."WWWLT"].map(outcome=>({outcome})),runs:683,wickets:18,catches:9,wins:14,matches:22,streak:3,potm:5,badges:["Centurion","Strike bowler","Safe hands","On fire","Match star"]},"ranked"));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
