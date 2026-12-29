const {createCanvas,GlobalFonts,Path2D}=require('@napi-rs/canvas'),fs=require('fs')
for(const [k,v] of Object.entries({S:'condensed-latin-700',L:'condensed-latin-600',B:'latin-600'}))GlobalFonts.registerFromPath('assets/fonts/barlow-'+v+'-normal.woff2',k)
let g,cv
const w='#ffffff',ink='#091439',gold='#ffce42',ice='#bcdbff',teal='#40ffe1',red='#ec2863',paper='#f8f3e6',pine='#073f36'
function start(c){cv=createCanvas(1200,1700);g=cv.getContext('2d');g.scale(2,2);r(0,0,600,850,c)}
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
brand(g,0,10,60);end('RANKED   /   PLAYER PROFILE',570,40,20,ice,'L')
tx('ARJUN',28,105,50,ice,'left','L');tx('RAO',24,174,101)
avatar(467,154,88,gold)
path('M0 223 H315 L291 263 H0Z',gold);tx('FORM',30,243,20,ink);form(115,243,36,['#006357','#c71b41','#7d5611'])
r(0,263,600,102,grad(0,263,0,365,'#192d64','#0c1740'));grid(match,12,299,576,w,ice,42,21)
for(let i=0;i<2;i++){
let Y=365+i*172;r(0,Y,600,70,grad(0,Y,560,Y,i?'#0861ba':'#0e3497','#10225e'))
path('M0 '+Y+'h205l-40 70H0Z',i?'#62e5ff':gold)
tx(i?'BOWLING':'BATTING',28,Y+35,35,ink)
end(i?'18':'683',459,Y+34,61);tx(i?'WICKETS':'RUNS',472,Y+39,24,i?teal:gold)
grid(i?bowl:bat,10,Y+104,580,w,ice,36,19)}
r(0,709,600,2,gold);grid(field,15,748,570,gold,w,37,19)
r(0,813,600,37,'#123b9d');ct('CAREER RECORD    /    RANKED MATCHES',300,831,17,ice,'B')
save(1)
// 2
start('#200543')
r(0,0,600,850,grad(0,0,500,700,'#631bbe','#240660','#160533'))
path('M-60 280 L600 -40 V72 L0 376Z','#f22391')
path('M-20 340 L600 33 V125 L0 423Z','#fa493b')
path('M-40 374 L650 66 361 280 0 433Z','#ffaf27')
path('M-10 300 L620 210 V440 H-10Z','#20054a')
for(let i=0;i<15;i++)line(130+i*14,0,434+i*14,254,'#ffffff22',1.3)
brand(g,0,0,60);r(486,16,102,39,'#200543');ct('RANKED',537,35,22,teal)
avatar(146,174,108,w)
g.save();g.translate(290,115);g.rotate(-.103);for(let [a,y,z] of [['ARJUN',0,74],['RAO',78,102]]){tx(a,4,y+5,z,'#260348');tx(a,0,y,z)}g.restore()
grid(match,10,320,580,w,'#d5c7ff',39,20)
r(26,388,548,1,'#926bbb')
for(let i=0;i<2;i++){
let x=i?316:28,c=i?teal:'#ff77bf'
tx(i?'BOWLING':'BATTING',x,421,24,c,'left','B')
tx(i?'18':'683',x-2,472,78);tx(i?'WICKETS':'RUNS',x+(i?77:114),486,24,c)
duo(x,534,255,i?bowl:bat,w,'#d5c7ff',29,39)}
line(300,410,300,704,'#9363ce')
r(0,725,600,76,teal);grid(field,8,750,584,ink,ink,32,18,'#008d94')
tx('RECENT FORM',28,825,20,w,'left','L');form(411,825,39,[teal,'#ff77bf',gold],ink)
save(2)
// 3
start(paper);r(0,0,600,9,pine)
brand(g,26,9,59,pine);end('RANKED    /    CAREER',572,43,20,pine,'L')
line(26,72,574,72,pine,2);line(26,78,574,78,pine)
avatar(122,185,82,pine)
tx('ARJUN RAO',229,147,71,pine)
tx('RECENT FORM',233,222,20,pine,'left','L');form(381,221,40,[pine,'#bf382b','#97772a'])
r(25,291,550,94,pine);grid(match,28,323,544,paper,'#c2e1cb',40,19)
for(let i=0;i<2;i++){
let Y=411+i*154
tx(i?'Bowling':'Batting',26,Y+12,39,pine)
end(i?'18 WICKETS':'683 RUNS',574,Y+14,35,'#b33825')
line(26,Y+43,574,Y+43,pine,2)
grid(i?bowl:bat,17,Y+78,566,pine,pine,34,19,'#aabaae')}
line(26,718,574,718,pine,2);grid(field,19,755,562,pine,pine,36,19,'#91aa97')
r(0,811,600,39,pine);ct('M I D   W I C K E T     •     P L A Y E R   R E C O R D',300,830,14,paper,'B')
save(3)
// 4
start('#080b12')
const metal=grad(0,0,550,370,'#b08042','#ffe6a3','#c08849','#fff0bf','#c89759'),tan='#edcf91'
r(0,0,600,850,metal);r(6,6,588,838,'#080b12')
const glow=g.createRadialGradient(300,161,5,300,161,292);glow.addColorStop(0,'#86561d');glow.addColorStop(1,'#090c13');r(7,7,586,403,glow)
for(let i=0;i<24;i++){let h=i*9;path('M6 '+(65+h)+' L300 '+(229+h)+' 594 '+(65+h),'#ffcf7e33',1)}
path('M18 83 L83 18 H517 L582 83 V767 L517 832 H83 L18 767Z',metal,1.4)
brand(g,248,15,53,tan)
avatar(300,150,78,tan)
for(let x of [105,495]){line(x-36,150,x+36,150,tan);path('M'+x+' 138l10 12 -10 12 -10 -12Z',tan)}
ct('ARJUN RAO',300,267,62,w)
ct('R A N K E D    /    C A R E E R',300,310,15,tan,'B')
r(34,337,532,81,metal);grid(match,35,364,530,ink,ink,36,18,'#57361255')
for(let i=0;i<2;i++){let x=44+i*277;tx(i?'18':'683',x,467,63,tan);end(i?'WICKETS':'RUNS',x+233,476,24,w);duo(x,528,233,i?bowl:bat,w,'#d0c8b9',26,35)}
line(300,440,300,684,'#ba955a');line(36,698,564,698,tan)
grid(field,32,726,536,tan,w,32,18,'#ddbb8844')
ct('FORM',201,800,20,tan);form(262,800,36,['#86ebc6','#ff8880',tan],ink)
save(4)
// 5
start('#edf2fa')
r(0,0,600,52,ink);brand(g,0,0,52);end('PLAYER STATS     /     RANKED',574,26,19,w,'L')
r(0,52,600,212,'#c4f94d')
for(let i=0;i<10;i++)path('M'+(330+22*i)+' 52h12l-105 212h-12Z','#121c3c16')
avatar(459,158,92,ink)
tx('ARJUN RAO',25,132,74,ink)
tx('FORM',30,209,22,ink);form(125,209,40,[ink,'#cb2151','#746500'])
r(0,264,600,99,ink);grid(match,10,297,580,w,'#c4f94d',40,20)
for(let i=0;i<2;i++){
let Y=363+i*196,c=i?'#123aca':'#c92654'
r(0,Y,600,194,w);r(0,Y,192,194,c)
for(let k=1;k<9;k++)line(192-k*13,Y,192,Y+k*13,'#ffffff32',2)
ct(i?'BOWLING':'BATTING',96,Y+39,22,w,'B')
ct(i?'18':'683',96,Y+98,82);ct(i?'WICKETS':'RUNS',96,Y+155,22,w,'L')
duo(219,Y+24,350,i?bowl:bat,ink,'#344361',29,36)}
r(0,755,600,95,ink);grid(field,8,786,584,'#c4f94d',w,38,20)
save(5)

const {loadImage}=require('@napi-rs/canvas');(async()=>{let o=createCanvas(1880,575),ctx=o.getContext('2d');ctx.fillStyle='#161a24';ctx.fillRect(0,0,1880,575);ctx.font='26px S';ctx.fillStyle='#ffffff';['01   LEAGUE BROADCAST','02   WORLD CUP','03   CRICKET ALMANAC','04   BLACK & GOLD','05   HIGH CONTRAST'].forEach((a,i)=>ctx.fillText(a,20+372*i,36));for(let i=1;i<=5;i++)ctx.drawImage(await loadImage('samples/stats-concepts/'+i+'.png'),20+372*(i-1),54,352,499);fs.writeFileSync('samples/stats-concepts/compare.png',o.toBuffer('image/png'))})()
