// Illustrative mobile layout. Discord chooses exact button widths and typography.
const {createCanvas,loadImage}=require("@napi-rs/canvas");
const fs=require("node:fs"),views=require("../utils/views"),store=require("../systems/lobbies");
const engine=require("../systems/engine"),prep=require("../commands/preparation");
async function build(){
    const signature=require("../utils/signature"),icons=new Map();
    for(const key of signature.keys) icons.set(signature.emojiName(key),await loadImage(signature.file(key)));
    signature.useEmojis(signature.keys.map((key,i)=>({name:signature.emojiName(key),id:"1122334455667788"+(10+i)})));
    const l=store.createLobby({guildId:"preview",channelId:"preview",hostId:"1"});
    ["Arjun Rao","Zara Khan","Mira Shah","Yash Gill","Dev Patel","Ishan Roy","Leon Sen","Max Ali"].forEach((name,i)=>store.addPlayer(l,{id:String(i+1),name}));
    Object.assign(l,{teamAName:"Harbour XI",teamBName:"Southern Stars",overs:5,toss:{winner:"A",decision:"BAT",stage:"DONE"}});
    const lobby=views.lobbyCard(l);
    let captain;
    prep.open({reply:p=>{captain=p}},l,{id:"1"},"captain");
    l.match=engine.createMatch(l,"A").match;
    for(const bat of [4,1,6,2])engine.applyBall(l,l.match,{bat,bowl:3});
    l.match.ball={id:5,phase:"BALL",bat:3,bowl:null,deadline:Date.now()+25000};
    const play=views.matchCard(l);
    const cv=createCanvas(2208,1260),g=cv.getContext("2d");
    g.scale(2,2);
    const rect=(x,y,w,h,c,r=9)=>{g.fillStyle=c;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()};
    const text=(value,x,y,size=15,c="#ffffff",bold=false,max=302)=>{
        g.fillStyle=c;g.font=(bold?"bold ":"")+size+'px "Segoe UI","Segoe UI Emoji",sans-serif';
        g.fillText(value,x,y,max);
    };
    rect(0,0,1104,630,"#0b1021",0);
    for(const [j,[label,c]] of [["01   MATCH LOBBY",lobby],["02   PRIVATE CAPTAIN PANEL",captain],["03   LIVE DELIVERY",play]].entries()){
        g.save();g.translate(j*364+12,0);
        text(label,9,33,15,"#ffcc42",true);
        rect(0,51,350,561,"#303136",16);
        text("Mid Wicket",16,85,18,"#ffffff",true);rect(127,67,39,21,"#5865f2",5);text("APP",134,82,12,"white",true);
        const panel=async(card,y)=>{
            const data=card.embeds[0].data;
            const lines=[data.title,...data.description.split("\n")].filter(Boolean);
            const img=card.files?.length?await loadImage(card.files[0].attachment):null;
            const h=lines.length*24+28+(img?img.height*290/img.width+8:0);
            rect(13,y,324,h,"#393a40");rect(13,y,4,h,"#5696ff",2);
            y+=28;
            lines.forEach((line,i)=>{
                const clean=line.replace(/<@1>/g,"@Arjun").replace(/<t:\d+:R>/g,j===2?"25s":"15m").replace(/[*#]/g,"").replace(/^- /,"");
                text(clean,31,y,i?14:17,i?"#d6d9e2":"#fff",!i,289);
                y+=24;
            });
            if(img){g.drawImage(img,31,y-6,290,img.height*290/img.width);y+=img.height*290/img.width+8}
            y+=10;
            for(const r of card.components){
                let x=14;
                for(const b of r.components){
                    const d=b.data,icon=icons.get(d.emoji?.name);
                    const caption=(!icon&&d.emoji?.name?d.emoji.name+" ":"")+(d.label||"");
                    g.font='bold 15px "Segoe UI","Segoe UI Emoji",sans-serif';
                    const extra=icon?(caption?25:20):0;
                    const width=Math.max(36,Math.ceil(g.measureText(caption).width)+22+extra);
                    g.globalAlpha=d.disabled ? .5 : 1;
                    rect(x,y,width,36,["","#5865f2","#42444b","#158050","#ce364a"][d.style],8);
                    if(icon)g.drawImage(icon,x+11,y+8,20,20);
                    if(caption)text(caption,x+(width+extra-g.measureText(caption).width)/2,y+24,15,"#fff",true);
                    x+=width+8;g.globalAlpha=1;
                }
                y+=44;
            }
            return y;
        };
        const end=await panel(c,102);
        if(j===2)text("Private picks · Shared score",17,end+28,14,"#bdc4d5");
        g.restore();
    }
    fs.writeFileSync("samples/mobile-layout.png",cv.toBuffer("image/png"));
}
build().catch(e=>{console.error(e);process.exitCode=1;});
