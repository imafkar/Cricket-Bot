if(require.main===module) process.env.MW_IMAGE_FORMAT="png"; // the sample gallery is PNG
// Synthetic profiles only. Run from the project root with node tests/portrait-samples.js.
const fs=require("node:fs"),render=require("../utils/render"),boards=require("../utils/leaderboards");
const {createCanvas,loadImage}=require("@napi-rs/canvas");
const {topics}=require("../utils/profile");
const avatar=require("./sample-avatar")();
const dir="samples/portraits/";
if(require.main===module) fs.mkdirSync(dir,{recursive:true});
const year=new Date().getUTCFullYear();
const entry={rank:7,fieldRank:4,fieldScore:80.12,alrRank:5,alrScore:1106,chances:11,batScore:.2451,bowlScore:.0682,batRank:3,bowlRank:12,games:22,balls:296,bowled:168,rating:1184};
const c={
    form:[..."WWWLT"].map((outcome,i)=>({outcome,runs:[78,34,51,0,22][i],wickets:[2,1,0,1,3][i]})),
    matches:22,ranked:22,wins:14,losses:7,ties:1,streak:3,potm:5,careerRank:entry,
    innings:21,runs:683,balls:296,outs:16,best:{runs:107,out:false},fifties:4,hundreds:1,
    wickets:18,ballsBowled:168,runsConceded:313,bestBowling:{wickets:5,runs:19},fives:1,
    catches:9,drops:2,ducks:2,golden:1,spells:15,threes:2,hats:1,t20:22,pb:53,pr:130,
    pd:38,pc:67,pw:6,setWickets:7,keeper:3,tracked:22,fast50:15,fast100:34,fours:49,sixes:44,
    badges:["Centurion","Strike bowler","Safe hands","On fire","Match star"],
    ranks:{year,entry,runs:683,wickets:18,catches:9,potm:5,battingRank:4,bowlingRank:9,fieldingRank:6,awardRank:2}
};
const names=["Nila Roy","Dev Shah","Zara Khan","Arjun Rao","Sasha Gill","Max Ali","Ravi Joshi","Ishaan Patel","Ivy James","Karan Sen"];
const opponents=names.filter(n=>n!=="Arjun Rao").slice(0,5).map((name,i)=>({name,runs:47-i*7,balls:21-i*3,wickets:i%3}));
const details={
    impact:{year,entry,recent:names.map((_,i)=>({id:181+i,role:"alr",balls:17,bowled:i===2?0:12,bat:9*Math.cos(i),bowl:6*Math.sin(i)}))},
    progress:{year,entry,history:[1032,1075,1054,1091,1113,1100,1083,1135,1153,1184].map((rating,i)=>({rating,id:181+i,rank:[18,14,16,13,11,12,14,10,9,7][i]}))},
    rivals:names.filter(n=>n!=="Arjun Rao").map((name,i)=>({name,games:15-i,wins:9-i,losses:5,ties:1})),
    shots:{picks:[7,29,35,39,62,46,78],outs:[0,1,1,2,4,3,5],opponents,caught:10,bowled:6,tracked:22},
    deliveries:{picks:[1,18,22,30,36,20,41],outs:[0,1,2,4,5,2,4],opponents,tracked:22},
    hall:{year,recent:[0,1,2].map(i=>[String(year-i),[
        {name:names[i],runs:972-i*45,topRuns:972-i*45},{name:names[i+5],wickets:37-i,topWickets:37-i}
    ]]),records:{runs:107,wickets:5,sixes:12,catches:3}}
};
function save(path,data){
    if(fs.existsSync(path)&&fs.readFileSync(path).equals(Buffer.from(data)))return;
    fs.writeFileSync(path,data);
}
async function build(){
    const sheet=createCanvas(1560,515),g=sheet.getContext("2d");
    for(const [i,key] of Object.keys(topics).entries()){
        const data=await render.profileImage({name:"Arjun Rao"},{...c,detail:details[key]},"ranked",avatar,key);
        save(dir+key+".png",data);
        if(!i)save("samples/profile.png",data);
        g.drawImage(await loadImage(data),10+i%5*310,10,300,495);
        if(i%5===4)save(dir+"set"+(i+1)/5+".png",sheet.toBuffer("image/png"));
    }
    const values={impact:1313,potm:8,wins:17,runs:972,high:107,average:51,strike:265,boundaries:104,fours:64,sixes:59,
        fifties:8,hundreds:3,fast50:10,fast100:26,wickets:37,figures:6*100000-11,bowlavg:9,economy:7,bowlsr:7,
        threes:7,fives:3,hats:2,catches:14,keeper:9,catchrate:100,pressure:214,pressurewkts:12,setwickets:16,
        overall:1289,bat:.45,bowl:.12,field:91.42,alr:1202};
    for(const [key,def] of Object.entries(boards.metrics)){
        const order=names.slice();
        if(key==="alr") [order[3],order[4]]=[order[4],order[3]];
        const results=order.map((name,i)=>({name,matches:name==="Arjun Rao"?22:25-i,
            score:values[key]+(def.asc?1:-1)*i*(key==="impact"?60:key==="runs"?67:["overall","alr"].includes(key)?24:key==="field"?3.77:def.rank ? .01 : 1)}))
            .filter(r=>r.score>0);
        save(dir+"lb-"+key+".png",render.leaderboardImage(boards.display(key,results)));
    }
    const boardsSheet=createCanvas(1200,495);
    for(const [i,key] of ["impact","overall","field","alr"].entries()){
        const img=await loadImage(dir+"lb-"+key+".png");
        boardsSheet.getContext("2d").drawImage(img,i*300,0,300,495);
    }
    save(dir+"boards.png",boardsSheet.toBuffer("image/png"));
    for(const [i,key] of ["overview","ranks","lb-field","lb-alr"].entries()){
        boardsSheet.getContext("2d").drawImage(await loadImage(dir+key+".png"),i*300,0,300,495);
    }
    save(dir+"career.png",boardsSheet.toBuffer("image/png"));
    const labels=Object.fromEntries(Object.entries(boards.metrics).map(([k,v])=>[k,v.label]));
    save(dir+"index.html",`<!doctype html><html lang="en"><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Mid Wicket • Stats gallery</title>
<style>body{font:16px system-ui;background:#070e24;color:white;margin:20px auto;text-align:center}
main{display:flex;flex-wrap:wrap;justify-content:center;gap:32px}section{width:min(94vw,460px)}
select{padding:10px;background:#162953;border:1px solid #47679d;color:white;font:inherit;border-radius:6px;max-width:100%}
img{width:100%;margin-top:15px}h1,h2{margin:6px;color:#ffce42}p{color:#bcdbff}</style>
<h1>Mid Wicket</h1><p>Preview with sample data · Choose a category or open a card at full size</p>
<main><section><h2>-stats</h2><select aria-label="Stats category" id="page"></select>
<a><img alt="Player stats"></a></section><section><h2>-lb</h2>
<select aria-label="Leaderboard section" id="group"></select> <select aria-label="Metric" id="metric"></select>
<a><img alt="Leaderboard"></a></section></main>
<script>
const groups=${JSON.stringify(boards.groups)},labels=${JSON.stringify(labels)},topics=${JSON.stringify(topics)};
const [page,group,metric]=document.querySelectorAll("select");
function show(i,key){const img=document.images[i];img.parentNode.href=img.src=key+".png"}
page.onchange=()=>show(0,page.value);
metric.onchange=()=>show(1,"lb-"+metric.value);
group.onchange=()=>{metric.replaceChildren(...groups[group.value].keys.map(k=>new Option(labels[k],k)));metric.onchange()};
for(const [k,v] of Object.entries(topics))page.add(new Option(v,k));
for(const [k,v] of Object.entries(groups))group.add(new Option(v.label,k));
page.onchange();group.onchange();
</script></html>`);
}
module.exports={c,details,topics};
if(require.main===module) build().catch(error=>{console.error(error);process.exitCode=1});
