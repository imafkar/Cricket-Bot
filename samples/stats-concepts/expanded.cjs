const {createCanvas,GlobalFonts,Path2D}=require('@napi-rs/canvas'),fs=require('fs')
for(const [k,v] of Object.entries({S:'condensed-latin-700',L:'condensed-latin-600',B:'latin-600'}))GlobalFonts.registerFromPath('assets/fonts/barlow-'+v+'-normal.woff2',k)
let g,cv
const w='#ffffff',ink='#091439',gold='#ffce42',ice='#bcdbff',teal='#40ffe1',red='#ec2863',paper='#f8f3e6',pine='#073f36'
function start(c){cv=createCanvas(1200,1980);g=cv.getContext('2d');g.scale(2,2);r(0,0,600,990,c)}
function save(id){fs.writeFileSync('samples/stats-concepts/'+id+'.png',cv.toBuffer('image/png'))}
function grad(x,y,X,Y,...cs){let a=g.createLinearGradient(x,y,X,Y);cs.forEach((c,i)=>a.addColorStop(i/(cs.length-1),c));return a}
function r(x,y,a,b,c){g.fillStyle=c;g.fillRect(x,y,a,b)}
function path(d,c,s=0){let p=new Path2D(d);if(s){g.lineWidth=s;g.strokeStyle=c;g.stroke(p)}else{g.fillStyle=c;g.fill(p)}}
function line(x,y,X,Y,c,s=1){path('M'+x+' '+y+' L'+X+' '+Y,c,s)}
function circ(x,y,z,c,s=0){g.beginPath();g.arc(x,y,z,0,7);if(s){g.lineWidth=s;g.strokeStyle=c;g.stroke()}else{g.fillStyle=c;g.fill()}}
function tx(a,x,y,z,c=w,align='left',font='S',mx=600){g.font=z+'px "'+font+'"';g.textAlign=align;g.textBaseline='middle';g.fillStyle=c;g.fillText(a,x,y,mx)}
function ct(a,x,y,z,c=w,font='S',mx=600){tx(a,x,y,z,c,'center',font,mx)}
function end(a,x,y,z,c=w,font='S'){tx(a,x,y,z,c,'right',font)}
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
const brand=require("../../utils/brand");
function form(x,y,s,colors=['#12b790',red,'#f5ba42'],txt=w){[...'WWWLT'].forEach((a,i)=>{circ(x+i*s,y,s*.419,colors['WLT'.indexOf(a)]);ct(a,x+i*s,y,s*.59,txt)})}
const match=[['MATCHES','22'],['WON','14'],['LOST','7'],['TIED','1'],['WIN RATE','64%']],field=[['CATCHES','9'],['DROPS','2'],['WIN STREAK','3'],['POTM AWARDS','5']]
const bat=[['INNINGS','21'],['AVERAGE','42.7'],['STRIKE RATE','231'],['HIGH SCORE','107*'],['50s / 100s','4 / 1']],bowl=[['OVERS','28.0'],['AVERAGE','17.39'],['ECONOMY','11.18'],['BEST FIGURES','5–19'],['5W / MAIDENS','1 / 0']]
function grid(data,x,y,width,c,l,size=36,ls=18,sep='#ffffff35'){let a=width/data.length;data.forEach(([label,value],i)=>{let X=x+a*(i+.5);ct(value,X,y,size,c);ct(label,X,y+size*.79,ls,l,'L',a-5);if(i)line(X-a/2,y-13,X-a/2,y+size*.8+8,sep)})}
function duo(x,y,width,data,c,l,size=26,h=43){data.forEach(([a,b],i)=>{let Y=y+i*h;tx(a,x,Y,size*.82,l,'left','L');end(b,x+width,Y,size,c);if(i<4)line(x,Y+h/2,x+width,Y+h/2,l+'44')})}
function rays(x,y,c){g.save();g.translate(x,y);for(let i=0;i<42;i++){g.rotate(Math.PI/21);path('M0 0 L750 0 750 34Z',c)}g.restore()}
// 1
start('#07102f')
r(0,0,600,263,grad(0,0,580,220,'#061342','#093db3','#0caaf4'));rays(472,149,'#ffffff0c')
for(let i=0;i<12;i++)path('M-80 '+(230+i*5)+' Q320 '+(140+i*9)+' 620 '+(10+i*7),'#79dfff46',1.4)
path('M0 0 H600 V10 H0Z',gold)
brand(g,0,10,60);path('M327 10 H600 V58 H301Z',ink)
tx('SEASON RANK',343,34,21,ice,'left','L')
end('#7',577,34,41,gold)
tx('ARJUN',28,105,50,ice,'left','L');tx('RAO',24,174,101)
avatar(467,154,88,gold)
path('M0 223 H315 L291 263 H0Z',gold);tx('FORM',30,243,20,ink);form(115,243,36,['#006357','#c71b41','#7d5611'])
r(0,263,600,102,grad(0,263,0,365,'#192d64','#0c1740'));grid(match,12,299,576,w,ice,42,21)
for(let i=0;i<2;i++){
let Y=365+i*242;r(0,Y,600,70,grad(0,Y,560,Y,i?'#0861ba':'#0e3497','#10225e'))
path('M0 '+Y+'h205l-40 70H0Z',i?'#62e5ff':gold)
tx(i?'BOWLING':'BATTING',28,Y+35,35,ink)
const accent=i?'#62e5ff':gold
path('M219 '+(Y+13)+' h121 l-12 44 h-121 Z','#071740')
tx('RANK',224,Y+35,19,ice,'left','L')
end(i?'#12':'#3',321,Y+34,33,accent)
end(i?'18':'683',459,Y+34,61);tx(i?'WICKETS':'RUNS',472,Y+39,24,i?teal:gold)

grid(i?[bowl[0],['CONCEDED','313'],bowl[2],bowl[1]]:[bat[0],['BALLS','296'],bat[1],bat[2]],10,Y+100,580,w,ice,36,20)
line(24,Y+154,576,Y+154,'#ffffff30')
grid(i?[bowl[3],['3–4 WKTS','2'],['5+ WKTS','1'],['STRIKE RATE',(28*6/18).toFixed(2)]]:[bat[3],['50s','4'],['100s','1'],['DUCKS','2']],10,Y+184,580,w,ice,36,20)}
r(0,849,600,2,gold);grid(field,15,888,570,gold,w,37,19)
r(0,953,600,37,'#123b9d');ct('CAREER RECORD    /    RANKED MATCHES',300,971,17,ice,'B')
save('expanded')
const small=createCanvas(600,990);small.getContext('2d').drawImage(cv,0,0,600,990);fs.writeFileSync('samples/stats-concepts/expanded-chat.png',small.toBuffer('image/png'))
