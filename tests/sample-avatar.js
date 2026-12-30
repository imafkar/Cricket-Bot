const {createCanvas,Path2D}=require('@napi-rs/canvas')
let g,cv
const w="#ffffff",gold="#ffce42",teal="#40ffe1"
function grad(x,y,X,Y,...cs){let a=g.createLinearGradient(x,y,X,Y);cs.forEach((c,i)=>a.addColorStop(i/(cs.length-1),c));return a}
function path(d,c,s=0){let p=new Path2D(d);if(s){g.lineWidth=s;g.strokeStyle=c;g.stroke(p)}else{g.fillStyle=c;g.fill(p)}}
function line(x,y,X,Y,c,s=1){path('M'+x+' '+y+' L'+X+' '+Y,c,s)}
function circ(x,y,z,c,s=0){g.beginPath();g.arc(x,y,z,0,7);if(s){g.lineWidth=s;g.strokeStyle=c;g.stroke()}else{g.fillStyle=c;g.fill()}}
function avatar(x,y,z,clr){
g.save();g.translate(x,y);g.scale(z/100,z/100)
circ(0,0,104,clr);circ(0,0,100,'#101631');circ(0,0,94,grad(-80,-80,60,90,'#ffd662','#fc641a','#d02034'))
g.beginPath();g.arc(0,0,94,0,7);g.clip()
for(let i=0;i<16;i++)line(-110,i*10,110,i*10-145,'#fff3',2)
let d='#080e26'
path('M-96 107 L-76 62 -40 44 -32 18 -55 -8 Q-54 -83 8 -77 Q56 -72 62 -24 L88 -12 55 -4 48 17 51 49 29 61 73 99Z',d)
path('M-50 -15 Q-50 -69 4 -70 Q44 -68 54 -28 L6 -20 -13 -1 -25 -10Z','#146bca')
path('M-47 -26 Q-35 -68 12 -65 Q-18 -58 -22 -30 L-9 -21 -39 -30Z','#42e5ff')
path('M-16 -4 L7 -23 56 -31 78 -18 17 -14Z','#58e8ff')
path('M-4 5 L39 -7 39 5 48 20 37 22 36 33 14 25 8 14 5 35Z','#cd6444')
path('M25 10 L38 4 46 18 37 19Z','#ffb974')
path('M3 1 L39 -4 23 7Z',d);path('M16 3 L30 3 25 7Z',w)
circ(-22,9,19,d);circ(-22,9,13,'#2056a4');circ(-22,9,6,d)
path('M-22 8 L12 48 52 47 62 0 M-10 22 L58 22 M2 34 L55 34','#cedffe',3)
path('M-92 95 L-75 67 -34 43 1 56 18 91 -29 72Z','#1970d7')
path('M-83 80 L-37 48 -16 55 -38 57Z',teal)
path('M3 -46 L9 -40 6 -32 0 -32 -4 -40Z',gold)
g.restore()}
module.exports=()=>{
    cv=createCanvas(400,400);
    g=cv.getContext("2d");
    g.scale(2,2);
    avatar(100,100,100,gold);
    return cv.toBuffer("image/png");
};
