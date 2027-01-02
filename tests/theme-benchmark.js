// Run alone. Same inputs across themes, fresh innings objects to bypass live reuse.
const {seed,simulate}=require("./simulate");
const {summarise}=require("../utils/views");
const {title}=require("../utils/themes");
const render=require("../utils/render");
const avatar=require("./sample-avatar")();

function fixtures(renderer,theme){
    seed(998);
    const l=simulate(11,20);
    l.theme=theme;
    const summary=summarise(l);
    const teams=["A","B"].map(side=>({side,name:summary.teams[side],code:summary.codes[side],
        players:l["team"+side].map((p,i)=>({...p,n:i+1,roleKey:p.role,role:p.role.toUpperCase(),captain:i===0}))}));
    const board={theme,side:"B",code:"TB",opponentCode:"VSS",score:"49/2",overs:"3.0",of:5,rate:"16.33",
        need:"NEED 86 FROM 12 BALLS",over:{marks:[..."611WW3"],total:"11 runs",title:"LAST OVER"},
        rows:[{name:"Hamza Khan",on:true,big:"3",small:"off 1"},{name:"Oscar Bennett",big:"24",small:"off 8"},
            {name:"Nuwan Perera",big:"2-11",small:"1.0 ov"}]};
    const jobs={
        lobby:()=>renderer.lobbyImage({theme,mode:"classic",teams,overs:20,status:"READY",toss:"TB CHOSE TO BAT"}),
        live:()=>renderer.liveImage(board,{}),
        over:()=>renderer.liveImage({...board,completed:true,need:null},{}),
        wicket:()=>renderer.wicketImage({theme,name:"Vish",side:"A",code:"VSS",how:"Bowled by Hamza Khan",runs:47,balls:10},avatar),
        batting:()=>renderer.inningsImage(summary,0),
        bowling:()=>renderer.bowlingImage(summary,0),
        result:()=>renderer.resultImage(summary),
        award:()=>renderer.potmImage(summary)
    };
    return jobs;
}
async function measure(renderer,theme){
    const jobs=fixtures(renderer,theme);
    const times={};
    for(const [name,draw] of Object.entries(jobs)){
        await draw();
        const samples=[];
        for(let j=0;j<15;j++){
            const start=performance.now();
            const bytes=await draw();
            samples.push(performance.now()-start);
            if(!bytes?.length)throw Error("Missing "+name);
        }
        times[name]=+samples.sort((a,b)=>a-b)[7].toFixed(2);
    }
    return times;
}
async function report(){
    const table={};
    for(let i=1;i<=5;i++)table[title(i)]=await measure(render,i);
    console.table(table);
}
if(require.main===module)report().catch(err=>{console.error(err);process.exitCode=1});
module.exports={measure,fixtures};
