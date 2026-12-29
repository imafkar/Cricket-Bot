const {createCanvas,loadImage,Path2D}=require("@napi-rs/canvas");
const brand=require("./brand");
const {topics}=require("./profile");
const {overs}=require("./format");
const white="#ffffff",ink="#07102f",gold="#ffce42",ice="#bcdbff",cyan="#62e5ff",mint="#63efbb",red="#ff869e";
const ratio=(n,d,f=1)=>d?(n*f/d).toFixed(2):"–";
const pct=(n,d)=>d?Math.round(100*n/d)+"%":"–";
const rank=n=>n?"#"+n:"–";
const signed=n=>(n>0?"+":"")+n.toFixed(2);
const color=n=>n<0?red:n>0?mint:white;
const names={all:"All matches",ranked:"Ranked matches",practice:"Practice"};
const formColor={W:"#006357",L:"#c71b41",T:"#7d5611"};

// Local drawing state keeps simultaneous avatar loads independent.
function surface(){
    const cv=createCanvas(1200,1980),g=cv.getContext("2d");
    g.scale(2,2);
    function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
    function gradient(x,y,X,Y,...colors){
        const fill=g.createLinearGradient(x,y,X,Y);
        colors.forEach((c,i)=>fill.addColorStop(i/(colors.length-1),c));
        return fill;
    }
    function path(d,c,width=0){
        const p=new Path2D(d);
        if(width){g.strokeStyle=c;g.lineWidth=width;g.stroke(p)}
        else{g.fillStyle=c;g.fill(p)}
    }
    function circle(x,y,r,c){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=c;g.fill()}
    function text(value,x,y,size,c=white,max=550,align="left",font="MW Score"){
        g.font=size+'px "'+font+'", "Segoe UI", sans-serif';
        g.textAlign=align;g.textBaseline="middle";g.fillStyle=c;
        let s=String(value??"–");
        if(g.measureText(s).width>max*1.28){
            const letters=Array.from(s).slice(0,52);
            while(letters.length && g.measureText(letters.join("")+"…").width>max*1.28)letters.pop();
            s=letters.join("")+"…";
        }
        g.fillText(s,x,y,max);
    }
    const end=(s,x,y,z,c,m)=>text(s,x,y,z,c,m,"right");
    const mid=(s,x,y,z,c,m,font)=>text(s,x,y,z,c,m,"center",font);
    function grid(data,y,size=39,accent=white){
        const width=576/data.length;
        data.forEach(([label,value],i)=>{
            const x=12+width*i;
            if(i)rect(x,y-15,1,size+16,"#ffffff36");
            mid(value,x+width/2,y,size,accent,width-9);
            mid(label.toUpperCase(),x+width/2,y+size*.79,20,ice,width-7,"MW Label");
        });
    }
    function strip(y,title,extra="",accent=gold){
        rect(0,y,600,55,gradient(0,y,600,y,"#1058be","#10225e"));
        path("M0 "+y+"h312l-30 55H0Z",accent);
        text(title.toUpperCase(),23,y+27,28,ink,252);
        end(extra,575,y+27,24,white,260);
    }
    function table(labels,rows,y,bottom,columns=[.49,.17,.17,.17]){
        const xs=columns.map((_,i)=>20+560*columns.slice(0,i).reduce((a,b)=>a+b,0));
        const cell=(v,j,Y,size,c)=>{
            const width=columns[j]*560;
            text(v,j?xs[j]+width-4:xs[j]+4,Y,size,c,width-10,j?"right":"left");
        };
        rect(0,y,600,41,"#153572");
        labels.forEach((v,j)=>cell(v,j,y+20,20,ice));
        if(!rows.length)return mid("No qualifying matches yet",300,y+110,29,ice);
        const h=Math.min(72,(bottom-y-41)/rows.length);
        rows.forEach((row,i)=>{
            const top=y+41+h*i;
            rect(0,top,600,h-1,i%2?"#101d44":"#142756");
            row.forEach((v,j)=>{
                const [val,c]=Array.isArray(v)?v:[v,white];
                cell(val,j,top+h/2,Math.min(h*.66,31),c);
            });
        });
    }
    function header(){
        rect(0,0,600,990,ink);
        rect(0,0,600,263,gradient(0,0,580,220,"#061342","#093db3","#0caaf4"));
        g.save();g.beginPath();g.rect(0,0,600,263);g.clip();g.translate(472,149);
        for(let i=0;i<42;i++){g.rotate(Math.PI/21);path("M0 0 L750 0 750 34Z","#ffffff0c")}
        g.restore();
        for(let i=0;i<12;i++)path("M-80 "+(230+i*5)+" Q320 "+(140+i*9)+" 620 "+(10+i*7),"#79dfff46",1.4);
        rect(0,0,600,10,gold);brand(g,0,10,60);
        path("M327 10 H600 V58 H301Z",ink);
    }
    function finish(label){
        rect(0,953,600,37,"#123b9d");
        mid(label.toUpperCase(),300,971,18,ice,571,"MW Strong");
        return cv.toBuffer("image/png");
    }
    header();
    return {g,rect,gradient,path,circle,text,end,mid,grid,strip,table,finish};
}

async function profileImage(user,c,scope="all",avatar=null,page="overview"){
    if(!c?.matches)return null;
    const {g,rect,gradient,path,circle,text,end,mid,grid,strip,table,finish}=surface();
    const onlyRanked=["ranks","impact","progress","hall"].includes(page);
    const filter=onlyRanked?"Ranked matches":names[scope];
    const season=c.season||c.ranks?.entry||c.detail?.entry;
    const practice=scope==="practice"&&!onlyRanked;
    text(practice?"PRACTICE":"SEASON RANK",337,34,21,ice,129);
    end(practice?"UNRANKED":season?.rank?rank(season.rank):"PROVISIONAL",580,34,season?.rank?40:20,gold,110);
    const words=user.name.trim().toUpperCase().split(/\s+/),last=words.pop();
    if(words.length)text(words.join(" "),27,105,49,ice,323,"left","MW Label");
    text(last,24,words.length?174:142,96,white,327);
    circle(467,154,91,gold);circle(467,154,87,ink);
    let face;
    if(avatar)try{face=await loadImage(Buffer.from(avatar))}catch{}
    if(face){
        const side=Math.min(face.width,face.height);
        g.save();g.beginPath();g.arc(467,154,83,0,Math.PI*2);g.clip();
        g.drawImage(face,(face.width-side)/2,(face.height-side)/2,side,side,384,71,166,166);
        g.restore();
    }else mid(Array.from(words[0]||"")[0]||"",430,154,0,white,1);
    if(!face)mid((words.length?Array.from(words[0])[0]:"")+(Array.from(last)[0]||"?"),467,154,80,white,132);
    path("M0 223 H315 L291 263 H0Z",gold);
    if(onlyRanked)text("RANKED    /    THIS SERVER",25,243,21,ink,250);
    else{
        text("FORM",30,243,20,ink);
        c.form.slice(0,5).forEach(({outcome},i)=>{
            circle(115+i*36,243,15,formColor[outcome]||ink);
            mid(outcome,115+i*36,243,21);
        });
    }
    const results=[["Matches",c.matches],["Won",c.wins],["Lost",c.losses],["Tied",c.ties],["Win rate",pct(c.wins,c.matches)]];
    const field=[["Catches",c.catches],["Drops",c.drops],["Win streak",c.streak],["POTM awards",c.potm]];
    const high=c.best?c.best.runs+(c.best.out?"":"*"):"–";
    const best=c.bestBowling?c.bestBowling.wickets+"–"+c.bestBowling.runs:"–";
    const bat=[["Innings",c.innings],["Balls",c.balls],["Average",c.outs?(c.runs/c.outs).toFixed(1):"–"],["Strike rate",c.balls?Math.round(c.runs*100/c.balls):"–"],["High score",high],["50s",c.fifties],["100s",c.hundreds],["Ducks",c.ducks]];
    const bowl=[["Overs",overs(c.ballsBowled)],["Conceded",c.runsConceded],["Economy",ratio(c.runsConceded,c.ballsBowled,6)],["Average",ratio(c.runsConceded,c.wickets)],["Best figures",best],["3–4 wkts",c.threes],["5+ wkts",c.fives],["Strike rate",ratio(c.ballsBowled,c.wickets)]];
    if(page==="overview"){
        rect(0,263,600,102,gradient(0,263,0,365,"#192d64","#0c1740"));grid(results,299,42);
        [bat,bowl].forEach((data,i)=>{
            const y=365+i*242,accent=i?cyan:gold;
            rect(0,y,600,70,gradient(0,y,560,y,i?"#0861ba":"#0e3497","#10225e"));
            path("M0 "+y+"h205l-40 70H0Z",accent);
            text(i?"BOWLING":"BATTING",28,y+35,35,ink);
            path("M219 "+(y+13)+" h121 l-12 44 h-121 Z","#071740");
            text("RANK",224,y+35,19,ice);
            end(rank(i?season?.bowlRank:season?.batRank),321,y+34,33,accent,55);
            end(i?c.wickets:c.runs,459,y+34,61,white,115);
            text(i?"WICKETS":"RUNS",472,y+39,24,accent);
            grid(data.slice(0,4),y+100,36);
            rect(24,y+154,552,1,"#ffffff30");grid(data.slice(4),y+184,36);
        });
        rect(0,849,600,2,gold);grid(field,888,37,gold);
        return finish("Career record    /    "+filter);
    }
    const d=c.detail;
    const index=Object.keys(topics).indexOf(page)+1;
    rect(0,263,600,76,gradient(0,0,600,0,"#0d2863","#061332"));
    text(topics[page].toUpperCase(),24,301,40,white,430);
    end(String(index).padStart(2,"0")+"   /   15",575,301,22,cyan);
    let note=filter;
    const tracked=()=>note=filter+"    /    Detailed tracking in "+c.tracked+" of "+c.matches+" games";
    const empty=msg=>{mid("NO DATA YET",300,574,49,gold);mid(msg,300,636,26,ice,544)};
    function blocks(groups){
        const h=614/groups.length;
        groups.forEach(([label,extra,data],i)=>{
            strip(339+h*i,label,extra,i%2?cyan:gold);
            grid(data,339+h*i+h/2+10,43);
        });
    }
    const milestone=n=>n?n+" balls":"–";
    switch(page){
    case "batting":{
        const runs=c.fours*4+c.sixes*6;
        blocks([["Scoring",c.runs+" RUNS",bat.slice(0,4)],
            ["Boundaries",pct(runs,c.runs)+" OF RUNS",[["Fours",c.fours],["Sixes",c.sixes],["Boundary runs",runs]]],
            ["Dismissals",c.outs+" OUT",[["Not outs",c.innings-c.outs],["Ducks",c.ducks],["Golden ducks",c.golden]]]]);
        break;
    }
    case "bowling":
        blocks([["Workload",c.wickets+" WICKETS",[["Innings",c.spells],["Overs",overs(c.ballsBowled)],["Balls",c.ballsBowled]]],
            ["Efficiency",c.runsConceded+" CONCEDED",[bowl[2],bowl[3],bowl[7]]],
            ["Wicket hauls","BEST   "+best,[bowl[5],bowl[6],["Hat-tricks",c.hats]]]]);
        tracked();break;
    case "fielding":{
        const n=c.catches+c.drops;
        strip(339,"Catch conversion",n+" CHANCES");
        const fraction=n?c.catches/n:0;
        circle(300,543,108,"#223968");g.beginPath();g.arc(300,543,108,-Math.PI/2,2*Math.PI*fraction-Math.PI/2);g.lineWidth=16;g.strokeStyle=mint;g.stroke();
        circle(300,543,99,ink);mid(pct(c.catches,n),300,533,65);mid("CAUGHT",300,583,20,ice);
        strip(703,"Fielding record","",cyan);
        grid([["Catches",c.catches],["Dropped",c.drops],["Keeper catches",c.keeper]],832,46);
        tracked();break;
    }
    case "pressure":
        if(!c.t20){empty("Play an 11v11 T20 for pressure stats");break}
        blocks([["Clutch batting",c.t20+" T20 MATCHES",[["Runs",c.pr],["Balls",c.pb],["Strike rate",ratio(c.pr,c.pb,100)]]],
            ["Clutch bowling",c.pw+" WICKETS",[["Overs",overs(c.pd)],["Conceded",c.pc],["Economy",ratio(c.pc,c.pd,6)]]],
            ["All phases","11v11 T20",[["Batters dismissed on 30+",c.setWickets]]]]);
        break;
    case "records":
        blocks([["Batting records","BEST   "+high,[bat[5],bat[6],["High score",high]]],
            ["Fastest knocks","BALLS FACED",[["Fifty",milestone(c.fast50)],["Hundred",milestone(c.fast100)]]],
            ["Bowling records","BEST   "+best,[bowl[5],bowl[6],["Hat-tricks",c.hats]]]]);
        tracked();break;
    case "form":
        grid(results,385,39);
        strip(468,"Last five","LATEST FIRST");
        table(["MATCH","RESULT","RUNS","WKTS"],c.form.map((m,i)=>[i?"Game −"+i:"Latest",[{W:"WON",L:"LOST",T:"TIED"}[m.outcome],{W:mint,L:red,T:gold}[m.outcome]],m.runs,m.wickets]),523,887,[.34,.24,.21,.21]);
        mid("CURRENT WIN STREAK    "+c.streak,300,918,25,gold);
        break;
    case "awards":
        strip(339,"Individual honours","CAREER");
        grid([["MVP points",c.runs+20*c.wickets+10*c.catches],["Player of the match",c.potm]],456,55,gold);
        strip(554,"Badges",c.badges.length+" EARNED",cyan);
        if(!c.badges.length)mid("No badges earned yet",300,730,30,ice);
        c.badges.forEach((v,i)=>{
            rect(20,621+i*63,560,56,"#132956");
            text("★",39,649+i*63,27,gold,38,"left","sans-serif");
            text(v.toUpperCase(),89,649+i*63,29);
        });
        note="1 per run    /    20 per wicket    /    10 per catch";break;
    case "ranks":{
        const a=c.ranks,p=a.entry;
        strip(339,"Season standings",a.year+"   /   RATING "+(p?.rating??"–"));
        table(["DISCIPLINE","QUALIFICATION","RANK"],[
            ["Overall",(p?.games||0)+" / 10 games",rank(p?.rank)],
            ["Batting",(p?.balls||0)+" / 60 balls",rank(p?.batRank)],
            ["Bowling",(p?.bowled||0)+" / 60 balls",rank(p?.bowlRank)]],394,625,[.34,.42,.24]);
        strip(635,"Career totals","RANKED ONLY",cyan);
        table(["CATEGORY","TOTAL","RANK"],[["Runs",a.runs,a.battingRank],["Wickets",a.wickets,a.bowlingRank],["Catches",a.catches,a.fieldingRank],["POTM awards",a.potm,a.awardRank]].map(([k,n,r])=>[k,n||0,rank(n&&r)]),690,950,[.5,.25,.25]);
        break;
    }
