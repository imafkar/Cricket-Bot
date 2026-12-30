// Generate the two compact coin reveals offline using the existing brand stencil.
const {createCanvas,GifEncoder,GlobalFonts}=require("@napi-rs/canvas");
const fs=require("node:fs"),brand=require("../utils/brand");
GlobalFonts.registerFromPath("assets/fonts/barlow-condensed-latin-700-normal.woff2","Score");
const w=640,h=132,cv=createCanvas(w,h),g=cv.getContext("2d");
const bg=g.createLinearGradient(0,0,w,h);
["#163986","#061435","#0649a5"].forEach((c,i)=>bg.addColorStop(i/2,c));
function ellipse(x,y,rx,ry,colour){
    g.fillStyle=colour;g.beginPath();g.ellipse(x,y,rx,ry,0,0,2*Math.PI);g.fill();
}
for(const side of ["heads","tails"]){
    const gif=new GifEncoder(w,h,{repeat:1,quality:6});
    for(let i=0;i<=26;i++){
        const t=i/26,y=80-38*4*t*(1-t),angle=t*6*Math.PI;
        const size=36+6*Math.sin(Math.PI*t),scale=Math.abs(Math.cos(angle));
        g.fillStyle=bg;g.fillRect(0,0,w,h);
        g.fillStyle="#ffd454";g.fillRect(0,0,w,3);g.fillRect(0,h-3,w,3);
        brand(g,18,32,68);
        g.textBaseline="middle";g.textAlign="center";g.font="bold 36px Score";g.fillStyle="#c3ddff";g.fillText("THE TOSS",224,66);
        g.font="bold 60px Score";g.fillStyle="#ffdb61";g.fillText(i<23?"• • •":side.toUpperCase(),507,66);
        ellipse(339,118,30-10*Math.sin(Math.PI*t),4,"#000522");
        const rim=7*Math.abs(Math.sin(angle));
        for(let j=0;j<=rim;j++)ellipse(339,y+j-rim/2,size,size*scale+.5,"#b9680a");
        g.save();g.translate(339,y-rim/2);g.scale(1,Math.max(.01,scale));
        ellipse(0,0,size,size,"#fff3a5");ellipse(0,0,size-3,size-3,"#dd870a");
        ellipse(0,0,size-6,size-6,"#ffda52");
        if((Math.cos(angle)>0)===(side==="heads"))brand(g,-32,-16,33,"#593400");
        else{g.fillStyle="#653600";g.font="bold 41px Score";g.fillText("T",0,0)}
        g.restore();
        gif.addFrame(new Uint8Array(g.getImageData(0,0,w,h).data),w,h,{delay:i===26?1700:40});
    }
    fs.writeFileSync("assets/gifs/mw-"+side+".gif",gif.finish());
}
