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
    save("live",render.liveImage({label:"2ND INNINGS",side:"B",team:"Southern Stars",score:"18/1",overs:"1.2",of:2,need:"NEED 12 FROM 4 BALLS",
        played:{bat:4,bowl:2,tag:null},catching:null,over:{title:"THIS OVER",marks:["0","4"],total:"4 runs"},
        rows:[{tag:"BAT",on:true,name:"Sam Walker",big:"11",small:"off 5"},{tag:"",name:"Hugo Lim",big:"7",small:"off 2"},{tag:"BOWL",name:"Max Bell",big:"0-4",small:"0.2 ov"}]},{}));
    save("wicket",render.wicketImage({kind:"CAUGHT",how:"Caught by Kai Ellis",name:"Sam Walker",runs:18,balls:6,team:"Southern Stars",side:"B",score:"18/1"}));
    save("result",render.resultImage(s));
    save("innings",render.inningsImage(s,0));
    save("stats",render.statsImage(s));
    save("award",await render.potmImage(s));
    save("profile",render.profileImage({name:"Arjun Rao"},{form:[..."WWWLT"].map(outcome=>({outcome})),runs:683,wickets:18,catches:9,wins:14,matches:22,streak:3,potm:5,badges:["Centurion","Strike bowler","Safe hands","On fire","Match star"]},"ranked"));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
