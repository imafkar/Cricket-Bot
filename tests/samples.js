process.env.MW_IMAGE_FORMAT="png"; // the sample gallery is PNG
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
    const store=require("../systems/lobbies");
    const lobby=store.createLobby({guildId:"samples",channelId:"preview",hostId:"1"});
    store.addPlayer(lobby,{id:"1",name:"Arjun Rao"});
    save("lobby",views.lobbyCard(lobby).files[0].attachment);
    for(const [i,name] of ["Sam Walker","Kai Ellis","Hugo Lim","Dev Patel","Louis Hart"].entries())
        store.addPlayer(lobby,{id:String(i+2),name});
    store.fill(lobby,5);
    Object.assign(lobby,{teamAName:"Harbour XI",teamBName:"Southern Stars",overs:5,toss:{winner:"B",decision:"BAT"}});
    save("lobby-ready",views.lobbyCard(lobby).files[0].attachment);
    store.fill(lobby,11);
    save("lobby-full",views.lobbyCard(lobby).files[0].attachment);
    store.release(lobby);
    seed(321);
    let l;
    do { l = simulate(8,10,"classic","normal"); } while (l.match.innings[1].balls < 54 || l.match.innings[0].wickets < 3);
    const s = views.summarise(l);
    const over = require("../utils/over");
    const icons = path.join(__dirname,"..","assets","timeline");
    fs.mkdirSync(icons,{recursive:true});
    for (const m of over.marks)
        fs.writeFileSync(path.join(icons,over.emojiName(m)+".png"),render.emojiImage(m));
    const board = {label:"1ST INNINGS",side:"B",team:"Southern Stars",opponent:"Royal Rangers",code:"STS",opponentCode:"RGR",score:"55/1",overs:"6.4",of:20,
        rate:"8.25",over:{title:"THIS OVER",marks:["1","4","0","6"],total:"11 runs"},
        rows:[{tag:"",isBot:true,name:"Sam Walker",big:"37",small:"off 22"},{tag:"BAT",on:true,name:"Hugo Lim",big:"18",small:"off 17"},{tag:"BOWL",isBot:true,name:"Max Bell",big:"0-11",small:"0.4 ov"}]};
    save("live",render.liveImage(board,{}));
    save("over",render.liveImage({...board,overs:"7.0",score:"57/1",rate:"8.1",
        over:{title:"LAST OVER",marks:["1","4","0","6","2","0"],total:"13 runs"},
        rows:[{...board.rows[1],on:false,big:"20",small:"off 19"},board.rows[0],
            {...board.rows[2],big:"0-13",small:"1.0 ov"}]},{}));
    save("wide",render.liveImage({...board,wide:true},{}));
    const name="Maximilian Alexander Williamson", fielder="Christopher James Richardson", bowler="Nathaniel Benjamin Thompson";
    save("long-names-live",render.liveImage({...board,score:"185/3",overs:"18.4",rate:"9.9",
        rows:[{name,on:true,big:"102",small:"off 61"},{name:"Abhishek_Venkatesh_Official",big:"18",small:"off 17"},
            {name:bowler,big:"2-34",small:"3.4 ov"}]},{}));
    save("long-names-wicket",render.wicketImage({...board,name,runs:102,balls:62,catchCredit:{fielder,bowler,keeper:true}}));
    save("catch-chance",render.liveImage({...board,catching:"Kai Ellis"},{}));
    save("dropped",render.liveImage({...board,overs:"6.5",rate:"8.0",
        over:{...board.over,marks:[...board.over.marks,"0"]},
        rows:[board.rows[0],{...board.rows[1],small:"off 18"},{...board.rows[2],small:"0.5 ov"}]},{}));
    const batter = {name:"Sam Walker",runs:59,balls:37,team:"Southern Stars",code:"STS",side:"A"};
    save("wicket",render.wicketImage({...batter,catchCredit:{fielder:"Kai Ellis",bowler:"Max Bell"}}));
    save("keeper",render.wicketImage({...batter,side:"B",name:"Hugo Lim",runs:18,balls:18,
        catchCredit:{fielder:"Noah Hall",keeper:true,bowler:"Max Bell",bowlerBot:true}}));
    save("timed-out",render.wicketImage({...batter,side:"B",runs:12,balls:8,how:"Timed out"}));
    save("duck",render.wicketImage({...batter,name:"Leo Tran",runs:0,balls:1,how:"Bowled by Max Bell"}));
    save("retired",render.wicketImage({...batter,how:"Retired"}));
    save("bowled",render.wicketImage({...batter,side:"B",how:"Bowled by Max Bell"}));
    save("result",render.resultImage(s));
    save("innings",render.inningsImage(s,0));
    save("chase",render.inningsImage(s,1));
    save("bowling",render.bowlingImage(s,0));
    save("analysis",render.resultImage(s,{chart:true}));
    save("stats",render.statsImage(s));
    save("award",await render.potmImage(s));
    const award = (name,side,stats) => render.potmImage({
        teams:s.teams, players:{demo:{name,side}}, innings:[],
        potm:{id:"demo",stats}
    });
    save("award-bowling",await award("Louis Hart","B",{ballsBowled:24,wickets:5,runsConceded:19}));
    save("award-allround",await award("Dev Patel","A",{runs:46,balls:21,out:true,ballsBowled:18,wickets:3,runsConceded:22,catches:2}));
    save("profile",await render.profileImage({name:"Arjun Rao"},{
        form:[..."WWWLT"].map(outcome=>({outcome})),matches:22,wins:14,losses:7,ties:1,streak:3,potm:5,
        innings:21,runs:683,balls:296,outs:16,best:{runs:107,out:false},fifties:4,hundreds:1,
        wickets:18,ballsBowled:168,runsConceded:313,bestBowling:{wickets:5,runs:19},fives:1,maidens:0,
        catches:9,drops:2
    },"ranked"));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
