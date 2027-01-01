// Run from the repository root. Artwork is bundled so production needs no canvas.
const {createCanvas,GlobalFonts,Path2D}=require("@napi-rs/canvas");
const fs=require("node:fs");
const coinFace=require("./coin-face");
GlobalFonts.registerFromPath("assets/fonts/barlow-condensed-latin-700-normal.woff2","Score");
const navy="#00216b", gold="#ffce52", cyan="#52e5ff", white="#ffffff";
const canvas=createCanvas(128,128),g=canvas.getContext("2d");
g.scale(4,4);
g.lineJoin=g.lineCap="round";
function path(d,c,width=0){
    g.fillStyle=g.strokeStyle=c;
    if(width){g.lineWidth=width;g.stroke(new Path2D(d));}
    else g.fill(new Path2D(d));
}
function circle(x,y,r,c){
    g.fillStyle=c;
    g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fill();
}
function box(x,y,w,h,c,r=0){
    g.fillStyle=c;
    g.beginPath();g.roundRect(x,y,w,h,r);g.fill();
}
function letter(value,y,size,c){
    g.font="bold "+size+"px Score";
    g.fillStyle=c;g.textAlign="center";
    const m=g.measureText(value);
    g.fillText(value,16,y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
}
function squadIcon(k){
    g.scale(.32,.32);
    if(k==='cap'){
    path('M4 60Q3 15 46 14Q82 10 87 58L95 70L75 81L16 71Z','#0a2c7c');
    path('M5 57Q7 24 39 17Q22 28 22 61Z','#174faa');
    path('M5 63Q1 20 45 14Q81 10 87 58','#8edbff',3);
    path('M45 16Q29 23 28 58','#467ad5',2);
    box(40,10,13,6,gold,3);
    path('M5 58Q46 66 82 54L98 70Q92 84 67 85Q34 72 7 69Z','#011441');
    path('M6 62Q47 70 84 57L97 70Q86 83 68 83Q34 71 6 68',gold,4);
    require('../utils/brand')(g,25,25,31,white)
    }else if(k==='gloves'){
    for(let s of [-1,1]){
    g.save();g.translate(50+s*24,53);g.scale(s,1);g.rotate(.22);
    path('M-15 22L-21 -6Q-22 -14 -14 -9L-10 -2L-17 -27Q-15 -34 -10 -29L-6 -17L-8 -38Q-4 -44 0 -37L2 -19L3 -40Q7 -45 11 -38L11 -18L15 -33Q22 -36 22 -28L19 4L15 22Z',white);
    path('M-14 3L-2 -5L16 -2L13 18L-9 18Z','#bedfff');path('M-8 6L10 8',navy,4);
    box(-15,16,31,17,navy,4);box(-14,18,29,5,gold,2);box(-14,27,29,4,'#8edbff',2);g.restore()}
    }else if(k==='scout'){
    path('M21 44L30 18H42L49 45M51 45L58 18H70L79 44',white,10);
    box(29,29,42,29,gold,7);
    for(let cx of [27,73]){circle(cx,60,26,white);circle(cx,60,21,navy);circle(cx,60,14,'#2587da');circle(cx-4,55,6,white)}
    }else{
    g.save();g.translate(k==='alr'?42:50,49);g.rotate(.69);
    box(-5,-53,10,40,white,2);for(let j=-50;j<=-26;j+=8)path('M-4 '+j+'l8 -2',navy,3);
    path('M-5 -20L-14 -15V45Q0 50 14 45V-15L5 -20Z','#ffda80');
    path('M8 -18L14 -15V45L8 46Z','#d3882b');
    path('M-5 -20H5L0 -2Z',navy);box(-14,0,28,9,navy);box(-14,9,28,4,cyan);box(-10,17,4,24,white,2);
    g.restore();
    if(k==='alr'){circle(72,70,28,navy);g.translate(47,45);g.scale(50/32,50/32);draw('bowl')}
    }
}
function draw(key){
    if(key==="join" || key==="leave"){
        g.scale(32/24,32/24);
        path("M12 2H3V22H12","#ffda65",3);
        if(key==="join"){g.translate(30,0);g.scale(-1,1);}
        path("M8 12H22M16 6L22 12L16 18",white,3.2);
        return;
    }
    if(key==="start"){
        const play="M6 2L29 16L6 30Z";
        path(play,"#ffda60");
        path(play,"#062259",2.4);
        return;
    }
    if (["willow","gloves","alr","cap","scout"].includes(key)) return squadIcon(key);
    if(/^\d$/.test(key)){
        circle(16,16,15.9,key==="4"?cyan:key==="6"?gold:white);
        g.clip();
        path("M-2 12Q9 10 13 -2M19 34Q24 23 35 21",navy,2.3);
        path("M-2 8Q6 6 9 -2M23 34Q28 25 35 25",navy,1.4);
        letter(key,16,25,navy);
    }else if(key==="bat"){
        // Tilt a long willow blade, with shoulders, a splice and a wrapped handle.
        circle(25,25,5.6,"#ed2148");
        path("M21 22L28 29",white,1.6);
        g.translate(16,16);g.rotate(Math.PI/4);
        box(-1.9,-19,3.8,15,white,1);
        for(let i=-17;i<=-10;i+=3) path("M-1.8 "+i+"l3.6 -1",navy,1.4);
        path("M-2 -7L-5 -5V16Q0 18 5 16V-5L2 -7Z","#ffdb85");
        path("M3 -6L5 -5V16L3 16Z","#c77411");
        path("M-2 -7H2L0 -1Z",navy);
        box(-5,0,10,3,navy);box(-5,3,10,1.5,cyan);
        path("M-3 7V14",white,1.4);
    }else if(key==="bowl"){
        circle(16,16,15.7,white);g.clip();
        path("M0 21Q14 17 22 -2M4 25Q18 21 26 2",navy,2.7);
    }else if(key==="heads"||key==="tails"){
        g.translate(16,16);g.scale(16/36,16/36);
        coinFace(g,36,key==="heads");
    }else if(key==="captain"){
        path("M2 4L16 1L30 4L28 22L16 31L4 22Z",gold);
        path("M2 4L16 1L30 4L28 22L16 31L4 22Z",white,2);
        letter("C",14,22,navy);
        path("M12 24H20L16 27Z",navy);
    }else if(key==="score"){
        path("M6 4L5 24M16 4L15 24M26 4L25 24",white,4);
        path("M2 30Q6 24 31 18",cyan,3);circle(28,17,4,cyan);
    }else if(key==="stats"){
        box(1,3,30,25,gold,5);box(3,5,26,21,navy,3);
        box(7,15,4,7,white);box(14,9,4,13,gold);box(21,12,4,10,cyan);
    }else if(key==="settings"){
        for(let i=0;i<8;i++){
            g.save();g.translate(16,16);g.rotate(i*Math.PI/4);box(-3,-15,6,9,gold,1);g.restore();
        }
        circle(16,16,12,gold);circle(16,16,7,navy);circle(16,16,4,white);
    }else if(key==="switch"){
        path("M3 10H28L22 4M28 10L22 16",gold,4);
        path("M29 22H4L10 16M4 22L10 28",white,4);
    }else if(key==="award"){
        path("M10 7H2Q3 19 15 17M22 7H30Q29 19 17 17",gold,3);
        path("M7 2H25Q25 18 18 21V25H24V30H8V25H14V21Q7 18 7 2",gold);
        path("M10 5V10L12 14",white,2);
    }else if(key==="bots"){
        box(2,7,28,22,gold,6);box(5,10,22,13,navy,5);
        circle(11,16,2.5,cyan);circle(21,16,2.5,cyan);box(14,2,4,7,white,2);
    }else if(key==="keeper"){
        path("M6 25L1 14Q1 9 5 12L9 17L6 5Q7 1 10 4L13 14V3Q15 -1 17 3L18 14L20 4Q23 1 24 5L22 16L26 10Q30 8 30 12L25 25Z",white);
        box(7,24,18,7,gold,2);box(10,26,12,3,navy,1);
    }else if(key==="break"){
        circle(16,16,15,gold);circle(16,16,12,navy);
        path("M16 7V16L22 20",white,3);
    }else throw new Error("Unknown icon "+key);
}
const {keys,emojiName}=require("../utils/signature");
fs.mkdirSync("assets/signature",{recursive:true});
for(const key of keys){
    // The approved jersey is a separate master, not drawn by draw().
    if(key==="jersey"){
        const {loadImage}=require("@napi-rs/canvas");
        loadImage("samples/mobile-concept/jersey.png").then(image=>{
            const badge=createCanvas(128,128);
            badge.getContext("2d").drawImage(image,0,0,128,128);
            fs.writeFileSync("assets/signature/"+emojiName(key)+".png",badge.toBuffer("image/png"));
        });
        continue;
    }
    g.clearRect(0,0,32,32);
    g.save();draw(key);g.restore();
    fs.writeFileSync("assets/signature/"+emojiName(key)+".png",canvas.toBuffer("image/png"));
}
// Both faces remain readable before the call, even at narrow chat widths.
const banner=createCanvas(640,132),ctx=banner.getContext("2d");
const bg=ctx.createLinearGradient(0,0,640,0);
["#163986","#061435","#0649a5"].forEach((colour,i)=>bg.addColorStop(i/2,colour));
ctx.fillStyle=bg;ctx.fillRect(0,0,640,132);
ctx.fillStyle=gold;ctx.fillRect(0,0,640,3);ctx.fillRect(0,129,640,3);
for (const heads of [true,false]) {
    ctx.save();ctx.translate(heads?85:555,66);ctx.scale(1.4,1.4);
    coinFace(ctx,36,heads);ctx.restore();
}
ctx.font="bold 44px Score";ctx.textBaseline="middle";ctx.textAlign="center";
ctx.fillStyle=white;ctx.fillText("HEADS",219,66);ctx.fillText("TAILS",421,66);
require("../utils/brand")(ctx,284,47,38);
fs.writeFileSync("assets/brand/toss-call.png",banner.toBuffer("image/png"));
