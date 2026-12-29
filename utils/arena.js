// Broadcast artwork. All coordinates are local to the PNG, no network or external artwork.
function gradient(g,x,y,X,Y,...colors) {
    const fill=g.createLinearGradient(x,y,X,Y);
    colors.forEach((color,i)=>fill.addColorStop(i/(colors.length-1),color));
    return fill;
}
function shape(g,color,...points) {
    g.beginPath();
    for(let i=0;i<points.length;i+=2) g.lineTo(points[i],points[i+1]);
    g.closePath(); g.fillStyle=color; g.fill();
}
function header(g,w,h,side) {
    const red=side==="W", blue=side==="A";
    g.save();
    g.beginPath(); g.rect(0,0,w,h); g.clip();
    g.fillStyle=gradient(g,0,h,w,0,"#080e37",red?"#88113e":blue?"#064cb8":"#3621ac",red?"#ff2539":"#1454dd");
    g.fillRect(0,0,w,h);
    const flash=red?"#ff4531":blue?"#00dcff":side==="B"?"#ff8626":"#915cff";
    shape(g,flash,w*.33,h,w*.73,0,w,0,w,h);
    shape(g,"#100c4877",w*.37,h,w*.94,0,w,0,w,h);
    shape(g,"#070e3bcb",w*.47,h,w*.74,0,w,0,w,h);
    for(let i=0;i<9;i++){
        const x=w*.34+i*11;
        shape(g,"#ffffff33",x,h,x+w*.4,0,x+w*.4+2,0,x+2,h);
    }
    for(let i=0;i<19;i++) for(let j=0;j<12;j++){
        g.fillStyle="#ffffff25";g.beginPath();
        g.arc(w-i*12,12*j,3*(1-i/19),0,Math.PI*2);g.fill();
    }
    // Rings of stadium lights
    g.translate(w*.61,h*1.24);
    g.scale(1,h/470);
    for(let i=0;i<4;i++){
        g.beginPath();g.arc(0,0,433+i*17,Math.PI,2*Math.PI);
        g.strokeStyle=i===2?"#fffdff64":"#ffffff28";
        g.lineWidth=i===2?7:2; g.setLineDash(i===2?[3,6]:[]); g.stroke();
    }
    g.restore();
}
function slant(p,str,x,y,opts) {
    p.g.save(); p.g.translate(x,y); p.g.transform(1,0,-.12,1,0,0);
    p.text(str,0,0,{font:"MW Score",...opts}); p.g.restore();
}
function impact(g,kind){
    g.save();g.translate(640,166);
    for(let i=0;i<34;i++){
        g.rotate(2*Math.PI/34);
        const len=117+((i*47)%97);
        shape(g,i%4?"#ffffff35":"#ffd572ae",65,-3,len,0,65,3);
    }
    if(kind==="BOWLED"){
        for(const [x,y,a,len] of [[-46,190,-.29,212],[10,190,.05,161],[65,190,.32,211],[-68,-82,-.99,70],[50,-86,.75,66]]){
            g.save();g.translate(x,y);g.rotate(a);
            g.fillStyle=gradient(g,-10,0,10,0,"#ff8721","#fff8c6","#ffb434");
            g.beginPath();g.roundRect(-10,-len,20,len,7);g.fill();g.restore();
        }
    }
    const clock=kind==="TIME";
    g.rotate(clock?0:-.55);
    g.beginPath();g.arc(0,0,91,0,2*Math.PI);
    g.shadowColor="#25062a";g.shadowBlur=18;g.shadowOffsetY=12;
    const sphere=g.createRadialGradient(-31,-36,2,0,0,96);
    ["#ffffff","#fffbf6","#dedff4","#8284ac"].forEach((v,i)=>sphere.addColorStop(i/3,v));
    g.fillStyle=sphere;g.fill();g.shadowColor="transparent";g.clip();
    if(clock){
        g.strokeStyle="#201543";g.lineWidth=12;g.lineCap="round";
        g.beginPath();g.moveTo(0,-53);g.lineTo(0,0);g.lineTo(39,20);g.stroke();
    }else{
        for(const dx of [-20,-12,-4,4,12,20]){
            g.strokeStyle=Math.abs(dx)===4?"#d52240":"#7f183c";
            g.setLineDash(Math.abs(dx)===4?[]:[7,5]);g.lineWidth=4;
            g.beginPath();g.moveTo(dx-15,-97);g.quadraticCurveTo(dx+44,0,dx-15,97);g.stroke();
        }
    }
    g.restore();
}
module.exports={gradient,shape,header,slant,impact};
